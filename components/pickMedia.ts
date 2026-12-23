import { AUDIO_ACCEPT, IMAGE_ACCEPT, PDF_ACCEPT, VIDEO_ACCEPT } from "@/lib/media";
import { Cancelled, canCapture, captureScreen } from "@/lib/screenshot";
import { getState, setTool, toast, useStore } from "@/lib/store";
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

const ACCEPT = { image: IMAGE_ACCEPT, video: VIDEO_ACCEPT, audio: AUDIO_ACCEPT, pdf: PDF_ACCEPT };

/** The tool stays active until the file dialog closes. */
export async function pickMedia(kind: keyof typeof ACCEPT) {
  setTool(kind);
  const files = await pickFiles(ACCEPT[kind], true);
  if (getState().tool === kind) setTool("select");
  void addFiles(files);
}

/** Adds files of any kind to the "Unsorted" panel. */
export async function pickUnsorted() {
  void addFiles(await pickFiles(Object.values(ACCEPT).join(), true), "unsorted");
}

/** Opens the import dialog for the chosen file. Nothing is imported yet. */
export async function pickBackup() {
  const [file] = await pickFiles(".zip,application/zip", false);
  if (file) useStore.setState({ dialog: null, importing: { kind: "file", file } });
}

export async function takeScreenshot() {
  if (!canCapture()) return toast("This browser can’t capture the screen. It works on computers.");
  setTool("screenshot");
  try {
    await addFiles([await captureScreen()]);
  } catch (error) {
    if (!(error instanceof Cancelled)) toast("The screen couldn’t be captured.");
  } finally {
    if (getState().tool === "screenshot") setTool("select");
  }
}
