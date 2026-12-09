# Dial In: PRD

**A voice guide that talks Sony α7 V owners through camera settings, one step at a time.**

| | |
|---|---|
| **Status** | Draft v0.1 |
| **Date** | Nov 10, 2026 |
| **Owner** | [Your name], PM |
| **Working name** | Dial In (final name still open) |
| **Note** | Unofficial project, not affiliated with Sony |

---

## Summary

Sony's α7 V Help Guide has about 350 topic pages. When a photographer needs to change a setting during a shoot, their hands are on the camera and their eyes are on the screen, so reading a manual or searching a forum doesn't work. **Dial In is a phone line, plus a call button in the browser, that answers only from the official Help Guide and talks the user through the menus one step at a time.**

v1 is voice-only and built on Vapi. It succeeds if **at least 70% of users manage to change the setting they asked about, and do it faster than when they look it up themselves.**

---

## 1. Problem

Mirrorless cameras now have hundreds of settings across deep menus. Owners often know *what* they want ("turn on animal eye autofocus" or "shoot in S-Log3") but not *where* it is. The information is in the Help Guide, but the guide is reference material, not step-by-step help, and it's hard to use with both hands on a camera. The cost is missed shots and lost time during shoots, and new owners who never move past auto mode.

### Evidence (so far)

- **Size of the manual.** The α7 V Help Guide has about 350 topic pages across 15 sections. "Using the shooting functions" is the largest by far. [Sony Help Guide]
- **Sony's menus are a known pain point.** PetaPixel argued the menu design on the related α7R V could make you miss a photo. Reviewers have described Sony menus as complex for years. [PetaPixel, Buyary]
- **A counterpoint.** Engadget calls the α7 V's menus well organized and easy to customize. *That means the problem may be how deep the menus are and the user's situation during a shoot, not bad design. Phase 0 needs to test this.* [Engadget]
- **Proof of demand.** There's a whole industry of setup help for this camera line: "everything you need to know" setup articles, 34-step setup guides, beginner menu guides, and third-party books. [Fstoppers, The-Digital-Picture, Out of Auto Mode]
- **Recurring topics** in setup guides: autofocus modes and subject detection, separate photo and video settings, file format (RAW, JPEG, HEIF), ISO, and assigning custom buttons C1 to C4. [Out of Auto Mode, Fstoppers]

> ⚠️ These are articles, not interviews. Phase 0 adds direct evidence by collecting real "how do I…" questions from r/SonyAlpha and the DPReview forums and counting how often each topic comes up.

### Alternatives users have today

| Alternative | Strength | Gap |
|---|---|---|
| Sony Help Guide (web or PDF) | Official, complete, searchable | You have to read and navigate it while holding the camera. It's written as reference, not guided steps |
| YouTube and blog setup guides | Good for first-time setup | Long, and not built for one quick question during a shoot |
| Out of Auto Mode (web menu guides) | Beginner-friendly menu paths | Text only. Need to check whether it covers the α7 V |
| General voice assistants (ChatGPT, Gemini) | Hands-free, conversational | Not tied to this camera's manual. **Hypothesis:** they give menu paths that sound right but are wrong. We'll benchmark this in Phase 1 |
| Guidebooks (David Busch, Rocky Nook) | Well chosen content | Not hands-free and not searchable by voice |
| Sony's Xperia AI Camera Assistant | AI inside a Sony product | Phone only. It suggests looks for a photo and doesn't explain camera menus |

### Why voice

The user's hands are on the camera and their eyes are on the rear screen or viewfinder. Voice is the only channel that leaves both free.

---

## 2. Goals

**User goals**
1. **Get it done:** at least 70% of user-test tasks end with the setting actually changed and confirmed by the user.
2. **Faster than looking it up:** median time to change a setting is at least 30% shorter than the same user finding it on their own.
3. **Trustworthy:** no more than 2% of answers include a menu path that doesn't exist. Every instruction comes from a Help Guide page.

**The four promises (v2 framing, Nov 17).** The site exists to show a support voice agent that:
- **Sounds human:** rated 4/5 or higher for naturalness by the scorecard judge, with a median of 25 words or fewer per reply.
- **Gets it right:** the full agent opens the right Help Guide page on 85% or more of unseen questions, with 0 invented menu items.
- **Answers fast:** median reply 1.2 s or less, and 2 s or less for the slowest 1 in 10.
- **Knows when to hand off:** it hands off on 95% or more of calls that need a person, and on 0 that don't.

**Project goals (portfolio)**

4. **Learn from every miss:** 100% of questions it can't answer are logged and grouped into a list of gaps that drives v2.
5. **Show the full loop:** ship v1, test with 5 to 8 real α7 V owners, then ship v2 with before-and-after numbers by **Dec 11, 2026**.

---

## 3. Non-goals (v1)

| Non-goal | Why it's out |
|---|---|
| **Other camera models or brands** | Accuracy depends on one manual and one firmware version. Similar Sony models (α7 IV, α7C II, α6700) are a P2 item |
| **Seeing the camera screen** | v1 bets on voice alone through Vapi. If users often get lost because it can't see where they are, that's the evidence for adding vision in v2 |
| **Creative coaching** ("what settings should I use for a sunset?") | That's a different problem with no single right answer. v1 answers *how to change X*, not *what X should be* |
| **Repairs, warranty, gear recommendations** | Not in the manual and not something we can take responsibility for. Those go to Sony support |
| **Accounts, sign-in, payments, other languages** | Not needed to test the core idea |

---

## 4. Users and stories

### Personas

- **The working shooter, during a shoot.** Knows photography well. Has a few seconds between moments at a wedding, event or wildlife shoot. Needs one setting, now.
- **The new owner.** Just upgraded from a phone or an entry-level camera. Overwhelmed by the menus and setting up the camera at home.
- **The hybrid shooter.** Switches between photo and video. Confused that settings differ by mode (log profiles, frame rates, separate photo and video settings).
- **The portfolio visitor.** A hiring manager who wants to judge the product in 60 seconds, without owning the camera.

### Stories (in priority order)

**Working shooter**
- As a working shooter, I want to say what I need ("turn on animal eye AF") and hear only the next step, so I can do it without taking my eyes off the camera.
- As a working shooter, I want to say "done," "repeat," "go back" or "start over," so I can control the pace with my hands full.
- As a working shooter, I want to know why a setting is greyed out and what to change first, so I don't give up on something that's only temporarily locked.

**New owner**
- As a new owner, I want it to tell me which mode I need to be in (photo or video) before I start, so I'm not looking in the wrong menu.
- As a new owner, I want it to say plainly when something isn't in the manual, so I don't follow made-up steps.

**Hybrid shooter**
- As a hybrid shooter, I want separate guidance for photo and video settings, so a change in one mode doesn't surprise me in the other.

**Portfolio visitor**
- As a hiring manager, I want to try it in my browser and see the steps on screen, so I understand the product without a camera.

**Edge cases**
- The caller owns a different model (an α7 IV, for example). It says v1 covers the α7 V, then either continues with a clear caveat or ends politely.
- The caller asks something off-topic, like which lens to buy. It declines briefly and steers back.
- The caller is somewhere noisy or uses jargon. It confirms what it heard before giving steps.
- The caller interrupts mid-step. It stops talking and responds to what they said.

---

## 5. Solution overview

### How a call works

1. The caller dials the number or presses **Talk** on the website.
2. The agent greets them, says it's unofficial and that the call is recorded, and confirms the camera is an α7 V.
3. The caller says what they want.
4. The agent searches the Help Guide, confirms which setting they mean, and checks the mode (photo or video).
5. It gives **one step**, waits for "done," gives the next, and repeats.
6. It checks that the setting changed and asks if they need anything else.
7. After the call, a scorecard is saved: resolved?, topic, steps given, where they got lost, any unanswered question, and response delay.

### Stack (summary)

| Layer | Choice |
|---|---|
| Voice platform | Vapi assistant: phone number plus web SDK (v3.0.1 or later) |
| Speech-to-text | Deepgram Nova-3 with camera terms as keyterms |
| Model | Claude Haiku 4.5 through Vapi's Anthropic provider, tested against Sonnet 5 |
| Knowledge | α7 V Help Guide → one markdown section per topic, tagged with menu path and mode → grouped into files under 300KB → Vapi Query tool |
| Web | Static page on Vercel. Live step card that follows the guide's spoken menu names (`public/follow.js`) |
| Analytics | Vapi structured outputs on each call record → `scripts/metrics.mjs` (no database in v1) |
| Testing | Vapi Evals (single decisions) and Simulations (whole calls with an AI caller) |

---

## 6. Requirements

### P0: must have to ship v1

**P0-1 · Answers only from the manual**
- [ ] The agent searches the Help Guide before stating any menu path (checked by an Eval).
- [ ] If nothing relevant comes back, it says it can't find that in the manual and offers the closest topic.
- [ ] It never makes up a menu path (target: no more than 2% wrong paths on the test set).
- [ ] Questions it can't answer are logged to the scorecard.

**P0-2 · One step at a time**
- Given a matched topic, when the agent gives directions, then each turn contains exactly **one** step and ends by waiting for the user.
- [ ] Supports "done/next," "repeat," "go back" and "start over."
- [ ] Never reads a whole menu path in one breath unless the user asks for it.

**P0-3 · Model and mode check**
- [ ] It confirms the camera is an α7 V at the start of the call.
- [ ] For a different model, it says v1 covers the α7 V and then either continues with a caveat or ends politely.
- [ ] It confirms photo or video mode before giving steps for settings that differ by mode.

**P0-4 · Two ways to call in**
- [ ] US phone number works from any phone.
- [ ] The browser **Talk** button works in Chrome and Safari on desktop and mobile.
- [ ] A call connects and the greeting starts within 3 seconds.

**P0-5 · Understands and says camera terms**
- [ ] Speech-to-text gets at least 95% of a 50-item camera term list right in test calls.
- [ ] The voice says "α7 V" as "alpha seven five." Abbreviations like AF-C and ISO sound natural.

**P0-6 · Scorecard after every call**
- [ ] Each call saves `resolved`, `topic`, `camera_model`, `mode`, `steps_given`, `lost_at_step`, `unanswered_question` and response delay on the Vapi call record, readable by `scripts/metrics.mjs` within 1 minute of ending.

**P0-7 · Trust and safety**
- [ ] The greeting says the service is unofficial, not Sony, and that calls are recorded. California requires all parties to consent to recording.
- [ ] The website says "Not affiliated with Sony," uses no Sony logos and links to the official Help Guide.
- [ ] Off-topic requests are declined in one sentence and steered back.

### P1: fast follow-ups

- **P1-1 · Explains greyed-out settings.** Uses the Help Guide's notes on unavailable settings to explain *why* a setting is locked and what to change first. *(Likely the biggest real-world win. First thing to build after v1.)*
- **P1-2 · Live step card on the web.** Browser callers see the current step and full path on screen as the agent speaks.
- **P1-3 · "Text me the steps."** At the end of a phone call, send the steps by SMS.
- **P1-4 · Firmware awareness.** Ask which firmware version only when the topic depends on it, and tell older-firmware users to update.
- **P1-5 · Demo mode for visitors.** A guided sample call so someone without a camera can see it working.

### P2: later (designed for now)

- **P2-1 · Vision.** See the camera screen to confirm each step. *To prepare:* keep steps structured (one step per item) so they can be checked visually later.
- **P2-2 · Our own search server.** Return exact, structured menu steps instead of free text. *To prepare:* tag every topic with its menu path now. **Trigger:** move this up if the right page is found less than 90% of the time on the test set.
- **P2-3 · More Sony models** that share the menu layout (α7 IV, α7C II, α6700, ZV-E10 II).
- **P2-4 · Shooting presets** grounded in the manual ("set me up for concert photography").
- **P2-5 · More languages.**

---

## 7. Success metrics

### Leading (measured in Phases 3 to 6)

| Metric | Definition | Success | Stretch | How it's measured |
|---|---|---|---|---|
| **Task completion** | Setting changed and confirmed / tasks attempted | ≥ 70% | ≥ 85% | Watching sessions plus the scorecard's `resolved` |
| **Time to change a setting** | Median seconds from asking to confirmed | ≥ 30% faster than doing it alone | ≥ 50% faster | Each tester does one task alone and one with Dial In, order swapped between testers |
| **Right page found** | Correct Help Guide topic found / 30-question test set | ≥ 90% | ≥ 97% | Test set, scored in Phase 1 |
| **Wrong-path rate** | Answers containing a menu path that doesn't exist | ≤ 2% | 0% | Test set plus transcript review |
| **Response delay** | Median time from the user stopping speaking to the agent starting, per reply | ≤ 1.2 s (p90 ≤ 2 s) | ≤ 1.0 s | Vapi `turnLatencies`, on /metrics |
| **Naturalness** | Scorecard judge's 1–5 rating; median words per reply | ≥ 4; ≤ 25 words | ≥ 4.5 | Scorecard `sounded_natural`, call transcripts |
| **Invented menu items** | Menu names spoken that no search in the call returned | 0 | 0 | `inventedItemsOf` in `lib/metrics.js` |
| **Hand-off recall and precision** | Hand-offs on calls that needed a person; hand-offs that were needed | ≥ 95%; ≥ 95% | 100% | `evals/agent.json` (20 hand-off cases, 52 others) plus scorecard |
| **Simulation pass rate** | Simulated calls passing every check | ≥ 90% before user tests | 100% | Vapi Simulations |
| **Where people get lost** | Share of calls with a `lost_at_step` value | Baseline from v1 | Halved in v2 | Scorecard |

### Lagging (measured 2 weeks after testing)

| Metric | Success |
|---|---|
| Unprompted return use: testers who call again on their own | ≥ 3 of 8 |
| "Would you use this during a real shoot?" | ≥ 6 of 8 say yes |
| Gap closure: v1's unanswered questions that v2 answers | ≥ 50% |

---

## 8. Risks and mitigations

| Risk | Mitigation |
|---|---|
| **The problem is smaller than we think** (Engadget rates the α7 V menus well) | Phase 0 forum count. **Pivot criterion:** if fewer than 20 distinct "how do I" questions turn up in a week of posts, broaden to α7-series owners or new-owner setup |
| **One wrong path destroys trust** | Answer only from the manual, enforce with Evals, keep the wrong-path budget at 2% |
| **Voice alone can't see where the user is lost** | Measure `lost_at_step`. A high rate is evidence for vision in v2 (P2-1) |
| **Jargon misheard on phone audio** | Keyterms, a 50-term test list, confirm before giving steps |
| **Firmware updates change the manual** | Rebuild the knowledge files on each Help Guide update. Note the version in the scorecard |
| **Copyright and trademark** | Keep the scraped manual as private reference, link to Sony's guide, no Sony branding, "not affiliated" notice |
| **Recruiting α7 V owners over Thanksgiving week** (Nov 26) | Start recruiting in Phase 0. Allow remote sessions |

---

## 9. Open questions

| Question | Owner | Blocking? |
|---|---|---|
| Do I have an α7 V to test and demo with (own, borrow or rent)? If only an α7 IV, does v1 switch models? | PM | **Yes** (before Phase 2) |
| Is Vapi's built-in Query tool accurate enough over ~350 topics, or do we need our own search server from day one? Limit this to 1 day using the test set | Engineering | **Yes** (Phase 1 gate) |
| Haiku 4.5 or Sonnet 5: which meets the response-delay target without losing accuracy? | Engineering / data | No (compare in simulations) |
| Do Sony's site terms allow scraping the Help Guide for a private, non-commercial demo? | Legal | No, but resolve before the demo goes public |
| Final product name with no Sony trademarks | Design / brand | No |
| Where to recruit 5 to 8 α7 V owners (r/SonyAlpha, camera clubs, rental shops, friends)? | Research | No, but start in Phase 0 |
| Ask about photo or video mode at the start, or only when it matters? | Design | No (test both in simulations) |

---

## 10. Timeline

No external deadline. Self-imposed target: **case study done by Dec 11, 2026.**

| Phase | Dates | Done when |
|---|---|---|
| **0. Define** | Nov 10–12 | PRD reviewed, forum questions collected and counted, recruiting started |
| **1. Knowledge** | Nov 12–14 | Help Guide scraped and tagged, 30-question test set written. **Gate:** right page found ≥ 90%, or switch to P2-2 |
| **2. Agent v1** | Nov 15–18 | Prompt, Query tool, phone number and voice tuned. First recorded call |
| **3. Test** | Nov 18–20 | Evals and simulations. **Gate:** ≥ 90% pass |
| **4. Web demo** | Nov 20–24 | Landing page, Talk button, "not affiliated" notice, scorecard on every call record |
| **5. Real users** | Nov 24 – Dec 1 | 5 to 8 sessions, each tester doing one task alone and one with Dial In. Metrics and quotes captured |
| **6. Iterate (v2)** | Dec 1–8 | Top 2 to 3 problems fixed, likely P1-1 and P1-2. Before-and-after numbers |
| **7. Case study** | Dec 8–11 | Write-up and a 2-minute demo video |

**Dependencies:** access to an α7 V, a Vapi account and credits, Claude through Vapi, recruiting testers, and Sony's Help Guide staying online.

---

## 11. Decision log

| Date | Decision | Why | Tradeoff accepted |
|---|---|---|---|
| Nov 10 | Domain: camera settings (over router, appliance or 3D printer) | Huge manuals, hands-busy moment, easy to demo live | Smaller audience than Wi-Fi help |
| Nov 10 | Brand: Sony α7 V (over Canon R50) | Top seller in Japan this spring, menus known to be deep, recent Sony models share a menu layout | Enthusiast audience rather than beginners |
| Nov 10 | Stack: Vapi phone line plus web (over Gemini Live, ElevenLabs or LiveKit) | Works by phone during a shoot with no app. Fast to ship. Prior Vapi experience | No vision in v1. Phone-quality audio |
| Nov 10 | v1 retrieval: Vapi Query tool | Nothing to host, fastest way to learn | Less control. Our own search server is the planned upgrade |
| Nov 10 | **Changed:** our own `find_setting` search instead of the Query tool | The demo page has to show its work: the search, the matched Help Guide page and the menu path as separate steps. Query tool results stay inside Vapi | We own the search and must measure its accuracy ourselves |
| Nov 10 | The web page is the demo; the phone number is optional | No α7 V on hand, and hiring managers won't dial a number. A "Watch a sample" replay works without a mic and costs nothing | Phone access becomes a fast follow |
| Nov 10 | Keep keyword search for now; hold off on semantic search | The tuning set reached 95% first-choice accuracy, but unseen questions only reached 43% first and 90% in the top 5 (see the search evaluation below). In a live call Claude rewrites the query in the manual's terms and picks from the top 5, so measure that before building embeddings | If live accuracy is low, v2 adds embeddings |

| Nov 12 | Redesign: an illustrated camera whose screen shows the current step and caption | The dark dashboard felt cold. A warm, playful camera makes the demo memorable while staying usable (labelled buttons, cards and transcript stay) | More visual work. On phones the screen shows less (one-line caption) |
| Nov 17 | Reframe the site around four promises: human, accurate, fast, hands off | The first full call worked and was accurate but slow (median 1.8 s, p90 3.6 s) and scripted, with no way to reach a person. Those are the four things a support voice agent is judged on | Live numbers start again from zero on v2; v1's call is kept as the "before" |
| Nov 17 | Smart endpointing (LiveKit) and a 0.4 s wait | Two v1 turns waited 1.5 s just to be sure the caller had finished, and one sentence got split in two | Slightly more risk of replying to a mid-sentence pause; the caller can cut in (`numWords: 0`) |
| Nov 17 | One search returns the top 5 topics with ready menu paths, in speakable words | The right page is in the top 5 90% of the time on unseen questions. Claude can switch topics without a second round trip, and "RAW & JPEG/RAW & HEIF" is spoken as "RAW and JPEG or RAW and HEIF" instead of garbled | A longer tool result (about 1.6k characters, still smaller than v1's) |
| Nov 17 | Hand-off as a card on the page with a summary for support, not a live transfer | The web demo has no phone line to transfer to. The card proves the agent knows when and how to hand off, and it costs nothing | No real person picks up; a phone warm transfer is a planned follow-up |
| Nov 17 | Two easy steps per turn, no "ready?" check, goodbye ends the call | v1 used six identical "Select X" turns, waited 14 s for "yes" before step 1, and kept the line open 45 s after goodbye | Beginners may need one step at a time; the prompt slows down after any "not done" |
| Nov 17 | Voice: Deepgram Aura-2 by default, compared blind against Cartesia Sonic and ElevenLabs Flash | Aura 1 sounded robotic. Aura-2 runs on the Deepgram key already in use | Final pick waits for the blind comparison (`evals/voice-ab.md`) |
| Nov 17 | First v2 test calls (3): model time halved (0.92 s to 0.46 s) but p50 stayed 1.9 s, p90 3.4 s | Listening is now the bottleneck: LiveKit's default wait curve holds up to 3 s when unsure, and both first replies waited 2.9 s. Aura-2 starts speaking in about 0.45 s against Aura 1's 0.26 s | Wait curve capped at about 1.3 s (`20 + 300*sqrt(x) + 1000*x^3`) and `waitSeconds` 0.3; slightly more risk of cutting in on a long pause |
| Nov 17 | Drop the `show_step` tool; the page follows the guide's words instead | Every step cost a second model reply, which repeated itself on the call ("open the Shooting tab. Now go to the Shooting tab.") and re-sent the whole context (41.6k prompt tokens on an 85 s call) | The screen depends on the guide saying menu names as given, which the prompt now requires; tested on the real call's lines |
| Nov 17 | Hand off straight away when asked, and never promise a live transfer | On the test call it asked "what are you looking to do?" before handing off, then said support would "be with you shortly", which isn't true on the web demo | Less context in the summary when someone asks for a person immediately |
| Nov 18 | Second round of test calls (3): p50 1.6 s, p90 2.4 s (from 1.9 s and 3.4 s); listening median 0.25 s (from about 1.1 s) | The capped wait curve and dropping `show_step` worked: no repeated steps, immediate and honest hand-off, interruptions handled ("Wait, I know what it is." got "Go ahead.") | Once the guide jumped in after a caller's "The…" pause; it stopped when they kept talking |
| Nov 18 | Drop the `endCall` tool; saying "goodbye" hangs up (`endCallPhrases`) | The tool made the model reply again after it, so every call ended "Goodbye. Great. Goodbye." | The word "goodbye" must only be said at the end |
| Nov 18 | Hand-off wording chosen by channel with a Liquid `{% if channel == "web" %}` block | On a web call the guide used the phone wording, so it never pointed to the summary card on screen | Relies on Vapi's Liquid rendering of custom variables |
| Dec 9 | Save every call as a text-free row in a private Vercel Blob store; show "Your call, measured" after each call and an "Every call" chart on /metrics | Vapi's plan keeps only 14 days of call history, so the metrics page had dropped to zero calls and showed dashes; numbers were also cached for 10 minutes, so a visitor's own call never appeared | Rows hold numbers, flags and the Help Guide page id only; the call id is stored as a one-way hash. Edge cache cut to 15 s |
| Nov 12 | No database in v1 | Vapi already stores every call, tool call and scorecard. A script computes the metrics. Free Supabase projects pause when idle, which would break a portfolio site | No SQL views. Metrics depend on Vapi's call history. Supabase support stays in the code, switched off |

### Search evaluation (Nov 10)

The figures are the right Help Guide page ranked first / in the top 3 / in the top 5, from raw questions with no LLM rewriting.

| Step | Tuning set (38) | Held-out 1 (22) | Held-out 2 (21, clean) |
|---|---|---|---|
| Baseline: keyword search + jargon list | 68% / 89% | | |
| Exact manual phrases + reranking | 100% / 100% | **32% / 59%**: overfitting caught | |
| General fixes (stemming, 5 candidates, weaker single-word jargon) | 95% / 97% / 97% | 36% / 55% / 64% | **43% / 86% / 90%** |

**Nov 17:** a new 42-question set in callers' own words (`evals/agent.json`, half beginner wording). Search alone finds the right page first 52% of the time (73% for expert wording, 30% for beginner wording). The same set runs through the live agent with `scripts/eval-agent.mjs` once Vapi chat is unlocked.

What this means: search usually finds the right page among 5 candidates, but often doesn't rank it first. Unseen everyday phrasings ("the screen is too dim" for Monitor Brightness, "lock a photo" for Protect) are the weak spot. **Next measurement:** first-choice accuracy when Claude writes the query in a live call (Vapi simulations, logged in `tool_events`). That decides whether v2 needs embeddings. Two labels were corrected after review, and both are noted in `evals/gold.json`.

---

## Sources

- [Sony α7 V Help Guide](https://helpguide.sony.net/ilc/2540/v1/en/index.html)
- [PetaPixel: Sony's Alpha 7R V menu design](https://petapixel.com/2023/01/12/sonys-alpha-7r-v-menu-design-is-so-bad-you-might-miss-a-photo)
- [Engadget: Sony A7 V review](https://www.engadget.com/cameras/sony-a7-v-review-awesome-speed-and-photo-quality-130000592.html)
- [Buyary: Sony Alpha 7 V reviews summary](https://buyary.com/reviews/mirrorless-cameras/sony-alpha-7-v)
- [Fstoppers: Everything you need to know to set up your Sony a7 IV](https://fstoppers.com/gear/everything-need-know-set-your-sony-a7-iv-593801)
- [The-Digital-Picture: 34 steps to the ultimate Sony α7 IV setup](https://www.the-digital-picture.com/News/News-Post.aspx?News=36627)
- [Out of Auto Mode: Sony a7 IV menu guide](https://out-of-auto-mode.app/en/cameras/sony-a7-iv/menu-guide)
- [Sony Xperia AI Camera Assistant](https://helpguide.sony.net/mobile/xperia-1m8/v1/en/contents/ai_camera_assistant_photo_mode.html)
- [Digital Camera World: Japan best sellers](https://www.digitalcameraworld.com/cameras/mirrorless-cameras/the-sony-a7-v-is-no-1-again-but-japans-best-selling-mirrorless-cameras-right-now-hint-at-another-trend)
- [Vapi: Query tool](https://docs.vapi.ai/knowledge-base/using-query-tool) · [Custom knowledge base](https://docs.vapi.ai/knowledge-base/custom-knowledge-base) · [Testing](https://docs.vapi.ai/test/test-suites) · [Structured outputs](https://docs.vapi.ai/assistants/structured-outputs-quickstart) · [Anthropic models](https://docs.vapi.ai/providers/model/anthropic)
