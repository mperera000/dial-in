# Dial In

An unofficial voice guide that talks Sony α7 V owners through camera settings, one step at a time, answering only from Sony's Help Guide. A product-management portfolio project: see [PRD.md](PRD.md).

**Stack:** static page + Vercel functions · Vapi (Claude Haiku 4.5, Deepgram) · MiniSearch over the scraped Help Guide. No database: Vapi keeps every call, search and scorecard, and `scripts/metrics.mjs` reads them. Supabase is optional (see below).

## How it works

1. The caller asks a question by voice or text.
2. The assistant calls `find_setting` (`api/vapi-tools.js`). That searches 416 Help Guide topics (`lib/search.js`) and returns the top 5, each with its menu path in speakable words (`public/speech.js`, shared with the page).
3. The assistant gives one or two steps per turn. The page follows its words (`public/follow.js`) and highlights the step it just named, so no tool call or extra model reply is spent per step.
4. When it can't help (asked for a person, not in the manual, stuck, damage, warranty, frustration) it says why and calls `hand_off`. The page shows a summary for support.
5. After the call, Vapi fills in the `call_scorecard` structured output and posts the end-of-call report to `api/vapi-events.js`, which saves a text-free row (numbers only, call id hashed) to a private Vercel Blob store (`lib/store.js`). Vapi keeps only 14 days of calls; the saved rows keep the metrics forever. The home page shows a "Your call, measured" card from `api/call.js` right after hanging up, and `/metrics` charts every call and refreshes every 30 s. `node scripts/metrics.mjs` turns those records into the PRD's numbers and a CSV in `reports/`.

## Public metrics page

`/metrics` ("Four promises, measured") is for recruiters and hiring managers. It has one section per promise:
- **Sounds human:** naturalness rating (scorecard judge), words per reply, interruptions handled.
- **Gets it right:** searched the manual first, invented menu items, setting changed, plus search alone vs the full agent on `evals/agent.json` and the search-tuning story.
- **Answers fast:** p50 and p90 reply time, where the time goes (listening, thinking, speaking), and v1 vs now.
- **Knows when to hand off:** hand-offs when needed, unneeded hand-offs, by reason, and the agent test's recall and precision.

Live numbers come from `/api/metrics`. It reads Vapi, counts only calls since `METRICS_SINCE` (the v2 launch, Nov 17), and returns totals only, with a 10-minute cache. Test numbers come from `public/data/eval-report.json`; rebuild it with `node scripts/build-eval-report.mjs` after changing search, tests or running the agent eval.

`/?demo=handoff` and `/?demo=setting` start the replays directly.

## Commands

| | |
|---|---|
| `npm test` | Webhook and tool tests (no network) |
| `npm run test:search` | Search accuracy on `evals/gold.json` |
| `node scripts/test-search.mjs evals/holdout2.json` | Accuracy on questions not used for tuning |
| `npm run scrape` | Rebuild `data/topics.json` from the Help Guide (cached in `data/raw/`; `-- --refresh` after a firmware update) |
| `node scripts/dev-server.mjs` | Local preview on http://localhost:3100 (`?preview` adds `window.dialInPreview`) |
| `node scripts/eval-agent.mjs` | The 72-case test (settings, hand-offs, off-topic) on the live assistant through Vapi chat. Needs a card on file in Vapi; about $1–2 a run |
| `node scripts/create-assistant.mjs <url> --voice=aura2\|cartesia\|elevenlabs` | Update the assistant, optionally with another voice (see `evals/voice-ab.md`) |

## Going live

1. Save the Vapi keys. Each one is checked, and none is printed.
   ```
   scripts/save-key.sh vapi-private
   scripts/save-key.sh vapi-public
   ```
2. Run `scripts/finish-setup.sh`. It links the Vercel project, sets the env vars, creates the scorecard and the assistant, deploys, and runs live checks.
3. After some calls, run `node scripts/metrics.mjs`.

**Optional database:** run `supabase/schema.sql` in Supabase, save `supabase-url` and `supabase-secret` with `save-key.sh`, and rerun `finish-setup.sh`. Every search is then logged to `tool_events`, and each scorecard is saved to `call_scorecards` by `api/vapi-events.js`.

## Content and copyright

`data/raw/` (Sony's pages) is gitignored. `data/topics.json` holds the full text, is used only by the server functions, and must stay out of any public repo. The page gets `public/data/topics.min.json`, which has titles, menu paths, option names and links back to Sony. Not affiliated with Sony.
