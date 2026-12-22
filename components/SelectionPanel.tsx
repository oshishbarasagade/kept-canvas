import {
  ArrowLeft,
  BringToFront,
  Captions,
  CopyPlus,
  Download,
  Ellipsis,
  ExternalLink,
  Image,
  Inbox,
  Link,
  Lock,
  LockOpen,
  type LucideIcon,
  Pause,
  Play,
  SendToBack,
  SlidersHorizontal,
  Square,
  TextCursorInput,
  Trash2,
} from "lucide-react";
import { type MouseEvent, useState } from "react";
import { duplicateSelection, moveToLayer, openLink, toggleLinkPart, toggleLock } from "@/lib/actions";
import { toggleAudio } from "@/lib/audio";
import { deleteSelection, select, useStore } from "@/lib/store";
import { swatchOf } from "@/lib/style";
import { type CanvasElement, canKeep, isColored } from "@/lib/types";
import { keepForLater } from "@/lib/unsorted";
import { playerOf } from "@/lib/url";
import { saveFiles, saveLabel } from "@/lib/workspace";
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
const SURROUNDINGS = 210;

const keepFocus = (event: MouseEvent) => event.preventDefault();

function ownActions(el: CanvasElement, playerId: string | null, playing: boolean): Action[] {
  if (el.type === "audio") {
    const label = playing ? "Pause" : "Play";
    return [{ label, name: `${label} audio`, icon: playing ? Pause : Play, run: () => void toggleAudio(el) }];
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
  const [open, setOpen] = useState<"style" | "more" | null>(null);
  const look = useLook();
  const colored = els.find(isColored);
  const allLocked = els.every((el) => el.locked);
  const stylable = !allLocked && els.some(canStyle);
  const save = saveLabel(els);

  const lock: Action = { label: allLocked ? "Unlock" : "Lock", icon: allLocked ? LockOpen : Lock, run: toggleLock };
  const actions: Action[] = [
    ...(els.length === 1 ? ownActions(els[0]!, playerId, playing) : []),
    { label: "Duplicate", icon: CopyPlus, run: duplicateSelection },
    lock,
    ...(allLocked
      ? []
      : [
          { label: "To front", name: "Bring to front", icon: BringToFront, run: () => moveToLayer("front") },
          { label: "To back", name: "Send to back", icon: SendToBack, run: () => moveToLayer("back") },
        ]),
    ...(els.some((el) => canKeep(el) && !el.locked)
      ? [{ label: "Unsorted", name: "Move to Unsorted", icon: Inbox, run: () => keepForLater(els) }]
      : []),
    ...(save ? [{ label: "Save", name: save, icon: Download, run: () => void saveFiles(els) }] : []),
  ];
  const remove: Action = { label: "Delete", icon: Trash2, run: deleteSelection, danger: true };

  // What doesn't fit goes into a menu.
  const fixed = (stylable ? 1 : 0) + (allLocked ? 0 : 1);
  const room = Math.max(Math.floor((height - SURROUNDINGS) / TILE) - fixed, 1);
  const count = actions.length <= room ? actions.length : Math.max(room - 1, 0);
  const hidden = actions.slice(count);
  const toggle = (part: "style" | "more") => () => setOpen(open === part ? null : part);

  return (
    <div
      role="toolbar"
      aria-label="Selected items"
      aria-orientation="vertical"
      className="fixed top-[calc(50%+var(--bar)/2)] left-[max(12px,env(safe-area-inset-left))] z-20 flex -translate-y-1/2 animate-fade flex-col items-center gap-0.5 rounded-[17px] bg-surface p-[5px] shadow-float"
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
      {open === "style" && stylable && <StylePanel els={els.filter((el) => !el.locked)} />}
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
