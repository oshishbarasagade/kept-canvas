import { Clapperboard, Image, type LucideIcon, MousePointer2, StickyNote, Type } from "lucide-react";
import { setTool, type Tool, useStore } from "@/lib/store";
import { pickMedia } from "./pickMedia";

const TOOLS: { tool: Tool; label: string; key: string; icon: LucideIcon; run: () => void }[] = [
  { tool: "select", label: "Select", key: "V", icon: MousePointer2, run: () => setTool("select") },
  { tool: "note", label: "Add note", key: "N", icon: StickyNote, run: () => setTool("note") },
  { tool: "text", label: "Add text", key: "T", icon: Type, run: () => setTool("text") },
  { tool: "image", label: "Add image", key: "I", icon: Image, run: () => pickMedia("image") },
  { tool: "video", label: "Add video", key: "M", icon: Clapperboard, run: () => pickMedia("video") },
];

export function Toolbar() {
  const active = useStore((s) => s.tool);
  return (
    <div
      role="toolbar"
      aria-label="Tools"
      aria-orientation="vertical"
      className="fixed top-1/2 left-[max(14px,env(safe-area-inset-left))] z-20 flex -translate-y-1/2 flex-col gap-1 rounded-[17px] bg-surface p-[5px] shadow-float"
    >
      {TOOLS.map(({ tool, label, key, icon: Icon, run }) => (
        <button
          key={tool}
          type="button"
          aria-label={label}
          aria-keyshortcuts={key}
          aria-pressed={active === tool}
          onMouseDown={(event) => event.preventDefault()}
          onClick={run}
          className={`has-tip relative grid size-10 place-items-center rounded-[12px] transition-colors duration-150 ${
            active === tool
              ? "bg-ink text-[#232428]"
              : "text-muted hover:bg-hover hover:text-ink active:bg-white/10"
          }`}
        >
          <Icon size={18} strokeWidth={1.6} />
          <span className="tip top-1/2 left-full ml-3.5 -translate-y-1/2" aria-hidden>
            {label} <kbd>{key}</kbd>
          </span>
        </button>
      ))}
    </div>
  );
}
