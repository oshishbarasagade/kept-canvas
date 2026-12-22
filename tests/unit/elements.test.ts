import { beforeEach, describe, expect, it } from "vitest";
import { BackupError, parseElement } from "@/lib/backup";
import { followChanges } from "@/lib/connect";
import { fromPoints, simplify, toPoints } from "@/lib/draw";
import { withContents } from "@/lib/frames";
import { hitTest } from "@/lib/hit";
import { moveElement, resizeElements } from "@/lib/resize";
import { commit, deleteSelection, getState, initialState, recordHistory, select, undo, updateLive, useStore } from "@/lib/store";
import type { ArrowElement, CanvasElement, FrameElement } from "@/lib/types";
import { editTodo } from "@/lib/todo";
import { hostOf, parseUrl } from "@/lib/url";
import { note } from "./helpers";

const base = { canvasId: "c1", z: 1 };
const a = note("a", { x: 0, y: 0, width: 100, height: 100 });
const b = note("b", { x: 300, y: 0, width: 100, height: 100 });
const arrow: ArrowElement = {
  ...base, id: "ab", type: "arrow", x: 50, y: 50, width: 300, height: 1,
  start: { x: 50, y: 50 }, end: { x: 350, y: 50 }, startId: "a", endId: "b", head: true,
};
const frame = (id: string, box: Partial<FrameElement>): FrameElement => ({
  ...base, id, type: "frame", title: id, x: 0, y: 0, width: 400, height: 400, ...box,
});

beforeEach(() => useStore.setState(initialState, true));

describe("arrows", () => {
  it("reach from edge to edge and follow what they stick to", () => {
    commit({ a, b, ab: arrow });
    expect(getState().elements.ab).toMatchObject({ start: { x: 106, y: 50 }, end: { x: 294, y: 50 } });
    updateLive({ b: { ...b, y: 300 } });
    const moved = getState().elements.ab as ArrowElement;
    expect(moved.end.y).toBeGreaterThan(200);
    expect(moved).toMatchObject({ x: moved.start.x, height: moved.end.y - moved.start.y });
  });

  it("come loose when an item is deleted, and undo connects them again", () => {
    commit({ a, b, ab: arrow });
    select(["b"]);
    deleteSelection();
    const loose = getState().elements.ab as ArrowElement;
    expect(loose.endId).toBeUndefined();
    expect(loose.startId).toBe("a");
    undo();
    expect(getState().elements.ab).toMatchObject({ startId: "a", endId: "b" });
  });

  it("go back with their items on undo", () => {
    commit({ a, b, ab: arrow });
    const before = getState().elements.ab;
    updateLive({ b: { ...b, y: 500 } });
    recordHistory({ b });
    undo();
    expect(getState().elements.ab).toEqual(before);
  });

  it("leave unrelated changes alone", () => {
    expect(Object.keys(followChanges({ a, b, ab: arrow }, { c: note("c") }))).toEqual(["c"]);
  });

  it("move with both ends", () => {
    expect(moveElement(arrow, 10, 20)).toMatchObject({ x: 60, start: { x: 60, y: 70 }, end: { x: 360, y: 70 } });
  });
});

describe("frames", () => {
  it("contain the items whose middle is inside, also through inner frames", () => {
    const outer = frame("outer", {});
    const inner = frame("inner", { x: 50, y: 50, width: 200, height: 200 });
    const inside = note("in", { x: 60, y: 60, width: 50, height: 50 });
    const edge = note("edge", { x: 390, y: 0, width: 100, height: 50 });
    const all = [outer, inner, inside, edge];
    expect(withContents([outer], all).map((el) => el.id).sort()).toEqual(["in", "inner", "outer"]);
    expect(withContents([inner], all).map((el) => el.id).sort()).toEqual(["in", "inner"]);
    expect(withContents([inside], all)).toEqual([inside]);
  });

  it("are hit at the title and border only", () => {
    const f = frame("f", {});
    expect(hitTest([f], { x: 200, y: -10 }, 5)).toBe(f);
    expect(hitTest([f], { x: 2, y: 200 }, 5)).toBe(f);
    expect(hitTest([f], { x: 200, y: 200 }, 5)).toBeNull();
  });
});

describe("drawings", () => {
  const line = Array.from({ length: 101 }, (_, i) => ({ x: 10 + i, y: 20 + Math.sin(i / 10) * 30 }));

  it("keep their shape with far fewer points", () => {
    const short = simplify(line, 0.6);
    expect(short.length).toBeLessThan(30);
    expect(short[0]).toEqual(line[0]);
    expect(short.at(-1)).toEqual(line.at(-1));
  });

  it("survive being stored relative to their box", () => {
    const el = { ...base, id: "d", type: "draw" as const, stroke: 3, ...fromPoints(line) };
    const back = toPoints(el);
    expect(back[50]!.x).toBeCloseTo(line[50]!.x, 1);
    expect(back[50]!.y).toBeCloseTo(line[50]!.y, 1);
    expect(hitTest([el], line[50]!, 4)).toBe(el);
    expect(hitTest([el], { x: 60, y: line[50]!.y + 25 }, 4)).toBeNull();
  });

  it("handle straight lines, which have no height", () => {
    const el = fromPoints([{ x: 0, y: 5 }, { x: 50, y: 5 }]);
    expect(el).toEqual({ x: 0, y: 5, width: 50, height: 1, points: [0, 0, 1, 0] });
  });
});

it("cards only get wider", () => {
  const link: CanvasElement = { ...base, id: "l", type: "link", x: 0, y: 0, width: 280, height: 64, url: "https://a.b/", title: "" };
  const same = <T,>(el: T) => el;
  expect(resizeElements([link], "e", 100, 50, same)[0]).toMatchObject({ width: 380, height: 64 });
  expect(resizeElements([link], "w", 500, 0, same)[0]).toMatchObject({ x: 100, width: 180 });
});

describe("to-do lists", () => {
  const items = [{ text: "one", done: true }, { text: "two", done: false }, { text: "three", done: true }];
  const edit = (text: string) => editTodo(items, text).map((i) => (i.done ? "x " : "- ") + i.text);

  it("keep ticks with their tasks, whatever is edited", () => {
    expect(edit("one\ntwo\nthree")).toEqual(["x one", "- two", "x three"]);
    expect(edit("new\none\ntwo\nthree")).toEqual(["- new", "x one", "- two", "x three"]);
    expect(edit("one\ntwo\n\nthree")).toEqual(["x one", "- two", "- ", "x three"]);
    expect(edit("one\nthree")).toEqual(["x one", "x three"]);
    expect(edit("one!\ntwo\nthree")).toEqual(["x one!", "- two", "x three"]);
    expect(edit("")).toEqual(["- "]);
  });

  it("give the tick to the right half when a task is split", () => {
    const joined = [{ text: "newone", done: true }];
    expect(editTodo(joined, "new\none", items).map((i) => i.done)).toEqual([false, true]);
    expect(editTodo([{ text: "one", done: true }], "one\n", items).map((i) => i.done)).toEqual([true, false]);
  });
});

describe("addresses", () => {
  it("accepts what people type", () => {
    expect(parseUrl("example.com")).toBe("https://example.com/");
    expect(parseUrl(" http://localhost:3000/a ")).toBe("http://localhost:3000/a");
    expect(parseUrl("localhost:3000")).toBe("https://localhost:3000/");
    expect(parseUrl("mailto:a@b.de")).toBe("mailto:a@b.de");
    expect(hostOf("https://www.example.com/x?y")).toBe("example.com");
  });

  it.each(["", "hello", "two words.com", "javascript:alert(1)", "data:text/html,x", "file:///c:/x", "JaVaScRiPt:alert(1)//a.b"])(
    "rejects %j",
    (text) => expect(parseUrl(text)).toBeNull(),
  );
});

describe("items from backups", () => {
  const box = { id: "x", canvasId: "c1", x: 0, y: 0, width: 10, height: 10, z: 0 };
  const parse = (raw: object) => parseElement({ ...box, ...raw }, (id) => (id === "song" ? "audio" : undefined));

  it("keeps locks, and the colours of frames and texts", () => {
    expect(parse({ type: "frame", title: "A", color: "rose", locked: true })).toMatchObject({ color: "rose", locked: true });
    expect(parse({ type: "text", text: "A", fontSize: 24, color: "sage" })).toMatchObject({ color: "sage" });
    expect(parse({ type: "frame", title: "A", color: "pink", locked: "yes" })).not.toHaveProperty("locked");
  });

  it("accepts every new type", () => {
    expect(parse({ type: "shape", kind: "ellipse", color: "sky" })).toMatchObject({ kind: "ellipse", color: "sky" });
    expect(parse({ ...arrow, extra: 1 })).toEqual(arrow);
    expect(parse({ type: "draw", points: [0, 0, 1, 1], stroke: 2 })).toMatchObject({ stroke: 2 });
    expect(parse({ type: "frame", title: "Ideas" })).toMatchObject({ title: "Ideas" });
    expect(parse({ type: "audio", assetId: "song", name: "Song", duration: 3 })).toMatchObject({ duration: 3 });
    expect(parse({ type: "todo", items: [{ text: "a", done: true }, { text: "b" }] })).toMatchObject({
      items: [{ text: "a", done: true }, { text: "b", done: false }],
    });
    expect(parse({ type: "link", url: "https://a.b/", title: "" })).toMatchObject({ url: "https://a.b/" });
  });

  it.each([
    { type: "link", url: "javascript:alert(1)", title: "" },
    { type: "shape", kind: "star" },
    { type: "todo", items: [] },
    { type: "todo", items: [{ done: true }] },
    { type: "draw", points: [0, 0, 1], stroke: 2 },
    { type: "draw", points: [0, 0, 1, "1"], stroke: 2 },
    { type: "arrow", start: { x: 0 }, end: { x: 1, y: 1 } },
    { type: "audio", assetId: "lost", name: "" },
  ])("rejects %j", (raw) => expect(() => parse(raw)).toThrow(BackupError));
});
