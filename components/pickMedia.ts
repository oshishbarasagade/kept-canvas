import { IMAGE_ACCEPT, VIDEO_ACCEPT } from "@/lib/media";
import { getState, setTool, useStore } from "@/lib/store";
import { addFiles } from "@/lib/workspace";

/** Opens the system file dialog. Resolves to no files if it is cancelled. */
function pickFiles(accept: string, multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.multiple = multiple;
    // Safari only reports the result for inputs that are part of the page.
    input.hidden = true;
    document.body.append(input);
    const done = () => {
      input.remove();
      resolve([...(input.files ?? [])]);
    };
    input.onchange = done;
    input.oncancel = done;
    input.click();
  });
}

/** The tool stays active until the file dialog closes. */
export async function pickMedia(kind: "image" | "video") {
  setTool(kind);
  const files = await pickFiles(kind === "image" ? IMAGE_ACCEPT : VIDEO_ACCEPT, true);
  if (getState().tool === kind) setTool("select");
  void addFiles(files);
}

/** Opens the import dialog for the chosen file. Nothing is imported yet. */
export async function pickBackup() {
  const [file] = await pickFiles(".zip,application/zip", false);
  if (file) useStore.setState({ dialog: null, importing: { kind: "file", file } });
}
