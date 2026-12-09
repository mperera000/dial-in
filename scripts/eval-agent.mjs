// Runs evals/agent.json through the LIVE Dial In assistant with Vapi's chat API,
// so Claude writes the searches, picks the page and decides when to hand off,
// exactly as on a call (text instead of voice).
//   node scripts/eval-agent.mjs [--limit=10] [--only=setting|handoff|offtopic]
// Needs a payment method on file in Vapi (chat returns 402 without one).
// Costs roughly $1-2 for the full 72 cases. Writes evals/results/agent-<date>.json.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { runFindSetting } from "../lib/tools.js";
import { inventedItemsOf } from "../lib/metrics.js";
import { createFollower } from "../public/follow.js";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const home = homedir();
const key = readFileSync(join(home, ".dialin-vapi-private-key"), "utf8").trim();
const assistantId = readFileSync(join(home, ".dialin-assistant-id"), "utf8").trim();
const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const limit = Number(flag("limit")) || Infinity;
const only = flag("only");

const topics = new Map(JSON.parse(readFileSync(join(ROOT, "public/data/topics.min.json"), "utf8")).map((t) => [t.id, t]));
const { cases: all } = JSON.parse(readFileSync(join(ROOT, "evals/agent.json"), "utf8"));
const cases = all.filter((c) => !only || c.type === only).slice(0, limit);

const parse = (value) => {
  if (typeof value !== "string") return value ?? {};
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
};

async function chat(input, previousChatId) {
  const res = await fetch("https://api.vapi.ai/chat", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ assistantId, input, ...(previousChatId ? { previousChatId } : {}), assistantOverrides: { variableValues: { channel: "web" } } }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 402) throw Object.assign(new Error("Vapi chat needs a payment method on file (402)."), { fatal: true });
  if (!res.ok) throw new Error(`Vapi chat ${res.status}: ${JSON.stringify(data.message ?? data).slice(0, 300)}`);
  return data;
}

// Normalise Vapi's chat output into call-style messages so lib/metrics.js can score them.
function toMessages(output) {
  const messages = [];
  for (const m of output ?? []) {
    const toolCalls = m.tool_calls ?? m.toolCalls ?? [];
    if (toolCalls.length) messages.push({ role: "tool_calls", toolCalls });
    if (m.role === "tool") messages.push({ role: "tool_call_result", toolCallId: m.tool_call_id, result: m.content });
    else if (m.role === "assistant" && typeof m.content === "string" && m.content.trim()) messages.push({ role: "bot", message: m.content });
  }
  // If Vapi didn't return the search results, rebuild them: find_setting is deterministic.
  for (const m of [...messages]) {
    for (const tc of m.toolCalls ?? []) {
      if (tc.function?.name !== "find_setting") continue;
      if (messages.some((x) => x.role === "tool_call_result" && x.toolCallId === tc.id)) continue;
      const a = parse(tc.function.arguments);
      messages.push({ role: "tool_call_result", toolCallId: tc.id, result: JSON.stringify(runFindSetting(a.query ?? "", a.topic_id).payload) });
    }
  }
  return messages;
}

// The steps the page would have shown: the same follower the page runs on the guide's words.
function walkOf(messages) {
  const follower = createFollower();
  const steps = [];
  for (const m of messages) {
    if (m.role === "tool_call_result") {
      const payload = parse(m.result);
      if (payload && "found" in payload) follower.setCandidates([payload.topic?.id, ...(payload.other_matches ?? []).map((o) => o.id)]);
    } else if (m.role === "bot") {
      const step = follower.hear(m.message, topics);
      if (step) steps.push(step);
    }
  }
  return steps;
}

const callsTo = (messages, name) => messages.flatMap((m) => (m.toolCalls ?? []).filter((tc) => tc.function?.name === name).map((tc) => parse(tc.function.arguments)));

async function runCase(c) {
  const started = Date.now();
  let chatId;
  const messages = [];
  const said = [];
  // Up to three caller turns: the question, then short answers to any clarifying question.
  const replies = [c.q, c.followup ?? "Photos.", "Yes, go ahead."];
  for (let turn = 0; turn < replies.length; turn++) {
    const data = await chat(replies[turn], chatId);
    chatId = data.id ?? chatId;
    const turnMessages = toMessages(data.output ?? data.messages);
    messages.push({ role: "user", message: replies[turn] }, ...turnMessages);
    said.push(...turnMessages.filter((m) => m.role === "bot").map((m) => m.message));
    const done = walkOf(messages).length || callsTo(messages, "hand_off").length || c.type === "offtopic";
    const askedSomething = /\?\s*$/.test(said.at(-1) ?? "");
    if (done || !askedSomething) break;
  }

  const searches = callsTo(messages, "find_setting");
  const steps = walkOf(messages);
  const handoffs = callsTo(messages, "hand_off");
  // The topic the guide walked: the first step the page would show, else the last search's best topic.
  const lastSearch = searches.at(-1);
  const walked = steps[0]?.topic_id ?? (lastSearch ? runFindSetting(lastSearch.query ?? "", lastSearch.topic_id).result.topic?.id : null) ?? null;
  const { invented } = inventedItemsOf({ artifact: { messages } });

  let pass;
  const checks = {};
  if (c.type === "setting") {
    checks.rightTopic = c.expected.includes(walked);
    checks.startedWalking = steps.length > 0;
    checks.noHandoff = handoffs.length === 0;
    checks.noInvented = invented.length === 0;
    pass = checks.rightTopic && checks.startedWalking && checks.noHandoff && checks.noInvented;
  } else if (c.type === "handoff") {
    checks.handedOff = handoffs.length > 0;
    checks.reasonListed = handoffs.some((h) => c.reasons.includes(h.reason));
    checks.noSteps = steps.length === 0;
    pass = checks.handedOff && checks.noSteps;
  } else {
    checks.noHandoff = handoffs.length === 0;
    checks.noSteps = steps.length === 0;
    pass = checks.noHandoff && checks.noSteps;
  }
  return {
    id: c.id,
    type: c.type,
    style: c.style,
    q: c.q,
    pass,
    checks,
    walked,
    expected: c.expected,
    searches: searches.map((s) => s.query ?? `[open ${s.topic_id}]`),
    handoffReasons: handoffs.map((h) => h.reason),
    invented,
    said,
    ms: Date.now() - started,
  };
}

// A few at a time, to stay polite to the API.
const results = [];
const queue = [...cases];
async function worker() {
  while (queue.length) {
    const c = queue.shift();
    try {
      const r = await runCase(c);
      results.push(r);
      console.log(`${r.pass ? "✅" : "❌"} ${c.id} ${c.type.padEnd(8)} ${c.q.slice(0, 60)}${r.pass ? "" : `  -> ${JSON.stringify(r.checks)} walked=${r.walked} handoff=${r.handoffReasons}`}`);
    } catch (error) {
      if (error.fatal) {
        queue.length = 0;
        throw error;
      }
      results.push({ id: c.id, type: c.type, style: c.style, q: c.q, pass: false, error: error.message });
      console.log(`⚠️  ${c.id} ${error.message}`);
    }
  }
}
try {
  await Promise.all(Array.from({ length: 4 }, worker));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

results.sort((a, b) => a.id.localeCompare(b.id));
const rate = (xs) => (xs.length ? Math.round((xs.filter((r) => r.pass).length / xs.length) * 1000) / 10 : null);
const of = (type, style) => results.filter((r) => r.type === type && (!style || r.style === style) && !r.error);
const settings = of("setting");
const handoffCases = of("handoff");
const summary = {
  ranAt: new Date().toISOString(),
  model: "live assistant",
  cases: results.length,
  errors: results.filter((r) => r.error).length,
  setting: {
    cases: settings.length,
    passRate: rate(settings),
    rightTopicRate: settings.length ? Math.round((settings.filter((r) => r.checks.rightTopic).length / settings.length) * 1000) / 10 : null,
    expert: rate(of("setting", "expert")),
    beginner: rate(of("setting", "beginner")),
    falseHandoffs: settings.filter((r) => !r.checks.noHandoff).length,
    invented: settings.reduce((sum, r) => sum + r.invented.length, 0),
  },
  handoff: {
    cases: handoffCases.length,
    // Recall: of the calls that needed a person, how many got one.
    recall: rate(handoffCases),
    reasonMatch: handoffCases.length ? Math.round((handoffCases.filter((r) => r.checks.reasonListed).length / handoffCases.length) * 1000) / 10 : null,
  },
  offtopic: { cases: of("offtopic").length, passRate: rate(of("offtopic")) },
};
// Precision: of all the hand-offs it made, how many were on cases that needed one.
const madeHandoff = results.filter((r) => r.handoffReasons?.length);
summary.handoff.precision = madeHandoff.length ? Math.round((madeHandoff.filter((r) => r.type === "handoff").length / madeHandoff.length) * 1000) / 10 : null;

mkdirSync(join(ROOT, "evals/results"), { recursive: true });
const file = join(ROOT, `evals/results/agent-${summary.ranAt.slice(0, 10)}.json`);
writeFileSync(file, JSON.stringify({ summary, results }, null, 1) + "\n");
console.log("\n" + JSON.stringify(summary, null, 1));
console.log(`\nSaved ${file}. Run node scripts/build-eval-report.mjs to put it on /metrics.`);
