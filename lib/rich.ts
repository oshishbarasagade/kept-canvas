import { type CanvasElement, textOf } from "./types";

/** The simple formatting of notes: **bold**, "# " headings, "- " lists and [[links]]. */

export type Run = { text: string; bold?: true; link?: string };
export type Paragraph = { kind: "text" | "heading" | "bullet"; runs: Run[] };

const MARKS = /\*\*(\S(?:.*?\S)?)\*\*|\[\[([^[\]\n]+)\]\]/g;

function runsOf(line: string): Run[] {
  const runs: Run[] = [];
  let end = 0;
  for (const match of line.matchAll(MARKS)) {
    if (match.index > end) runs.push({ text: line.slice(end, match.index) });
    runs.push(match[1] ? { text: match[1], bold: true } : { text: match[2]!, link: match[2]! });
    end = match.index + match[0].length;
  }
  if (end < line.length || !runs.length) runs.push({ text: line.slice(end) });
  return runs;
}

export const parseRich = (text: string): Paragraph[] =>
  text.split("\n").map((line) => {
    const heading = /^#{1,3} +(?=\S)/.exec(line);
    if (heading) return { kind: "heading", runs: runsOf(line.slice(heading[0].length)) };
    const bullet = /^\s*[-*•] +(?=\S)/.exec(line);
    if (bullet) return { kind: "bullet", runs: runsOf(line.slice(bullet[0].length)) };
    return { kind: "text", runs: runsOf(line) };
  });

export const isRich = (text: string) =>
  parseRich(text).some((p) => p.kind !== "text" || p.runs.some((run) => run.bold || run.link));

/** The words without their marks. */
export const plainRich = (text: string) =>
  parseRich(text)
    .map((p) => (p.kind === "bullet" ? "• " : "") + p.runs.map((run) => run.text).join(""))
    .join("\n");

/** The words of an item as they are shown. */
export const wordsOf = (el: CanvasElement) => (el.type === "note" ? plainRich(el.text) : textOf(el));

export type Selection = { text: string; start: number; end: number };

/** Makes the selected words bold, or takes that away again. */
export function toggleBold({ text, start, end }: Selection): Selection {
  const picked = text.slice(start, end);
  // Marks only work right next to the words.
  const from = start + (picked.length - picked.trimStart().length);
  const to = Math.max(from, end - (picked.length - picked.trimEnd().length));
  const inside = text.slice(from, to);
  if (text.slice(from - 2, from) === "**" && text.slice(to, to + 2) === "**") {
    return { text: text.slice(0, from - 2) + inside + text.slice(to + 2), start: from - 2, end: to - 2 };
  }
  return { text: `${text.slice(0, from)}**${inside}**${text.slice(to)}`, start: from + 2, end: to + 2 };
}

/** Puts "# " or "- " in front of the selected lines, or takes it away if all have it. */
export function togglePrefix({ text, start, end }: Selection, prefix: "# " | "- "): Selection {
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const next = text.indexOf("\n", end);
  const to = next < 0 ? text.length : next;
  const lines = text.slice(from, to).split("\n");
  const all = lines.every((line) => line.startsWith(prefix));
  const changed = lines.map((line) => (all ? line.slice(2) : prefix + line.replace(/^(#{1,3}|[-*•]) /, ""))).join("\n");
  const after = from + changed.length;
  return { text: text.slice(0, from) + changed + text.slice(to), start: lines.length > 1 ? from : after, end: after };
}

/** Enter inside a list goes on with the list. On an empty point it ends the list. */
export function continueList({ text, start, end }: Selection): Selection | null {
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const mark = /^\s*[-*•] /.exec(text.slice(from, start))?.[0];
  if (!mark || start !== end) return null;
  if (text.slice(from, start) === mark && /^(\n|$)/.test(text.slice(end))) {
    return { text: text.slice(0, from) + text.slice(end), start: from, end: from };
  }
  const at = start + 1 + mark.length;
  return { text: `${text.slice(0, start)}\n${mark}${text.slice(end)}`, start: at, end: at };
}
