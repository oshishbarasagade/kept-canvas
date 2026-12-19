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

export const hostOf = (url: string) =>
  url.startsWith("mailto:") ? url.slice(7) : new URL(url).host.replace(/^www\./, "");
