// Turns Sony's α7 V Help Guide into structured topics for the voice guide.
//
//   node scripts/scrape-help-guide.mjs            use cached pages, download missing ones
//   node scripts/scrape-help-guide.mjs --refresh  download every page again (after a firmware update)
//
// Raw pages are cached in data/raw/ (gitignored: Sony's content, never published).
// Outputs:
//   data/topics.json              full text, read only by our server functions
//   public/data/topics.min.json   titles, links and menu paths only, for the web page

import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as cheerio from "cheerio";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "https://helpguide.sony.net/ilc/2540/v1/en/";
const RAW = join(ROOT, "data/raw");
const USER_AGENT = "Mozilla/5.0 (compatible; personal-research-script)";
const DELAY_MS = 1000; // one request per second
const refresh = process.argv.includes("--refresh");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const exists = (path) => access(path).then(() => true, () => false);

async function cachedFetch(relativePath) {
  const file = join(RAW, relativePath);
  if (!refresh && (await exists(file))) return { html: await readFile(file, "utf8"), fetched: false };
  const res = await fetch(BASE + relativePath, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) throw new Error(`${res.status} for ${relativePath}`);
  const html = await res.text();
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, html);
  return { html, fetched: true };
}

// ---------- text helpers ----------

const clean = (text) =>
  String(text ?? "")
    .replace(/ /g, " ")
    .replace(/α/g, "Alpha ")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,:;)\]])/g, "$1")
    .replace(/([(\[])\s+/g, "$1")
    .trim();

// Text of an element with icon images removed.
function textOf($, el) {
  const copy = $(el).clone();
  copy.find("img, script, style").remove();
  copy.find("br").replaceWith(" ");
  return clean(copy.text());
}

// "MENU → (Focus) → [AF/MF] → [Focus Mode] → desired setting." → ["MENU","Focus","AF/MF","Focus Mode","desired setting"]
function splitMenuPath(text) {
  const parts = text.split("→").map((part) => clean(part));
  if (parts.length < 2) return null;
  const items = parts.map((part, index) => {
    let item = part;
    if (index === 0) {
      const menuAt = item.search(/\bMENU\b/);
      if (menuAt >= 0) item = "MENU";
    }
    if (index === parts.length - 1) {
      // Keep the setting itself, drop any sentence that follows it
      // (but not abbreviations like "Rec. Media Settings").
      const bracketed = item.match(/^\[[^\]]+\]/);
      item = bracketed ? bracketed[0] : item.split(/\.\s+(?=[A-Z][a-z]+(?:\s+\S+){2,})/)[0];
    }
    item = item.replace(/[.。]+$/, "").trim();
    if (item === "MENU") return item;
    // Icon-only labels leave stray "/" and brackets behind; keep just the words.
    item = item
      .replace(/^(Select|Press)\s+(?!(a|an|the)\b)/, "")
      .replace(/(^|\s)\/(\s|$)/g, " ")
      .replace(/[\[\]]/g, "")
      .replace(/[()]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    // "Custom Key/Dial Set. or Custom Key/Dial Set." (one icon per mode) → one label
    const pair = item.match(/^(.+?) or \1$/);
    if (pair) item = pair[1];
    return item;
  });
  // Text like "My Dial 1→2→3" or quoted sentences also use arrows; those aren't menu paths.
  if (items.some((item) => /^\d+$/.test(item) || /[“”"]/.test(item))) return null;
  const filtered = items.filter((item) => item && item.length <= 60);
  return filtered.length >= 2 ? filtered : null;
}

// Notes that explain why a setting might be greyed out or limited.
const RESTRICTION = /\b(not available|cannot|can't|unavailable|disabled|only available|is fixed|fixed to|grayed out|greyed out|not possible|is not supported|will not be|does not work|only when|is invalid)\b/i;

function parseModes(alt) {
  const modes = [];
  const text = String(alt || "").toLowerCase();
  if (text.includes("still")) modes.push("photo");
  if (/\bmovie\b/.test(text)) modes.push("video");
  if (text.includes("slow") || text.includes("quick")) modes.push("s&q");
  return modes;
}

// ---------- table of contents ----------

function readToc(html) {
  const $ = cheerio.load(html);
  const topics = new Map();
  const walk = (list, trail) => {
    list.children("li").each((_, li) => {
      const $li = $(li);
      const button = $li.children("button");
      const link = $li.children("a");
      if (button.length) {
        walk($li.children("ul"), [...trail, textOf($, button)]);
      } else if (link.length) {
        const href = (link.attr("href") || "").replace(/\\/g, "/").split("#")[0];
        const match = href.match(/^contents\/(.+)\.html$/);
        if (!match) return;
        const id = match[1];
        if (topics.has(id)) topics.get(id).also_in.push(trail);
        else topics.set(id, { id, href, toc_title: textOf($, link), section: trail, also_in: [] });
      }
    });
  };
  walk($("nav#menu > ul.level1"), []);
  return [...topics.values()];
}

// ---------- topic page ----------

function readTopic(entry, html) {
  const $ = cheerio.load(html);
  const content = $("#id_content");
  const title = textOf($, $("#id_title")) || entry.toc_title;

  const modes = parseModes($(".abstract img").attr("alt"));
  const abstract = clean(content.find(".abstract p").map((_, p) => textOf($, p)).get().join(" "));

  const steps = content
    .find("ol.step-list > li.step")
    .map((_, li) => textOf($, $(li).children(".step-desc").length ? $(li).children(".step-desc") : li))
    .get()
    .filter(Boolean);

  // Menu paths can appear in steps and in extra sections ("To change X ...").
  const menuPaths = [];
  const seen = new Set();
  content.find(".step-desc, p, li, dd").each((_, el) => {
    if ($(el).find(".step-desc, p, li").length) return; // innermost blocks only
    const text = textOf($, el);
    if (!text.includes("→")) return;
    const path = splitMenuPath(text);
    if (!path) return;
    const key = path.join(" > ");
    if (seen.has(key)) return;
    seen.add(key);
    menuPaths.push(path);
  });

  const options = [];
  content.find("dl dt").each((_, dt) => {
    const name = textOf($, dt).replace(/:$/, "").trim();
    const desc = textOf($, $(dt).next("dd"));
    if (name) options.push({ name, desc });
  });

  // Strip the block's own "Note"/"Hint" label and drop repeats.
  const unique = (texts) => [
    ...new Set(texts.map((text) => text.replace(/^(Note|Hint)\s+/, "").trim()).filter(Boolean)),
  ];
  const listItems = (selector) =>
    unique(
      content
        .find(selector)
        .map((_, block) => {
          const items = $(block).find("li");
          if (items.length) return items.map((__, li) => textOf($, li)).get();
          const copy = $(block).clone();
          copy.find("h4, h3, h5, .title").remove();
          return [textOf($, copy)];
        })
        .get()
        .flat(),
    );

  const hints = listItems(".hint");
  const notes = listItems(".note");

  const extra = content
    .find(".postreq, .section")
    .map((_, block) => {
      const heading = textOf($, $(block).find("h4, h3").first());
      const copy = $(block).clone();
      copy.find("h4, h3").first().remove();
      return { heading, text: textOf($, copy) };
    })
    .get()
    .filter((section) => section.text);

  const restrictions = unique(
    [...notes, ...hints, ...extra.map((section) => section.text)]
      .flatMap((text) => text.split(/(?<=\.)\s+/))
      .filter((sentence) => RESTRICTION.test(sentence)),
  ).slice(0, 8);

  const related = $("aside.related-topic a")
    .map((_, a) => ({
      id: ($(a).attr("href") || "").replace(/\.html.*$/, ""),
      title: textOf($, a),
    }))
    .get()
    .filter((item) => item.id);

  return {
    id: entry.id,
    url: BASE + entry.href,
    title,
    section: entry.section,
    also_in: entry.also_in,
    modes,
    abstract,
    menu_paths: menuPaths,
    steps,
    options,
    hints,
    notes,
    extra,
    restrictions,
    related,
  };
}

// ---------- main ----------

const { html: indexHtml } = await cachedFetch("index.html");
const entries = readToc(indexHtml);
console.log(`Table of contents: ${entries.length} topics`);

const topics = [];
let downloaded = 0;
for (const [index, entry] of entries.entries()) {
  try {
    const { html, fetched } = await cachedFetch(entry.href);
    if (fetched) {
      downloaded++;
      await sleep(DELAY_MS);
    }
    topics.push(readTopic(entry, html));
  } catch (error) {
    console.warn(`  skipped ${entry.id}: ${error.message}`);
  }
  if ((index + 1) % 50 === 0) console.log(`  ${index + 1}/${entries.length}`);
}

await mkdir(join(ROOT, "public/data"), { recursive: true });
await writeFile(join(ROOT, "data/topics.json"), JSON.stringify(topics, null, 1));

const minimal = topics.map((topic) => ({
  id: topic.id,
  title: topic.title,
  url: topic.url,
  section: topic.section,
  modes: topic.modes,
  menu_paths: topic.menu_paths,
  options: topic.options.map((option) => option.name),
}));
await writeFile(join(ROOT, "public/data/topics.min.json"), JSON.stringify(minimal));

const withPaths = topics.filter((topic) => topic.menu_paths.length).length;
const withRestrictions = topics.filter((topic) => topic.restrictions.length).length;
console.log(
  `Done: ${topics.length} topics (${downloaded} downloaded), ${withPaths} with menu paths, ${withRestrictions} with restrictions.`,
);
