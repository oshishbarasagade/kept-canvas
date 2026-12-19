import { IMAGE_ACCEPT, VIDEO_ACCEPT } from "@/lib/media";
import { getState, setTool } from "@/lib/store";
import { addFiles } from "@/lib/workspace";

/** Opens the system file dialog. The tool stays active until the dialog closes. */
export function pickMedia(kind: "image" | "video") {
  const input = document.createElement("input");
  input.type = "file";
  input.multiple = true;
  input.accept = kind === "image" ? IMAGE_ACCEPT : VIDEO_ACCEPT;
  // Safari only reports the result for inputs that are part of the page.
  input.hidden = true;
  document.body.append(input);
  const done = () => {
    input.remove();
    if (getState().tool === kind) setTool("select");
  };
  input.onchange = () => {
    done();
    void addFiles([...(input.files ?? [])]);
  };
  input.oncancel = done;
  setTool(kind);
  input.click();
}
