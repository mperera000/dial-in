// The PRD's scorecard, read straight from Vapi (no database needed).
//   node scripts/metrics.mjs              last 100 calls
//   node scripts/metrics.mjs 300          last 300 calls
// Prints the same numbers as the public /metrics page, and writes a private
// per-call CSV to reports/ (gitignored: it includes callers' questions).
// Reads ~/.dialin-vapi-private-key and ~/.dialin-assistant-id. Never prints a key.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { groundingOf, scorecardOf, searchesOf, summarizeCalls } from "../lib/metrics.js";

const home = homedir();
const key = readFileSync(join(home, ".dialin-vapi-private-key"), "utf8").trim();
const assistantId = readFileSync(join(home, ".dialin-assistant-id"), "utf8").trim();
const limit = Math.min(1000, Number(process.argv[2]) || 100);

const res = await fetch(`https://api.vapi.ai/call?assistantId=${assistantId}&limit=${limit}`, {
  headers: { Authorization: `Bearer ${key}` },
});
if (!res.ok) {
  console.error(`Vapi returned ${res.status}`);
  process.exit(1);
}
const calls = await res.json();
const s = summarizeCalls(calls);

const pct = (x) => (x == null ? "n/a" : `${Math.round(x * 100)}%`);
const usd = (x) => (x == null ? "n/a" : `$${x.toFixed(3)}`);
const ms = (x) => (x == null ? "n/a" : `${(x / 1000).toFixed(2)} s`);

console.log(`Calls: ${s.calls} (${s.channels.web} web, ${s.channels.phone} phone); ${s.outcome.onTopicCalls} on-topic with a scorecard`);
console.log(`Setting changed:            ${s.outcome.resolved}/${s.outcome.onTopicCalls} = ${pct(s.outcome.resolutionRate)}   (target ≥ 70%)`);
console.log(`Median time when resolved:  ${s.outcome.medianResolvedSeconds ?? "n/a"} s`);
console.log(`Calls where someone got lost: ${pct(s.outcome.lostRate)}`);
console.log(`Searched before any step:   ${s.trust.grounded}/${s.trust.callsWithSteps} = ${pct(s.trust.groundedRate)}   (target 100%)`);
console.log(`Searches that found a page: ${pct(s.trust.searchHitRate)} of ${s.trust.searches}; alternates opened: ${s.trust.alternatesOpened}`);
console.log(`Median response delay:      ${ms(s.speed.medianResponseMs)}   (target ≤ 1.5 s; model ${ms(s.speed.modelMs)}, voice ${ms(s.speed.voiceMs)}, transcription ${ms(s.speed.transcriberMs)})`);
console.log(`Cost per call:              ${usd(s.cost.perCallUsd)}; per resolved call ${usd(s.cost.perResolvedUsd)}; total ${usd(s.cost.totalUsd)}`);
console.log(`Unanswered questions:       ${s.outcome.unansweredQuestions}`);

// Private per-call detail for your own analysis.
const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const header = ["call_id", "started", "channel", "seconds", "ended_reason", "cost_usd", "response_ms", "resolved", "topic_id", "mode", "steps_given", "lost_at_step", "grounded", "unanswered_question", "searches"];
const lines = calls.map((call) => {
  const card = scorecardOf(call) ?? {};
  const secs = call.startedAt && call.endedAt ? Math.round((Date.parse(call.endedAt) - Date.parse(call.startedAt)) / 1000) : "";
  return [
    call.id, call.startedAt, call.type === "webCall" ? "web" : "phone", secs, call.endedReason, call.cost,
    call.artifact?.performanceMetrics?.turnLatencyAverage || "", card.resolved, card.topic_id, card.mode, card.steps_given,
    card.lost_at_step > 0 ? card.lost_at_step : "", groundingOf(call) ?? "", card.unanswered_question,
    searchesOf(call).map((x) => `${x.opened ? `open:${x.opened}` : x.query} -> ${x.found ? x.topic : "not found"}`).join(" | "),
  ].map(csvCell).join(",");
});
const dir = join(fileURLToPath(new URL("..", import.meta.url)), "reports");
mkdirSync(dir, { recursive: true });
const file = join(dir, `calls-${new Date().toISOString().slice(0, 10)}.csv`);
writeFileSync(file, [header.join(","), ...lines].join("\n") + "\n");
console.log(`\nWrote ${file}`);
