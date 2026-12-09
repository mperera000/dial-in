// Saved calls: one small, text-free row per call (lib/metrics.js rowOf) in a private
// Vercel Blob store, so the metrics outlive Vapi's 14-day call history.
// Path: calls/v1/<key>.json, where key is a one-way hash of the Vapi call id.

import { createHash } from "node:crypto";
import { get, list, put } from "@vercel/blob";

const PREFIX = "calls/v1/";
const MAX_ROWS = 400;

export const callKey = (callId) => createHash("sha256").update(`dial-in:${callId}`).digest("hex").slice(0, 16);

const blob = {
  put: (pathname, body) =>
    put(pathname, body, { access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: true }),
  async read(pathname) {
    const result = await get(pathname, { access: "private", useCache: false });
    if (!result || result.statusCode !== 200) return null;
    return JSON.parse(await new Response(result.stream).text());
  },
  async list() {
    const blobs = [];
    let cursor;
    do {
      const page = await list({ prefix: PREFIX, cursor, limit: 1000 });
      blobs.push(...page.blobs);
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return blobs.map((b) => ({ pathname: b.pathname, uploadedAt: new Date(b.uploadedAt).getTime() }));
  },
};

let backend = blob;
export function setStoreForTests(fake) {
  backend = fake ?? blob;
}

export const storeReady = () => backend !== blob || Boolean(process.env.BLOB_READ_WRITE_TOKEN);

export async function saveRow(row) {
  if (!storeReady() || !row?.key) return false;
  await backend.put(`${PREFIX}${row.key}.json`, JSON.stringify(row));
  return true;
}

export async function loadRow(key) {
  if (!storeReady() || !/^[0-9a-f]{16}$/.test(String(key))) return null;
  try {
    return await backend.read(`${PREFIX}${key}.json`);
  } catch {
    return null;
  }
}

// The most recent saved calls (newest first by save time).
export async function loadRows() {
  if (!storeReady()) return [];
  const entries = (await backend.list()).sort((a, b) => b.uploadedAt - a.uploadedAt).slice(0, MAX_ROWS);
  const rows = await Promise.all(entries.map((e) => backend.read(e.pathname).catch(() => null)));
  return rows.filter((r) => r && r.v === 1);
}
