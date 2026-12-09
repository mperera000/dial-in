// Brings Vapi's recent calls and the saved rows together. Vapi only keeps 14 days of
// call history, so every ended call is saved as a text-free row (lib/store.js) the
// first time we see it, and saved again when its scorecard arrives.

import { rowOf } from "./metrics.js";
import { callKey, loadRows, saveRow } from "./store.js";

// Live numbers describe the current version only (v2, from Nov 17).
export const CURRENT_SINCE = process.env.METRICS_SINCE || "2026-11-17T16:15:00.000Z";

const vapi = (path) =>
  fetch(`https://api.vapi.ai${path}`, { headers: { Authorization: `Bearer ${process.env.VAPI_PRIVATE_KEY}` } });

export async function fetchVapiCall(callId) {
  if (!process.env.VAPI_PRIVATE_KEY || !callId) return null;
  const res = await vapi(`/call/${encodeURIComponent(callId)}`);
  return res.ok ? res.json() : null;
}

async function recentVapiCalls() {
  const assistantId = process.env.VAPI_ASSISTANT_ID;
  if (!process.env.VAPI_PRIVATE_KEY || !assistantId) return [];
  const res = await vapi(`/call?assistantId=${encodeURIComponent(assistantId)}&limit=100`);
  if (!res.ok) return [];
  const calls = await res.json();
  return Array.isArray(calls) ? calls : [];
}

// A row is worth saving again when it's new or has gained its scorecard or timings.
const better = (fresh, saved) =>
  !saved || (fresh.card && !saved.card) || fresh.turns.length > saved.turns.length || (fresh.cost ?? 0) > (saved.cost ?? 0);

export function rowFromCall(call) {
  return rowOf(call, callKey(call.id));
}

// Save an ended call's row if it adds anything. Returns the row.
export async function remember(call, saved) {
  const row = rowFromCall(call);
  if (call.status === "ended" && better(row, saved)) await saveRow(row).catch(() => false);
  return row;
}

// Every current-version call: saved rows, refreshed by anything Vapi still has.
export async function currentRows({ waitUntil } = {}) {
  const [calls, saved] = await Promise.all([recentVapiCalls().catch(() => []), loadRows().catch(() => [])]);
  const byKey = new Map(saved.map((row) => [row.key, row]));
  const saves = [];
  for (const call of calls) {
    if (call.status !== "ended" || !call.id) continue;
    const key = callKey(call.id);
    const row = rowFromCall(call);
    if (better(row, byKey.get(key))) saves.push(saveRow(row).catch(() => false));
    byKey.set(key, row);
  }
  if (saves.length) {
    const all = Promise.all(saves);
    if (waitUntil) waitUntil(all);
    else await all;
  }
  const since = Date.parse(CURRENT_SINCE);
  return [...byKey.values()]
    .filter((row) => Date.parse(row.at ?? 0) >= since)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
