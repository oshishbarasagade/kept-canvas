import { commit, getState, screenCenter, select, topZ } from "./store";
import { toWorld } from "./geometry";
import { isApple } from "./platform";
import type { EmojiElement, Point } from "./types";

/**
 * On Apple devices, emojis are drawn with the font of the system, so they are the ones people know
 * from their phone. Everywhere else, Kept brings its own pictures.
 */
export const hasPictures = !isApple;
/** Size of a new sticker on the screen. */
const SIZE = 96;

export type Emoji = { emoji: string; name: string; words: string; /** "👋#" with # for the skin tone. */ tones?: string };
export type EmojiGroup = { name: string; emojis: Emoji[] };
export const TONES = ["", "\u{1f3fb}", "\u{1f3fc}", "\u{1f3fd}", "\u{1f3fe}", "\u{1f3ff}"];
export const TONE_NAMES = ["No skin tone", "Light", "Medium light", "Medium", "Medium dark", "Dark"];
export const withTone = (item: Emoji, tone: number) => (item.tones && tone ? item.tones.replaceAll("#", TONES[tone]!) : item.emoji);
/** The emoji without its skin tone. */
export const withoutTone = (emoji: string) => emoji.replace(/[\u{1f3fb}-\u{1f3ff}]/gu, "");

const codeOf = (emoji: string) => [...emoji].map((c) => c.codePointAt(0)!.toString(16).padStart(4, "0")).join("-");
export const pictureOf = (emoji: string) => `/emoji/${codeOf(emoji)}.webp`;

type Row = [emoji: string, name: string, words: string, tones?: string];
let groups: Promise<EmojiGroup[]> | null = null;

/** All emojis there are. Loaded when the panel opens for the first time. */
export function loadEmojis() {
  groups ??= fetch("/emoji/list.json")
    .then((response) => {
      if (!response.ok) throw new Error("Missing list");
      return response.json() as Promise<{ name: string; emojis: Row[] }[]>;
    })
    .then((list) =>
      list.map(({ name, emojis }) => ({
        name,
        emojis: emojis.map(([emoji, label, words, tones]) => ({ emoji, name: label, words, ...(tones && { tones }) })),
      })),
    );
  groups.catch(() => (groups = null));
  return groups;
}

/** The best matches first: whole names, then starts of words in the name, then other words. */
export function searchEmojis(all: Emoji[], query: string): Emoji[] {
  const parts = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return [];
  const starts = (text: string, part: string) => ` ${text.toLowerCase()}`.includes(` ${part}`);
  const rank = (item: Emoji) => {
    if (item.emoji === query.trim()) return 0;
    if (item.name.toLowerCase() === parts.join(" ")) return 1;
    if (parts.every((part) => starts(item.name, part))) return 2;
    return parts.every((part) => starts(item.name, part) || starts(item.words, part)) ? 3 : 9;
  };
  return all
    .map((item) => ({ item, rank: rank(item) }))
    .filter((found) => found.rank < 9)
    .sort((a, b) => a.rank - b.rank)
    .map((found) => found.item);
}

export const PACKS: { name: string; emojis: string[] }[] = [
  { name: "Travel", emojis: [..."✈️ 🧳 🗺️ 🛂 🏨 🚆 🚕 📸 🏖️ 🏔️ 🗼 🏰 🌍 ⛺ 🎫 🌅".split(" ")] },
  { name: "Study", emojis: [..."📚 ✏️ 📝 🎓 🧠 💡 🔬 🧮 📐 🎒 ⏰ ☕ 🏆 📖 🗓️ 💯".split(" ")] },
  { name: "Work", emojis: [..."💼 💻 📈 📌 ✅ 🎯 📅 📞 📧 🤝 🚀 💰 🔥 ⚠️ 🏁 🎉".split(" ")] },
];

// What was used last, and the skin tone chosen for each emoji. Only a convenience, so not part of the workspace.
const KEY = "kept-emoji";
const RECENT = 24;
type Memory = { recent: { emoji: string; name: string }[]; tones: Record<string, number> };

export function remembered(): Memory {
  try {
    const { recent, tones } = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Memory>;
    return { recent: Array.isArray(recent) ? recent : [], tones: tones ?? {} };
  } catch {
    return { recent: [], tones: {} };
  }
}

function remember(change: (memory: Memory) => Memory) {
  try {
    localStorage.setItem(KEY, JSON.stringify(change(remembered())));
  } catch {
    // Without storage, nothing is remembered.
  }
}

export const rememberTone = (item: Emoji, tone: number) =>
  remember((memory) => ({ ...memory, tones: { ...memory.tones, [item.emoji]: tone } }));

const stickers = () => Object.values(getState().elements).filter((el) => el.type === "emoji");

const create = (emoji: string, name: string, center: Point, size: number, z: number): EmojiElement => ({
  id: crypto.randomUUID(), canvasId: getState().canvasId, type: "emoji", emoji, name,
  x: center.x - size / 2, y: center.y - size / 2, width: size, height: size, z,
});

/** As large as on the screen, whatever the zoom is. */
const sizeNow = () => Math.min(800, Math.max(32, SIZE / getState().viewport.zoom));

/** Puts an emoji on the canvas, at a position on the screen or beside the last one in the middle. */
export function addEmoji(emoji: string, name: string, at?: Point) {
  const size = sizeNow();
  const center = toWorld(at ?? screenCenter(), getState().viewport);
  const taken = (p: Point) =>
    stickers().some((el) => Math.hypot(el.x + el.width / 2 - p.x, el.y + el.height / 2 - p.y) < size / 4);
  // Rows of five, so that several clicks in a row don't pile up.
  for (let i = 0, start = { ...center }; !at && i < 60 && taken(center); i++) {
    const column = (i + 1) % 5;
    center.x = start.x + column * size * 1.1;
    center.y = start.y + Math.floor((i + 1) / 5) * size * 1.1;
  }
  const el = create(emoji, name, center, size, topZ() + 1);
  commit({ [el.id]: el }, { immediate: true });
  select([el.id]);
  remember((memory) => ({
    ...memory,
    recent: [{ emoji, name }, ...memory.recent.filter((r) => r.emoji !== emoji)].slice(0, RECENT),
  }));
}

/** Puts a whole pack on the canvas, as one group. */
export function addPack(emojis: { emoji: string; name: string }[]) {
  const size = sizeNow();
  const step = size * 1.15;
  const columns = Math.ceil(Math.sqrt(emojis.length));
  const rows = Math.ceil(emojis.length / columns);
  const middle = toWorld(screenCenter(), getState().viewport);
  const group = crypto.randomUUID();
  const z = topZ() + 1;
  const els = emojis.map(({ emoji, name }, i) => {
    const x = middle.x + ((i % columns) - (columns - 1) / 2) * step;
    const y = middle.y + (Math.floor(i / columns) - (rows - 1) / 2) * step;
    return { ...create(emoji, name, { x, y }, size, z + i), group };
  });
  commit(Object.fromEntries(els.map((el) => [el.id, el])), { immediate: true });
  select(els.map((el) => el.id));
}

const pictures = new Map<string, Promise<HTMLImageElement | null>>();

/** The picture of an emoji, or null where the font of the system has to do. */
export function loadPicture(emoji: string): Promise<HTMLImageElement | null> {
  if (!hasPictures) return Promise.resolve(null);
  let picture = pictures.get(emoji);
  if (!picture) {
    const image = new Image();
    image.src = pictureOf(emoji);
    picture = image.decode().then(
      () => image,
      () => {
        // Offline, for example. The next time may work.
        pictures.delete(emoji);
        return null;
      },
    );
    pictures.set(emoji, picture);
  }
  return picture;
}
