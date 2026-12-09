// Finds the Help Guide topic that answers a spoken question.
// 1. MiniSearch (BM25-style) over titles, menu paths and option names, with the
//    question expanded by a hand-written jargon list (data/synonyms.json).
// 2. Rerank the top hits: a topic whose title or menu item contains one of the
//    expanded manual phrases wins; playback topics rank lower unless asked for.
// 3. "Found" needs a decent score AND real evidence: most of the question's own
//    words matched, or a manual phrase hit the title. Otherwise we say "not found".

import MiniSearch from "minisearch";
import topics from "../data/topics.json" with { type: "json" };
import synonyms from "../data/synonyms.json" with { type: "json" };

// Words that carry no meaning for finding a setting.
const STOP_WORDS = new Set(
  `a an the to of in on off for and or my me i i'm im it its is are be do does did how what where which can could
  would should want need turn set change make get use using find camera this that with from at by please help
  setting settings menu option options way like just you your there here when why not so every all up out`.split(/\s+/),
);

// Sections that rarely answer a "how do I" question. They stay searchable but rank lower.
const LOW_PRIORITY_SECTIONS = new Set(["Notes on using your camera", "Appendix", "Checking the camera and the supplied items"]);
const PLAYBACK_WORDS = /\b(play|playback|view|viewing|review|delete|protect|rate|rating|slideshow|slide show|gallery)\b/i;

// Lowercase, keep the symbols menu names use, and space out "/" so "RAW & JPEG/RAW & HEIF" contains "raw & jpeg".
const norm = (text) =>
  ` ${String(text).toLowerCase().replace(/[^a-z0-9&+/.\- ]/g, " ").replace(/\//g, " / ").replace(/\s+/g, " ").trim()} `;

const byId = new Map(topics.map((topic) => [topic.id, topic]));

// Where a manual phrase counts as a direct hit: the title, the named menu items and option names.
const headline = new Map(
  topics.map((topic) => {
    const items = topic.menu_paths.flat().filter((item) => !/desired|select|^MENU$/i.test(item));
    return [topic.id, norm([topic.title, ...items, ...topic.options.map((option) => option.name)].join(" "))];
  }),
);
const isPlaybackTopic = (topic) => topic.menu_paths[0]?.[1] === "Playback" || /\bplayback\b/i.test(topic.title);

const documents = topics.map((topic) => ({
  id: topic.id,
  title: topic.title,
  menu: topic.menu_paths.map((path) => path.slice(1).join(" ")).join(" "),
  options: topic.options.map((option) => option.name).join(" "),
  abstract: topic.abstract,
  section: [...topic.section, ...topic.also_in.flat()].join(" "),
  body: [...topic.steps, ...topic.hints, ...topic.notes, ...topic.extra.map((section) => section.heading)].join(" "),
}));

// Light suffix stripping so "named/naming/name" and "photos/photo" meet. Applied the same
// way to the manual and to questions, so it only needs to be consistent, not linguistic.
const SUFFIXES = ["ing", "ed", "es", "er", "ly", "s", "e"];
function stem(word) {
  if (/\d/.test(word) || word.length <= 4) return word;
  let current = word;
  for (let pass = 0; pass < 2; pass++) {
    if (/(ss|us|is|ness)$/.test(current)) break;
    const suffix = SUFFIXES.find((end) => current.endsWith(end) && current.length - end.length >= 3);
    if (!suffix) break;
    current = current.slice(0, -suffix.length);
  }
  return current;
}

function processTerm(term) {
  const lower = term.toLowerCase().replace(/'s$/, "");
  if (lower.length < 2 && !/\d/.test(lower)) return null;
  return STOP_WORDS.has(lower) ? null : stem(lower);
}

const index = new MiniSearch({
  fields: ["title", "menu", "options", "abstract", "section", "body"],
  storeFields: ["title"],
  processTerm,
  searchOptions: {
    boost: { title: 4, menu: 3, options: 2, abstract: 2, section: 0.6, body: 0.5 },
    fuzzy: (term) => (term.length > 5 ? 0.2 : false),
    prefix: (term) => term.length > 3,
    combineWith: "OR",
  },
});
index.addAll(documents);

// Longest jargon phrases first, so "raw and jpeg" wins over "raw" and "jpeg".
const SYNONYM_KEYS = Object.keys(synonyms)
  .filter((key) => !key.startsWith("_"))
  .sort((a, b) => b.length - a.length);

const queryTerms = (text) =>
  (text.match(/[\p{L}\p{N}][\p{L}\p{N}'&+/.-]*/gu) || []).map(processTerm).filter(Boolean);

// Returns the manual phrases, each with the words of the user's phrase it stands for.
function expandQuery(query) {
  let rest = norm(query);
  const phrases = [];
  for (const key of SYNONYM_KEYS) {
    const needle = ` ${key} `;
    if (!rest.includes(needle)) continue;
    // Multi-word jargon ("rule of thirds") is strong evidence; a lone word ("flash") is a weak hint.
    const weight = key.includes(" ") ? 1 : 0.4;
    for (const phrase of synonyms[key].split("|")) phrases.push({ phrase, covers: queryTerms(key), weight });
    rest = rest.replace(needle, " ");
  }
  return { phrases };
}

// Score below which we say "not in the manual" instead of guessing. Tuned on evals/gold.json.
export const MIN_SCORE = 12;

export function findSetting(query, { limit = 5, debug = false } = {}) {
  const started = performance.now();
  const question = String(query ?? "").slice(0, 300);
  const { phrases } = expandQuery(question);
  const ownTerms = [...new Set(queryTerms(question))];
  const text = [question, ...new Set(phrases.map((p) => p.phrase))].join(" ");
  const wantsPlayback = PLAYBACK_WORDS.test(question);

  const ranked = (text.trim() ? index.search(text) : []).slice(0, 12).map((hit) => {
    const topic = byId.get(hit.id);
    const titleText = headline.get(hit.id);
    const hits = phrases.filter((p) => titleText.includes(norm(p.phrase)));
    const phraseHits = new Set(hits.map((p) => p.phrase)).size;
    const phraseWeight = [...new Map(hits.map((p) => [p.phrase, p.weight])).values()].reduce((sum, w) => sum + w, 0);
    // A user phrase that maps onto this topic's own words counts as matched.
    const covered = new Set([...ownTerms.filter((term) => hit.queryTerms.includes(term)), ...hits.flatMap((p) => p.covers)]);
    const coverage = ownTerms.length ? ownTerms.filter((term) => covered.has(term)).length / ownTerms.length : 0;
    // Share of the question's words that appear in the topic's own title.
    const titleWords = norm(topic.title).trim().split(" ").map(stem);
    const inTitle = ownTerms.filter((term) => titleWords.some((word) => word.startsWith(term))).length;
    const titleCoverage = ownTerms.length ? inTitle / ownTerms.length : 0;
    let score = hit.score * (1 + 0.8 * Math.min(phraseWeight, 2)) * (0.5 + 0.5 * coverage) * (1 + 0.5 * titleCoverage);
    if (LOW_PRIORITY_SECTIONS.has(topic.section[0])) score *= 0.5;
    if (!wantsPlayback && isPlaybackTopic(topic)) score *= 0.5;
    return { id: hit.id, title: hit.title, score, phraseHits, coverage, titleCoverage, base: hit.score };
  });
  ranked.sort((a, b) => b.score - a.score);

  const top = ranked[0];
  const second = ranked[1];
  const found = Boolean(top && top.score >= MIN_SCORE && (top.phraseHits > 0 || top.coverage >= 0.5));
  // How clearly the top result beats the runner-up (0.5 = tie, 1 = no contest).
  const confidence = top ? Number((top.score / (top.score + (second?.score ?? 0))).toFixed(2)) : 0;
  return {
    found,
    confidence,
    score: top ? Number(top.score.toFixed(1)) : 0,
    topic: found ? byId.get(top.id) : null,
    // When found: the next best topics. When not: the closest candidates to offer instead.
    alternates: ranked.slice(found ? 1 : 0, limit).map((hit) => ({ id: hit.id, title: hit.title, score: Number(hit.score.toFixed(1)) })),
    expansions: [...new Set(phrases.map((p) => p.phrase))],
    latency_ms: Number((performance.now() - started).toFixed(1)),
    ...(debug ? { ranked: ranked.slice(0, 5) } : {}),
  };
}

export function getTopic(id) {
  return byId.get(id) ?? null;
}

export const topicCount = topics.length;
