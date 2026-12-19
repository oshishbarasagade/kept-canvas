import type { NoteColor, NoteElement } from "./types";

/** Looks of canvas items, shared by the screen, the text editor and image export. */
export const RADIUS = 6;

export const COLORS = {
  canvas: "#202127",
  ink: "#ecebe7",
  tile: "#2b2c32",
  faint: "#8b8a8e",
};

export const PAPER: Record<NoteColor, { label: string; fill: string; ink: string }> = {
  paper: { label: "Paper", fill: "#efeee9", ink: "#26272c" },
  sand: { label: "Sand", fill: "#efdfbb", ink: "#2d2820" },
  rose: { label: "Rose", fill: "#eccdc6", ink: "#302523" },
  sage: { label: "Sage", fill: "#cddbc8", ink: "#232a22" },
  sky: { label: "Sky", fill: "#c8d8e5", ink: "#20272d" },
  graphite: { label: "Graphite", fill: "#3a3b43", ink: "#ecebe7" },
};

export const paperOf = (note: NoteElement) => PAPER[note.color ?? "paper"];
