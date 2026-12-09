// Public, read-only scorecard for the "How it's measured" page.
// Reads saved call rows (lib/store.js) plus Vapi's recent calls, and returns totals,
// rates and a strip of recent calls as numbers only (see lib/metrics.js publicCall):
// no transcripts, questions, recordings or call ids.

import { waitUntil } from "@vercel/functions";
import { CURRENT_SINCE, currentRows } from "../lib/calls.js";
import { publicCall, summarizeRows } from "../lib/metrics.js";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!process.env.VAPI_PRIVATE_KEY || !process.env.VAPI_ASSISTANT_ID) return res.status(503).json({ error: "Metrics aren't connected yet." });

  try {
    const rows = await currentRows({ waitUntil });
    const recent = rows.slice(-40).reverse().map(publicCall);
    // Short edge cache: a new call shows up within about 15 seconds.
    res.setHeader("Cache-Control", "public, s-maxage=15, stale-while-revalidate=60");
    return res.status(200).json({ generatedAt: new Date().toISOString(), since: CURRENT_SINCE, ...summarizeRows(rows), recent });
  } catch {
    return res.status(502).json({ error: "Couldn't load the calls." });
  }
}
