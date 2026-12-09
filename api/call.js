// One call's numbers, for the "Your call" card right after a call ends. The page
// passes the call id it got from Vapi; we answer with numbers only (publicCall), and
// only for this assistant's calls. Saves the row so it outlives Vapi's history.

import { fetchVapiCall, remember } from "../lib/calls.js";
import { publicCall } from "../lib/metrics.js";
import { callKey, loadRow } from "../lib/store.js";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  res.setHeader("Cache-Control", "no-store");
  const id = String(req.query?.id ?? "");
  if (!/^[0-9a-f-]{20,40}$/i.test(id)) return res.status(400).json({ error: "Bad call id" });

  const key = callKey(id);
  const saved = await loadRow(key);
  const call = await fetchVapiCall(id).catch(() => null);
  if (call && call.assistantId !== process.env.VAPI_ASSISTANT_ID) return res.status(404).json({ error: "Not found" });

  const row = call ? await remember(call, saved) : saved;
  if (!row) return res.status(404).json({ error: "Not found" });
  return res.status(200).json({
    ended: call ? call.status === "ended" : true,
    // The scorecard is written by a model after the call; the page polls until it's here.
    pending: !row.card,
    call: publicCall(row),
  });
}
