import { describe, expect, it } from "vitest";
import { parseElement } from "@/lib/backup";
import { columnChanges, nextInColumn } from "@/lib/columns";
import { searchEmojis, withoutTone, withTone } from "@/lib/emoji";
import { leftOf } from "@/lib/focus";
import { countdownWords } from "@/lib/paint";
import { dragCrop, recolour, shapeCrop, WHOLE } from "@/lib/photo";
import type { CanvasElement, FrameElement } from "@/lib/types";

const base = { canvasId: "c", x: 0, y: 0, width: 100, height: 100, z: 1 };

describe("emojis", () => {
  const all = [
    { emoji: "🚒", name: "fire engine", words: "truck" },
    { emoji: "🕯️", name: "candle", words: "fire light" },
    { emoji: "🔥", name: "fire", words: "hot" },
    { emoji: "👋", name: "waving hand", words: "hello", tones: "👋#" },
  ];

  it("finds the closest name first", () => {
    expect(searchEmojis(all, "Fire").map((e) => e.emoji)).toEqual(["🔥", "🚒", "🕯️"]);
    expect(searchEmojis(all, "wav hel").map((e) => e.emoji)).toEqual(["👋"]);
    expect(searchEmojis(all, " ")).toEqual([]);
    expect(searchEmojis(all, "zzz")).toEqual([]);
  });

  it("changes the skin tone", () => {
    expect(withTone(all[3]!, 3)).toBe("👋🏽");
    expect(withTone(all[2]!, 3)).toBe("🔥");
    expect(withoutTone("👋🏽")).toBe("👋");
  });
});

describe("columns", () => {
  const column: FrameElement = { ...base, id: "f", type: "frame", title: "", stack: true, width: 280, height: 320, z: 0 };
  const note = (id: string, y: number, height = 50): CanvasElement => ({ ...base, id, type: "note", text: "", x: 20, y, width: 256, height });
  const run = (...els: CanvasElement[]) =>
    columnChanges(Object.fromEntries([column, ...els].map((el) => [el.id, el])), (el) => el);

  it("puts cards below each other, in the order they lie in", () => {
    const changes = run(note("a", 200), note("b", 60));
    expect(changes.b).toMatchObject({ x: 12, y: 12 });
    expect(changes.a).toMatchObject({ x: 12, y: 72 });
  });

  it("takes in a long card that reaches out, and grows", () => {
    const changes = run(note("a", 12), note("long", 290, 400));
    expect(changes.long).toMatchObject({ y: 72 });
    expect(changes.f!.height).toBeGreaterThan(472);
  });

  it("leaves stickers, groups, locked cards and cards beside it alone", () => {
    const sticker: CanvasElement = { ...base, id: "s", type: "emoji", emoji: "🔥", name: "fire", x: 50, y: 90 };
    const changes = run(sticker, { ...note("g", 100), group: "x" }, { ...note("a", 100), locked: true }, { ...note("b", 100), x: 400 });
    expect(Object.keys(changes).filter((id) => id !== "f")).toEqual([]);
  });

  it("knows the place of the next card", () => {
    expect(nextInColumn(column, [])).toEqual({ x: 12, y: 12 });
    expect(nextInColumn(column, [note("a", 12)])).toEqual({ x: 12, y: 72 });
  });
});

describe("photos", () => {
  it("moves edges only as far as the image goes", () => {
    expect(dragCrop(WHOLE, "move", 0.5, 0.5, null)).toEqual(WHOLE);
    expect(dragCrop(WHOLE, "nw", 0.25, 0.5, null)).toEqual({ x: 0.25, y: 0.5, width: 0.75, height: 0.5 });
    expect(dragCrop({ x: 0.5, y: 0.5, width: 0.25, height: 0.25 }, "se", 9, 9, null)).toEqual({ x: 0.5, y: 0.5, width: 0.5, height: 0.5 });
    expect(dragCrop(WHOLE, "e", -9, 0, null).width).toBeGreaterThan(0);
  });

  it("keeps a shape", () => {
    const crop = shapeCrop(WHOLE, 0.5);
    expect(crop).toEqual({ x: 0.25, y: 0, width: 0.5, height: 1 });
    const smaller = dragCrop(crop, "se", -0.1, -0.5, 0.5);
    expect(smaller.width / smaller.height).toBeCloseTo(0.5);
  });

  it("recolours without touching transparency", () => {
    const data = new Uint8ClampedArray([200, 50, 0, 77]);
    recolour(data, "mono");
    expect(data[0]).toBe(data[1]);
    expect(data[1]).toBe(data[2]);
    expect(data[3]).toBe(77);
  });
});

describe("countdown and timer", () => {
  it("counts days in words", () => {
    const words = (date: string) => countdownWords({ date }, "2026-12-24").join(" ").trim();
    expect(words("2027-04-23")).toBe("120 days left");
    expect(words("2026-12-25")).toBe("1 day left");
    expect(words("2026-12-24")).toBe("Today");
    expect(words("2026-12-22")).toBe("2 days ago");
  });

  it("knows what is left", () => {
    expect(leftOf({ endsAt: null, left: 500 }, 1000)).toBe(500);
    expect(leftOf({ endsAt: 1600, left: 0 }, 1000)).toBe(600);
    expect(leftOf({ endsAt: 900, left: 0 }, 1000)).toBe(0);
  });
});

describe("reading saved items", () => {
  it("accepts the new kinds and drops what is wrong", () => {
    const read = (raw: object) => parseElement(raw, () => "image");
    const emoji = { ...base, id: "e", type: "emoji", emoji: "🇩🇪", name: "Germany" };
    expect(read(emoji)).toMatchObject(emoji);
    expect(() => read({ ...emoji, emoji: 5 })).toThrow();
    const countdown = { ...base, id: "d", type: "countdown", title: "Trip", date: "2027-04-23" };
    expect(read(countdown)).toMatchObject(countdown);
    expect(() => read({ ...countdown, date: "soon" })).toThrow();
    const image = { ...base, id: "i", type: "image", assetId: "a" };
    const crop = { x: 0.1, y: 0, width: 0.5, height: 1 };
    expect(read({ ...image, crop, filter: "noir" })).toMatchObject({ crop, filter: "noir" });
    const wrong = read({ ...image, crop: { ...crop, width: 3 }, filter: "evil" });
    expect(wrong).not.toHaveProperty("crop");
    expect(wrong).not.toHaveProperty("filter");
  });
});
