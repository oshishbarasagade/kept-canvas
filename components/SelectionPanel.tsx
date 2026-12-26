import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceBetween,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceBetween,
  ArrowLeft,
  BringToFront,
  CalendarDays,
  Captions,
  Columns3,
  Crop,
  CopyPlus,
  Download,
  Ellipsis,
  ExternalLink,
  Group,
  Image,
  Inbox,
  LayoutGrid,
  Link,
  Lock,
  LockOpen,
  type LucideIcon,
  Pause,
  Pencil,
  Play,
  SendToBack,
  Spline,
  Tag,
  SlidersHorizontal,
  Square,
  TextCursorInput,
  Trash2,
  Type,
  Ungroup,
  Target,
  Wallet,
} from "lucide-react";
import { type MouseEvent, useState } from "react";
import { duplicateSelection, moveToLayer, openLink, toggleBend, toggleLinkPart, toggleLock } from "@/lib/actions";
import { type Alignment, align, distribute, group, isGroup, tidyUp, ungroup } from "@/lib/arrange";
import { toggleAudio } from "@/lib/audio";
import { toggleColumn } from "@/lib/cards";
import { beginEdit, deleteSelection, select, setDialog, useStore } from "@/lib/store";
import { swatchOf } from "@/lib/style";
import { type CanvasElement, canKeep, isColored } from "@/lib/types";
import { keepForLater } from "@/lib/unsorted";
import { playerOf } from "@/lib/url";
import { saveFiles, saveLabel, visit } from "@/lib/workspace";
import { canStyle, StylePanel } from "./StylePanel";
import { Swatch } from "./Swatch";
import { useLook } from "./useLook";

/** `label` is short, `name` says the same in full where that helps. */
type Action = {
  label: string;
  name?: string;
  icon: LucideIcon;
  run: () => void;
  on?: boolean;
  danger?: boolean;
};

const TILE = 57;
/** Everything of the window that the tiles can't use. */
const SURROUNDINGS = 158;

const keepFocus = (event: MouseEvent) => event.preventDefault();

function ownActions(el: CanvasElement, playerId: string | null, playing: boolean): Action[] {
  if (el.type === "audio") {
    const label = playing ? "Pause" : "Play";
    return [{ label, name: `${label} audio`, icon: playing ? Pause : Play, run: () => void toggleAudio(el) }];
  }
  if (el.type === "board") {
    return [{ label: "Open", name: "Open canvas", icon: ExternalLink, run: () => void visit({ canvasId: el.target }) }];
  }
  if (el.type === "todo" && !el.locked) {
    return [{ label: "Dates", icon: CalendarDays, run: () => useStore.setState({ dating: { id: el.id, index: Math.max(el.items.findIndex((item) => !item.done), 0) } }) }];
  }
  if (el.type === "image" && !el.animated && !el.locked) {
    return [{ label: "Crop", name: "Crop and filters", icon: Crop, run: () => useStore.setState({ photoId: el.id }) }];
  }
  if (el.type === "countdown" && !el.locked) {
    return [{ label: "Edit", name: "Edit countdown", icon: Pencil, run: () => beginEdit(el.id) }];
  }
  if (el.type === "money" && !el.locked) {
    return [{ label: "Open", name: "Open money", icon: Wallet, run: () => beginEdit(el.id) }];
  }
  if (el.type === "plan" && !el.locked) {
    return [{ label: "Open", name: "Open habits", icon: Target, run: () => beginEdit(el.id) }];
  }
  if (el.type === "frame" && !el.locked) {
    return [{ label: "Column", name: "Keep in a column", icon: Columns3, on: !!el.stack, run: () => toggleColumn(el.id) }];
  }
  if (el.type === "arrow" && !el.locked) {
    return [
      { label: "Curve", icon: Spline, on: !!el.bend, run: () => toggleBend(el.id) },
      { label: "Text", name: "Arrow text", icon: Type, run: () => beginEdit(el.id) },
    ];
  }
  if (el.type !== "link") return [];
  const open: Action = { label: "Open", name: "Open link", icon: ExternalLink, run: () => void openLink(el.url) };
  const hasPicture = !!el.assetId && !el.hidePicture;
  const watching = playerId === el.id && hasPicture;
  const player: Action[] =
    hasPicture && playerOf(el.url)
      ? [
          {
            label: watching ? "Stop" : "Play",
            name: watching ? "Stop video" : "Play video",
            icon: watching ? Square : Play,
            run: () => useStore.setState({ playerId: watching ? null : el.id }),
          },
        ]
      : [];
  if (el.locked) return [...player, open];
  const edit = (field: "title" | "caption") => () => useStore.setState({ linking: { id: el.id, at: el, field } });
  const web = el.url.startsWith("http");
  return [
    ...(web ? [{ label: "Preview", icon: Image, on: hasPicture, run: () => toggleLinkPart(el.id, "hidePicture") }] : []),
    ...(el.assetId
      ? [{ label: "Link info", icon: Link, on: !hasPicture || !el.hideInfo, run: () => toggleLinkPart(el.id, "hideInfo") }]
      : []),
    { label: "Rename", icon: TextCursorInput, run: edit("title") },
    { label: "Caption", icon: Captions, run: edit("caption") },
    ...player,
    open,
  ];
}

/** Everything that can be done with the selected items. Takes the place of the tools meanwhile. */
export function SelectionPanel({ els }: { els: CanvasElement[] }) {
  const height = useStore((s) => s.screen.height);
  const playerId = useStore((s) => s.playerId);
  const playing = useStore((s) => s.audio?.id === els[0]?.id && !!s.audio?.playing);
  const [open, setOpen] = useState<"style" | "more" | "align" | null>(null);
  const look = useLook();
  const colored = els.find(isColored);
  const allLocked = els.every((el) => el.locked);
  const stylable = !allLocked && els.some(canStyle);
  const save = saveLabel(els);

  const lock: Action = { label: allLocked ? "Unlock" : "Lock", icon: allLocked ? LockOpen : Lock, run: toggleLock };
  const several = els.filter((el) => !el.locked).length > 1;
  const actions: Action[] = [
    ...(several
      ? [
          { label: "Tidy up", icon: LayoutGrid, run: tidyUp },
          isGroup(els)
            ? { label: "Ungroup", icon: Ungroup, run: ungroup }
            : { label: "Group", icon: Group, run: group },
        ]
      : []),
    ...(els.length === 1 ? ownActions(els[0]!, playerId, playing) : []),
    { label: "Duplicate", icon: CopyPlus, run: duplicateSelection },
    ...(save ? [{ label: "Save", name: save, icon: Download, run: () => void saveFiles(els) }] : []),
    lock,
    ...(allLocked
      ? []
      : [
          { label: "To front", name: "Bring to front", icon: BringToFront, run: () => moveToLayer("front") },
          { label: "To back", name: "Send to back", icon: SendToBack, run: () => moveToLayer("back") },
        ]),
    ...(allLocked ? [] : [{ label: "Labels", icon: Tag, run: () => setDialog("labels") }]),
    ...(els.some((el) => canKeep(el) && !el.locked)
      ? [{ label: "Unsorted", name: "Move to Unsorted", icon: Inbox, run: () => keepForLater(els) }]
      : []),
  ];
  const remove: Action = { label: "Delete", icon: Trash2, run: deleteSelection, danger: true };

  // What doesn't fit goes into a menu.
  const fixed = (stylable ? 1 : 0) + (allLocked ? 0 : 1) + (several ? 1 : 0);
  const room = Math.max(Math.floor((height - SURROUNDINGS) / TILE) - fixed, 1);
  const count = actions.length <= room ? actions.length : Math.max(room - 1, 0);
  const hidden = actions.slice(count);
  const toggle = (part: "style" | "more" | "align") => () => setOpen(open === part ? null : part);

  return (
    <div
      role="toolbar"
      aria-label="Selected items"
      aria-orientation="vertical"
      className="fixed top-[calc(50%-4px)] left-[max(12px,env(safe-area-inset-left))] z-20 flex -translate-y-1/2 animate-fade flex-col items-center gap-0.5 rounded-[17px] bg-surface p-[5px] shadow-float"
    >
      <button
        type="button"
        aria-label="Back to the tools"
        onMouseDown={keepFocus}
        onClick={() => select([])}
        className="icon-button !h-7 !w-full"
      >
        <ArrowLeft size={16} strokeWidth={1.7} />
      </button>
      <div className="mx-2 mb-1 h-px self-stretch bg-line" />
      {stylable && (
        <button
          type="button"
          aria-label={colored ? "Colour" : "Opacity"}
          aria-expanded={open === "style"}
          onMouseDown={keepFocus}
          onClick={toggle("style")}
          className="tile group"
        >
          <span>
            {colored ? (
              <Swatch fill={swatchOf(colored.type, colored.color ?? "paper", look)} />
            ) : (
              <SlidersHorizontal size={17} strokeWidth={1.6} />
            )}
          </span>
          {colored ? "Colour" : "Opacity"}
        </button>
      )}
      {several && (
        <button
          type="button"
          aria-label="Align"
          aria-expanded={open === "align"}
          onMouseDown={keepFocus}
          onClick={toggle("align")}
          className="tile"
        >
          <span>
            <AlignStartVertical size={17} strokeWidth={1.6} />
          </span>
          Align
        </button>
      )}
      {actions.slice(0, count).map((action) => (
        <Tile key={action.label} action={action} />
      ))}
      {hidden.length > 0 && (
        <button
          type="button"
          aria-label="More actions"
          aria-expanded={open === "more"}
          onMouseDown={keepFocus}
          onClick={toggle("more")}
          className="tile"
        >
          <span>
            <Ellipsis size={17} strokeWidth={1.6} />
          </span>
          More
        </button>
      )}
      {!allLocked && <Tile action={remove} />}
      {open === "more" && hidden.length > 0 && (
        <div className="absolute bottom-0 left-full ml-3 grid w-max animate-enter grid-cols-3 gap-1 rounded-[14px] bg-raised p-2 shadow-panel">
          {hidden.map((action) => (
            <Tile key={action.label} action={action} />
          ))}
        </div>
      )}
      {open === "align" && several && <AlignPanel />}
      {open === "style" && stylable && <StylePanel els={els.filter((el) => !el.locked)} />}
    </div>
  );
}

const ALIGNMENTS: [Alignment, string, LucideIcon][] = [
  ["left", "Align left", AlignStartVertical],
  ["center", "Align centres", AlignCenterVertical],
  ["right", "Align right", AlignEndVertical],
  ["top", "Align top", AlignStartHorizontal],
  ["middle", "Align middles", AlignCenterHorizontal],
  ["bottom", "Align bottom", AlignEndHorizontal],
];

function AlignPanel() {
  const buttons: [string, LucideIcon, () => void][] = [
    ...ALIGNMENTS.map(([how, name, icon]): [string, LucideIcon, () => void] => [name, icon, () => align(how)]),
    ["Same space across", AlignHorizontalSpaceBetween, () => distribute("x")],
    ["Same space down", AlignVerticalSpaceBetween, () => distribute("y")],
  ];
  return (
    <div
      role="group"
      aria-label="Align"
      className="absolute top-8 left-full ml-3 grid w-max animate-fade grid-cols-3 gap-1 rounded-[14px] bg-surface p-2 shadow-float"
    >
      {buttons.map(([name, Icon, run]) => (
        <button key={name} type="button" aria-label={name} title={name} onMouseDown={keepFocus} onClick={run} className="icon-button">
          <Icon size={17} strokeWidth={1.6} />
        </button>
      ))}
    </div>
  );
}

const Tile = ({ action: { label, name, icon: Icon, run, on, danger } }: { action: Action }) => (
  <button
    type="button"
    aria-label={name ?? label}
    aria-pressed={on}
    onMouseDown={keepFocus}
    onClick={run}
    className={`tile ${danger ? "is-danger" : ""}`}
  >
    <span>
      <Icon size={17} strokeWidth={1.6} />
    </span>
    {label}
  </button>
);
