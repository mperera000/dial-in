// Dependency-free tests for the webhooks and the search tool.  Run: npm test
// Uses fake request/response objects and a fake Supabase client: no network.

import assert from "node:assert/strict";

process.env.TOOL_SECRET = "test-secret";
process.env.SCORECARD_RETRY_MS = "0";
delete process.env.VAPI_PRIVATE_KEY;

const { secretMatches } = await import("../lib/auth.js");
const { setSupabaseForTests } = await import("../lib/supabase.js");
const tools = (await import("../api/vapi-tools.js")).default;
const events = (await import("../api/vapi-events.js")).default;

// ---------- fakes ----------

const writes = [];
setSupabaseForTests({
  from: (table) => ({
    insert: async (row) => (writes.push({ table, op: "insert", row }), { error: null }),
    upsert: async (row, options) => (writes.push({ table, op: "upsert", row, options }), { error: null }),
  }),
});

function request({ method = "POST", secret = "test-secret", body } = {}) {
  const headers = {};
  if (secret) headers["x-tool-secret"] = secret;
  return { method, headers, body };
}

async function call(handler, req) {
  const res = {
    statusCode: 200,
    headers: {},
    body: undefined,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    end() {
      return this;
    },
  };
  await handler(req, res);
  return res;
}

const toolCalls = (calls, callId = "call_123") => ({
  message: {
    type: "tool-calls",
    call: { id: callId },
    toolCallList: calls.map(([id, name, args]) => ({ id, type: "function", function: { name, arguments: args } })),
  },
});

// ---------- runner ----------

const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push([true, name]);
  } catch (error) {
    results.push([false, name, error]);
  }
}

// ---------- auth ----------

await test("secret check fails closed when the server has no secret", () => {
  assert.equal(secretMatches("anything", undefined), false);
  assert.equal(secretMatches("anything", ""), false);
  assert.equal(secretMatches(undefined, "test-secret"), false);
  assert.equal(secretMatches("test-secret", "test-secret"), true);
  assert.equal(secretMatches("wrong", "test-secret"), false);
});

// ---------- vapi-tools ----------

await test("tools: GET is rejected with 405", async () => {
  const res = await call(tools, request({ method: "GET" }));
  assert.equal(res.statusCode, 405);
});

await test("tools: the page's warm-up ping gets an empty 204, no secret needed", async () => {
  const res = await call(tools, { ...request({ method: "GET", secret: null }), url: "/api/vapi-tools?warm=1" });
  assert.equal(res.statusCode, 204);
});

await test("tools: missing secret header → 401", async () => {
  const res = await call(tools, request({ secret: null, body: toolCalls([["t1", "find_setting", { query: "focus mode" }]]) }));
  assert.equal(res.statusCode, 401);
});

await test("tools: server without TOOL_SECRET rejects everyone → 401", async () => {
  const saved = process.env.TOOL_SECRET;
  delete process.env.TOOL_SECRET;
  try {
    const res = await call(tools, request({ body: toolCalls([["t1", "find_setting", { query: "focus mode" }]]) }));
    assert.equal(res.statusCode, 401);
  } finally {
    process.env.TOOL_SECRET = saved;
  }
});

await test("tools: malformed JSON → 400", async () => {
  const res = await call(tools, request({ body: "{not json" }));
  assert.equal(res.statusCode, 400);
});

await test("tools: other server messages are acknowledged with {}", async () => {
  const res = await call(tools, request({ body: { message: { type: "status-update" } } }));
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, {});
});

await test("tools: find_setting returns Vapi's result shape with a topic", async () => {
  writes.length = 0;
  const res = await call(tools, request({ body: toolCalls([["t1", "find_setting", { query: "How do I change the focus mode?" }]]) }));
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.results.length, 1);
  const [first] = res.body.results;
  assert.equal(first.toolCallId, "t1");
  assert.equal(first.name, "find_setting");
  assert.equal(typeof first.result, "string");
  const payload = JSON.parse(first.result);
  assert.equal(payload.found, true);
  assert.equal(payload.topic.id, "0405C_focus_mode");
  assert.ok(payload.topic.menu_paths[0].includes("Focus Mode"));
  assert.ok(Array.isArray(payload.other_matches));
});

await test("tools: one search returns up to four other matches, each ready to walk", async () => {
  const res = await call(tools, request({ body: toolCalls([["t8", "find_setting", { query: "RAW and JPEG file format" }]]) }));
  const payload = JSON.parse(res.body.results[0].result);
  assert.equal(payload.topic.id, "201h_file_format");
  assert.ok(payload.other_matches.length >= 1 && payload.other_matches.length <= 4);
  for (const match of payload.other_matches) {
    assert.ok(match.id && match.title, "each match has an id and title");
    assert.ok(Array.isArray(match.menu_path) && match.menu_path.length > 0, "each match has a menu path");
  }
  // Small enough to keep every turn fast: no URLs, hints or long steps.
  assert.ok(res.body.results[0].result.length < 3000, `payload is ${res.body.results[0].result.length} chars`);
  assert.equal(payload.topic.url, undefined);
});

await test("tools: menu labels and options come back in speakable words", async () => {
  const res = await call(tools, request({ body: toolCalls([["t9", "find_setting", { query: "RAW and JPEG file format" }]]) }));
  const { topic } = JSON.parse(res.body.results[0].result);
  assert.deepEqual(topic.menu_paths[0], ["MENU", "Shooting", "Image Quality and Rec", "Image Quality Settings", "File Format", "your option"]);
  assert.ok(topic.options.some((option) => option.name === "RAW and JPEG or RAW and HEIF"));
  assert.ok(!JSON.stringify(topic).includes("&"), "no ampersands left for the voice to garble");
});

await test("tools: arguments sent as a JSON string are parsed", async () => {
  const res = await call(tools, request({ body: toolCalls([["t2", "find_setting", '{"query":"focus mode"}']]) }));
  assert.equal(JSON.parse(res.body.results[0].result).found, true);
});

await test("tools: each search is logged to tool_events with the call id", async () => {
  writes.length = 0;
  await call(tools, request({ body: toolCalls([["t3", "find_setting", { query: "focus mode" }]], "call_log") }));
  await new Promise((resolve) => setTimeout(resolve, 10));
  const logged = writes.find((write) => write.table === "tool_events");
  assert.ok(logged, "expected a tool_events insert");
  assert.equal(logged.row.call_id, "call_log");
  assert.equal(logged.row.query, "focus mode");
  assert.equal(logged.row.found, true);
  assert.equal(typeof logged.row.latency_ms, "number");
});

await test("tools: nonsense question → found:false with alternates, never a made-up topic", async () => {
  const res = await call(tools, request({ body: toolCalls([["t4", "find_setting", { query: "zxqv blorptastic" }]]) }));
  const payload = JSON.parse(res.body.results[0].result);
  assert.equal(payload.found, false);
  assert.equal(payload.topic, undefined);
  assert.match(payload.guidance, /Never invent/);
});

await test("tools: topic_id opens that exact topic (choosing an alternate)", async () => {
  const res = await call(tools, request({ body: toolCalls([["t6", "find_setting", { query: "", topic_id: "0601_language" }]]) }));
  const payload = JSON.parse(res.body.results[0].result);
  assert.equal(payload.found, true);
  assert.equal(payload.topic.id, "0601_language");
  assert.equal(payload.confidence, 1);
});

await test("tools: unknown topic_id falls back to searching the query", async () => {
  const res = await call(tools, request({ body: toolCalls([["t7", "find_setting", { query: "focus mode", topic_id: "nope" }]]) }));
  assert.equal(JSON.parse(res.body.results[0].result).topic.id, "0405C_focus_mode");
});

await test("tools: unknown tool returns an error entry, not a crash", async () => {
  const res = await call(tools, request({ body: toolCalls([["t5", "book_flight", {}]]) }));
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.results[0].toolCallId, "t5");
  assert.match(res.body.results[0].error, /Unknown tool/);
});

await test("tools: two calls in one request both answer", async () => {
  const res = await call(
    tools,
    request({ body: toolCalls([["a", "find_setting", { query: "white balance" }], ["b", "find_setting", { query: "format memory card" }]]) }),
  );
  assert.deepEqual(res.body.results.map((r) => r.toolCallId), ["a", "b"]);
});

// ---------- vapi-events ----------

const endOfCall = (overrides = {}) => ({
  message: {
    type: "end-of-call-report",
    endedReason: "customer-ended-call",
    call: { id: "call_end", type: "webCall", startedAt: "2026-11-10T20:00:00.000Z", endedAt: "2026-11-10T20:01:30.000Z" },
    artifact: {
      structuredOutputs: {
        "uuid-1": {
          name: "call_scorecard",
          result: {
            resolved: true,
            topic_id: "0405C_focus_mode",
            camera_model: "a7 V",
            mode: "photo",
            steps_given: 4,
            lost_at_step: null,
            unanswered_question: null,
            off_topic: false,
          },
        },
      },
    },
    ...overrides,
  },
});

await test("events: missing secret → 401", async () => {
  const res = await call(events, request({ secret: null, body: endOfCall() }));
  assert.equal(res.statusCode, 401);
});

await test("events: other message types are ignored", async () => {
  writes.length = 0;
  const res = await call(events, request({ body: { message: { type: "status-update", call: { id: "x" } } } }));
  assert.equal(res.statusCode, 200);
  assert.equal(writes.length, 0);
});

await test("events: end-of-call-report saves one scorecard row", async () => {
  writes.length = 0;
  const res = await call(events, request({ body: endOfCall() }));
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.saved, true);
  const write = writes.find((w) => w.table === "call_scorecards");
  assert.equal(write.op, "upsert");
  assert.deepEqual(write.options, { onConflict: "call_id" });
  assert.equal(write.row.call_id, "call_end");
  assert.equal(write.row.channel, "web");
  assert.equal(write.row.duration_s, 90);
  assert.equal(write.row.resolved, true);
  assert.equal(write.row.topic_id, "0405C_focus_mode");
  assert.equal(write.row.steps_given, 4);
  assert.equal(write.row.lost_at_step, null);
});

await test("events: phone calls are labelled phone; a missing scorecard still saves the call", async () => {
  writes.length = 0;
  const body = endOfCall({ artifact: {}, call: { id: "call_phone", type: "inboundPhoneCall" } });
  const res = await call(events, request({ body }));
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.scorecard, false);
  const row = writes.find((w) => w.table === "call_scorecards").row;
  assert.equal(row.channel, "phone");
  assert.equal(row.resolved, null);
});

await test("events: no call id → 400", async () => {
  const res = await call(events, request({ body: endOfCall({ call: {}, artifact: {} }) }));
  assert.equal(res.statusCode, 400);
});

// ---------- public metrics ----------

const { summarizeCalls, groundingOf, inventedItemsOf, handoffsOf } = await import("../lib/metrics.js");
const secretQuestion = "my-private-question-about-my-wedding-shoot";
const fakeCall = (overrides = {}) => ({
  id: "call_private_id",
  type: "webCall",
  startedAt: "2026-11-15T10:00:00.000Z",
  endedAt: "2026-11-15T10:01:00.000Z",
  cost: 0.05,
  costBreakdown: { llm: 0.01, stt: 0.01, tts: 0.01, vapi: 0.02, transport: 0 },
  artifact: {
    performanceMetrics: { turnLatencyAverage: 1200, modelLatencyAverage: 600, voiceLatencyAverage: 300, transcriberLatencyAverage: 200 },
    structuredOutputs: { a: { name: "call_scorecard", result: { resolved: true, off_topic: false, lost_at_step: 0, unanswered_question: secretQuestion } } },
    messages: [
      { role: "user", message: secretQuestion },
      { role: "tool_calls", toolCalls: [{ id: "x", function: { name: "find_setting", arguments: '{"query":"focus mode"}' } }] },
      { role: "tool_call_result", toolCallId: "x", result: '{"found":true,"topic":{"id":"0405C_focus_mode"}}' },
      { role: "bot", message: "Press the MENU button." },
    ],
  },
  ...overrides,
});

await test("metrics: public summary never contains call text or ids", () => {
  const out = JSON.stringify(summarizeCalls([fakeCall()]));
  assert.ok(!out.includes(secretQuestion), "question text leaked");
  assert.ok(!out.includes("call_private_id"), "call id leaked");
  assert.ok(!out.includes("focus mode"), "search query leaked");
});

await test("metrics: grounded when the search came before the first step", () => {
  assert.equal(groundingOf(fakeCall()), true);
  const ungrounded = fakeCall();
  ungrounded.artifact.messages = [{ role: "bot", message: "Go to the Focus tab." }, ...ungrounded.artifact.messages];
  assert.equal(groundingOf(ungrounded), false);
  const noSteps = fakeCall();
  noSteps.artifact.messages = [{ role: "bot", message: "Hi, which camera do you have?" }];
  assert.equal(groundingOf(noSteps), null);
});

await test("metrics: rates, cost and delay add up", () => {
  const unresolved = { resolved: false, off_topic: false, topic_id: "0405C_focus_mode", steps_given: 2 };
  const s = summarizeCalls([fakeCall(), fakeCall({ cost: 0.03, artifact: { structuredOutputs: { a: { name: "call_scorecard", result: unresolved } } } })]);
  assert.equal(s.calls, 2);
  assert.equal(s.outcome.resolutionRate, 0.5);
  assert.equal(s.cost.perCallUsd, 0.04);
  assert.equal(s.cost.perResolvedUsd, 0.08);
  assert.equal(s.speed.medianResponseMs, 1200);
  assert.equal(s.trust.groundedRate, 1);
  assert.equal(s.trust.searchHitRate, 1);
});

await test("metrics: a call that ends before any question isn't counted against completion", () => {
  const hangUp = fakeCall({ artifact: { messages: [], structuredOutputs: { a: { name: "call_scorecard", result: { resolved: false, off_topic: false, topic_id: "", steps_given: 0 } } } } });
  const s = summarizeCalls([fakeCall(), hangUp]);
  assert.equal(s.outcome.onTopicCalls, 1);
  assert.equal(s.outcome.endedBeforeQuestion, 1);
  assert.equal(s.outcome.resolutionRate, 1);
});

const walkCall = (botLines) => ({
  artifact: {
    messages: [
      { role: "user", message: "raw and jpeg" },
      { role: "tool_calls", toolCalls: [{ id: "s", function: { name: "find_setting", arguments: '{"query":"RAW and JPEG file format"}' } }] },
      {
        role: "tool_call_result",
        toolCallId: "s",
        result: JSON.stringify({ found: true, topic: { id: "201h_file_format", menu_paths: [["MENU", "Shooting", "Image Quality and Rec", "Image Quality Settings", "File Format", "your option"]], options: [{ name: "JPEG or HEIF" }] } }),
      },
      ...botLines.map((message) => ({ role: "bot", message })),
    ],
  },
});

await test("metrics: menu items the search returned aren't flagged, even as messy transcripts", () => {
  const call = walkCall(["Press MENU, then open the Shooting tab.", "Select image quality rec.", "Next, pick File Format.", "Now choose your option."]);
  const { checked, invented } = inventedItemsOf(call);
  assert.ok(checked >= 3);
  assert.deepEqual(invented, []);
});

await test("metrics: a menu item no search returned is counted as invented", () => {
  const { invented } = inventedItemsOf(walkCall(["Press MENU, then open the Turbo Settings tab."]));
  assert.deepEqual(invented, ["Turbo Settings"]);
  const s = summarizeCalls([walkCall(["Now go into Super Night Mode."])]);
  assert.equal(s.trust.inventedItems, 1);
  assert.ok(!JSON.stringify(s).includes("Super Night"), "the invented phrase itself stays private");
});

await test("metrics: per-reply p50/p90 and the listening/thinking/speaking breakdown", () => {
  const turnLatencies = [1000, 1200, 1400, 1600, 3000].map((turnLatency) => ({
    turnLatency, modelLatency: 500, voiceLatency: 200, transcriberLatency: 100, endpointingLatency: 200,
  }));
  // The greeting turn has no model time and is left out.
  turnLatencies.push({ turnLatency: 900, modelLatency: 0, voiceLatency: 0, transcriberLatency: 50, endpointingLatency: 100 });
  const s = summarizeCalls([fakeCall({ artifact: { ...fakeCall().artifact, performanceMetrics: { turnLatencies, numAssistantInterrupted: 2 } } })]);
  assert.equal(s.speed.turnsMeasured, 5);
  assert.equal(s.speed.p50Ms, 1400);
  assert.equal(s.speed.p90Ms, 2440);
  assert.deepEqual(s.speed.breakdownMs, { listening: 300, thinking: 500, speaking: 200 });
  assert.equal(s.human.interruptions, 2);
});

await test("metrics: hand-offs are counted by reason and judged against the scorecard", () => {
  const handed = fakeCall();
  handed.artifact.messages = [
    { role: "user", message: secretQuestion },
    { role: "tool_calls", toolCalls: [{ id: "h", function: { name: "hand_off", arguments: JSON.stringify({ reason: "hardware_or_fault", summary: secretQuestion }) } }] },
  ];
  handed.artifact.structuredOutputs = { a: { name: "call_scorecard", result: { resolved: false, off_topic: false, handed_off: true, should_have_handed_off: true, sounded_natural: 4 } } };
  const missed = fakeCall();
  missed.artifact.structuredOutputs = { a: { name: "call_scorecard", result: { resolved: false, off_topic: false, handed_off: false, should_have_handed_off: true, sounded_natural: 2 } } };
  assert.deepEqual(handoffsOf(handed), [{ reason: "hardware_or_fault" }]);
  const s = summarizeCalls([handed, missed, fakeCall()]);
  assert.equal(s.handoff.calls, 1);
  assert.deepEqual(s.handoff.byReason, { hardware_or_fault: 1 });
  assert.equal(s.handoff.appropriate, 1);
  assert.equal(s.handoff.missed, 1);
  assert.equal(s.human.naturalAverage, 3);
  assert.ok(!JSON.stringify(s).includes(secretQuestion), "hand-off summary text stays private");
});

await test("metrics: no calls gives empty, not broken, numbers", () => {
  const s = summarizeCalls([]);
  assert.equal(s.calls, 0);
  assert.equal(s.outcome.resolutionRate, null);
  assert.equal(s.cost.perCallUsd, null);
});

// ---------- saved calls (outlive Vapi's 14-day history) ----------

const { rowOf, publicCall, summarizeRows } = await import("../lib/metrics.js");
const { setStoreForTests, callKey } = await import("../lib/store.js");
const { currentRows } = await import("../lib/calls.js");
const callApi = (await import("../api/call.js")).default;

function fakeStore() {
  const files = new Map();
  let clock = 0;
  return {
    files,
    put: async (pathname, body) => files.set(pathname, { body, uploadedAt: ++clock }),
    read: async (pathname) => (files.has(pathname) ? JSON.parse(files.get(pathname).body) : null),
    list: async () => [...files].map(([pathname, f]) => ({ pathname, uploadedAt: f.uploadedAt })),
  };
}

await test("saved rows: a stored call and its public view hold no text and no call id", () => {
  const row = rowOf(fakeCall(), callKey("call_private_id"));
  const out = JSON.stringify([row, publicCall(row)]);
  assert.ok(!out.includes(secretQuestion), "question text leaked");
  assert.ok(!out.includes("call_private_id"), "call id leaked");
  assert.ok(!out.includes("focus mode"), "search query leaked");
  assert.ok(!out.includes("Press the MENU"), "guide text leaked");
  assert.match(row.key, /^[0-9a-f]{16}$/);
  // Summaries from saved rows match summaries from the raw calls.
  assert.deepEqual(summarizeRows([row]), summarizeCalls([fakeCall()]));
});

await test("saved rows: the end-of-call webhook saves the call to the store", async () => {
  const store = fakeStore();
  setStoreForTests(store);
  try {
    const res = await call(events, request({ body: endOfCall() }));
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.kept, true);
    const saved = await store.read(`calls/v1/${callKey("call_end")}.json`);
    assert.equal(saved.card.resolved, true);
    assert.equal(saved.seconds, 90);
  } finally {
    setStoreForTests(null);
  }
});

await test("saved rows: metrics keep calls Vapi has dropped, add new ones, and save them", async () => {
  const store = fakeStore();
  setStoreForTests(store);
  const old = rowOf(fakeCall({ id: "old_call", startedAt: "2026-11-20T10:00:00.000Z" }), callKey("old_call"));
  await store.put(`calls/v1/${old.key}.json`, JSON.stringify(old));
  const realFetch = globalThis.fetch;
  process.env.VAPI_PRIVATE_KEY = "test-key";
  process.env.VAPI_ASSISTANT_ID = "assistant-1";
  globalThis.fetch = async () => ({ ok: true, json: async () => [fakeCall({ id: "new_call", status: "ended", startedAt: "2026-12-09T10:00:00.000Z" })] });
  try {
    const rows = await currentRows();
    assert.deepEqual(rows.map((r) => r.key), [old.key, callKey("new_call")]);
    assert.ok(store.files.has(`calls/v1/${callKey("new_call")}.json`), "new call wasn't saved");
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.VAPI_PRIVATE_KEY;
    delete process.env.VAPI_ASSISTANT_ID;
    setStoreForTests(null);
  }
});

await test("your call: bad ids are refused, and other assistants' calls are not shown", async () => {
  const bad = await call(callApi, { method: "GET", headers: {}, query: { id: "../../etc" } });
  assert.equal(bad.statusCode, 400);
  const realFetch = globalThis.fetch;
  process.env.VAPI_PRIVATE_KEY = "test-key";
  process.env.VAPI_ASSISTANT_ID = "assistant-1";
  globalThis.fetch = async () => ({ ok: true, json: async () => fakeCall({ id: "01a25d0d-0000-7000-8000-000000000000", assistantId: "someone-else", status: "ended" }) });
  try {
    const other = await call(callApi, { method: "GET", headers: {}, query: { id: "01a25d0d-0000-7000-8000-000000000000" } });
    assert.equal(other.statusCode, 404);
    globalThis.fetch = async () => ({ ok: true, json: async () => fakeCall({ id: "01a25d0d-0000-7000-8000-000000000000", assistantId: "assistant-1", status: "ended" }) });
    const mine = await call(callApi, { method: "GET", headers: {}, query: { id: "01a25d0d-0000-7000-8000-000000000000" } });
    assert.equal(mine.statusCode, 200);
    assert.equal(mine.body.pending, false);
    assert.equal(mine.body.call.resolved, true);
    assert.ok(!JSON.stringify(mine.body).includes(secretQuestion));
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.VAPI_PRIVATE_KEY;
    delete process.env.VAPI_ASSISTANT_ID;
  }
});

// ---------- the page follows the guide's words ----------

const { createFollower } = await import("../public/follow.js");
const { readFileSync: readTopics } = await import("node:fs");
const topicMap = new Map(JSON.parse(readTopics(new URL("../public/data/topics.min.json", import.meta.url), "utf8")).map((t) => [t.id, t]));
const walk = (candidates, lines) => {
  const follower = createFollower();
  follower.setCandidates(candidates);
  return lines.map((line) => follower.hear(line, topicMap)?.step ?? null);
};

await test("follow: steps advance from the Nov 17 grid call, and the intro doesn't jump to the end", () => {
  const steps = walk(["0414B_grid_line"], [
    "Grid line display, turns the grid on or off so you can compose shots. Press menu. Then open the shooting tab.",
    "Open shooting display.",
    "Now go into grid line display.",
    "Gridline Display.",
    "Pick on to show the grid.",
  ]);
  assert.deepEqual(steps, [2, 3, 4, null, 5]);
});

await test("follow: spoken forms match Sony's labels, and recaps never move the screen back", () => {
  const steps = walk(["201h_file_format"], [
    "Press MENU, then open the Shooting tab.",
    "Now go into Image Quality and Rec.",
    "Next, Image Quality Settings.",
    "Press MENU again if you got lost.",
    "Then File Format.",
    "Choose RAW and JPEG, or JPEG alone.",
  ]);
  assert.deepEqual(steps, [2, 3, 4, null, 5, 6]);
});

await test("follow: switches to another match when the guide walks that one instead", () => {
  const follower = createFollower();
  follower.setCandidates(["0414B_grid_line", "211h_recognition_target"]);
  assert.equal(follower.hear("Press MENU, then open the Focus tab.", topicMap)?.topic_id, "211h_recognition_target");
  assert.equal(follower.hear("Go into Subject Recognition.", topicMap)?.step, 3);
});

// ---------- report ----------

for (const [ok, name, error] of results) {
  console.log(`${ok ? "✅" : "❌"} ${name}`);
  if (!ok) console.log(`   ${error?.message}`);
}
const failed = results.filter(([ok]) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
