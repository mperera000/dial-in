// Local preview: serves public/ and runs api/*.js with Vercel-style req/res helpers.
//   node scripts/dev-server.mjs [port]      (default 3100)
// Production runs on Vercel; this is only for previewing the page and the search API.

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const PUBLIC = join(ROOT, "public");
const PORT = Number(process.argv[2] || process.env.PORT || 3100);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

function vercelResponse(res) {
  res.status = (code) => ((res.statusCode = code), res);
  res.json = (body) => {
    if (!res.getHeader("Content-Type")) res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(body));
    return res;
  };
  return res;
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8");
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  try {
    const api = url.pathname.match(/^\/api\/([a-z0-9-]+)$/);
    if (api) {
      const { default: handler } = await import(join(ROOT, "api", `${api[1]}.js`));
      req.query = Object.fromEntries(url.searchParams);
      req.body = req.method === "GET" ? undefined : await readBody(req);
      return await handler(req, vercelResponse(res));
    }
    let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
    if (path.endsWith("/")) path += "index.html";
    // Clean URLs, like Vercel's cleanUrls: /metrics serves metrics.html.
    if (!extname(path)) path += ".html";
    const file = join(PUBLIC, path);
    if (!file.startsWith(PUBLIC) || !(await stat(file).catch(() => null))?.isFile()) {
      res.statusCode = 404;
      return res.end("Not found");
    }
    res.setHeader("Content-Type", TYPES[extname(file)] || "application/octet-stream");
    res.end(await readFile(file));
  } catch (error) {
    console.error(error);
    if (!res.headersSent) res.statusCode = 500;
    res.end("Server error");
  }
}).listen(PORT, () => console.log(`Dial In preview on http://localhost:${PORT}`));
