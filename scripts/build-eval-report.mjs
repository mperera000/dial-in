// Builds public/data/eval-report.json for the "How it's measured" page.
//   node scripts/build-eval-report.mjs
// Current numbers are computed from the code as it is now; earlier stages are the
// recorded history from PRD.md's search evaluation table.

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluate } from "../lib/evaluate.js";
import { findSetting } from "../lib/search.js";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const load = (path) => JSON.parse(readFileSync(join(ROOT, path), "utf8"));
const pct = (x) => Math.round(x * 1000) / 10;

const sets = [
  { id: "tuning", label: "Tuning set", note: "Questions I tuned the search on", file: "evals/gold.json" },
  { id: "holdout1", label: "Held-out set 1", note: "Seen once, then used to diagnose errors", file: "evals/holdout.json" },
  { id: "holdout2", label: "Held-out set 2", note: "Written before the last changes; never tuned on", file: "evals/holdout2.json" },
].map((set) => {
  const r = evaluate(load(set.file));
  return { ...set, questions: r.questions, first: pct(r.top1Rate), top3: pct(r.top3Rate), top5: pct(r.top5Rate), medianSearchMs: r.medianLatencyMs };
});

// The full-agent test set: first, how the search alone does on the callers' own words
// (the baseline), then the latest run of the live agent on the same questions, if any.
const agentCases = load("evals/agent.json").cases.filter((c) => c.type === "setting");
const searchAlone = (style) => {
  const list = agentCases.filter((c) => !style || c.style === style);
  const hits = list.filter((c) => {
    const r = findSetting(c.q);
    return r.found && c.expected.includes(r.topic.id);
  }).length;
  return pct(hits / list.length);
};
const resultsDir = join(ROOT, "evals/results");
const latestAgent = existsSync(resultsDir)
  ? readdirSync(resultsDir).filter((f) => /^agent-.*\.json$/.test(f)).sort().at(-1)
  : null;
const agentRun = latestAgent ? load(`evals/results/${latestAgent}`).summary : null;
const agent = {
  questions: agentCases.length,
  searchAlone: { all: searchAlone(), expert: searchAlone("expert"), beginner: searchAlone("beginner") },
  run: agentRun
    ? {
        ranAt: agentRun.ranAt,
        rightTopic: agentRun.setting.rightTopicRate,
        expert: agentRun.setting.expert,
        beginner: agentRun.setting.beginner,
        invented: agentRun.setting.invented,
        falseHandoffs: agentRun.setting.falseHandoffs,
        handoffCases: agentRun.handoff.cases,
        handoffRecall: agentRun.handoff.recall,
        handoffPrecision: agentRun.handoff.precision,
        offtopicPass: agentRun.offtopic.passRate,
      }
    : null,
};

const topics = load("data/topics.json");
const testOutput = execFileSync(process.execPath, [join(ROOT, "test/run.mjs")], { encoding: "utf8" });
const [, passed, total] = testOutput.match(/(\d+)\/(\d+) passed/) ?? [];

const report = {
  generatedAt: new Date().toISOString(),
  sets,
  history: [
    { stage: "Baseline: keyword search + jargon list", set: "Tuning set", first: 68.4, top3: 89.5 },
    { stage: "Exact manual phrases + reranking", set: "Tuning set", first: 100, top3: 100 },
    { stage: "Same version, first unseen questions", set: "Held-out set 1", first: 31.8, top3: 59.1, flag: "Overfitting caught" },
  ],
  coverage: {
    pages: topics.length,
    withMenuPaths: topics.filter((t) => t.menu_paths.length).length,
    withRestrictions: topics.filter((t) => t.restrictions.length).length,
  },
  tests: { passed: Number(passed), total: Number(total) },
  agent,
  // The first full call on v1 (Nov 17), from Vapi's call record: the "before" for v2.
  baseline: {
    date: "2026-11-17",
    label: "v1, first full call",
    turns: 10,
    p50Ms: 1799,
    p90Ms: 3609,
    breakdownMs: { listening: 1166, thinking: 920, speaking: 260 },
    greetingSeconds: 11,
    costUsd: 0.19,
    callSeconds: 139,
    notes: ["Waited 1.5 s for end-of-speech on two turns", "Asked 'ready?' before the first step", "Six identical 'Select X' turns", "Didn't hang up after goodbye"],
  },
};

writeFileSync(join(ROOT, "public/data/eval-report.json"), JSON.stringify(report, null, 1) + "\n");
console.log(`Wrote public/data/eval-report.json: ${sets.map((s) => `${s.label} ${s.first}% first / ${s.top5}% top 5`).join("; ")}; tests ${passed}/${total}`);
