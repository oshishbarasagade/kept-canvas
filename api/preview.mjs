// Looks up title, description and picture of a web page, because browsers don't let one site read
// another. This is the only part of Kept that runs on a server. It stores and logs nothing.
import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP } from "node:net";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

const TIMEOUT = 9000;
/** Downloads sometimes get stuck. Then a new connection helps more than waiting. */
const TRY = 3000;
const MAX_HTML = 1024 ** 2;
/** Answers are limited to 4.5 MB, and base64 adds a third. */
const MAX_IMAGE = 2.5 * 1024 ** 2;
const MAX_ICON = 200 * 1024;

// Addresses inside a network must never be reached through this.
const internal = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
]) internal.addSubnet(net, bits, "ipv4");
// Of IPv6, only the public range is allowed, without the parts that wrap an IPv4 address.
const publicV6 = new BlockList();
publicV6.addSubnet("2000::", 3, "ipv6");
const wrappedV6 = new BlockList();
for (const [net, bits] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16]]) wrappedV6.addSubnet(net, bits, "ipv6");

export function isPublic(address) {
  const family = isIP(address);
  if (family === 4) return !internal.check(address, "ipv4");
  return family === 6 && publicV6.check(address, "ipv6") && !wrappedV6.check(address, "ipv6");
}

/** Checks the address that is really connected to, so a name can't change its mind in between. */
function safeLookup(hostname, options, callback) {
  dnsLookup(hostname, { ...options, all: true }, (error, found) => {
    if (error) return callback(error);
    if (!found.length || !found.every((a) => isPublic(a.address))) return callback(new Error("Not a public address"));
    if (options.all) callback(null, found);
    else callback(null, found[0].address, found[0].family);
  });
}

/** `partial` accepts the beginning of a file that is too long. */
function request(url, { accept, max, partial, signal }) {
  return new Promise((resolve, reject) => {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (!/^https?:$/.test(url.protocol) || url.port || url.username || url.password || (isIP(host) && !isPublic(host))) {
      return reject(new Error("Address not allowed"));
    }
    const headers = {
      accept,
      "accept-encoding": "gzip, br, deflate",
      "accept-language": "en,*;q=0.5",
      "user-agent": "Mozilla/5.0 (compatible; LinkPreview/1.0)",
    };
    const client = url.protocol === "https:" ? https : http;
    const req = client.get(url, { headers, signal, lookup: safeLookup, agent: false }, (res) => {
      const { statusCode = 0, headers: head } = res;
      if (statusCode >= 300 && statusCode < 400 && head.location) {
        res.destroy();
        return resolve({ redirect: head.location });
      }
      if (statusCode !== 200) {
        res.destroy();
        return reject(new Error(`Status ${statusCode}`));
      }
      const unpack = { gzip: createGunzip, br: createBrotliDecompress, deflate: createInflate }[head["content-encoding"]];
      const body = unpack ? res.pipe(unpack()) : res;
      const chunks = [];
      let size = 0;
      const done = () => resolve({ type: String(head["content-type"] ?? ""), body: Buffer.concat(chunks) });
      res.on("error", reject);
      body.on("error", reject);
      body.on("end", done);
      body.on("data", (chunk) => {
        size += chunk.length;
        chunks.push(chunk);
        if (size <= max) return;
        if (partial) done();
        else reject(new Error("Too large"));
        res.destroy();
        req.destroy();
      });
    });
    req.on("error", reject);
  });
}

async function load(address, options) {
  let url = new URL(address);
  for (let hop = 0; hop < 6; hop++) {
    const result = await request(url, options);
    if (!result.redirect) return { ...result, url };
    url = new URL(result.redirect, url);
  }
  throw new Error("Too many redirects");
}

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", middot: "·", copy: "©" };

function decode(text) {
  return text
    .replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (all, dec, hex, name) => {
      if (name) return NAMED[name.toLowerCase()] ?? all;
      const code = dec ? Number(dec) : Number.parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/\s+/g, " ")
    .trim();
}

function attributes(tag) {
  const result = {};
  for (const [, name, a, b, c] of tag.matchAll(/([a-z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))/gi)) {
    result[name.toLowerCase()] ??= decode(a ?? b ?? c ?? "");
  }
  return result;
}

/** Reads what a page says about itself. */
export function readPage(html, base) {
  const meta = {};
  for (const [tag] of html.matchAll(/<meta\s[^>]*>/gi)) {
    const { property, name, content } = attributes(tag);
    const key = (property ?? name)?.toLowerCase();
    if (key && content) meta[key] ??= content;
  }
  const links = [...html.matchAll(/<link\s[^>]*>/gi)].map(([tag]) => attributes(tag));
  const icons = links.filter((l) => l.href && /(^|\s)(icon|apple-touch-icon)(\s|$)/i.test(l.rel ?? ""));
  const icon = icons.find((l) => /icon/i.test(l.rel) && !/apple/i.test(l.rel)) ?? icons[0];
  const absolute = (href) => {
    try {
      return href ? new URL(href, base).href : null;
    } catch {
      return null;
    }
  };
  return {
    title: meta["og:title"] ?? meta["twitter:title"] ?? decode(/<title[^>]*>([^<]*)/i.exec(html)?.[1] ?? ""),
    description: meta["og:description"] ?? meta["twitter:description"] ?? meta.description ?? "",
    image: absolute(meta["og:image:secure_url"] ?? meta["og:image"] ?? meta["twitter:image"]),
    icon: absolute(icon?.href ?? "/favicon.ico"),
  };
}

function toText({ type, body }) {
  const start = body.subarray(0, 2048).toString("latin1");
  const charset = /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(start)?.[1];
  try {
    return new TextDecoder(charset ?? "utf-8").decode(body);
  } catch {
    return body.toString("utf8");
  }
}

export function youtubeId(url) {
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  const id =
    host === "youtu.be"
      ? url.pathname.slice(1)
      : host === "youtube.com"
        ? (url.searchParams.get("v") ?? /^\/(?:shorts|live|embed)\/([^/]+)/.exec(url.pathname)?.[1])
        : null;
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

async function picture(addresses, max, signal) {
  for (const address of addresses) {
    if (!address) continue;
    try {
      const { type, body } = await load(address, { accept: "image/*", max, signal: AbortSignal.any([signal, AbortSignal.timeout(TRY)]) });
      const mime = type.split(";")[0].trim().toLowerCase();
      if (mime.startsWith("image/") && body.length) return { mime, data: body.toString("base64") };
    } catch {
      // A preview without this picture is still useful.
    }
  }
}

export async function preview(address) {
  const signal = AbortSignal.timeout(TIMEOUT);
  const target = new URL(address);
  const video = youtubeId(target);
  let page;
  let images;
  if (video) {
    // YouTube shows servers a page without content, but answers this.
    const api = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${video}`)}`;
    const info = JSON.parse(toText(await load(api, { accept: "application/json", max: MAX_HTML, signal })));
    page = { title: String(info.title ?? ""), description: String(info.author_name ?? ""), icon: "https://www.youtube.com/favicon.ico" };
    images = ["maxresdefault", "mqdefault"].map((size) => `https://i.ytimg.com/vi/${video}/${size}.jpg`);
  } else {
    const loaded = await load(target, { accept: "text/html,application/xhtml+xml", max: MAX_HTML, partial: true, signal });
    if (!/html/i.test(loaded.type)) return {};
    page = readPage(toText(loaded), loaded.url);
    // The second one is for when the first got stuck.
    images = [page.image, page.image];
  }
  const [image, icon] = await Promise.all([picture(images, MAX_IMAGE, signal), picture([page.icon], MAX_ICON, signal)]);
  return { title: page.title.slice(0, 200), description: page.description.slice(0, 400), image, icon };
}

export async function POST(request) {
  const answer = (value, status = 200) =>
    Response.json(value, { status, headers: { "cache-control": "no-store" } });
  // Only for the app itself, not for other websites.
  if (request.headers.get("sec-fetch-site") !== "same-origin") return answer({ error: "Not allowed" }, 403);
  let url;
  try {
    ({ url } = await request.json());
    if (typeof url !== "string" || url.length > 4000) throw new Error("No address");
    new URL(url);
  } catch {
    return answer({ error: "No address" }, 400);
  }
  // Pages that can't be read are nothing unusual.
  return answer(await preview(url).catch(() => ({})));
}
