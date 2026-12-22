/**
 * Turns what people type into a safe web address: "example.com" becomes "https://example.com/".
 * Returns null for anything that is not a website or mail address, such as "javascript:…".
 */
export function parseUrl(input: string): string | null {
  const text = input.trim();
  if (!text || /\s/.test(text) || text.length > 4000) return null;
  const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(text) && !/^[^/]*:\d/.test(text);
  let url: URL;
  try {
    url = new URL(hasScheme ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol === "mailto:") return url.href;
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const isHost = url.hostname.includes(".") || url.hostname === "localhost";
  return isHost ? url.href : null;
}

/** Address of the player for links to a video, or null. */
export function playerOf(address: string): string | null {
  if (!/^https?:/.test(address)) return null;
  const url = new URL(address);
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  const vimeo = host === "vimeo.com" && /^\/(\d+)/.exec(url.pathname)?.[1];
  if (vimeo) return `https://player.vimeo.com/video/${vimeo}?autoplay=1&dnt=1`;
  const id =
    host === "youtu.be"
      ? url.pathname.slice(1)
      : host === "youtube.com"
        ? (url.searchParams.get("v") ?? /^\/(?:shorts|live|embed)\/([^/]+)/.exec(url.pathname)?.[1])
        : null;
  if (!id || !/^[\w-]{11}$/.test(id)) return null;
  const [, h, m, s] = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(url.searchParams.get("t") ?? "") ?? [];
  const start = Number(h ?? 0) * 3600 + Number(m ?? 0) * 60 + Number(s ?? 0);
  return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0${start ? `&start=${start}` : ""}`;
}

export const hostOf = (url: string) =>
  url.startsWith("mailto:") ? url.slice(7) : new URL(url).host.replace(/^www\./, "");
