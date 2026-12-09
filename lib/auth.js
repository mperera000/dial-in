// Constant-time secret check for every endpoint Vapi calls.
// Fails closed: if the server has no secret configured, nothing gets in.

import { createHash, timingSafeEqual } from "node:crypto";

export function secretMatches(provided, expected) {
  if (!expected || !provided) return false;
  // Hashing first gives equal-length inputs, which timingSafeEqual requires.
  const hash = (value) => createHash("sha256").update(String(value)).digest();
  return timingSafeEqual(hash(provided), hash(expected));
}

export function isAuthorized(req) {
  return secretMatches(req.headers?.["x-tool-secret"], process.env.TOOL_SECRET);
}

export function readBody(req) {
  try {
    return typeof req.body === "string" ? JSON.parse(req.body) : req.body;
  } catch {
    return null; // Vercel's body getter throws on malformed JSON.
  }
}
