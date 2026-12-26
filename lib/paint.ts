import type Konva from "konva";
import { FRAME_TITLE } from "./hit";
import { controlOf } from "./connect";
import { columnFoot } from "./columns";
import { addDays, daysBetween, describeDue, firstWeekday } from "./dates";
import { EMOJI_FONT } from "./emoji-font";
import {
  ARROW_TEXT,
  arrowLabel,
  COUNTDOWN,
  dueWidth,
  LABEL,
  labelPlaces,
  layoutNote,
  noteFont,
  notePadding,
  LINE_HEIGHT,
  LINK,
  linkLayout,
  linkTitle,
  measure,
  MONEY,
  PLAN,
  TABLE,
  tableRows,
  TODO,
  todoRows,
  todoTextWidth,
} from "./measure";
import { formatMoney, monthName, monthOf, monthTotals, totalsOf, unpaidOf } from "./money";
import { activeHabits, describeStreak, firstDay, hueOf, HUES, isMet, minutesOf, ofHours, rangeOf, shareOf, streakOf, targetOf, totalsOn } from "./plan";
import { getState, nameOfCanvas } from "./store";
import { cardOf, FILL, fillOf, frameOf, MONEY_COLORS, type Look, lineColor, PAPER, paperOf, RADIUS } from "./style";
import type { AudioElement, CanvasElement, CountdownElement, LinkElement, NoteElement, Point, TodoElement } from "./types";
import { playerOf } from "./url";

export type Shape =
  | ({ kind: "Rect" } & Konva.RectConfig)
  | ({ kind: "Text" } & Konva.TextConfig)
  | ({ kind: "Line" } & Konva.LineConfig)
  | ({ kind: "Ellipse" } & Konva.EllipseConfig)
  | ({ kind: "Path" } & Konva.PathConfig);

export type AudioState = { playing: boolean; time: number; duration: number };

export function formatTime(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// Positions on the cards. Clicks use the same numbers as the drawing.
const PLAY = { x: 36, y: 36, radius: 18 };
const track = (el: AudioElement) => ({ x: 68, y: 49, width: Math.max(el.width - 68 - 20, 10) });

/** What a click at `p` on an audio card does: play, or jump to a part between 0 and 1. */
export function audioHit(el: AudioElement, p: Point): "toggle" | number | null {
  const x = p.x - el.x;
  const y = p.y - el.y;
  if (Math.hypot(x - PLAY.x, y - PLAY.y) <= PLAY.radius + 4) return "toggle";
  const bar = track(el);
  if (Math.abs(y - bar.y) > 10 || x < bar.x - 4 || x > bar.x + bar.width + 4) return null;
  return Math.max(0, Math.min(1, (x - bar.x) / bar.width));
}

/** Index of the task whose box is at `p`, or -1. */
export function todoHit(el: TodoElement, p: Point): number {
  if (p.x < el.x || p.x > el.x + TODO.padding + TODO.box - 4) return -1;
  const y = p.y - el.y;
  return todoRows(el).findIndex((row, i) => y >= row.top && y < row.top + row.height && el.items[i]!.text);
}

/** Index of the task whose date is at `p`, or -1. */
export function dueHit(el: TodoElement, p: Point): number {
  if (p.x < el.x + el.width - TODO.padding - dueWidth(el) + 6 || p.x > el.x + el.width - 4) return -1;
  const y = p.y - el.y;
  return todoRows(el).findIndex((row, i) => !!el.items[i]!.due && y >= row.top && y < row.top + row.height);
}

/** Name of the [[link]] at `p` in a note. */
export function noteHit(el: NoteElement, p: Point): string | null {
  const x = p.x - el.x - notePadding(el);
  const y = p.y - el.y - notePadding(el);
  const at = layoutNote(el)?.pieces.find(
    (piece) => piece.link && x >= piece.x && x <= piece.x + piece.width && y >= piece.y && y <= piece.y + piece.height,
  );
  return at?.link ?? null;
}

const BADGE = 27;
const LINK_RADIUS = 12;

/** What a click at `p` on a link does. Everything else on it just selects it. */
export function linkHit(el: LinkElement, p: Point): "open" | "play" | null {
  const { picture, info, address, titleTop, titleHeight } = linkLayout(el);
  const y = p.y - el.y;
  if (y < picture) {
    const near = Math.hypot(p.x - el.x - el.width / 2, y - picture / 2) <= BADGE + 6;
    return near && playerOf(el.url) ? "play" : null;
  }
  return info && y >= address - 4 && y <= titleTop + titleHeight ? "open" : null;
}

/** The part of a picture that fills a box without distorting it. */
export function cover(image: { width: number; height: number }, box: { width: number; height: number }) {
  const scale = Math.min(image.width / box.width, image.height / box.height);
  const width = box.width * scale;
  const height = box.height * scale;
  return { x: (image.width - width) / 2, y: (image.height - height) / 2, width, height };
}

/** Where the picture of a link goes, or null. It is drawn between `paint` and `paintOver`. */
export function linkPicture(el: CanvasElement) {
  if (el.type !== "link") return null;
  const { picture: height, info, captionHeight } = linkLayout(el);
  if (!height) return null;
  const below = info || captionHeight ? 0 : LINK_RADIUS;
  return {
    x: el.x,
    y: el.y,
    width: el.width,
    height,
    cornerRadius: [LINK_RADIUS, LINK_RADIUS, below, below],
    opacity: el.opacity ?? 1,
  };
}

/** Where the icon of a website goes, or null. */
export function iconPlace(el: LinkElement) {
  const { info, address } = linkLayout(el);
  if (!info) return null;
  return { x: el.x + LINK.padding, y: el.y + address, width: 16, height: 16, opacity: el.opacity ?? 1 };
}

/** The sign on top of the picture that a video can be played. */
export function paintOver(el: CanvasElement): Shape[] {
  const picture = linkPicture(el);
  if (!picture || el.type !== "link" || !playerOf(el.url)) return [];
  const at = { x: picture.x + picture.width / 2, y: picture.y + picture.height / 2 };
  const { opacity } = picture;
  return [
    { kind: "Ellipse", ...at, radiusX: BADGE, radiusY: BADGE, fill: "rgba(20,20,24,0.72)", opacity },
    { kind: "Path", ...at, data: PLAY_ICON, fill: "#ffffff", scaleX: 1.35, scaleY: 1.35, opacity },
  ];
}

const PLAY_ICON = "M-5 -7 L7 0 L-5 7 Z";
const PAUSE_ICON = "M-5.5 -6.5 H-2 V6.5 H-5.5 Z M2 -6.5 H5.5 V6.5 H2 Z";
const GLOBE_ICON =
  "M0 -8 A8 8 0 1 0 0 8 A8 8 0 1 0 0 -8 M-8 0 H8 M0 -8 C4.5 -4 4.5 4 0 8 M0 -8 C-4.5 -4 -4.5 4 0 8";

function arrowHead(from: Point, to: Point, size: number): number[] {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const wing = (turn: number) => [
    to.x - size * Math.cos(angle + turn),
    to.y - size * Math.sin(angle + turn),
  ];
  return [...wing(0.5), to.x, to.y, ...wing(-0.5)];
}

const BOARD_ICON = "M-7 -7 H-1 V1 H-7 Z M2 -7 H7 V-2 H2 Z M2 1 H7 V7 H2 Z M-7 4 H-1 V7 H-7 Z";

/** "120" and "days left". */
export function countdownWords({ date }: Pick<CountdownElement, "date">, today: string): [big: string, small: string] {
  const days = daysBetween(today, date);
  if (!days) return ["Today", ""];
  const count = Math.abs(days);
  return [count.toLocaleString(), `${count === 1 ? "day" : "days"} ${days > 0 ? "left" : "ago"}`];
}

/** The tags below an item. */
export function paintLabels(el: CanvasElement, look: Look): Shape[] {
  if (!el.labels) return [];
  return labelPlaces(el).flatMap(({ text, ...box }, i): Shape[] => {
    const { fill, ink } = PAPER[el.labels![i]!.color];
    return [
      { kind: "Rect", ...box, cornerRadius: LABEL.height / 2, fill, stroke: look.cardLine, strokeWidth: 1 },
      { kind: "Text", ...box, y: box.y + 1, align: "center", verticalAlign: "middle", wrap: "none", text, fill: ink,
        fontFamily: look.font, fontSize: LABEL.size, fontStyle: "600" },
    ];
  });
}

/** The shapes an item consists of. The screen and the image export both draw these. */
export function paint(el: CanvasElement, look: Look, audio?: AudioState): Shape[] {
  const shapes = shapesOf(el, look, audio);
  const { opacity = 1 } = el;
  return opacity === 1 ? shapes : shapes.map((shape) => ({ ...shape, opacity: (shape.opacity ?? 1) * opacity }));
}

function shapesOf(el: CanvasElement, look: Look, audio?: AudioState): Shape[] {
  const box = { x: el.x, y: el.y, width: el.width, height: el.height };
  const text = { fontFamily: look.font, lineHeight: LINE_HEIGHT };
  const oneLine = { ...text, wrap: "none", ellipsis: true };
  const card = (colors: { fill: string; line: string }): Shape => ({
    kind: "Rect",
    ...box,
    cornerRadius: 12,
    fill: colors.fill,
    stroke: colors.line,
    strokeWidth: 1,
  });

  switch (el.type) {
    case "note": {
      const paper = paperOf(el, look);
      const layout = layoutNote(el);
      const padding = notePadding(el);
      const dot = 2.3 * (el.size ?? 1);
      if (layout) {
        const x = el.x + padding;
        const y = el.y + padding;
        return [
          { kind: "Rect", ...box, cornerRadius: RADIUS, fill: paper.fill, stroke: paper.line, strokeWidth: 1 },
          ...layout.bullets.map((at): Shape => ({ kind: "Ellipse", x: x + at.x, y: y + at.y, radiusX: dot, radiusY: dot, fill: paper.ink })),
          ...layout.pieces.map((piece): Shape => ({
            kind: "Text",
            ...text,
            x: x + piece.x,
            y: y + piece.y,
            // Pieces of a line are measured already and must not wrap again.
            width: piece.width + 1,
            text: piece.text,
            fill: paper.ink,
            fontSize: piece.size,
            fontStyle: piece.bold ? "600" : "normal",
            textDecoration: piece.link ? "underline" : "",
          })),
        ];
      }
      return [
        { kind: "Rect", ...box, cornerRadius: RADIUS, fill: paper.fill, stroke: paper.line, strokeWidth: 1 },
        {
          kind: "Text",
          ...text,
          x: el.x + padding,
          y: el.y + padding,
          width: Math.max(el.width - padding * 2, 1),
          text: el.text || "Write a note…",
          opacity: el.text ? 1 : 0.4,
          fill: paper.ink,
          fontSize: noteFont(el),
        },
      ];
    }
    case "todo": {
      const paper = paperOf(el, look);
      const size = 16;
      const dates = dueWidth(el);
      const firstLine = look.noteSize * TODO.lineHeight;
      return [
        { kind: "Rect", ...box, cornerRadius: RADIUS, fill: paper.fill, stroke: paper.line, strokeWidth: 1 },
        ...todoRows(el).flatMap((row, i): Shape[] => {
          const { text: task, done, due, time, repeat } = el.items[i]!;
          const day = due ? describeDue(due, time, look.today, getState().clock) : null;
          const urgent = !done && !!day && day.state !== "later";
          const x = el.x + TODO.padding;
          const y = el.y + row.top + (firstLine - size) / 2;
          const faded = !task || done;
          return [
            {
              kind: "Rect",
              x,
              y,
              width: size,
              height: size,
              cornerRadius: 5,
              stroke: paper.ink,
              strokeWidth: 1.5,
              fill: done ? paper.ink : undefined,
              opacity: done ? 0.55 : 0.4,
            },
            ...(done
              ? [
                  {
                    kind: "Line",
                    points: [x + 4.2, y + 8.3, x + 7, y + 11, x + 11.8, y + 5.4],
                    stroke: paper.fill,
                    strokeWidth: 1.8,
                    lineCap: "round",
                    lineJoin: "round",
                  } as Shape,
                ]
              : []),
            {
              kind: "Text",
              ...text,
              lineHeight: TODO.lineHeight,
              x: x + TODO.box,
              y: el.y + row.top,
              width: todoTextWidth(el),
              text: task || (el.items.length === 1 ? "Add a task…" : ""),
              fill: paper.ink,
              fontSize: look.noteSize,
              opacity: faded ? 0.45 : 1,
              textDecoration: done ? "line-through" : "",
            },
            ...(day
              ? [
                  {
                    kind: "Rect",
                    x: el.x + el.width - TODO.padding - dates + 8,
                    y: el.y + row.top + (firstLine - 20) / 2,
                    width: dates - 8,
                    height: 20,
                    cornerRadius: 10,
                    // Today stands out most. What is late only has a red outline.
                    fill: urgent ? (day.state === "today" ? "#d9553b" : undefined) : `${paper.ink}14`,
                    stroke: urgent ? "#d9553b" : undefined,
                    strokeWidth: 1.3,
                    opacity: done ? 0.5 : 1,
                  } as Shape,
                  {
                    kind: "Text",
                    ...oneLine,
                    x: el.x + el.width - TODO.padding - dates + 10,
                    y: el.y + row.top + (firstLine - 20) / 2 + 1,
                    width: dates - 12,
                    height: 20,
                    align: "center",
                    verticalAlign: "middle",
                    text: repeat ? `↻ ${day.text}` : day.text,
                    fill: urgent && day.state === "today" ? "#ffffff" : paper.ink,
                    fontSize: 11.5,
                    fontStyle: urgent ? "600" : "normal",
                    opacity: done ? 0.5 : 1,
                  } as Shape,
                ]
              : []),
          ];
        }),
      ];
    }
    case "table": {
      const paper = paperOf(el, look);
      const rows = tableRows(el);
      const column = el.width / el.cells[0]!.length;
      const line = { fill: paper.ink, opacity: 0.14 };
      return [
        { kind: "Rect", ...box, cornerRadius: RADIUS, fill: paper.fill, stroke: paper.line, strokeWidth: 1 },
        { kind: "Rect", ...box, height: rows[0]!.height, cornerRadius: [RADIUS, RADIUS, 0, 0], fill: paper.ink, opacity: 0.06 },
        ...rows.slice(1).map((row): Shape => ({ kind: "Rect", x: el.x, y: el.y + row.top - 0.5, width: el.width, height: 1, ...line })),
        ...el.cells[0]!.slice(1).map((_, i): Shape => ({ kind: "Rect", x: el.x + column * (i + 1) - 0.5, y: el.y, width: 1, height: el.height, ...line })),
        ...rows.flatMap((row, i) =>
          el.cells[i]!.flatMap((cell, k): Shape[] =>
            cell
              ? [
                  {
                    kind: "Text",
                    ...text,
                    x: el.x + column * k + TABLE.x,
                    y: el.y + row.top + TABLE.y,
                    width: Math.max(column - TABLE.x * 2, 1),
                    text: cell,
                    fill: paper.ink,
                    fontSize: look.noteSize,
                    fontStyle: i ? "normal" : "600",
                  },
                ]
              : [],
          ),
        ),
      ];
    }
    case "board": {
      const colors = cardOf(el, look);
      const name = nameOfCanvas(el.target);
      const middle = el.y + el.height / 2;
      const words = { ...oneLine, x: el.x + 66, width: Math.max(el.width - 66 - 16, 10) };
      return [
        card(colors),
        { kind: "Rect", x: el.x + 14, y: middle - 20, width: 40, height: 40, cornerRadius: 10, fill: colors.title, opacity: 0.16 },
        { kind: "Path", x: el.x + 34, y: middle, data: BOARD_ICON, stroke: colors.title, strokeWidth: 1.6, lineJoin: "round" },
        { kind: "Text", ...words, y: middle - 20, text: name ?? "Deleted canvas", fill: name ? colors.ink : colors.muted, fontSize: 15, fontStyle: "600" },
        { kind: "Text", ...words, y: middle + 3, text: name ? "Double-click to open" : "No longer there", fill: colors.muted, fontSize: 12 },
      ];
    }
    case "emoji":
      // Where there is a picture of it, that is drawn instead.
      return [
        { kind: "Text", ...box, text: el.emoji, fontFamily: EMOJI_FONT, fontSize: el.width * 0.8, lineHeight: 1,
          align: "center", verticalAlign: "middle", wrap: "none", fill: look.ink },
      ];
    case "countdown": {
      const colors = cardOf(el, look);
      // Everything grows with the card.
      const k = el.width / COUNTDOWN.width;
      const line = { ...oneLine, x: el.x + 20 * k, width: el.width - 40 * k };
      const [big, small] = countdownWords(el, look.today);
      const { width } = measure(big, 50 * k, undefined, 1, "700");
      const date = new Date(`${el.date}T12:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
      return [
        { ...card(colors), cornerRadius: 14 * k },
        { kind: "Text", ...line, y: el.y + 17 * k, text: el.title || "Countdown", fill: colors.ink, fontSize: 14.5 * k, fontStyle: "600" },
        { kind: "Text", ...text, x: line.x - 2 * k, y: el.y + 45 * k, text: big, fill: colors.title, fontSize: 50 * k, fontStyle: "700", lineHeight: 1 },
        { kind: "Text", ...text, x: line.x + width + 7 * k, y: el.y + 68 * k, text: small, fill: colors.ink, fontSize: 15 * k },
        { kind: "Text", ...line, y: el.y + 104 * k, text: date, fill: colors.muted, fontSize: 12.5 * k },
      ];
    }
    case "money": {
      const colors = cardOf(el, look);
      const k = el.width / MONEY.width;
      const line = { ...oneLine, x: el.x + 20 * k, width: el.width - 40 * k };
      const month = monthOf(look.today);
      const { income, spent, left } = monthTotals(el, month);
      const due = totalsOf(unpaidOf(el.entries)).income;
      const most = Math.max(income, spent, 1);
      const big = formatMoney(left, el.currency);
      // Long amounts get smaller instead of being cut off.
      const size = Math.min(34 * k, (34 * k * line.width) / measure(big, 34 * k, undefined, 1, "700").width);
      const row = (label: string, amount: number, color: string, top: number): Shape[] => [
        { kind: "Text", ...line, y: el.y + top * k, text: label, fill: colors.muted, fontSize: 12.5 * k },
        { kind: "Text", ...line, y: el.y + top * k, align: "right", text: formatMoney(amount, el.currency), fill: colors.ink, fontSize: 12.5 * k, fontStyle: "600" },
        { kind: "Rect", x: line.x, y: el.y + (top + 20) * k, width: line.width, height: 4 * k, cornerRadius: 2 * k, fill: colors.ink, opacity: 0.1 },
        ...(amount ? [{ kind: "Rect" as const, x: line.x, y: el.y + (top + 20) * k, width: Math.max((line.width * amount) / most, 4 * k), height: 4 * k, cornerRadius: 2 * k, fill: color }] : []),
      ];
      return [
        { ...card(colors), cornerRadius: 14 * k },
        { kind: "Text", ...line, y: el.y + 16 * k, text: el.title || "Money", fill: colors.ink, fontSize: 14.5 * k, fontStyle: "600" },
        { kind: "Text", ...line, y: el.y + 37 * k, text: monthName(month), fill: colors.muted, fontSize: 12.5 * k },
        { kind: "Text", ...text, x: line.x, y: el.y + 61 * k + (34 * k - size) / 2, text: big, fill: colors.ink, fontSize: size, fontStyle: "700", lineHeight: 1 },
        { kind: "Text", ...line, y: el.y + 97 * k, text: el.entries.length ? `${left < 0 ? "more spent than earned" : "left this month"}${due ? ` · ${formatMoney(due, el.currency)} to be paid` : ""}` : "Double-click to add something",
          fill: colors.muted, fontSize: 12.5 * k },
        ...row("Income", income, MONEY_COLORS.in, 122),
        ...row("Expenses", spent, MONEY_COLORS.out, 151),
      ];
    }
    case "plan": {
      const colors = cardOf(el, look);
      const day = look.today;
      const k = el.width / PLAN.width;
      const line = { ...oneLine, x: el.x + 20 * k, width: el.width - 40 * k };
      const at = (y: number) => el.y + y * k;
      const habits = activeHabits(el);
      const streak = streakOf(el, day);
      const { done, plan, share } = totalsOn(el, day);
      const [value, rest] = ofHours(done, plan);
      const green = HUES[3];
      const head: Shape[] = [
        { ...card(colors), cornerRadius: 14 * k },
        { kind: "Text", ...line, y: at(16), text: el.title || "Habits", fill: colors.ink, fontSize: 14.5 * k, fontStyle: "600" },
        { kind: "Text", ...line, y: at(37), text: new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }), fill: colors.muted, fontSize: 12.5 * k },
      ];
      if (!habits.length) return [...head, { kind: "Text", ...line, y: at(74), text: "Double-click to add your habits", fill: colors.muted, fontSize: 12.5 * k }];

      const wide = measure(value, 32 * k, undefined, 1, "700").width;
      // The last weeks, one column for each, up to the one of today.
      const pitch = line.width / PLAN.weeks;
      const box = pitch - 2.2 * k;
      const from = addDays(rangeOf("week", day, firstWeekday())[0], -7 * (PLAN.weeks - 1));
      const top = PLAN.top + habits.length * PLAN.row + 14;
      const first = firstDay(el);
      return [
        ...head,
        ...(streak ? [{ kind: "Text" as const, ...line, y: at(17), align: "right", text: describeStreak(streak), fill: colors.muted, fontSize: 12.5 * k }] : []),
        { kind: "Text", ...text, x: line.x, y: at(62), text: value, fill: colors.ink, fontSize: 32 * k, fontStyle: "700", lineHeight: 1 },
        { kind: "Text", ...text, x: line.x + wide + 6 * k, y: at(74), text: rest, fill: colors.muted, fontSize: 13.5 * k },
        { kind: "Text", ...line, y: at(74), align: "right", text: `${Math.floor(share * 100)}%`, fill: colors.ink, fontSize: 13.5 * k, fontStyle: "600" },
        { kind: "Rect", x: line.x, y: at(104), width: line.width, height: 6 * k, cornerRadius: 3 * k, fill: colors.ink, opacity: 0.1 },
        ...(share ? [{ kind: "Rect" as const, x: line.x, y: at(104), width: Math.max(line.width * share, 6 * k), height: 6 * k, cornerRadius: 3 * k, fill: green }] : []),
        ...habits.flatMap((habit, i): Shape[] => {
          const y = PLAN.top + i * PLAN.row;
          const met = isMet(el, habit, day);
          const [got, need] = ofHours(minutesOf(el, habit, day), targetOf(el, habit, day));
          return [
            { kind: "Rect", x: line.x, y: at(y + 3), width: 10 * k, height: 10 * k, cornerRadius: 3 * k, fill: hueOf(habit), opacity: 0.25 + 0.75 * shareOf(el, habit, day) },
            { kind: "Text", ...line, x: line.x + 19 * k, width: line.width - 110 * k, y: at(y), text: habit.name, fill: colors.ink, fontSize: 13 * k },
            { kind: "Text", ...line, y: at(y), align: "right", text: `${got} ${need}`, fill: met ? colors.ink : colors.muted, fontSize: 12.5 * k, fontStyle: met ? "600" : "normal" },
          ];
        }),
        ...Array.from({ length: PLAN.weeks * 7 }, (_, i): Shape | null => {
          const date = addDays(from, i);
          if (date > day) return null;
          const part = date < first ? 0 : totalsOn(el, date).share;
          return { kind: "Rect", x: line.x + Math.floor(i / 7) * pitch, y: at(top) + (i % 7) * pitch, width: box, height: box, cornerRadius: 2.5 * k,
            fill: part ? green : colors.ink, opacity: part ? 0.25 + 0.75 * part : 0.08 };
        }).filter((shape) => shape !== null),
      ];
    }
    case "text":
      return [
        {
          kind: "Text",
          ...text,
          x: el.x,
          y: el.y,
          width: el.width,
          wrap: el.autoWidth ? "none" : "word",
          text: el.text,
          fill: lineColor(el.color, look),
          fontSize: el.fontSize,
        },
      ];
    case "shape": {
      const line = lineColor(el.color, look);
      const style = { stroke: line, strokeWidth: el.stroke ?? 2, fill: fillOf(el.color, el.fill ?? FILL.shape, look) };
      if (el.kind === "ellipse") {
        const rx = el.width / 2;
        const ry = el.height / 2;
        return [{ kind: "Ellipse", x: el.x + rx, y: el.y + ry, radiusX: rx, radiusY: ry, ...style }];
      }
      const round = el.kind === "rounded" ? Math.min(24, Math.min(el.width, el.height) / 3) : 2;
      return [{ kind: "Rect", ...box, cornerRadius: round, ...style }];
    }
    case "arrow": {
      const width = el.stroke ?? 2;
      const style = {
        stroke: lineColor(el.color, look),
        strokeWidth: width,
        lineCap: "round",
        lineJoin: "round",
      } as const;
      const side = controlOf(el);
      const { start, end } = el;
      const third = (p: Point, q: Point) => [p.x + ((q.x - p.x) * 2) / 3, p.y + ((q.y - p.y) * 2) / 3];
      const line: Shape = side
        ? { kind: "Line", bezier: true, points: [start.x, start.y, ...third(start, side), ...third(end, side), end.x, end.y], ...style }
        : { kind: "Line", points: [start.x, start.y, end.x, end.y], ...style };
      const place = arrowLabel(el);
      const words: Shape[] = place
        ? [
            { kind: "Rect", ...place, cornerRadius: 6, fill: look.background },
            { kind: "Text", ...text, ...place, y: place.y + 3, height: undefined, align: "center", wrap: "none", text: el.text, fill: style.stroke, fontSize: ARROW_TEXT },
          ]
        : [];
      if (!el.head) return [line, ...words];
      const size = Math.min(9 + width * 2, Math.hypot(el.end.x - el.start.x, el.end.y - el.start.y) / 2);
      return [line, { kind: "Line", points: arrowHead(side ?? el.start, el.end, size), ...style }, ...words];
    }
    case "draw":
      return [
        {
          kind: "Line",
          x: el.x,
          y: el.y,
          points: el.points.map((n, i) => n * (i % 2 ? el.height : el.width)),
          stroke: lineColor(el.color, look),
          strokeWidth: el.stroke,
          tension: 0.35,
          lineCap: "round",
          lineJoin: "round",
        },
      ];
    case "frame": {
      const colors = frameOf(el, look);
      return [
        {
          kind: "Rect",
          ...box,
          cornerRadius: 10,
          fill: colors.fill,
          stroke: colors.line,
          strokeWidth: 1,
          strokeScaleEnabled: false,
        },
        {
          kind: "Text",
          ...oneLine,
          x: el.x + 2,
          y: el.y - FRAME_TITLE + 2,
          width: el.width,
          text: el.title,
          fill: colors.title,
          fontSize: 13,
        },
        ...(el.stack && !el.locked
          ? [{ kind: "Text" as const, ...oneLine, ...columnFoot(el), align: "center", verticalAlign: "middle", text: "+  Add card", fill: look.muted, fontSize: 13 }]
          : []),
      ];
    }
    case "link": {
      const colors = cardOf(el, look);
      const at = linkLayout(el);
      const x = el.x + LINK.padding;
      const block = { ...text, x, width: at.width, lineHeight: LINK.lineHeight, wrap: "word", ellipsis: true };
      const shapes: Shape[] = [card(colors)];
      if (at.info) {
        if (!el.preview?.icon) {
          shapes.push({ kind: "Path", x: x + 8, y: el.y + at.address + 8, data: GLOBE_ICON, stroke: colors.muted, strokeWidth: 1.3 });
        }
        shapes.push(
          { kind: "Text", ...oneLine, x: x + 27, y: el.y + at.address - 1, width: Math.max(at.width - 27, 10), text: el.url, fill: colors.muted, fontSize: 12.5 },
          { kind: "Text", ...block, y: el.y + at.titleTop, height: at.titleHeight, text: linkTitle(el), fill: colors.title, fontSize: LINK.title, fontStyle: "600" },
        );
      }
      if (at.textHeight) {
        shapes.push({ kind: "Text", ...block, y: el.y + at.textTop, height: at.textHeight, text: el.preview!.description, fill: colors.muted, fontSize: LINK.text });
      }
      if (at.captionHeight) {
        if (at.info) shapes.push({ kind: "Rect", x, y: el.y + at.captionTop - 10, width: at.width, height: 1, fill: colors.ink, opacity: 0.1 });
        shapes.push({ kind: "Text", ...block, y: el.y + at.captionTop, height: at.captionHeight, text: el.caption!, fill: colors.ink, fontSize: LINK.text });
      }
      return shapes;
    }
    case "audio": {
      const colors = cardOf(el, look);
      const { playing = false, time = 0, duration = el.duration } = audio ?? {};
      const bar = track(el);
      const done = duration ? Math.min(1, time / duration) : 0;
      const at = { x: el.x + bar.x, y: el.y + bar.y - 1.5, height: 3, cornerRadius: 1.5, fill: colors.ink };
      return [
        card(colors),
        { kind: "Ellipse", x: el.x + PLAY.x, y: el.y + PLAY.y, radiusX: PLAY.radius, radiusY: PLAY.radius, fill: colors.ink },
        { kind: "Path", x: el.x + PLAY.x, y: el.y + PLAY.y, data: playing ? PAUSE_ICON : PLAY_ICON, fill: colors.fill },
        { kind: "Text", ...oneLine, x: el.x + 68, y: el.y + 16, width: Math.max(el.width - 68 - 96, 10), text: el.name, fill: colors.ink, fontSize: 13 },
        {
          kind: "Text",
          ...text,
          x: el.x + el.width - 20 - 90,
          y: el.y + 17,
          width: 90,
          align: "right",
          text: time ? `${formatTime(time)} / ${formatTime(duration)}` : duration ? formatTime(duration) : "",
          fill: colors.muted,
          fontSize: 11.5,
        },
        { kind: "Rect", ...at, width: bar.width, opacity: 0.16 },
        ...(done ? [{ kind: "Rect", ...at, width: Math.max(bar.width * done, 3) } as Shape] : []),
      ];
    }
    default:
      return [];
  }
}
