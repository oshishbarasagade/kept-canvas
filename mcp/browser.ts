import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { access, mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";
import type { PageApi } from "./page";
import { type Media, ProblemError } from "./workspace";

/**
 * Draws pictures in the Chrome or Edge that is installed anyway, without a window and with a
 * temporary profile of its own. It plays the same videos as the app, so no other tools are needed.
 */

const IDLE = 60_000;
const TIMEOUT = 90_000;
const PROFILE = "kept-mcp-";

async function findBrowser(): Promise<string> {
  const { env, platform } = process;
  const windows = [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA].flatMap((base) =>
    base ? [join(base, "Google/Chrome/Application/chrome.exe"), join(base, "Microsoft/Edge/Application/msedge.exe")] : [],
  );
  const mac = ["Google Chrome", "Microsoft Edge"].map((name) => `/Applications/${name}.app/Contents/MacOS/${name}`);
  const linux = ["google-chrome", "google-chrome-stable", "microsoft-edge", "chromium", "chromium-browser"].map(
    (name) => `/usr/bin/${name}`,
  );
  const places = platform === "win32" ? windows : platform === "darwin" ? mac : linux;
  for (const path of [env.KEPT_BROWSER, ...places]) {
    if (path && (await access(path).then(() => true, () => false))) return path;
  }
  throw new ProblemError("Pictures need Google Chrome or Microsoft Edge on this computer. Set KEPT_BROWSER to its path if it is installed elsewhere.");
}

type Reply = { id?: number; result?: Record<string, unknown>; error?: { message: string } };

class Session {
  private pending = new Map<number, { resolve: (r: Record<string, unknown>) => void; reject: (e: Error) => void }>();
  private lastId = 0;
  private target = "";

  private constructor(
    private child: ChildProcess,
    private server: Server,
    private profile: string,
    private media: Map<string, Media>,
  ) {}

  /** `assets` is the folder with the built page and its fonts. */
  static async start(assets: string): Promise<Session> {
    const path = await findBrowser();
    await removeOldProfiles();
    const media = new Map<string, Media>();
    // Other programs and websites can reach this address too. They do not know the token.
    const token = randomBytes(24).toString("hex");
    const server = createServer((request, response) => {
      serve(request, response, `/${token}/`, assets, media).catch(() => response.destroy());
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const profile = await mkdtemp(join(tmpdir(), PROFILE));
    const child = spawn(
      path,
      [
        "--headless=new",
        "--remote-debugging-pipe",
        `--user-data-dir=${profile}`,
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
        "--disable-background-networking",
        "--disable-sync",
        "--mute-audio",
        "about:blank",
      ],
      { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], windowsHide: true },
    );
    const session = new Session(child, server, profile, media);
    try {
      session.listen();
      const { port } = server.address() as AddressInfo;
      await session.open(`http://127.0.0.1:${port}/${token}/`);
      return session;
    } catch (error) {
      await session.close();
      throw error;
    }
  }

  get alive() {
    return this.child.exitCode === null && !this.child.killed && !this.closed;
  }
  private closed = false;

  private listen() {
    const fail = () => {
      this.closed = true;
      for (const { reject } of this.pending.values()) reject(new Error("The hidden browser closed unexpectedly."));
      this.pending.clear();
    };
    this.child.once("error", fail);
    this.child.once("exit", fail);
    (this.child.stdio[3] as Writable).on("error", () => {});
    const output = this.child.stdio[4] as Readable;
    output.on("error", () => {});
    // Messages end with a zero byte.
    let parts: Buffer[] = [];
    output.on("data", (chunk: Buffer) => {
      let start = 0;
      for (let end = chunk.indexOf(0); end !== -1; end = chunk.indexOf(0, start)) {
        parts.push(chunk.subarray(start, end));
        this.receive(JSON.parse(Buffer.concat(parts).toString("utf8")) as Reply);
        parts = [];
        start = end + 1;
      }
      parts.push(chunk.subarray(start));
    });
  }

  private receive({ id, result, error }: Reply) {
    const waiting = id !== undefined && this.pending.get(id);
    if (!waiting) return;
    this.pending.delete(id);
    if (error) waiting.reject(new Error(error.message));
    else waiting.resolve(result ?? {});
  }

  private send(method: string, params: object = {}): Promise<Record<string, unknown>> {
    if (!this.alive) return Promise.reject(new Error("The hidden browser closed unexpectedly."));
    const id = ++this.lastId;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("The hidden browser took too long."));
      }, TIMEOUT);
      this.pending.set(id, {
        resolve: (r) => (clearTimeout(timeout), resolve(r)),
        reject: (e) => (clearTimeout(timeout), reject(e)),
      });
      const message = { id, method, params, ...(this.target && { sessionId: this.target }) };
      (this.child.stdio[3] as Writable).write(`${JSON.stringify(message)}\0`);
    });
  }

  private async evaluate(expression: string): Promise<unknown> {
    const reply = (await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })) as {
      result?: { value?: unknown };
      exceptionDetails?: { text: string; exception?: { description?: string } };
    };
    if (reply.exceptionDetails) {
      const { text, exception } = reply.exceptionDetails;
      throw new Error((exception?.description ?? text).split("\n")[0]!.replace(/^\w*Error: /, ""));
    }
    return reply.result?.value;
  }

  private async open(url: string) {
    const { targetId } = await this.send("Target.createTarget", { url });
    const { sessionId } = await this.send("Target.attachToTarget", { targetId, flatten: true });
    this.target = sessionId as string;
    for (let wait = 0; wait < 200; wait++) {
      if (await this.evaluate("typeof kept === 'object'").catch(() => false)) return;
      await new Promise((done) => setTimeout(done, 50));
    }
    throw new Error("The hidden browser didn’t start.");
  }

  async call<K extends keyof PageApi>(name: K, args: Parameters<PageApi[K]>, media: Media[]) {
    for (const entry of media) this.media.set(entry.id, entry);
    return (await this.evaluate(`kept.${name}(...${JSON.stringify(args)})`)) as Awaited<ReturnType<PageApi[K]>>;
  }

  async close() {
    const { child } = this;
    this.closed = true;
    this.server.close();
    this.server.closeAllConnections();
    if (child.exitCode === null && child.pid) {
      const gone = new Promise((done) => child.once("exit", done));
      child.kill();
      await Promise.race([gone, new Promise((done) => setTimeout(done, 3000))]);
    }
    await rm(this.profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {});
  }
}

/** Left behind if this server was stopped by force while the browser was open. */
async function removeOldProfiles() {
  const names = (await readdir(tmpdir()).catch(() => [])).filter((name) => name.startsWith(PROFILE));
  for (const name of names) {
    const path = join(tmpdir(), name);
    const age = Date.now() - ((await stat(path).catch(() => null))?.mtimeMs ?? Date.now());
    if (age > 24 * 3600_000) await rm(path, { recursive: true, force: true }).catch(() => {});
  }
}

const TYPES: Record<string, string> = { html: "text/html", js: "text/javascript", css: "text/css", woff2: "font/woff2" };

async function serve(
  request: IncomingMessage,
  response: ServerResponse,
  base: string,
  assets: string,
  media: Map<string, Media>,
) {
  const url = request.url ?? "";
  const name = url.startsWith(base) ? url.slice(base.length) || "page.html" : "";
  const entry = name.startsWith("asset/") ? media.get(name.slice(6)) : undefined;
  if (!entry) {
    if (!/^(page\.(html|js|css)|fonts\/[\w-]+\.woff2)$/.test(name)) return void response.writeHead(404).end();
    const body = await readFile(join(assets, name));
    return void response
      .writeHead(200, {
        "Content-Type": TYPES[name.split(".").pop()!]!,
        "Content-Security-Policy": "default-src 'self' blob: data:; style-src 'self' 'unsafe-inline'",
      })
      .end(body);
  }
  // Videos are asked for in pieces, which makes jumping to any place quick.
  const { size } = await stat(entry.file);
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "");
  const start = range ? Number(range[1]) : 0;
  const end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (start > end) return void response.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
  response.writeHead(range ? 206 : 200, {
    "Content-Type": entry.mime,
    "Content-Length": end - start + 1,
    "Accept-Ranges": "bytes",
    ...(range && { "Content-Range": `bytes ${start}-${end}/${size}` }),
  });
  const file = createReadStream(entry.file, { start, end });
  response.on("close", () => file.destroy());
  file.on("error", () => response.destroy()).pipe(response);
}

/** Starts the browser when it is first needed and closes it after a minute without work. */
export function createRenderer(assets: string) {
  let session: Session | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  let idle: ReturnType<typeof setTimeout> | undefined;

  const stop = async () => {
    clearTimeout(idle);
    const old = session;
    session = null;
    await old?.close();
  };

  return {
    stop,
    /** One picture after the other, because they share one page. */
    call<K extends keyof PageApi>(name: K, args: Parameters<PageApi[K]>, media: Media[]) {
      const job = queue.then(async () => {
        clearTimeout(idle);
        if (!session?.alive) {
          await stop();
          session = await Session.start(assets);
        }
        try {
          return await session.call(name, args, media);
        } finally {
          idle = setTimeout(() => void (queue = queue.then(stop)), IDLE);
        }
      });
      queue = job.catch(() => {});
      return job;
    },
  };
}
