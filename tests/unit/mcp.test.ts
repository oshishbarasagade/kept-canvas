import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { createManifest } from "@/lib/backup";
import { DEFAULT_SETTINGS, START_VIEW, type CanvasElement } from "@/lib/types";
import { describe as say, formatTime, matches, outline, page } from "@/mcp/describe";
import { findCanvas, findItem, openWorkspace } from "@/mcp/workspace";
import { media, note, PNG } from "./helpers";

const canvas = (id: string, name: string) => ({ id, name, createdAt: 1, viewport: START_VIEW });
const picture = {
  id: "a1", kind: "image" as const, name: "Beach.png", mime: "image/png",
  size: PNG.length, width: 600, height: 400, path: "assets/images/Beach-a1.png",
};
const base = { canvasId: "c1", width: 100, height: 100, z: 1 };

const made: string[] = [];
async function newFolder() {
  // One level deeper, so that a file next to the workspace stays inside as well.
  const top = await mkdtemp(join(tmpdir(), "kept-test-"));
  made.push(top);
  await mkdir(join(top, "folder"));
  return join(top, "folder");
}
afterAll(() => Promise.all(made.map((path) => rm(path, { recursive: true, force: true }))));

async function folderWith(elements: unknown[], assets = [picture], at = "") {
  const root = await newFolder();
  const put = async (path: string, data: string | Uint8Array) => {
    await mkdir(dirname(join(root, at, path)), { recursive: true });
    await writeFile(join(root, at, path), data);
  };
  const canvases = [canvas("c1", "Ideas"), canvas("c2", "Ideas for later")];
  await put("elements.json", JSON.stringify(elements));
  await put("canvases.json", JSON.stringify(canvases));
  await put("settings.json", JSON.stringify({ ...DEFAULT_SETTINGS, currentCanvasId: "c2" }));
  await put("manifest.json", JSON.stringify({ ...createManifest([], canvases, assets), revision: "r1" }));
  await put("assets/images/Beach-a1.png", PNG);
  return { root, put };
}

describe("reading the connected folder", () => {
  it("reads items, media and the open canvas", async () => {
    const { root } = await folderWith([note("n1"), media("m1", "a1")]);
    const ws = await openWorkspace(root);
    expect(ws.elements.map((el) => el.id)).toEqual(["n1", "m1"]);
    expect(ws.media.get("a1")!.file).toMatch(/Beach-a1\.png$/);
    expect(findCanvas(ws).name).toBe("Ideas for later");
    expect(findCanvas(ws, "ideas").id).toBe("c1");
    expect(() => findCanvas(ws, "idea")).toThrow("Several canvases");
    expect(() => findCanvas(ws, "Work")).toThrow("no canvas “Work”");
    const isImage = (el: CanvasElement): el is CanvasElement => el.type === "image";
    expect(findItem(ws, "beach", isImage, "image").id).toBe("m1");
    expect(() => findItem(ws, "", isImage, "image")).toThrow("no image");
  });

  it("finds the workspace in a folder below the chosen one", async () => {
    const { root } = await folderWith([note("n1")], [picture], "My Workspace");
    expect((await openWorkspace(root)).folder).toBe(join(root, "My Workspace"));
  });

  it("leaves out damaged items and media outside the folder", async () => {
    const outside = { ...picture, id: "a2", path: "../secret.png" };
    const { root, put } = await folderWith([note("n1"), { id: "x" }, media("m2", "a2")], [picture, outside]);
    await put("../secret.png", PNG);
    const ws = await openWorkspace(root);
    expect(ws.elements.map((el) => el.id)).toEqual(["n1"]);
    expect(ws.skipped).toBe(2);
    expect(ws.media.has("a2")).toBe(false);
  });

  it("explains what to do without a folder", async () => {
    await expect(openWorkspace("")).rejects.toThrow("Connect a folder");
    await expect(openWorkspace(join(tmpdir(), "kept-nowhere"))).rejects.toThrow("doesn’t exist");
    await expect(openWorkspace(await newFolder())).rejects.toThrow("no Kept workspace");
  });

  it("waits while a file is being replaced", async () => {
    const { root, put } = await folderWith([note("n1")]);
    await put("elements.json", "[");
    setTimeout(() => void put("elements.json", JSON.stringify([note("n2")])), 300);
    expect((await openWorkspace(root)).elements[0]!.id).toBe("n2");
  });
});

describe("text for Claude", () => {
  it("puts the contents of frames below them, in reading order, and arrows last", async () => {
    const { root } = await folderWith([
      { ...base, id: "arrow", type: "arrow", x: 0, y: 0, start: { x: 0, y: 0 }, end: { x: 9, y: 9 }, startId: "b", endId: "a", head: true },
      note("b", { x: 400, y: 5, text: "Right" }),
      { ...base, id: "f", type: "frame", x: 0, y: 500, width: 900, height: 600, title: "Plan" },
      note("in", { x: 50, y: 550, text: "Inside" }),
      note("a", { x: 0, y: 10, text: "Left" }),
    ]);
    const ws = await openWorkspace(root);
    expect(outline(ws.elements).map(({ el, depth }) => `${depth}${el.id}`)).toEqual(["0a", "0b", "0f", "1in", "0arrow"]);
    expect(say(ws, ws.elements[0]!)).toBe("- arrow [arrow]: “Right” (note [b]) → “Left” (note [a])");
    expect(matches(ws, ws.elements[3]!, "SIDE in")).toBe(true);
    expect(matches(ws, ws.elements[3]!, "inside out")).toBe(false);
  });

  it("splits long answers without losing anything", () => {
    const blocks = Array.from({ length: 5 }, (_, i) => String(i).repeat(12_000));
    expect(page(blocks, 0)).toContain("3 more. Continue with offset 2.");
    expect(page(blocks, 4)).toBe(blocks[4]);
    expect(page(["x".repeat(50_000), "y"], 0)).toContain("Continue with offset 1.");
  });

  it("formats times", () => {
    expect([0, 5, 59.96, 61.5, 600].map(formatTime)).toEqual(["0:00", "0:05", "1:00", "1:01.5", "10:00"]);
  });
});
