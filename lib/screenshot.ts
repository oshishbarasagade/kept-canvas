/** Error that only says the user changed their mind. */
export class Cancelled extends Error {}

export const canCapture = () => typeof navigator.mediaDevices?.getDisplayMedia === "function";

/** Lets the user pick a screen, window or tab and takes one picture of it. */
export async function captureScreen(): Promise<File> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
  } catch (error) {
    if ((error as DOMException).name === "NotAllowedError") throw new Cancelled();
    throw error;
  }
  try {
    const video = document.createElement("video");
    video.muted = true;
    video.srcObject = stream;
    await video.play();
    // The browser's own dialog needs a moment to disappear from the picture.
    await new Promise((resolve) => setTimeout(resolve, 400));
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")!.drawImage(video, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("No picture");
    const time = new Date().toLocaleString("sv").replace(/:/g, "-");
    return new File([blob], `Screenshot ${time}.png`, { type: "image/png" });
  } finally {
    // Ends the sharing right away, together with the browser's sharing notice.
    for (const track of stream.getTracks()) track.stop();
  }
}
