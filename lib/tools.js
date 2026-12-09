// The server tool the assistant calls: find_setting(query).
// Returns a compact JSON string: the best Help Guide topic plus up to four other
// matches (the top 5 holds the right page 90% of the time on unseen questions),
// each with its menu path already in speakable words, so the model can switch
// topics without a second search.

import { findSetting, getTopic } from "./search.js";
import { sayMenuItem, sayOption } from "./speech.js";
import { insertRow } from "./supabase.js";

const truncate = (text, max) => (text && text.length > max ? `${text.slice(0, max - 1)}…` : text);

const spokenPath = (path) => path.map(sayMenuItem);

// The best match: everything needed to walk the caller through it.
function forModel(topic) {
  const paths = topic.menu_paths.slice(0, 2).map(spokenPath);
  return {
    id: topic.id,
    title: topic.title,
    modes: topic.modes,
    menu_paths: paths,
    // Written steps only matter when there's no menu path (button presses, dials).
    ...(paths.length ? {} : { steps: topic.steps.slice(0, 4).map((step) => truncate(step, 200)) }),
    options: topic.options.slice(0, 8).map((option) => ({ name: sayOption(option.name), desc: truncate(option.desc, 110) })),
    restrictions: topic.restrictions.slice(0, 4).map((note) => truncate(note, 180)),
  };
}

// Other matches: enough to choose between them and walk one without searching again.
function candidate(topic, detailed) {
  return {
    id: topic.id,
    title: topic.title,
    ...(detailed ? { modes: topic.modes } : {}),
    menu_path: topic.menu_paths[0] ? spokenPath(topic.menu_paths[0]) : [],
    ...(detailed ? { options: topic.options.slice(0, 6).map((option) => sayOption(option.name)) } : {}),
  };
}

const others = (alternates, count) =>
  alternates
    .slice(0, count)
    .map(({ id }) => getTopic(id))
    .filter(Boolean)
    // The closest two get options too; the rest just enough to pick and walk.
    .map((topic, i) => candidate(topic, i < 2));

function parseArgs(args) {
  if (typeof args === "string") {
    try {
      return JSON.parse(args);
    } catch {
      return {};
    }
  }
  return args && typeof args === "object" ? args : {};
}

export function runFindSetting(query, topicId) {
  // Opening a specific topic the model picked from an earlier result.
  const picked = topicId ? getTopic(topicId) : null;
  if (picked) {
    const result = { found: true, confidence: 1, score: 0, topic: picked, alternates: [], latency_ms: 0 };
    return {
      result,
      payload: { found: true, confidence: 1, topic: forModel(picked), other_matches: [] },
    };
  }
  const result = findSetting(query);
  const payload = result.found
    ? {
        found: true,
        confidence: result.confidence,
        topic: forModel(result.topic),
        other_matches: others(result.alternates, 4),
        guidance:
          "Use topic unless an other_match fits the caller's words clearly better; then use that one (its menu_path is ready, no new search needed).",
      }
    : {
        found: false,
        other_matches: others(result.alternates, 5),
        guidance:
          "Not clearly in the Help Guide. Use an other_match only if its title plainly matches what they asked. Otherwise try one rephrased search; if that fails too, hand off with reason not_in_manual. Never invent a menu path.",
      };
  return { result, payload };
}

export async function runToolCall({ id, name, args, callId }, { waitUntil } = {}) {
  if (name !== "find_setting") {
    return { toolCallId: id, error: `Unknown tool: ${name}` };
  }
  const { query = "", topic_id: topicId } = parseArgs(args);
  const { result, payload } = runFindSetting(query, topicId);

  const logged = insertRow("tool_events", {
    call_id: callId ?? null,
    query: truncate(topicId ? `[open ${topicId}] ${query}` : String(query), 500),
    found: result.found,
    top_topic_id: result.topic?.id ?? result.alternates[0]?.id ?? null,
    score: result.score,
    confidence: result.confidence,
    alternates: result.alternates,
    latency_ms: result.latency_ms,
  });
  // Log after the response when the platform allows it, so the caller isn't kept waiting.
  if (waitUntil) waitUntil(logged);
  else await logged;

  return { name, toolCallId: id, result: JSON.stringify(payload) };
}
