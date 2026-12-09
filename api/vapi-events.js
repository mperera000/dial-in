// Vapi posts server messages here. We only act on end-of-call-report:
// save the call as a text-free row in Blob (lib/store.js) so the metrics keep it after
// Vapi's 14-day history drops it, and (if a database is set up) a scorecard row.
// Transcripts and recordings stay in Vapi; we store call metadata only.

import { isAuthorized, readBody } from "../lib/auth.js";
import { remember } from "../lib/calls.js";
import { callKey, loadRow } from "../lib/store.js";
import { upsertRow } from "../lib/supabase.js";

const SCORECARD_NAME = "call_scorecard";

function findScorecard(structuredOutputs) {
  if (!structuredOutputs || typeof structuredOutputs !== "object") return null;
  const entries = Object.values(structuredOutputs);
  const match = entries.find((entry) => entry?.name === SCORECARD_NAME) ?? entries[0];
  return match?.result && typeof match.result === "object" ? match.result : null;
}

async function fetchCall(callId) {
  const key = process.env.VAPI_PRIVATE_KEY;
  if (!key || !callId) return null;
  const res = await fetch(`https://api.vapi.ai/call/${encodeURIComponent(callId)}`, {
    headers: { Authorization: `Bearer ${key}` },
  });
  return res.ok ? res.json() : null;
}

const seconds = (start, end) =>
  start && end ? Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 100) / 10) : null;

export function scorecardRow(message, call, scorecard) {
  const intOrNull = (value) => (Number.isInteger(value) ? value : null);
  // The scorecard uses 0 for "never got stuck"; store that as no value.
  const stepOrNull = (value) => (Number.isInteger(value) && value > 0 ? value : null);
  return {
    call_id: call.id,
    started_at: call.startedAt ?? null,
    channel: call.type === "webCall" ? "web" : call.type ? "phone" : null,
    duration_s: seconds(call.startedAt, call.endedAt),
    ended_reason: message.endedReason ?? call.endedReason ?? null,
    resolved: typeof scorecard?.resolved === "boolean" ? scorecard.resolved : null,
    topic_id: scorecard?.topic_id || null,
    camera_model: scorecard?.camera_model || null,
    mode: scorecard?.mode || null,
    steps_given: intOrNull(scorecard?.steps_given),
    lost_at_step: stepOrNull(scorecard?.lost_at_step),
    unanswered_question: scorecard?.unanswered_question || null,
    off_topic: typeof scorecard?.off_topic === "boolean" ? scorecard.off_topic : null,
    raw: { scorecard, endedReason: message.endedReason ?? null },
  };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!isAuthorized(req)) return res.status(401).json({ error: "Unauthorized" });

  const body = readBody(req);
  if (!body || typeof body !== "object") return res.status(400).json({ error: "Invalid JSON body" });

  const message = body.message;
  if (message?.type !== "end-of-call-report") return res.status(200).json({});
  if (process.env.LOG_VAPI_EVENTS === "1") console.log("[vapi-events]", JSON.stringify(message).slice(0, 4000));

  let call = message.call ?? {};
  let scorecard =
    findScorecard(message.artifact?.structuredOutputs) ?? findScorecard(call.artifact?.structuredOutputs);

  // The scorecard can finish after the webhook fires; fall back to the call record.
  if (!scorecard && call.id) {
    await new Promise((resolve) => setTimeout(resolve, Number(process.env.SCORECARD_RETRY_MS ?? 3000)));
    const fresh = await fetchCall(call.id);
    if (fresh) {
      call = { ...call, ...fresh };
      scorecard = findScorecard(fresh.artifact?.structuredOutputs);
    }
  }
  if (!call.id) return res.status(400).json({ error: "Missing call id" });

  // The report carries the transcript, timings and cost; the call record may add the scorecard.
  const full = {
    ...call,
    status: "ended",
    startedAt: call.startedAt ?? message.startedAt,
    endedAt: call.endedAt ?? message.endedAt,
    cost: call.cost ?? message.cost,
    costBreakdown: call.costBreakdown ?? message.costBreakdown,
    artifact: { ...(message.artifact ?? {}), ...(call.artifact ?? {}) },
  };
  const kept = await remember(full, await loadRow(callKey(call.id))).then(() => true, () => false);

  const { error } = await upsertRow("call_scorecards", scorecardRow(message, call, scorecard), "call_id");
  return res.status(error ? 500 : 200).json({ saved: !error, kept, scorecard: Boolean(scorecard) });
}
