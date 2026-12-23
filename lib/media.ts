import type { Asset, AssetKind, Size } from "./types";

export const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif";
export const VIDEO_ACCEPT = "video/mp4,video/webm,video/quicktime,.mp4,.m4v,.webm,.mov";

export const AUDIO_ACCEPT =
  "audio/*,.mp3,.wav,.m4a,.ogg,.oga,.opus,.flac,.weba";

export const PDF_ACCEPT = "application/pdf,.pdf";

export const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/mp4": "m4a",
  "audio/ogg": "ogg",
  "audio/flac": "flac",
  "audio/webm": "weba",
};

export type Sniffed = { kind: AssetKind; mime: string; animated: boolean };

/** Identifies a file by its leading bytes, since names and reported types can lie. */
export async function sniff(blob: Blob): Promise<Sniffed | null> {
  const b = new Uint8Array(await blob.slice(0, 32).arrayBuffer());
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  const image = (mime: string, animated = false): Sniffed => ({ kind: "image", mime, animated });
  const audio = (mime: string): Sniffed => ({ kind: "audio", mime, animated: false });
  const video = (mime: string): Sniffed => ({ kind: "video", mime, animated: false });

  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return image("image/jpeg");
  if (b[0] === 0x89 && ascii(1, 4) === "PNG") return image("image/png");
  if (ascii(0, 4) === "GIF8") return image("image/gif", true);
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") {
    return image("image/webp", ascii(12, 16) === "VP8X" && ((b[20] ?? 0) & 0x02) !== 0);
  }
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return video("video/webm");
  if (ascii(4, 8) === "ftyp") {
    const brand = ascii(8, 12);
    if (/^M4[AB] $/.test(brand)) return audio("audio/mp4");
    if (/^(avif|avis|heic|heix|hevc|mif1|msf1)$/.test(brand)) return null;
    return video(brand === "qt  " ? "video/quicktime" : "video/mp4");
  }
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE") return audio("audio/wav");
  if (ascii(0, 4) === "OggS") return audio("audio/ogg");
  if (ascii(0, 4) === "fLaC") return audio("audio/flac");
  // MP3: either a tag in front, or directly the start of a sound frame.
  if (ascii(0, 3) === "ID3" || (b[0] === 0xff && ((b[1] ?? 0) & 0xe6) === 0xe2)) {
    return audio("audio/mpeg");
  }
  return null;
}

/** Message shown to the user when a file cannot be added. */
export class MediaError extends Error {}

function imageSize(url: string): Promise<Size> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error("decode"));
    img.src = url;
  });
}

/** Size of the player card. */
export const AUDIO: Size = { width: 300, height: 72 };

type Probe = Size & { duration: number };

/** Opens a video or sound file. Sound has no size. */
function probe(url: string): Promise<Probe> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    const done = (act: () => void) => {
      clearTimeout(timeout);
      video.onloadedmetadata = video.onseeked = video.onerror = null;
      act();
      video.removeAttribute("src");
      video.load();
    };
    let timeout = setTimeout(() => done(() => reject(new Error("timeout"))), 20_000);
    video.preload = "metadata";
    video.muted = true;
    const finish = () =>
      done(() => {
        const duration = Number.isFinite(video.duration) ? video.duration : 0;
        resolve({ width: video.videoWidth, height: video.videoHeight, duration });
      });
    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration)) return finish();
      // Recordings made in a browser only know their length once their end was visited.
      clearTimeout(timeout);
      timeout = setTimeout(finish, 3000);
      video.onseeked = finish;
      video.currentTime = 1e9;
    };
    video.onerror = () => done(() => reject(new Error("decode")));
    video.src = url;
  });
}

/** Validates a file and turns it into a storable asset. */
export async function readMedia(file: File): Promise<{ asset: Asset; animated: boolean; duration: number }> {
  const found = await sniff(file).catch(() => {
    throw new MediaError(`“${file.name}” could not be read.`);
  });
  if (!found) {
    throw new MediaError(`“${file.name}” isn’t supported. Use images, videos, audio files or PDFs.`);
  }
  const url = URL.createObjectURL(file);
  try {
    const { duration, ...size } =
      found.kind === "image" ? { ...(await imageSize(url)), duration: 0 } : await probe(url);
    // MP4 and WebM files can hold just sound.
    const silentPicture = !size.width || !size.height;
    const isAudio = found.kind === "audio" || (found.kind === "video" && silentPicture);
    if (silentPicture && !isAudio) throw new Error("empty");
    const kind = isAudio ? "audio" : found.kind;
    const mime = isAudio ? found.mime.replace("video/quicktime", "video/mp4").replace("video/", "audio/") : found.mime;
    const asset: Asset = {
      id: crypto.randomUUID(),
      kind,
      name: file.name || `Pasted ${kind}`,
      mime,
      size: file.size,
      ...(isAudio ? AUDIO : size),
      blob: file.slice(0, file.size, mime),
    };
    return { asset, animated: found.animated, duration };
  } catch {
    throw new MediaError(
      found.kind !== "image"
        ? `“${file.name}” uses a codec this browser can’t play.`
        : `“${file.name}” is damaged and can’t be opened.`,
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Initial size on the canvas: natural size, limited to a comfortable maximum. */
export function initialSize({ width, height }: Size, max = 420): Size {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, width * scale), height: Math.max(1, height * scale) };
}
