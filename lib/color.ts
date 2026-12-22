/** Hue from 0 to 360, saturation and brightness from 0 to 1. */
export type Hsv = { h: number; s: number; v: number };

export function toHex({ h, s, v }: Hsv): `#${string}` {
  const channel = (n: number) => {
    const k = (n + h / 60) % 6;
    const value = v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(value * 255).toString(16).padStart(2, "0");
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}

/** Null unless `text` is a colour such as "#ff8800", "ff8800" or "f80". */
export function parseHex(text: string): `#${string}` | null {
  const digits = text.trim().replace(/^#/, "").toLowerCase();
  if (/^[\da-f]{3}$/.test(digits)) return `#${digits.replace(/./g, "$&$&")}`;
  return /^[\da-f]{6}$/.test(digits) ? `#${digits}` : null;
}

export function toHsv(hex: string): Hsv {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const v = Math.max(r, g, b);
  const range = v - Math.min(r, g, b);
  const turn = !range ? 0 : v === r ? (g - b) / range : v === g ? 2 + (b - r) / range : 4 + (r - g) / range;
  return { h: (turn * 60 + 360) % 360, s: v ? range / v : 0, v };
}
