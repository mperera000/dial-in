// Measures how often search finds the right Help Guide page.   npm run test:search
// Gate (PRD Phase 1): right page first ≥ 90%, in the top 3 ≥ 97%.
//
//   node scripts/test-search.mjs                 evals/gold.json
//   node scripts/test-search.mjs evals/holdout.json

import { readFile } from "node:fs/promises";
import { evaluate } from "../lib/evaluate.js";
import { MIN_SCORE } from "../lib/search.js";

const file = process.argv[2] ?? new URL("../evals/gold.json", import.meta.url);
const r = evaluate(JSON.parse(await readFile(file, "utf8")));

const pct = (n) => `${((n / r.questions) * 100).toFixed(1)}%`;
console.log(`Questions: ${r.questions} (min score ${MIN_SCORE})`);
console.log(`Right page first: ${r.top1}/${r.questions} = ${pct(r.top1)}   (gate ≥ 90%)`);
console.log(`Right page in top 3: ${r.top3}/${r.questions} = ${pct(r.top3)}   (gate ≥ 97%)`);
console.log(`Right page in top 5 (what Claude sees): ${r.top5}/${r.questions} = ${pct(r.top5)}`);
if (r.correctNotFound) console.log(`Correctly said "not in the manual": ${r.correctNotFound}`);
console.log(`Median search time: ${r.medianLatencyMs} ms`);
if (r.misses.length) {
  console.log("\nMisses:");
  for (const miss of r.misses) console.log(`  • "${miss.q}"\n      expected ${miss.expected}\n      got      ${miss.got} (score ${miss.score})`);
}

const pass = r.top1Rate >= 0.9 && r.top3Rate >= 0.97;
console.log(pass ? "\n✅ Gate passed" : "\n❌ Gate not met");
process.exit(pass ? 0 : 1);
