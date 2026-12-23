import { create } from "zustand";
import { getState, setTool, toast } from "./store";
import { addFiles } from "./workspace";

type Voice = { state: "idle" | "asking" | "recording" | "saving"; startedAt: number; /** Loudness from 0 to 1, the newest last. */ levels: number[] };
export const BARS = 28;
const QUIET: Voice = { state: "idle", startedAt: 0, levels: Array<number>(BARS).fill(0) };
export const useVoice = create<Voice>()(() => QUIET);

// Not every browser can record every format. All of these can be played again on the canvas.
const FORMATS = [["audio/webm;codecs=opus", "weba"], ["audio/mp4", "m4a"], ["audio/ogg;codecs=opus", "ogg"], ["", "webm"]] as const;
/** Saved about once a second, so that little is lost if the recording ends unexpectedly. */
const PIECE = 1000;

let recorder: MediaRecorder | null = null;
let keep = true;

const warn = (event: BeforeUnloadEvent) => event.preventDefault();

const done = () => {
  useVoice.setState(QUIET);
  if (getState().tool === "voice") setTool("select");
};

function listen(stream: MediaStream) {
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  analyser.fftSize = 512;
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    const loud = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
    useVoice.setState(({ levels }) => ({ levels: [...levels.slice(1), Math.min(1, loud * 5)] }));
  }, 90);
  return () => {
    clearInterval(timer);
    void context.close();
  };
}

/** Records with the microphone until `stopVoice`. */
export async function startVoice() {
  if (useVoice.getState().state !== "idle") return;
  if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    return void toast("This browser can’t record sound.");
  }
  setTool("voice");
  useVoice.setState({ ...QUIET, state: "asking" });
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    done();
    const { name } = error as DOMException;
    if (name === "NotFoundError") toast("No microphone was found.");
    else toast("Kept may not use the microphone. Allow it for this site in the browser, and try again.");
    return;
  }
  // Cancelled while the browser was asking.
  if (useVoice.getState().state !== "asking") return stream.getTracks().forEach((track) => track.stop());

  const [mimeType, extension] = FORMATS.find(([type]) => !type || MediaRecorder.isTypeSupported(type))!;
  const pieces: Blob[] = [];
  const now = new Date();
  const recording = new MediaRecorder(stream, mimeType ? { mimeType } : {});
  const stopListening = listen(stream);
  recorder = recording;
  keep = true;
  recording.ondataavailable = ({ data }) => data.size && pieces.push(data);
  recording.onstop = async () => {
    stopListening();
    stream.getTracks().forEach((track) => track.stop());
    recorder = null;
    try {
      if (keep && pieces.length) {
        useVoice.setState({ state: "saving" });
        const when = now.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
        await addFiles([new File(pieces, `Voice note ${when}.${extension}`, { type: recording.mimeType })]);
      }
    } finally {
      window.removeEventListener("beforeunload", warn);
      done();
    }
  };
  // The microphone was unplugged, or its permission taken back. What there is so far is kept.
  stream.getAudioTracks()[0]!.onended = () => recording.state !== "inactive" && recording.stop();
  recording.start(PIECE);
  window.addEventListener("beforeunload", warn);
  useVoice.setState({ state: "recording", startedAt: now.getTime() });
}

/** Ends the recording and puts it on the canvas, or throws it away. */
export function stopVoice(save: boolean) {
  keep = save;
  if (recorder && recorder.state !== "inactive") recorder.stop();
  else if (useVoice.getState().state === "asking") done();
}
