// Vapi calls this for server tools (find_setting). Checks the shared secret and
// replies in Vapi's format: {"results":[{"name","toolCallId","result"}]}.

import { waitUntil } from "@vercel/functions";
import { isAuthorized, readBody } from "../lib/auth.js";
import { runToolCall } from "../lib/tools.js";

export default async function handler(req, res) {
  // The page pings this on load so the search index is built before the first question.
  if (req.method === "GET" && /[?&]warm=1\b/.test(req.url ?? "")) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(204).end();
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!isAuthorized(req)) return res.status(401).json({ error: "Unauthorized" });

  const body = readBody(req);
  if (!body || typeof body !== "object") return res.status(400).json({ error: "Invalid JSON body" });

  const message = body.message;
  if (message?.type !== "tool-calls") return res.status(200).json({});

  const callId = message.call?.id;
  const toolCalls = Array.isArray(message.toolCallList) ? message.toolCallList : [];
  const results = await Promise.all(
    toolCalls.map((toolCall) =>
      runToolCall(
        { id: toolCall?.id, name: toolCall?.function?.name, args: toolCall?.function?.arguments, callId },
        { waitUntil },
      ),
    ),
  );
  return res.status(200).json({ results });
}
