import { beforeEach, describe, expect, it, vi } from "vitest";
import { beginEdit, commit, connectPersistence, createAndEdit, deleteSelection, endEdit, getState, initialState, recordHistory, redo, select, undo, updateLive, useStore } from "@/lib/store";
import type { Changes } from "@/lib/types";
import { note } from "./helpers";

const saved = vi.fn<(changes: Changes, immediate: boolean) => void>();
const ids = () => Object.keys(getState().elements);

beforeEach(() => {
  useStore.setState(initialState, true);
  saved.mockClear();
  connectPersistence({ elements: saved, settings: () => {}, view: () => {} });
});

describe("undo and redo", () => {
  it("treats a whole drag as one step and saves every result", () => {
    const start = note("a", { x: 0 });
    commit({ a: start });
    for (let x = 1; x <= 50; x++) updateLive({ a: { ...start, x } });
    recordHistory({ a: start });
    undo();
    expect(getState().elements.a!.x).toBe(0);
    expect(saved).toHaveBeenLastCalledWith({ a: start }, true);
    redo();
    expect(getState().elements.a!.x).toBe(50);
  });

  it("restores deleted elements", () => {
    commit({ a: note("a"), b: note("b"), c: note("c") });
    select(["a", "b"]);
    deleteSelection();
    expect(ids()).toEqual(["c"]);
    expect(getState().selection).toEqual([]);
    expect(saved).toHaveBeenLastCalledWith({ a: null, b: null }, true);
    undo();
    expect(ids().sort()).toEqual(["a", "b", "c"]);
  });

  it("ignores gestures that change nothing", () => {
    commit({ a: note("a") });
    recordHistory({ a: note("a") });
    expect(getState().past).toHaveLength(1);
  });

  it("drops redo steps after a new change", () => {
    commit({ a: note("a") });
    undo();
    commit({ b: note("b") });
    expect(getState().future).toHaveLength(0);
  });
});

describe("editing", () => {
  it("makes creating and typing a single step", () => {
    const el = note("a", { text: "" });
    createAndEdit(el);
    updateLive({ a: { ...el, text: "Hi" } });
    endEdit();
    expect(getState().past).toHaveLength(1);
    undo();
    expect(ids()).toEqual([]);
    redo();
    expect(getState().elements.a).toMatchObject({ text: "Hi" });
  });

  it("removes text that was left empty, without a trace in the history", () => {
    createAndEdit({ ...note("t"), type: "text", text: "", fontSize: 24, autoWidth: true });
    endEdit();
    expect(ids()).toEqual([]);
    expect(getState().past).toHaveLength(0);
    expect(saved).toHaveBeenLastCalledWith({ t: null }, false);
  });

  it("can undo an edit of an existing note", () => {
    commit({ a: note("a", { text: "before" }) });
    beginEdit("a");
    updateLive({ a: note("a", { text: "after" }) });
    endEdit();
    undo();
    expect(getState().elements.a).toMatchObject({ text: "before" });
  });
});
