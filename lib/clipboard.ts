import { pasteElements, pasteText, selectedWithContents } from "./actions";
import { db } from "./db";
import { toWorld } from "./geometry";
import { deleteSelection, getState, toast } from "./store";
import { type Point, textOf } from "./types";
import { addFiles } from "./workspace";

const CLIPBOARD_TYPE = "application/x-kept+json";

/**
 * The items copied last. Other apps get a picture or text instead, which would lose the
 * original file. As long as this window was not left, nothing else can have been copied.
 */
let copied: string | null = null;

export const forgetCopied = () => {
  copied = null;
};

/** Puts the selection on the clipboard, for this app and in a form that others understand. */
export function copySelection(data: DataTransfer): boolean {
  const els = selectedWithContents();
  if (!els.length) return false;
  copied = JSON.stringify(els);
  data.setData(CLIPBOARD_TYPE, copied);
  const text = els.map(textOf).filter(Boolean).join("\n\n");
  if (text) data.setData("text/plain", text);
  if (els.length === 1 && els[0]!.type === "image") void copyPicture(els[0]!.assetId);
  return true;
}

/** Lets a single image be pasted into other apps. They only accept PNG. */
async function copyPicture(assetId: string) {
  if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) return;
  const picture = async () => {
    const asset = await db.assets.get(assetId);
    if (!asset) throw new Error("Missing asset");
    const bitmap = await createImageBitmap(asset.blob);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
    bitmap.close();
    return new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Too large"))), "image/png"),
    );
  };
  // Without this, the image can still be pasted here.
  await navigator.clipboard.write([new ClipboardItem({ "image/png": picture() })]).catch(() => {});
}

/** Copies or cuts for the menu. This raises the same event as the keyboard. */
export const runCopy = (command: "copy" | "cut") => {
  document.execCommand(command);
};

/** Handles the browser's copy and cut events. */
export function onCopyEvent(event: ClipboardEvent) {
  if (!event.clipboardData || !copySelection(event.clipboardData)) return;
  event.preventDefault();
  if (event.type === "cut") deleteSelection();
}

/** Pastes what the browser hands over. `at` is a position on the screen. */
export function pasteFrom(data: DataTransfer, at: Point) {
  const world = toWorld(at, getState().viewport);
  const files = [...data.files];
  const text = data.getData("text/plain");
  const items = data.getData(CLIPBOARD_TYPE) || copied;
  if (items) void pasteElements(items, world);
  // Office apps add a picture of copied text. The text is what is wanted.
  else if (files.length && !data.types.includes("text/rtf")) void addFiles(files, at);
  else if (text.trim()) pasteText(text, world);
}

/** Pastes from the menu, where the browser hands nothing over and has to be asked. */
export async function pasteFromMenu(at: Point) {
  const world = toWorld(at, getState().viewport);
  if (copied) return pasteElements(copied, world);
  const keys = "Press Ctrl+V (⌘V on a Mac) to paste here.";
  let items: ClipboardItem[];
  try {
    items = await navigator.clipboard.read();
  } catch {
    return toast(`The browser didn’t allow access to the clipboard. ${keys}`);
  }
  for (const item of items) {
    const image = item.types.find((type) => type.startsWith("image/"));
    if (image) {
      const blob = await item.getType(image);
      return addFiles([new File([blob], "Pasted image.png", { type: image })], at);
    }
    if (item.types.includes("text/plain")) {
      const text = await (await item.getType("text/plain")).text();
      if (text.trim()) return pasteText(text, world);
    }
  }
  // Files copied in a folder are only handed over for the keyboard shortcut.
  toast(`For files, use the keyboard. ${keys}`);
}
