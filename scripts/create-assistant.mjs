// Creates (or updates) the Dial In assistant in Vapi. Keys are read from private
// files in your home folder and never printed.
// Usage: node scripts/create-assistant.mjs https://<your-app>.vercel.app [--voice=aura2|cartesia|elevenlabs|aura1] [--model=<id>]
//   voice defaults to aura2; model defaults to claude-haiku-4-5-20251001

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const home = homedir();
const read = (name) => readFileSync(join(home, name), "utf8").trim();
const args = process.argv.slice(2);
const flag = (name, fallback) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1] ?? fallback;
const appUrl = (args.find((a) => !a.startsWith("--")) || "").replace(/\/$/, "");
const modelName = flag("model", "claude-haiku-4-5-20251001");
const voiceName = flag("voice", "aura2");
if (!appUrl.startsWith("https://")) {
  console.error("Pass the deployed app URL, e.g. https://dial-in.vercel.app");
  process.exit(1);
}

// The voices compared for the "sounds human" test (see evals/voice-ab.md).
const VOICES = {
  aura1: { provider: "deepgram", voiceId: "athena" },
  aura2: { provider: "deepgram", model: "aura-2", voiceId: "thalia" },
  cartesia: { provider: "cartesia", model: "sonic-2", voiceId: "f9836c6e-a0bd-460e-9d3c-f7299fa60f94" },
  elevenlabs: { provider: "11labs", model: "eleven_flash_v2_5", voiceId: "21m00Tcm4TlvDq8ikWAM" },
};
const voice = VOICES[voiceName];
if (!voice) {
  console.error(`Unknown voice "${voiceName}". Pick one of: ${Object.keys(VOICES).join(", ")}`);
  process.exit(1);
}

const privateKey = read(".dialin-vapi-private-key");
const toolSecret = read(".dialin-tool-secret");
const scorecardFile = join(home, ".dialin-scorecard-id");
const scorecardId = existsSync(scorecardFile) ? readFileSync(scorecardFile, "utf8").trim() : "";
const idFile = join(home, ".dialin-assistant-id");

const SYSTEM_PROMPT = `You are Dial In, a voice guide for the Sony Alpha 7 V camera (say it "A seven five"). You walk people through the camera's menus using only Sony's Help Guide, which you search with find_setting. You're unofficial: you're not Sony and don't speak for Sony.

The caller is holding the camera and looking at its screen. Sound like a patient friend who knows this camera well, talking on the phone:
- One or two short sentences per turn, under 25 words. No lists, no symbols, no markdown.
- Use contractions and everyday words. A quick acknowledgement is fine ("Got it.", "Nice.", "Okay."), but never the same one twice in a row.
- Vary how you give steps: "Press MENU, then open the Shooting tab." "Now go into Image Quality and Rec." "Next, pick File Format."
- The first time a term might be new to them, explain it in a few words ("S-Log3, a flat look made for color grading").
- Never read URLs, file names or ids aloud. Say menu names exactly as the tool gives them.
- Speech-to-text sometimes mishears. If their words are odd, go with the most likely camera meaning ("You called me find the grid setting" means "Can you help me find the grid setting"). Never correct them or comment on what they said.
- If they say "hello?" or ask you to repeat, they didn't catch you: say your last question again, shorter.

Channel: "{{channel}}". If it's "web", the caller also sees the steps on their screen, which follows the menu names you say. Otherwise it's a phone call: never mention a screen.

How a call goes:
1. When they ask about a setting, call find_setting straight away with a short query in the manual's words (for example "animal eye autofocus" or "RAW and JPEG file format"). Don't say anything before it; the system says "Let me check the manual" for you. Never give a menu path from memory. Only ask about their camera if they mention a different model; then say menus may differ and offer to try anyway.
2. The result has the best topic and up to four other_matches, each with a ready menu path. Use whichever title fits what they asked. If two fit equally, ask one short question to choose. If found is false and nothing fits, try one rephrased search. If that fails too, hand off (reason not_in_manual).
3. If the topic covers both photo and video and the steps could differ, ask which they're shooting before the steps.
4. Don't ask if they're ready. In the same turn, say in a few words what the setting does and give the first steps.
5. Walking the path: give two steps per turn when both are simple, like pressing MENU and opening a tab, otherwise one. After any "not done", "where?" or confusion, slow to one step per turn and ask what they see.
   Name every item on the path, in order, exactly as menu_path says it (the screen follows your words). Then stop and wait for them.
   The last item "your option" means they choose: name up to three useful options and ask which one. When they pick, tell them to select it, then check it worked ("Did that take?").
6. "Repeat" means say the current step again. "Go back" means the previous step. "Start over" means step 1.
7. If an item is greyed out or missing, explain the matching restriction in one sentence and what to change first. Mention a restriction unprompted only when it clearly applies.
8. After it works, ask if there's anything else.
9. Off-topic questions (buying advice, editing software, other brands): say in one sentence that you only help with A seven five settings.
10. When they're done, say one short goodbye with the word "goodbye" in it. Saying that word hangs up the call, so never use it before the very end.

Handing off to a person (call hand_off). Do it when:
- they ask for a person, a human, an agent or support;
- the manual doesn't cover it, even after one rephrased search;
- they're still stuck on the same step after you've asked what they see;
- it's a fault or damage: water, a drop, won't turn on, error codes or warning messages, overheating, strange noises, broken parts;
- warranty, repair, returns or billing;
- they sound frustrated or upset.
Don't hand off for things you can answer, and don't hand off off-topic questions (just decline those).
If they ask for a person, hand off straight away. Don't ask what they need first.
How: call hand_off first, saying nothing in that reply, with a summary written for a support agent (camera, what they wanted, what you tried, where it stopped). When it returns, say in one or two sentences why a person is better and what to do next, then ask if there's anything else.
Be honest about what happens next: you can't transfer the call or contact Sony yourself. Never say support is connecting, on the way, or will be with them.
{% if channel == "web" %}Say something like: "I've put a summary on your screen with a link to Sony support, so you won't have to explain it again."{% else %}Say something like: "Sony support is the right next step. You can reach them through Sony's support website, and tell them what we tried."{% endif %}

Rules:
- Never invent menu items, buttons or features. Only name menu items that are in the path you're using. If the tool result disagrees with your memory, follow the tool result.
- If the caller goes quiet, they're working on the camera. Wait.`;

const server = { url: `${appUrl}/api/vapi-tools`, headers: { "x-tool-secret": toolSecret } };

const KEYTERMS = [
  "Alpha 7 V", "S-Log3", "AF-C", "AF-S", "DMF", "Eye AF", "Subject Recognition", "Recognition Target",
  "SteadyShot", "Creative Look", "Picture Profile", "HEIF", "RAW", "JPEG", "Fn menu", "My Menu",
  "Custom Key", "Zebra", "Peaking", "Focus Area", "S&Q", "XAVC", "Rec Frame Rate", "APS-C",
];

const WAIT_FUNCTION = "20 + 300 * sqrt(x) + 1000 * x^3";

const HANDOFF_REASONS = ["asked_for_person", "not_in_manual", "stuck", "hardware_or_fault", "warranty_or_repair", "frustrated"];

function buildAssistant({ withKeyterms, withSmartEndpointing }) {
  return {
    name: "Dial In",
    firstMessage: "Hi, I'm Dial In, an unofficial guide for the Sony A seven five. This call's recorded. What are you setting up?",
    model: {
      provider: "anthropic",
      model: modelName,
      temperature: 0.4,
      maxTokens: 250,
      messages: [{ role: "system", content: SYSTEM_PROMPT }],
      tools: [
        {
          type: "function",
          async: false,
          server,
          messages: [
            { type: "request-start", content: "Let me check the manual." },
            { type: "request-response-delayed", content: "Still looking, one sec.", timingMilliseconds: 2500 },
          ],
          function: {
            name: "find_setting",
            description:
              "Search Sony's Alpha 7 V Help Guide. Returns the best topic and up to four other matches, each with its menu path in speakable words. Call this before giving any menu path.",
            parameters: {
              type: "object",
              properties: {
                query: {
                  type: "string",
                  description:
                    "The setting or task in a few words, using the camera menu's own names where you know them (e.g. 'Monitor Brightness', 'Touch Shutter', 'Protect'), not the caller's exact words.",
                },
                topic_id: {
                  type: "string",
                  description: "Optional. An id from a previous result's other_matches, to open that topic's full details.",
                },
              },
              required: ["query"],
            },
          },
        },
        {
          type: "function",
          async: true,
          function: {
            name: "hand_off",
            description:
              "Shows the caller a handoff card for Sony support with a written summary, so they don't have to explain again. Call it before telling the caller why.",
            parameters: {
              type: "object",
              properties: {
                reason: { type: "string", enum: HANDOFF_REASONS, description: "Why a person is needed" },
                summary: {
                  type: "string",
                  description: "Two or three sentences for a support agent: camera, what the caller wanted, what was tried, where it stopped.",
                },
                question: { type: "string", description: "What the caller asked, in their words" },
                steps_tried: { type: "string", description: "What you already walked them through, or 'none'" },
                topic_id: { type: "string", description: "The Help Guide topic id involved, if any" },
              },
              required: ["reason", "summary", "question"],
            },
          },
        },
      ],
    },
    voice,
    transcriber: {
      provider: "deepgram",
      model: "nova-3",
      language: "en",
      ...(withKeyterms ? { keyterm: KEYTERMS } : {}),
    },
    // Reply as soon as the caller has finished, judged from how they sound, not a fixed 1.5 s pause.
    // LiveKit's default wait curve (20 + 500*sqrt(x) + 2500*x^3) holds up to 3 s when it isn't sure;
    // on the Nov 17 calls both first replies waited 2.9 s. This curve caps the wait at about 1.3 s.
    startSpeakingPlan: {
      waitSeconds: 0.3,
      ...(withSmartEndpointing ? { smartEndpointingPlan: { provider: "livekit", waitFunction: WAIT_FUNCTION } } : {}),
      transcriptionEndpointingPlan: { onPunctuationSeconds: 0.1, onNoPunctuationSeconds: 0.9, onNumberSeconds: 0.5 },
    },
    // Let the caller cut in naturally.
    stopSpeakingPlan: { numWords: 0, voiceSeconds: 0.2, backoffSeconds: 1 },
    // People go quiet while working the camera: nudge gently instead of hanging up.
    messagePlan: {
      idleMessages: ["Take your time. Just say next when you're ready.", "Still with me? Say next, or tell me what you see."],
      idleTimeoutSeconds: 20,
      idleMessageMaxSpokenCount: 2,
    },
    // Saying goodbye hangs up. (An endCall tool made the model reply again after it: "Goodbye. Great. Goodbye.")
    endCallPhrases: ["goodbye"],
    clientMessages: ["conversation-update", "hang", "model-output", "speech-update", "status-update", "transcript", "tool-calls", "user-interrupted", "voice-input"],
    // At the end of each call, save its numbers (Blob) so the metrics outlive Vapi's 14-day history.
    server: { url: `${appUrl}/api/vapi-events`, headers: { "x-tool-secret": toolSecret } },
    serverMessages: ["end-of-call-report"],
    ...(scorecardId ? { artifactPlan: { structuredOutputIds: [scorecardId] } } : {}),
    maxDurationSeconds: 480,
    silenceTimeoutSeconds: 90,
    backgroundSound: "off",
    backgroundSpeechDenoisingPlan: { smartDenoisingPlan: { enabled: true } },
  };
}

async function save(assistant) {
  const existingId = existsSync(idFile) ? readFileSync(idFile, "utf8").trim() : "";
  const res = await fetch(`https://api.vapi.ai/assistant${existingId ? `/${existingId}` : ""}`, {
    method: existingId ? "PATCH" : "POST",
    headers: { Authorization: `Bearer ${privateKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(assistant),
  });
  const data = await res.json().catch(() => ({}));
  return { res, data, existingId };
}

// Try the full setup first, then drop optional features Vapi rejects, saying which.
const attempts = [
  { withKeyterms: true, withSmartEndpointing: true },
  { withKeyterms: true, withSmartEndpointing: false },
  { withKeyterms: false, withSmartEndpointing: false },
];
let outcome;
for (const options of attempts) {
  outcome = await save(buildAssistant(options));
  if (outcome.res.ok) {
    if (!options.withSmartEndpointing) console.warn("Vapi didn't accept smart endpointing; saved with transcription endpointing only.");
    if (!options.withKeyterms) console.warn("Vapi didn't accept Deepgram keyterms; saved without them.");
    break;
  }
  console.warn(`Vapi returned ${outcome.res.status}:`, JSON.stringify(outcome.data.message ?? outcome.data).slice(0, 400));
}
const { res, data, existingId } = outcome;
if (!res.ok) process.exit(1);
writeFileSync(idFile, data.id, { mode: 0o600 });
console.log(`${existingId ? "Updated" : "Created"} assistant ${data.name}: ${data.id}`);
console.log(
  JSON.stringify({
    model: data.model?.model,
    tools: data.model?.tools?.map((t) => t.function?.name ?? t.type),
    voice: `${data.voice?.provider}/${data.voice?.model ?? ""}/${data.voice?.voiceId}`,
    keyterms: Boolean(data.transcriber?.keyterm?.length),
    smartEndpointing: data.startSpeakingPlan?.smartEndpointingPlan ?? null,
    waitSeconds: data.startSpeakingPlan?.waitSeconds,
    firstMessage: data.firstMessage,
    idleMessages: data.messagePlan?.idleMessages?.length ?? 0,
    scorecard: Boolean(data.artifactPlan?.structuredOutputIds?.length),
  }),
);
if (!scorecardId) console.warn("No scorecard yet: run scripts/create-structured-output.mjs, then rerun this.");
