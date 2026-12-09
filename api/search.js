// Public, read-only search for the demo page's "How it worked" panel.
// Runs the same search as the find_setting tool but returns only titles, links and
// scores (never the manual's text), so the page can show what the guide matched.

import { findSetting } from "../lib/search.js";

export default function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const q = String(req.query?.q ?? "").slice(0, 200);
  const result = findSetting(q);
  res.setHeader("Cache-Control", "public, max-age=300");
  return res.status(200).json({
    query: q,
    found: result.found,
    confidence: result.confidence,
    score: result.score,
    latency_ms: result.latency_ms,
    topic: result.topic ? { id: result.topic.id, title: result.topic.title, url: result.topic.url } : null,
    alternates: result.alternates.map(({ id, title }) => ({ id, title })),
  });
}
