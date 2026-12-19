import { WorkspaceDB } from "@/lib/db";
import type { Asset, MediaElement, NoteElement } from "@/lib/types";

let counter = 0;
export const freshDb = () => new WorkspaceDB(`test-${++counter}`);

export const note = (id: string, patch: Partial<NoteElement> = {}): NoteElement => ({
  id, canvasId: "c1", type: "note", x: 10, y: -20, width: 240, height: 160, z: 1, text: `Note ${id}`, ...patch,
});

export const media = (id: string, assetId: string, patch: Partial<MediaElement> = {}): MediaElement => ({
  id, canvasId: "c1", type: "image", assetId, x: 0, y: 0, width: 300, height: 200, z: 2, ...patch,
});

export const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
export const WEBM = Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 9, 8, 7, 6, 5]);
export const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));

export function asset(id: string, kind: "image" | "video" = "image", data = kind === "image" ? PNG : WEBM): Asset {
  const mime = kind === "image" ? "image/png" : "video/webm";
  return {
    id, kind, mime, name: `${id}.file`, size: data.byteLength, width: 600, height: 400,
    blob: new Blob([data as BlobPart], { type: mime }),
  };
}
