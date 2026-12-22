import type Konva from "konva";
import { FRAME_TITLE } from "./hit";
import { LINE_HEIGHT, NOTE, TODO, todoRows, todoTextWidth } from "./measure";
import { frameOf, type Look, lineColor, paperOf, RADIUS } from "./style";
import type { AudioElement, CanvasElement, LinkElement, Point, TodoElement } from "./types";
import { hostOf } from "./url";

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

/** Whether `p` is on the arrow that opens a link. */
export const linkHit = (el: LinkElement, p: Point) => p.x >= el.x + el.width - 48;

const PLAY_ICON = "M-5 -7 L7 0 L-5 7 Z";
const PAUSE_ICON = "M-5.5 -6.5 H-2 V6.5 H-5.5 Z M2 -6.5 H5.5 V6.5 H2 Z";
const GLOBE_ICON =
  "M0 -8 A8 8 0 1 0 0 8 A8 8 0 1 0 0 -8 M-8 0 H8 M0 -8 C4.5 -4 4.5 4 0 8 M0 -8 C-4.5 -4 -4.5 4 0 8";
const OPEN_ICON = "M-4.5 4.5 L4.5 -4.5 M-3 -4.5 H4.5 V3";

function arrowHead(from: Point, to: Point, size: number): number[] {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const wing = (turn: number) => [
    to.x - size * Math.cos(angle + turn),
    to.y - size * Math.sin(angle + turn),
  ];
  return [...wing(0.5), to.x, to.y, ...wing(-0.5)];
}

/** The shapes an item consists of. The screen and the image export both draw these. */
export function paint(el: CanvasElement, look: Look, audio?: AudioState): Shape[] {
  const box = { x: el.x, y: el.y, width: el.width, height: el.height };
  const text = { fontFamily: look.font, lineHeight: LINE_HEIGHT };
  const oneLine = { ...text, wrap: "none", ellipsis: true };
  const card: Shape = {
    kind: "Rect",
    ...box,
    cornerRadius: 12,
    fill: look.card,
    stroke: look.cardLine,
    strokeWidth: 1,
  };

  switch (el.type) {
    case "note": {
      const paper = paperOf(el, look);
      return [
        { kind: "Rect", ...box, cornerRadius: RADIUS, fill: paper.fill, stroke: paper.line, strokeWidth: 1 },
        {
          kind: "Text",
          ...text,
          x: el.x + NOTE.padding,
          y: el.y + NOTE.padding,
          width: Math.max(el.width - NOTE.padding * 2, 1),
          text: el.text || "Write a note…",
          opacity: el.text ? 1 : 0.4,
          fill: paper.ink,
          fontSize: look.noteSize,
        },
      ];
    }
    case "todo": {
      const paper = paperOf(el, look);
      const size = 16;
      const firstLine = look.noteSize * TODO.lineHeight;
      return [
        { kind: "Rect", ...box, cornerRadius: RADIUS, fill: paper.fill, stroke: paper.line, strokeWidth: 1 },
        ...todoRows(el).flatMap((row, i): Shape[] => {
          const { text: task, done } = el.items[i]!;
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
          ];
        }),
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
      const style = { stroke: line, strokeWidth: 2, fill: `${line}1a` };
      if (el.kind === "ellipse") {
        const rx = el.width / 2;
        const ry = el.height / 2;
        return [{ kind: "Ellipse", x: el.x + rx, y: el.y + ry, radiusX: rx, radiusY: ry, ...style }];
      }
      const round = el.kind === "rounded" ? Math.min(24, Math.min(el.width, el.height) / 3) : 2;
      return [{ kind: "Rect", ...box, cornerRadius: round, ...style }];
    }
    case "arrow": {
      const style = {
        stroke: lineColor(el.color, look),
        strokeWidth: 2,
        lineCap: "round",
        lineJoin: "round",
      } as const;
      const line: Shape = { kind: "Line", points: [el.start.x, el.start.y, el.end.x, el.end.y], ...style };
      if (!el.head) return [line];
      const size = Math.min(13, Math.hypot(el.end.x - el.start.x, el.end.y - el.start.y) / 2);
      return [line, { kind: "Line", points: arrowHead(el.start, el.end, size), ...style }];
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
      ];
    }
    case "link": {
      const middle = el.y + el.height / 2;
      const host = hostOf(el.url);
      const width = Math.max(el.width - 62 - 48, 10);
      const line = { ...oneLine, x: el.x + 62, width };
      const icon = { stroke: look.muted, strokeWidth: 1.4, lineCap: "round", lineJoin: "round" } as const;
      const title: Shape = { kind: "Text", ...line, text: el.title || host, fill: look.ink, fontSize: 14 };
      return [
        card,
        { kind: "Ellipse", x: el.x + 34, y: middle, radiusX: 17, radiusY: 17, fill: look.ink, opacity: 0.07 },
        { kind: "Path", x: el.x + 34, y: middle, data: GLOBE_ICON, ...icon },
        { ...title, y: el.title ? el.y + 13 : middle - 10 },
        ...(el.title
          ? [{ kind: "Text", ...line, y: el.y + 34, text: host, fill: look.muted, fontSize: 12 } as Shape]
          : []),
        { kind: "Path", x: el.x + el.width - 24, y: middle, data: OPEN_ICON, ...icon },
      ];
    }
    case "audio": {
      const { playing = false, time = 0, duration = el.duration } = audio ?? {};
      const bar = track(el);
      const done = duration ? Math.min(1, time / duration) : 0;
      const at = { x: el.x + bar.x, y: el.y + bar.y - 1.5, height: 3, cornerRadius: 1.5, fill: look.ink };
      return [
        card,
        { kind: "Ellipse", x: el.x + PLAY.x, y: el.y + PLAY.y, radiusX: PLAY.radius, radiusY: PLAY.radius, fill: look.ink },
        { kind: "Path", x: el.x + PLAY.x, y: el.y + PLAY.y, data: playing ? PAUSE_ICON : PLAY_ICON, fill: look.card },
        { kind: "Text", ...oneLine, x: el.x + 68, y: el.y + 16, width: Math.max(el.width - 68 - 96, 10), text: el.name, fill: look.ink, fontSize: 13 },
        {
          kind: "Text",
          ...text,
          x: el.x + el.width - 20 - 90,
          y: el.y + 17,
          width: 90,
          align: "right",
          text: time ? `${formatTime(time)} / ${formatTime(duration)}` : duration ? formatTime(duration) : "",
          fill: look.muted,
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
