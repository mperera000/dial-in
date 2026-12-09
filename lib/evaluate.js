// Scores search against a question set: is the right Help Guide page first, in the top 3, in the top 5?
// Shared by scripts/test-search.mjs and scripts/build-eval-report.mjs.

import { findSetting } from "./search.js";

export function evaluate(questions) {
  let top1 = 0;
  let top3 = 0;
  let top5 = 0;
  let correctNotFound = 0;
  const latencies = [];
  const misses = [];

  for (const { q, expected } of questions) {
    const result = findSetting(q);
    latencies.push(result.latency_ms);
    if (!expected.length) {
      // Questions the manual can't answer: the right behaviour is found:false.
      if (!result.found) {
        correctNotFound++;
        top1++;
        top3++;
        top5++;
      } else misses.push({ q, expected: "(not found)", got: result.topic.id, score: result.score });
      continue;
    }
    const ranked = [result.topic?.id, ...result.alternates.map((alt) => alt.id)].filter(Boolean);
    const first = result.found ? result.topic.id : null;
    if (first && expected.includes(first)) top1++;
    if (ranked.slice(0, 3).some((id) => expected.includes(id))) top3++;
    if (ranked.slice(0, 5).some((id) => expected.includes(id))) top5++;
    if (!first || !expected.includes(first)) {
      misses.push({ q, expected: expected.join(" | "), got: first ?? `(not found; ${ranked[0] ?? "-"})`, score: result.score });
    }
  }

  latencies.sort((a, b) => a - b);
  const n = questions.length;
  return {
    questions: n,
    top1,
    top3,
    top5,
    top1Rate: n ? top1 / n : 0,
    top3Rate: n ? top3 / n : 0,
    top5Rate: n ? top5 / n : 0,
    correctNotFound,
    medianLatencyMs: latencies[Math.floor(latencies.length / 2)] ?? 0,
    misses,
  };
}
