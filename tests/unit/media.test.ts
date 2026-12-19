import { expect, it } from "vitest";
import { initialSize, sniff } from "@/lib/media";
import { bytes, PNG, WEBM } from "./helpers";

const type = async (data: Uint8Array | string) => {
  const part = typeof data === "string" ? bytes(data) : data;
  return (await sniff(new Blob([part as BlobPart])))?.mime ?? null;
};

it("recognises supported files by content", async () => {
  expect(await type(PNG)).toBe("image/png");
  expect(await type("\xff\xd8\xff\xe0")).toBe("image/jpeg");
  expect(await type("GIF89a")).toBe("image/gif");
  expect(await type("RIFF\0\0\0\0WEBPVP8 ")).toBe("image/webp");
  expect(await type("\0\0\0\x18ftypisom")).toBe("video/mp4");
  expect(await type("\0\0\0\x18ftypqt  ")).toBe("video/quicktime");
  expect(await type(WEBM)).toBe("video/webm");
  expect(await type("RIFF\0\0\0\0WAVEfmt ")).toBe("audio/wav");
  expect(await type("ID3\x04")).toBe("audio/mpeg");
  expect(await type("\xff\xfb\x90\x00")).toBe("audio/mpeg");
  expect(await type("\0\0\0\x18ftypM4A ")).toBe("audio/mp4");
  expect(await type("OggS")).toBe("audio/ogg");
  expect(await type("fLaC")).toBe("audio/flac");
});

it("rejects everything else, whatever it is called", async () => {
  expect(await type("%PDF-1.7")).toBeNull();
  expect(await type("<svg xmlns=")).toBeNull();
  expect(await type("\0\0\0\x18ftypheic")).toBeNull();
  expect(await type("RIFF\0\0\0\0AVI LIST")).toBeNull();
  expect(await type("")).toBeNull();
});

it("detects animated WebP", async () => {
  const header = "RIFF\0\0\0\0WEBPVP8X\x0a\0\0\0";
  const animated = async (flags: string) => (await sniff(new Blob([bytes(header + flags) as BlobPart])))!.animated;
  expect(await animated("\x02")).toBe(true);
  expect(await animated("\x10")).toBe(false);
});

it("limits the initial size and keeps the aspect ratio", () => {
  expect(initialSize({ width: 4200, height: 2100 })).toEqual({ width: 420, height: 210 });
  expect(initialSize({ width: 120, height: 80 })).toEqual({ width: 120, height: 80 });
});
