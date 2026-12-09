// Follows the guide's own words to work out which menu step it just gave, so the page
// can highlight it without the model spending a tool call (and a second reply) per step.
// Used by the page during calls and by scripts/eval-agent.mjs; tested in test/run.mjs.

import { sayMenuItem, sayOption } from "./speech.js";

// "Grid Line Display" and "Gridline display." both become "gridlinedisplay".
const squash = (text) => String(text ?? "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "");
// Whole-word form, for short option names like "On".
const spaced = (text) => ` ${String(text ?? "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim()} `;
const isChoice = (label) => /^(desired|select a menu item|an item to set)\b/i.test(String(label));

// Every way the guide might say a label: Sony's text, the spoken form, and each half of "A/B".
function forms(label) {
  const out = new Set([squash(label), squash(sayMenuItem(label))]);
  for (const part of String(label).split("/")) {
    if (squash(part).length >= 5) {
      out.add(squash(part));
      out.add(squash(sayMenuItem(part)));
    }
  }
  return [...out].filter((form) => form.length >= 3);
}

// The furthest path item a sentence reaches, per path, and how many non-MENU items it names.
// Steps are reached in order from where the caller is: each named item may be the next one,
// or skip one item when it's the only item named (the guide left out a tab). That stops an
// intro like "Grid Line Display turns the grid on" jumping to the end of the path.
function match(topic, said, from = -1) {
  let best = null;
  (topic.menu_paths ?? []).forEach((path, pathIndex) => {
    const named = path.map((label, i) => !isChoice(label) && forms(label).some((form) => said.includes(form)) && i > from);
    const alone = named.filter(Boolean).length === 1;
    let hits = 0;
    let furthest = from;
    named.forEach((isNamed, i) => {
      if (!isNamed || i > furthest + (alone ? 2 : 1)) return;
      if (squash(path[i]) !== "menu") hits += 1;
      furthest = i;
    });
    if (furthest > from && (!best || hits > best.hits)) best = { pathIndex, hits, furthest };
  });
  return best;
}

const mentionsOption = (topic, words) =>
  (topic.options ?? []).some((name) => {
    const plain = spaced(name).trim();
    return plain && (words.includes(spaced(name)) || words.includes(spaced(sayOption(name))));
  });

export function createFollower() {
  let candidates = [];
  let topicId = null;
  let pathIndex = 0;
  let index = -1;

  return {
    // A new search: the topics the guide may walk, best first.
    setCandidates(ids) {
      candidates = [...new Set(ids.filter(Boolean))];
      topicId = null;
      pathIndex = 0;
      index = -1;
    },
    get state() {
      return { topic_id: topicId, path_index: pathIndex, step: index + 1, candidates: [...candidates] };
    },
    // One thing the guide said. Returns the step to show, or null if nothing moved.
    hear(text, topics) {
      const said = squash(text);
      const words = spaced(text);
      if (!said || !candidates.length) return null;

      let topic = topicId ? topics.get(topicId) : null;
      let found = topic ? match(topic, said, index) : null;

      // Switch topic only when another candidate is named and the current one isn't.
      if (!found || found.hits === 0) {
        for (const id of candidates) {
          if (id === topicId) continue;
          const other = topics.get(id);
          const result = other ? match(other, said) : null;
          if (result && (result.hits > 0 || (!topicId && result.furthest === 0)) && (!found || result.hits > found.hits)) {
            topic = other;
            topicId = id;
            found = result;
            index = -1;
            if (result.hits > 0) break;
          }
        }
      }
      if (!topic) return null;

      if (found && found.pathIndex !== pathIndex && found.hits > 0) {
        pathIndex = found.pathIndex;
        index = -1;
      }
      const path = topic.menu_paths?.[pathIndex] ?? [];
      let next = found ? found.furthest : -1;
      // The last item is "your option": reached once they're on the item before and an option is named.
      const lastIsChoice = isChoice(path.at(-1) ?? "");
      if (lastIsChoice && Math.max(index, next) >= path.length - 2 && mentionsOption(topic, words)) next = path.length - 1;

      if (next <= index) return null; // Only ever forward; recaps don't move the screen back.
      index = next;
      return { topic_id: topicId, path_index: pathIndex, step: index + 1 };
    },
  };
}
