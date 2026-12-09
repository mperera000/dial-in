// Turns Vapi call records into the PRD's scorecard. Used by the public /api/metrics
// endpoint and by scripts/metrics.mjs.
// Privacy: summarizeCalls returns counts, rates, costs and timings only. It never
// returns transcripts, questions, recordings, phone numbers or call ids. rowOf is the
// text-free per-call row that gets stored; publicCall is what a visitor may see of one.

const parse = (value) => {
  if (typeof value !== "string") return value ?? {};
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
};

export function scorecardOf(call) {
  const outputs = call.artifact?.structuredOutputs ?? {};
  const entry = Object.values(outputs).find((o) => o?.name === "call_scorecard") ?? Object.values(outputs)[0];
  return entry?.result && typeof entry.result === "object" ? entry.result : null;
}

const messagesOf = (call) => call.artifact?.messages ?? call.messages ?? [];

// Every find_setting call, with what it returned.
export function searchesOf(call) {
  const messages = messagesOf(call);
  const results = new Map();
  for (const m of messages) {
    if (m.role === "tool_call_result" && m.toolCallId) results.set(m.toolCallId, parse(m.result));
  }
  const searches = [];
  for (const m of messages) {
    for (const tc of m.toolCalls ?? m.tool_calls ?? []) {
      if (tc.function?.name !== "find_setting") continue;
      const args = parse(tc.function.arguments);
      const out = results.get(tc.id) ?? {};
      searches.push({ query: args.query ?? "", opened: args.topic_id ?? "", found: Boolean(out.found), topic: out.topic?.id ?? "" });
    }
  }
  return searches;
}

// A spoken menu step: "Press the MENU button", "Go to the Focus tab", "Select AF/MF".
const STEP_LINE = /\b(menu button|the [\w/&.' -]+ tab\b|^select\b|\. select\b)/i;

// Grounded = the guide searched the manual before giving its first menu step.
// Returns null when the call never gave a step (nothing to judge).
export function groundingOf(call) {
  const messages = messagesOf(call);
  let firstSearch = -1;
  let firstStep = -1;
  messages.forEach((m, i) => {
    const calls = m.toolCalls ?? m.tool_calls ?? [];
    if (firstSearch < 0 && calls.some((tc) => tc.function?.name === "find_setting")) firstSearch = i;
    const role = m.role === "bot" || m.role === "assistant";
    const text = m.message ?? (typeof m.content === "string" ? m.content : "");
    if (firstStep < 0 && role && STEP_LINE.test(text)) firstStep = i;
  });
  if (firstStep < 0) return null;
  return firstSearch >= 0 && firstSearch < firstStep;
}

// Every hand_off the guide made, with its reason.
export function handoffsOf(call) {
  const handoffs = [];
  for (const m of messagesOf(call)) {
    for (const tc of m.toolCalls ?? m.tool_calls ?? []) {
      if (tc.function?.name !== "hand_off") continue;
      const args = parse(tc.function.arguments);
      handoffs.push({ reason: typeof args.reason === "string" ? args.reason : "unknown" });
    }
  }
  return handoffs;
}

// ---------- invented menu items ----------
// Words that don't identify a menu item on their own.
const FILLER = new Set(["the", "a", "an", "and", "to", "in", "of", "on", "or", "for", "then", "now", "next", "tab", "button", "item", "option", "setting", "menu"]);
const tokens = (text) =>
  String(text ?? "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((word) => word && !FILLER.has(word));
// Words too common in menu names to prove a match on their own ("Turbo Settings" isn't "Image Quality Settings").
const GENERIC = new Set(["settings", "set", "mode", "display", "disp", "function", "select", "auto", "shooting", "still", "image", "movie"]);
// Things a guide may name that aren't in a menu path: physical controls and generic choices.
const ALWAYS_OK = /^(it|that|this|one|them|which|whichever|your|an? option|the option|ok|okay|yes|done|menu|shutter|centre|center|control wheel|fn|function|the shutter|half)/i;
const STEP_PHRASE =
  /\b(?:open|go (?:in)?to|go into|head (?:in)?to|select|pick|choose|tap|press|scroll (?:down )?to)\s+(?:the\s+)?([a-z0-9][a-z0-9 &/+.-]{0,40}?)(?=\s+(?:tab|button)\b|[,.!?;:]|\s+(?:then|and then|next|from|so|which|to|on)\b|$)/gi;

// Menu items and option names the search actually returned in this call.
function knownItemsOf(call) {
  const known = [];
  for (const m of messagesOf(call)) {
    if (m.role !== "tool_call_result") continue;
    const out = parse(m.result);
    const groups = [
      ...(out.topic?.menu_paths ?? []),
      (out.topic?.options ?? []).map((o) => (typeof o === "string" ? o : o?.name)),
      ...(out.other_matches ?? []).map((match) => [...(match.menu_path ?? []), ...(match.options ?? [])]),
    ];
    for (const item of groups.flat()) {
      const words = tokens(item);
      if (words.length) known.push(new Set(words));
    }
  }
  return known;
}

// Menu items the guide named that no search result contained. A spoken transcript is
// messy, so a phrase counts as known when at least half its words appear in one item.
export function inventedItemsOf(call) {
  const known = knownItemsOf(call);
  if (!known.length) return { checked: 0, invented: [] };
  let checked = 0;
  const invented = [];
  let searched = false;
  for (const m of messagesOf(call)) {
    if ((m.toolCalls ?? m.tool_calls ?? []).some((tc) => tc.function?.name === "find_setting")) searched = true;
    const bot = m.role === "bot" || m.role === "assistant";
    if (!searched || !bot) continue;
    const text = m.message ?? (typeof m.content === "string" ? m.content : "");
    for (const match of text.matchAll(STEP_PHRASE)) {
      const phrase = match[1].trim();
      if (ALWAYS_OK.test(phrase)) continue;
      const words = tokens(phrase);
      if (!words.length) continue;
      checked++;
      const ok = known.some((item) => {
        const hits = words.filter((word) => item.has(word));
        if (words.every((word) => GENERIC.has(word))) return hits.length === words.length;
        return hits.length / words.length >= 0.5 && hits.some((word) => !GENERIC.has(word));
      });
      if (!ok) invented.push(phrase);
    }
  }
  return { checked, invented };
}

const percentile = (xs, p) => {
  const s = xs.filter((x) => typeof x === "number" && Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const rank = (p / 100) * (s.length - 1);
  const lo = Math.floor(rank);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (rank - lo);
};

const words = (text) => String(text ?? "").trim().split(/\s+/).filter(Boolean).length;

const median = (xs) => {
  const s = xs.filter((x) => typeof x === "number" && Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const mean = (xs) => {
  const s = xs.filter((x) => typeof x === "number" && Number.isFinite(x));
  return s.length ? s.reduce((a, b) => a + b, 0) / s.length : null;
};
const rate = (n, d) => (d ? n / d : null);
const round = (x, places = 2) => (x == null ? null : Number(x.toFixed(places)));
const seconds = (a, b) => (a && b ? (Date.parse(b) - Date.parse(a)) / 1000 : null);

// One call as a small, text-free row: numbers, flags and the Help Guide page id only.
// This is what gets saved (lib/store.js), so calls outlive Vapi's 14-day history.
// No transcript, question, summary, recording, phone number or call id: `key` is a one-way hash.
export function rowOf(call, key = null) {
  const card = scorecardOf(call);
  const perf = call.artifact?.performanceMetrics ?? {};
  const searches = searchesOf(call);
  const asked = searches.length > 0 || Boolean(card?.topic_id) || Number(card?.steps_given) > 0 || Boolean(card?.unanswered_question);
  const num = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null);
  const pos = (x) => (num(x) > 0 ? x : null);
  const breakdown = call.costBreakdown ?? {};
  const invented = inventedItemsOf(call);
  return {
    v: 1,
    key,
    at: call.startedAt ?? call.createdAt ?? null,
    channel: call.type === "webCall" ? "web" : "phone",
    seconds: seconds(call.startedAt, call.endedAt),
    asked,
    card: card
      ? {
          resolved: typeof card.resolved === "boolean" ? card.resolved : null,
          off_topic: typeof card.off_topic === "boolean" ? card.off_topic : null,
          handed_off: typeof card.handed_off === "boolean" ? card.handed_off : null,
          should_have_handed_off: typeof card.should_have_handed_off === "boolean" ? card.should_have_handed_off : null,
          sounded_natural: Number.isInteger(card.sounded_natural) ? card.sounded_natural : null,
          topic_id: typeof card.topic_id === "string" ? card.topic_id.slice(0, 80) : "",
          steps_given: Number.isInteger(card.steps_given) ? card.steps_given : null,
          lost_at_step: Number.isInteger(card.lost_at_step) ? card.lost_at_step : null,
          unanswered: Boolean(card.unanswered_question),
        }
      : null,
    cost: num(call.cost),
    breakdown: Object.fromEntries(["llm", "stt", "tts", "vapi", "transport"].map((k) => [k, num(breakdown[k])])),
    turnMs: pos(perf.turnLatencyAverage),
    modelMs: pos(perf.modelLatencyAverage),
    voiceMs: pos(perf.voiceLatencyAverage),
    transcriberMs: pos(perf.transcriberLatencyAverage),
    searches: searches.map((x) => ({ found: x.found, opened: Boolean(x.opened), topic: x.topic })),
    grounded: groundingOf(call),
    handoffs: handoffsOf(call).map((h) => h.reason),
    invented: { checked: invented.checked, count: invented.invented.length },
    turns: (perf.turnLatencies ?? [])
      .filter((t) => t?.turnLatency > 0 && t?.modelLatency > 0)
      .map((t) => ({
        turnLatency: t.turnLatency,
        modelLatency: t.modelLatency,
        voiceLatency: num(t.voiceLatency),
        transcriberLatency: num(t.transcriberLatency),
        endpointingLatency: num(t.endpointingLatency),
      })),
    // Times the caller cut in and the guide stopped talking.
    interruptions: Number(perf.numAssistantInterrupted ?? perf.numUserInterrupted) || 0,
    // Words per guide turn, skipping the scripted greeting.
    turnWords: messagesOf(call)
      .filter((m) => m.role === "bot" || (m.role === "assistant" && typeof m.content === "string"))
      .slice(1)
      .map((m) => words(m.message ?? m.content)),
  };
}

// What a visitor may see about one call: for the "Your call" card and the recent-calls strip.
export function publicCall(row) {
  const card = row.card ?? {};
  const replies = row.turns.map((t) => t.turnLatency);
  return {
    key: row.key,
    at: row.at,
    channel: row.channel,
    seconds: row.seconds,
    scored: Boolean(row.card),
    resolved: card.resolved ?? null,
    onTopic: onTopicOf(row),
    handedOff: row.handoffs.length > 0 || card.handed_off === true,
    handoffReason: row.handoffs[0] ?? null,
    natural: card.sounded_natural ?? null,
    topicId: card.topic_id || row.searches.find((x) => x.topic)?.topic || null,
    steps: card.steps_given ?? null,
    searches: row.searches.filter((x) => !x.opened).length,
    invented: row.invented.count,
    interruptions: row.interruptions,
    replies,
    p50Ms: round(percentile(replies, 50), 0),
    cost: row.cost,
  };
}

const onTopicOf = (r) => Boolean(r.card && typeof r.card.resolved === "boolean" && r.card.off_topic !== true && r.asked);

export function summarizeCalls(calls) {
  return summarizeRows((Array.isArray(calls) ? calls : []).map((call) => rowOf(call)));
}

export function summarizeRows(input) {
  const rows = (Array.isArray(input) ? input : []).map((r) => ({
    ...r,
    onTopic: onTopicOf(r),
    endedBeforeQuestion: !r.asked && r.card?.off_topic !== true,
    resolved: r.card?.resolved === true,
    lost: Number(r.card?.lost_at_step) > 0,
    unanswered: Boolean(r.card?.unanswered),
  }));

  const onTopic = rows.filter((r) => r.onTopic);
  const resolved = onTopic.filter((r) => r.resolved);
  const searches = rows.flatMap((r) => r.searches.filter((s) => !s.opened));
  const judged = rows.filter((r) => r.grounded !== null);
  const costs = rows.map((r) => r.cost).filter((c) => c != null);
  const totalCost = costs.reduce((a, b) => a + b, 0);
  const times = rows.map((r) => r.at).filter(Boolean).sort();
  const turns = rows.flatMap((r) => r.turns);
  const cards = rows.map((r) => r.card).filter(Boolean);
  const judgedHandoff = cards.filter((c) => typeof c.should_have_handed_off === "boolean" && typeof c.handed_off === "boolean");
  const handoffCalls = rows.filter((r) => r.handoffs.length || r.card?.handed_off === true);
  const reasons = {};
  for (const r of rows) for (const reason of r.handoffs) reasons[reason] = (reasons[reason] ?? 0) + 1;
  const natural = cards.map((c) => c.sounded_natural).filter((n) => Number.isInteger(n) && n >= 1 && n <= 5);

  return {
    calls: rows.length,
    channels: { web: rows.filter((r) => r.channel === "web").length, phone: rows.filter((r) => r.channel === "phone").length },
    firstCallAt: times[0] ?? null,
    lastCallAt: times.at(-1) ?? null,
    outcome: {
      onTopicCalls: onTopic.length,
      endedBeforeQuestion: rows.filter((r) => r.endedBeforeQuestion).length,
      resolved: resolved.length,
      resolutionRate: round(rate(resolved.length, onTopic.length)),
      medianResolvedSeconds: round(median(resolved.map((r) => r.seconds)), 0),
      lostRate: round(rate(rows.filter((r) => r.lost).length, rows.length)),
      unansweredQuestions: rows.filter((r) => r.unanswered).length,
    },
    trust: {
      callsWithSteps: judged.length,
      grounded: judged.filter((r) => r.grounded).length,
      groundedRate: round(rate(judged.filter((r) => r.grounded).length, judged.length)),
      searches: searches.length,
      searchHitRate: round(rate(searches.filter((s) => s.found).length, searches.length)),
      alternatesOpened: rows.flatMap((r) => r.searches).filter((s) => s.opened).length,
      itemsChecked: rows.reduce((sum, r) => sum + r.invented.checked, 0),
      inventedItems: rows.reduce((sum, r) => sum + r.invented.count, 0),
    },
    human: {
      guideTurns: rows.reduce((sum, r) => sum + r.turnWords.length, 0),
      medianWordsPerTurn: round(median(rows.flatMap((r) => r.turnWords)), 0),
      interruptions: rows.reduce((sum, r) => sum + r.interruptions, 0),
      naturalRated: natural.length,
      naturalAverage: round(mean(natural), 1),
    },
    handoff: {
      calls: handoffCalls.length,
      rate: round(rate(handoffCalls.length, rows.length)),
      byReason: reasons,
      judged: judgedHandoff.length,
      appropriate: judgedHandoff.filter((c) => c.handed_off && c.should_have_handed_off).length,
      missed: judgedHandoff.filter((c) => !c.handed_off && c.should_have_handed_off).length,
      unneeded: judgedHandoff.filter((c) => c.handed_off && !c.should_have_handed_off).length,
    },
    speed: {
      callsMeasured: rows.filter((r) => r.turnMs != null).length,
      medianResponseMs: round(median(rows.map((r) => r.turnMs)), 0),
      modelMs: round(mean(rows.map((r) => r.modelMs)), 0),
      voiceMs: round(mean(rows.map((r) => r.voiceMs)), 0),
      transcriberMs: round(mean(rows.map((r) => r.transcriberMs)), 0),
      // Per reply, across every call: what the caller actually waits.
      turnsMeasured: turns.length,
      p50Ms: round(percentile(turns.map((t) => t.turnLatency), 50), 0),
      p90Ms: round(percentile(turns.map((t) => t.turnLatency), 90), 0),
      breakdownMs: {
        listening: round(mean(turns.map((t) => (t.endpointingLatency ?? 0) + (t.transcriberLatency ?? 0))), 0),
        thinking: round(mean(turns.map((t) => t.modelLatency)), 0),
        speaking: round(mean(turns.map((t) => t.voiceLatency)), 0),
      },
    },
    cost: {
      callsCosted: costs.length,
      totalUsd: round(totalCost, 4),
      perCallUsd: round(mean(costs), 4),
      perResolvedUsd: resolved.length ? round(totalCost / resolved.length, 4) : null,
      averageBreakdownUsd: Object.fromEntries(
        ["llm", "stt", "tts", "vapi", "transport"].map((k) => [k, round(mean(rows.map((r) => r.breakdown[k])), 4)]),
      ),
    },
  };
}
