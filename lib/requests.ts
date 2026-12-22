import type { NoteColor, TodoItem } from "./types";

/**
 * How Claude changes a canvas: the MCP server puts a request into the connected folder, and the
 * app carries it out and removes it. So only the app ever writes to the workspace.
 */
export const INBOX = "inbox";
export const REQUEST_FORMAT = "kept-request";
export const REQUEST_VERSION = 1;
/** Names start with the time, so that requests are carried out in order. */
export const REQUEST_NAME = /^\d{13}-[\da-f-]{36}\.json$/;
/** The reason why a request was turned down, for the server to pick up. */
export const failedName = (name: string) => name.replace(/\.json$/, ".failed.txt");

export type NewItem = { id: string } & (
  | { type: "note"; text: string; color?: NoteColor }
  | { type: "text"; text: string }
  | { type: "todo"; items: TodoItem[]; color?: NoteColor }
  | { type: "link"; url: string; title: string }
  /** `file` is the name of a file next to the request. */
  | { type: "file"; file: string; name: string }
);

/** `was` is what Claude saw. If the user changed the item since, their version stays. */
export type ItemEdit = { id: string } & (
  | { type: "text"; was: string; text: string }
  | { type: "todo"; was: TodoItem[]; items: TodoItem[] }
);

export type CanvasRequest = {
  format: typeof REQUEST_FORMAT;
  version: number;
  canvasId: string;
  add: NewItem[];
  /** Puts a new frame with this title around the new items. */
  frame?: { id: string; title: string };
  edit: ItemEdit[];
};
