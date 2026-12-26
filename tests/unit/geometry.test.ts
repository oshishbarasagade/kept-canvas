import { describe, expect, it } from "vitest";
import { boundsOf, fitRect, layoutAround, MAX_ZOOM, MIN_SIZE, MIN_ZOOM, resizeRect, snap, toScreen, toWorld, zoomAt } from "@/lib/geometry";
import { hitTest } from "@/lib/hit";
import { resizeElements } from "@/lib/resize";
import { media, note } from "./helpers";

const view = { x: 130, y: -45, zoom: 1.7 };

describe("coordinates", () => {
  it("converts between screen and world without loss", () => {
    const p = toScreen(toWorld({ x: 321, y: 654 }, view), view);
    expect(p.x).toBeCloseTo(321);
    expect(p.y).toBeCloseTo(654);
  });

  it("keeps the point under the pointer in place while zooming", () => {
    const anchor = { x: 400, y: 300 };
    const before = toWorld(anchor, view);
    const after = toWorld(anchor, zoomAt(view, anchor, 0.4));
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("limits the zoom", () => {
    expect(zoomAt(view, { x: 0, y: 0 }, 1000).zoom).toBe(MAX_ZOOM);
    expect(zoomAt(view, { x: 0, y: 0 }, 0).zoom).toBe(MIN_ZOOM);
  });

  it("centres content without magnifying it", () => {
    const v = fitRect({ x: 1000, y: 1000, width: 100, height: 100 }, { width: 800, height: 600 });
    expect(v.zoom).toBe(1);
    expect(toScreen({ x: 1050, y: 1050 }, v)).toEqual({ x: 400, y: 300 });
  });
});

describe("hit testing", () => {
  it("finds the topmost element", () => {
    const els = [note("low", { x: 0, y: 0, z: 5 }), note("high", { x: 50, y: 50, z: 9 }), note("mid", { x: 50, y: 50, z: 7 })];
    expect(hitTest(els, { x: 60, y: 60 })?.id).toBe("high");
    expect(hitTest(els, { x: 5, y: 5 })?.id).toBe("low");
    expect(hitTest(els, { x: -5, y: 5 })).toBeNull();
  });
});

describe("resizing", () => {
  const same = <T,>(el: T) => el;
  const image = media("i", "a", { x: 100, y: 100, width: 300, height: 200 });

  it("keeps the aspect ratio and the opposite corner of an image", () => {
    const [el] = resizeElements([image], "nw", -150, -20, same);
    expect(el!.width / el!.height).toBeCloseTo(1.5);
    expect(el!.width).toBeGreaterThan(300);
    expect(el!.x + el!.width).toBeCloseTo(400);
    expect(el!.y + el!.height).toBeCloseTo(300);
  });

  it("never turns an image inside out", () => {
    const [el] = resizeElements([image], "se", -5000, -5000, same);
    expect(Math.min(el!.width, el!.height)).toBeCloseTo(MIN_SIZE);
  });

  it("resizes a note freely", () => {
    const [el] = resizeElements([note("n", { x: 0, y: 0 })], "se", 60, -40, same);
    expect(el).toMatchObject({ x: 0, y: 0, width: 300, height: 120 });
  });

  it("lets the text of a note grow from its corners, but not from its sides", () => {
    const start = note("n", { x: 0, y: 0 });
    const [large] = resizeElements([start], "se", 240, 160, same);
    expect(large).toMatchObject({ width: 480, height: 320, size: 2 });
    expect(resizeElements([large!], "se", -240, -160, same)[0]).toEqual(start);
    expect(resizeElements([large!], "e", 100, 0, same)[0]).toMatchObject({ width: 580, size: 2 });
    expect(resizeElements([start, { ...start, id: "m", x: 240 }], "se", 480, 160, same)[1]).toMatchObject({ x: 480, size: 2 });
  });

  it("holds the bottom edge when text stops a note from getting smaller", () => {
    const grow = <T extends { height: number }>(el: T) => ({ ...el, height: Math.max(el.height, 150) });
    const [el] = resizeElements([note("n", { x: 0, y: 0, height: 160 })], "ne", 0, 100, grow);
    expect(el!.y + el!.height).toBe(160);
  });

  it("scales a group around the fixed corner", () => {
    const group = [media("a", "x", { x: 0, y: 0, width: 100, height: 100 }), media("b", "x", { x: 200, y: 0, width: 100, height: 100 })];
    const [a, b] = resizeElements(group, "se", 300, 100, same);
    expect(a).toMatchObject({ x: 0, y: 0, width: 200, height: 200 });
    expect(b).toMatchObject({ x: 400, width: 200 });
  });

  it("changes only the width with side handles", () => {
    expect(resizeRect({ x: 0, y: 0, width: 100, height: 50 }, "w", 30, 99, false)).toEqual({ x: 30, y: 0, width: 70, height: 50 });
  });
});

describe("snapping", () => {
  const other = { x: 100, y: 100, width: 100, height: 100 };

  it("pulls the nearest edge into line and shows where", () => {
    const result = snap({ x: 104, y: 300, width: 60, height: 40 }, [other], 6);
    expect(result).toMatchObject({ x: -4, y: 0 });
    expect(result.guides).toEqual([{ axis: "x", at: 100, from: 100, to: 340 }]);
  });

  it("aligns centres", () => {
    const result = snap({ x: 133, y: 300, width: 40, height: 40 }, [other], 6);
    expect(result.x).toBe(-3);
    expect(result.guides).toMatchObject([{ axis: "x", at: 150 }]);
  });

  it("shows two lines, not three, for boxes of the same size", () => {
    const { guides } = snap({ x: 102, y: 300, width: 100, height: 40 }, [other], 6);
    expect(guides.map((g) => g.at)).toEqual([100, 200]);
  });

  it("leaves distant items alone", () => {
    expect(snap({ x: 500, y: 500, width: 33, height: 33 }, [other], 6)).toEqual({ x: 0, y: 0, guides: [] });
  });
});

it("lays out several files without overlap, centred on the drop point", () => {
  const rects = layoutAround(Array.from({ length: 6 }, () => ({ width: 100, height: 80 })), { x: 500, y: 500 });
  const b = boundsOf(rects)!;
  expect(b.y + b.height / 2).toBeCloseTo(500);
  expect(b.x + b.width / 2).toBeCloseTo(500);
  for (const [i, r] of rects.entries()) {
    for (const o of rects.slice(i + 1)) {
      expect(r.x + r.width <= o.x || o.x + o.width <= r.x || r.y + r.height <= o.y).toBe(true);
    }
  }
});
