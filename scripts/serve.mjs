// Serves the finished build from ./out, and the previews for links. Without the previews, any
// static file host works just as well.
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { POST as preview } from "../api/preview.mjs";

const root = resolve("out");
const port = Number(process.env.PORT ?? 3000);
const types = {
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain",
  ".webmanifest": "application/manifest+json",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

async function answerPreview(req, res) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) if ((size += chunk.length) <= 10_000) chunks.push(chunk);
  const { method, headers } = req;
  const answer = await preview(new Request("http://localhost/api/preview", { method, headers, body: Buffer.concat(chunks) }));
  res.writeHead(answer.status, Object.fromEntries(answer.headers)).end(await answer.text());
}

createServer(async (req, res) => {
  try {
    if (req.method === "POST" && req.url === "/api/preview") return await answerPreview(req, res);
    const { pathname } = new URL(req.url, "http://localhost");
    if (pathname === "/about") return void res.writeHead(308, { location: "/about/" }).end();
    const path = normalize(decodeURIComponent(pathname));
    const file = join(root, path.endsWith(sep) ? `${path}index.html` : path);
    if (!file.startsWith(root + sep) || !(await stat(file)).isFile()) throw new Error("Not found");
    res.writeHead(200, {
      "content-type": types[extname(file)] ?? "application/octet-stream",
      "cache-control": pathname.startsWith("/_next/static/")
        ? "public, max-age=31536000, immutable"
        : "no-cache",
    });
    createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404).end("Not found");
  }
}).listen(port, "127.0.0.1", () => console.log(`Kept is running at http://localhost:${port}`));
