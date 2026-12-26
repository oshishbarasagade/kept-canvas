import {
  Circle,
  Clapperboard,
  Ellipsis,
  Eraser,
  FileText,
  Frame,
  Hourglass,
  Image,
  Kanban,
  LayoutDashboard,
  Link,
  ListTodo,
  type LucideIcon,
  Mic,
  Minus,
  MonitorUp,
  MousePointer2,
  MoveUpRight,
  Music,
  Pencil,
  RectangleHorizontal,
  Smile,
  Spline,
  Square,
  StickyNote,
  Table,
  Type,
  Target,
  Wallet,
} from "lucide-react";
import { type MouseEvent, useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { getState, LINE_WIDTHS, type LineTool, setTool, type Tool, type ToolOptions, useStore } from "@/lib/store";
import { COLORED, type ColoredType } from "@/lib/types";
import { startVoice } from "@/lib/voice";
import { EmojiPanel } from "./EmojiPanel";
import { pickMedia, takeScreenshot } from "./pickMedia";
import { SelectionPanel } from "./SelectionPanel";
import { Colors } from "./Swatch";
import { useOnScreen } from "./useOnScreen";

/** `short` is the name in the menu, where there is little room. */
type ToolItem = { tool: Tool; label: string; short?: string; key?: string; icon: LucideIcon; run: () => void };

const pick = (tool: Tool) => () => setTool(tool);

/** The tools in groups, with a thin line between them. */
const GROUPS: ToolItem[][] = [
  [{ tool: "select", label: "Select", key: "V", icon: MousePointer2, run: pick("select") }],
  [
    { tool: "note", label: "Add note", key: "N", icon: StickyNote, run: pick("note") },
    { tool: "text", label: "Add text", key: "T", icon: Type, run: pick("text") },
    { tool: "todo", label: "To-do list", key: "K", icon: ListTodo, run: pick("todo") },
    { tool: "emoji", label: "Emojis", short: "Emoji", key: "E", icon: Smile, run: () => setTool(getState().tool === "emoji" ? "select" : "emoji") },
    { tool: "table", label: "Table", key: "G", icon: Table, run: pick("table") },
    { tool: "image", label: "Add image", key: "I", icon: Image, run: () => void pickMedia("image") },
    {
      tool: "video",
      label: "Add video",
      key: "M",
      icon: Clapperboard,
      run: () => void pickMedia("video"),
    },
    { tool: "audio", label: "Add audio", key: "U", icon: Music, run: () => void pickMedia("audio") },
  ],
  [
    { tool: "shape", label: "Shape", key: "R", icon: Square, run: pick("shape") },
    { tool: "arrow", label: "Arrow", key: "A", icon: MoveUpRight, run: pick("arrow") },
    { tool: "draw", label: "Draw", key: "D", icon: Pencil, run: pick("draw") },
    { tool: "frame", label: "Frame", key: "F", icon: Frame, run: pick("frame") },
  ],
  [
    { tool: "board", label: "Add canvas", short: "Canvas", key: "B", icon: LayoutDashboard, run: pick("board") },
    { tool: "link", label: "Add link", key: "L", icon: Link, run: pick("link") },
    {
      tool: "screenshot",
      label: "Screenshot",
      key: "S",
      icon: MonitorUp,
      run: () => void takeScreenshot(),
    },
  ],
];
const ALL = GROUPS.flat();
/** These are always in the menu, so that the bar stays short. */
const EXTRA: ToolItem[] = [
  { tool: "kanban", label: "Kanban board", short: "Kanban", key: "Q", icon: Kanban, run: pick("kanban") },
  { tool: "countdown", label: "Countdown", key: "C", icon: Hourglass, run: pick("countdown") },
  { tool: "money", label: "Money", key: "W", icon: Wallet, run: pick("money") },
  { tool: "plan", label: "Habits and goals", short: "Habits", key: "H", icon: Target, run: pick("plan") },
  // Without a key, so that nobody turns the microphone on by accident.
  { tool: "voice", label: "Voice note", short: "Voice", icon: Mic, run: () => void startVoice() },
  { tool: "pdf", label: "Open a PDF", short: "PDF", key: "P", icon: FileText, run: () => void pickMedia("pdf") },
];

export const TOOL_KEYS = new Map([...ALL, ...EXTRA].flatMap((t) => (t.key ? [[t.key.toLowerCase(), t.run] as const] : [])));

type Option<T> = { value: T; label: string; icon: LucideIcon };

const OPTIONS: { [K in keyof ToolOptions]: Option<ToolOptions[K]>[] } = {
  shape: [
    { value: "rect", label: "Rectangle", icon: RectangleHorizontal },
    { value: "rounded", label: "Rounded rectangle", icon: Square },
    { value: "ellipse", label: "Circle", icon: Circle },
  ],
  arrow: [
    { value: "arrow", label: "Arrow", icon: MoveUpRight },
    { value: "curve", label: "Curved arrow", icon: Spline },
    { value: "line", label: "Line", icon: Minus },
  ],
  draw: [
    { value: "pencil", label: "Pencil", icon: Pencil },
    { value: "eraser", label: "Eraser", icon: Eraser },
  ],
};

const keepFocus = (event: MouseEvent) => event.preventDefault();
const hasVariants = (tool: Tool): tool is keyof ToolOptions => tool in OPTIONS;
const hasColors = (tool: Tool): tool is ColoredType => COLORED.includes(tool as ColoredType);

/** Height of a button with its gap, and of everything around the buttons. */
const SPACE = { compact: 36, comfortable: 42 };
const SURROUNDINGS = 158;

/** The tools, or what can be done with the selected items. */
export function Sidebar() {
  const els = useStore(useShallow((s) => s.selection.flatMap((id) => s.elements[id] ?? [])));
  const wanted = useStore((s) => s.tool === "select" && s.editingId === null) && els.length > 0;
  const moving = useStore((s) => s.moving);
  const [panel, setPanel] = useState(wanted);
  // Stays as it is during a drag, also while a box selects one item after the other.
  if (!moving && panel !== wanted) setPanel(wanted);
  return panel && els.length ? <SelectionPanel key={els.map((el) => el.id).join()} els={els} /> : <Toolbar />;
}

function Toolbar() {
  const active = useStore((s) => s.tool);
  const density = useStore((s) => s.settings.density);
  const height = useStore((s) => s.screen.height);

  // Low windows have no room for all tools. The last ones move into a menu.
  const room = height ? Math.floor((height - SURROUNDINGS) / SPACE[density]) : ALL.length + 1;
  // One place is for the menu itself.
  const count = Math.min(ALL.length, Math.max(room - 1, 3));
  const shown = new Set(ALL.slice(0, count));
  const groups = GROUPS.map((g) => g.filter((t) => shown.has(t))).filter((g) => g.length);
  const hidden = [...ALL.slice(count), ...EXTRA];

  return (
    <div
      role="toolbar"
      aria-label="Tools"
      aria-orientation="vertical"
      className="fixed top-[calc(50%-4px)] left-[max(12px,env(safe-area-inset-left))] z-20 flex -translate-y-1/2 flex-col rounded-[calc(var(--tool-radius)+5px)] bg-surface p-[5px] shadow-float"
    >
      {groups.map((group, i) => (
        <div key={group[0]!.tool} className="flex flex-col gap-0.5">
          {i > 0 && <Separator />}
          {group.map((item) => (
            <ToolButton key={item.tool} item={item} active={active === item.tool} />
          ))}
        </div>
      ))}
      <MoreTools items={hidden} active={active} />
      {active === "emoji" && <EmojiPanel />}
    </div>
  );
}

const Separator = () => <div className="mx-2 my-1 h-px bg-line" />;

function ToolButton({ item, active }: { item: ToolItem; active: boolean }) {
  const { tool, label, key, run } = item;
  const options = useStore((s) => s.options);
  const choice = hasVariants(tool) ? OPTIONS[tool].find((o) => o.value === options[tool]) : undefined;
  const Icon = choice?.icon ?? item.icon;
  return (
    <div className="relative">
      <button
        type="button"
        aria-label={label}
        aria-keyshortcuts={key}
        aria-pressed={active}
        onMouseDown={keepFocus}
        onClick={run}
        className={`tool-button has-tip ${active ? "is-active" : ""}`}
      >
        <Icon size={18} strokeWidth={1.6} />
        {!(active && (hasColors(tool) || tool === "emoji")) && (
          <span className="tip top-1/2 left-full ml-3.5 -translate-y-1/2" aria-hidden>
            {label} <kbd>{key}</kbd>
          </span>
        )}
      </button>
      {active && hasColors(tool) && <Options tool={tool} />}
    </div>
  );
}

/** Variants and colours of the active tool, right beside its button. */
function Options({ tool }: { tool: ColoredType }) {
  const erasing = useStore((s) => tool === "draw" && s.options.draw === "eraser");
  const ref = useRef<HTMLDivElement>(null);
  useOnScreen(ref);
  return (
    <div ref={ref} className="absolute top-1/2 left-full ml-3 flex -translate-y-1/2 animate-fade flex-col rounded-[13px] bg-surface p-1 shadow-float">
      {hasVariants(tool) && (
        <div className="flex gap-1">
          <Variants tool={tool} />
          {!erasing && <Widths tool={tool} />}
        </div>
      )}
      {!erasing && <ToolColors tool={tool} />}
    </div>
  );
}

function ToolColors({ tool }: { tool: ColoredType }) {
  const current = useStore((s) => s.colors[tool] ?? "paper");
  return (
    <Colors
      type={tool}
      current={current}
      role="radio"
      onPick={(color) => useStore.setState((s) => ({ colors: { ...s.colors, [tool]: color } }))}
    />
  );
}

const WIDTH_NAMES = ["Thin", "Medium", "Thick"];

function Widths({ tool }: { tool: LineTool }) {
  const current = useStore((s) => s.widths[tool] ?? LINE_WIDTHS[0]);
  return (
    <div role="radiogroup" aria-label={`${tool} line`} className="ml-auto flex">
      {LINE_WIDTHS.map((width, i) => (
        <button
          key={width}
          type="button"
          role="radio"
          aria-label={WIDTH_NAMES[i]}
          aria-checked={width === current}
          onMouseDown={keepFocus}
          onClick={() => useStore.setState((s) => ({ widths: { ...s.widths, [tool]: width } }))}
          className={`grid h-8 w-[22px] place-items-center rounded-[9px] transition-colors ${
            width === current ? "bg-tint/[0.13] text-ink" : "text-muted hover:bg-hover hover:text-ink"
          }`}
        >
          <span className="w-3.5 rounded-full bg-current" style={{ height: 1.5 + i * 2 }} />
        </button>
      ))}
    </div>
  );
}

function Variants({ tool }: { tool: keyof ToolOptions }) {
  const current = useStore((s) => s.options[tool]);
  return (
    <div role="radiogroup" aria-label={`${tool} options`} className="flex gap-0.5">
      {OPTIONS[tool].map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-label={label}
          aria-checked={current === value}
          onMouseDown={keepFocus}
          onClick={() => useStore.setState((s) => ({ options: { ...s.options, [tool]: value } }))}
          className={`has-tip relative grid size-8 place-items-center rounded-[9px] transition-colors ${
            current === value ? "bg-tint/[0.13] text-ink" : "text-muted hover:bg-hover hover:text-ink"
          }`}
        >
          <Icon size={16} strokeWidth={1.6} />
          <span className="tip top-full left-1/2 mt-3 -translate-x-1/2" aria-hidden>
            {label}
          </span>
        </button>
      ))}
    </div>
  );
}

function MoreTools({ items, active }: { items: ToolItem[]; active: Tool }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const inside = items.some((t) => t.tool === active);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <Separator />
      <button
        type="button"
        aria-label="More tools"
        aria-expanded={open}
        onMouseDown={keepFocus}
        onClick={() => setOpen(!open)}
        className={`tool-button ${inside ? "is-active" : ""}`}
      >
        <Ellipsis size={18} strokeWidth={1.6} />
      </button>
      {open && (
        <div className="absolute bottom-0 left-full ml-3 grid w-max animate-enter grid-cols-4 gap-1 rounded-[14px] bg-raised p-2 shadow-panel">
          {items.map(({ tool, label, short, key, icon: Icon, run }) => (
            <button
              key={tool}
              type="button"
              aria-label={label}
              aria-keyshortcuts={key}
              title={key ? `${label} (${key})` : label}
              onMouseDown={keepFocus}
              onClick={() => {
                setOpen(false);
                run();
              }}
              className="flex h-14 w-[66px] flex-col items-center justify-center gap-1.5 rounded-[10px] text-[calc(11px*var(--text))] text-muted transition-colors hover:bg-hover hover:text-ink"
            >
              <Icon size={17} strokeWidth={1.6} />
              {short ?? tool.charAt(0).toUpperCase() + tool.slice(1)}
            </button>
          ))}
        </div>
      )}
      {!open && inside && hasColors(active) && <Options tool={active} />}
    </div>
  );
}
