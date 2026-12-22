import type Konva from "konva";
import { FRAME_TITLE } from "./hit";
import { LINE_HEIGHT, LINK, linkLayout, NOTE, TODO, todoRows, todoTextWidth } from "./measure";
import { cardOf, FILL, fillOf, frameOf, type Look, lineColor, paperOf, RADIUS } from "./style";
import type { AudioElement, CanvasElement, LinkElement, Point, TodoElement } from "./types";
import { hostOf, playerOf } from "./url";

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

const BADGE = 27;

/** What a click at `p` on a link does. Everything else on it just selects it. */
export function linkHit(el: LinkElement, p: Point): "open" | "play" | null {
  if (!el.preview) return p.x >= el.x + el.width - 48 ? "open" : null;
  const { picture, address, titleTop, titleHeight } = linkLayout(el);
  const y = p.y - el.y;
  if (y < picture) {
    const near = Math.hypot(p.x - el.x - el.width / 2, y - picture / 2) <= BADGE + 6;
    return near && playerOf(el.url) ? "play" : null;
  }
  return y >= address - 4 && y <= titleTop + titleHeight ? "open" : null;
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
  if (el.type !== "link" || !el.preview || !el.assetId) return null;
  return {
    x: el.x,
    y: el.y,
    width: el.width,
    height: linkLayout(el).picture,
    cornerRadius: [12, 12, 0, 0],
    opacity: el.opacity ?? 1,
  };
}

/** Where the icon of a website goes. */
export const iconPlace = (el: LinkElement) => ({
  x: el.x + LINK.padding,
  y: el.y + linkLayout(el).address,
  width: 16,
  height: 16,
  opacity: el.opacity ?? 1,
});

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
const OPEN_ICON = "M-4.5 4.5 L4.5 -4.5 M-3 -4.5 H4.5 V3";

const shortAddress = (url: string) => url.replace(/^(https?:\/\/|mailto:)(www\.)?/, "").replace(/\/$/, "");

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
      const line: Shape = { kind: "Line", points: [el.start.x, el.start.y, el.end.x, el.end.y], ...style };
      if (!el.head) return [line];
      const size = Math.min(9 + width * 2, Math.hypot(el.end.x - el.start.x, el.end.y - el.start.y) / 2);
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
      const colors = cardOf(el, look);
      if (el.preview) {
        const at = linkLayout(el);
        const x = el.x + LINK.padding;
        const block = { ...text, x, width: at.width, lineHeight: LINK.lineHeight, wrap: "word", ellipsis: true };
        return [
          card(colors),
          ...(el.preview.icon ? [] : [{ kind: "Path", x: x + 8, y: el.y + at.address + 8, data: GLOBE_ICON, stroke: colors.muted, strokeWidth: 1.3 } as Shape]),
          { kind: "Text", ...oneLine, x: x + 26, y: el.y + at.address - 1, width: Math.max(at.width - 26, 10), text: shortAddress(el.url), fill: colors.muted, fontSize: 12.5 },
          { kind: "Text", ...block, y: el.y + at.titleTop, height: at.titleHeight, text: el.title || el.preview.title || hostOf(el.url), fill: colors.ink, fontSize: LINK.title, fontStyle: "600" },
          ...(at.textHeight
            ? [{ kind: "Text", ...block, y: el.y + at.textTop, height: at.textHeight, text: el.preview.description, fill: colors.muted, fontSize: LINK.text } as Shape]
            : []),
        ];
      }
      const middle = el.y + el.height / 2;
      const host = hostOf(el.url);
      const width = Math.max(el.width - 62 - 48, 10);
      const line = { ...oneLine, x: el.x + 62, width };
      const icon = { stroke: colors.muted, strokeWidth: 1.4, lineCap: "round", lineJoin: "round" } as const;
      const title: Shape = { kind: "Text", ...line, text: el.title || host, fill: colors.ink, fontSize: 15 };
      return [
        card(colors),
        { kind: "Ellipse", x: el.x + 34, y: middle, radiusX: 17, radiusY: 17, fill: colors.ink, opacity: 0.07 },
        { kind: "Path", x: el.x + 34, y: middle, data: GLOBE_ICON, ...icon },
        { ...title, y: el.title ? middle - 20 : middle - 11 },
        ...(el.title
          ? [{ kind: "Text", ...line, y: middle + 3, text: host, fill: colors.muted, fontSize: 12.5 } as Shape]
          : []),
        { kind: "Path", x: el.x + el.width - 24, y: middle, data: OPEN_ICON, ...icon },
      ];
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
