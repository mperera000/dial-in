// Creates (or updates) the "call_scorecard" structured output in Vapi.
// Vapi fills it in after every call from the transcript and tool results.
// Usage: node scripts/create-structured-output.mjs     (reads ~/.dialin-vapi-private-key)

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const home = homedir();
const privateKey = readFileSync(join(home, ".dialin-vapi-private-key"), "utf8").trim();
const idFile = join(home, ".dialin-scorecard-id");

const scorecard = {
  name: "call_scorecard",
  type: "ai",
  description:
    "Scores one Dial In call: did the caller manage to change the camera setting they asked about, and where did they get stuck?",
  schema: {
    type: "object",
    properties: {
      resolved: {
        type: "boolean",
        description:
          "True only if the caller confirmed the setting was changed or found. False if they gave up, the call ended mid-steps, or the manual had no answer.",
      },
      topic_id: {
        type: "string",
        description: "The Help Guide topic id the guide used (the topic.id from find_setting). Empty string if none.",
      },
      camera_model: {
        type: "string",
        description: "The camera model the caller said they have, e.g. 'a7 V' or 'a7 IV'. 'unknown' if never said.",
      },
      mode: { type: "string", enum: ["photo", "video", "unknown"], description: "Whether the caller was shooting photos or video." },
      steps_given: { type: "integer", description: "How many menu steps the guide gave. 0 if none." },
      lost_at_step: {
        type: "integer",
        description: "The step number where the caller got stuck, asked for a repeat, or said they couldn't find the item. 0 if they never got stuck.",
      },
      unanswered_question: {
        type: "string",
        description: "A question the guide could not answer from the manual, in the caller's words. Empty string if none.",
      },
      off_topic: { type: "boolean", description: "True only if the caller asked about something other than this camera's settings (buying advice, other brands, editing software). False if they never asked anything, or only asked for a person." },
      handed_off: { type: "boolean", description: "True if the guide handed the caller to a person (called hand_off or clearly referred them to Sony support)." },
      handoff_reason: {
        type: "string",
        enum: ["none", "asked_for_person", "not_in_manual", "stuck", "hardware_or_fault", "warranty_or_repair", "frustrated"],
        description: "Why the guide handed off. 'none' if it didn't.",
      },
      should_have_handed_off: {
        type: "boolean",
        description:
          "True if a person was genuinely needed: the caller asked for one, the manual had no answer, they stayed stuck, or it was a fault, damage, warranty or repair issue, or they were clearly frustrated. False if the guide could answer it.",
      },
      sounded_natural: {
        type: "integer",
        description: "1 to 5: how much the guide sounded like a patient, friendly person rather than a script (5 = like a helpful friend, 1 = robotic or repetitive).",
      },
    },
    required: [
      "resolved", "topic_id", "camera_model", "mode", "steps_given", "lost_at_step", "unanswered_question", "off_topic",
      "handed_off", "handoff_reason", "should_have_handed_off", "sounded_natural",
    ],
  },
};

const existingId = existsSync(idFile) ? readFileSync(idFile, "utf8").trim() : "";
const res = await fetch(`https://api.vapi.ai/structured-output${existingId ? `/${existingId}` : ""}`, {
  method: existingId ? "PATCH" : "POST",
  headers: { Authorization: `Bearer ${privateKey}`, "Content-Type": "application/json" },
  body: JSON.stringify(scorecard),
});
const data = await res.json().catch(() => ({}));
if (!res.ok) {
  console.error(`Vapi returned ${res.status}:`, JSON.stringify(data.message ?? data, null, 2));
  process.exit(1);
}
writeFileSync(idFile, data.id, { mode: 0o600 });
console.log(`${existingId ? "Updated" : "Created"} structured output ${data.name}: ${data.id}`);
