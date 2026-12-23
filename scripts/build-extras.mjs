// Puts the pictures of the emojis and the PDF reader into public/. They are not part of the
// repository, but copied from their packages. The app only loads them when they are needed.
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const json = async (path) => JSON.parse(await readFile(join("node_modules", path), "utf8"));
const versions = async (names) =>
  (await Promise.all(names.map(async (name) => `${name} ${(await json(`${name}/package.json`)).version}`))).join("\n");

/** Does nothing if the folder is there already, made from the same packages by the same script. */
async function make(folder, packages, work) {
  const stamp = `${await versions(packages)}\n${REVISION}`;
  if ((await readFile(join(folder, "version.txt"), "utf8").catch(() => "")) === stamp) return;
  await rm(folder, { recursive: true, force: true });
  await mkdir(folder, { recursive: true });
  await work(folder);
  await writeFile(join(folder, "version.txt"), stamp);
}
const REVISION = 2;

const codeOf = (emoji) => [...emoji].map((c) => c.codePointAt(0).toString(16).padStart(4, "0")).join("-");
const plain = (code) => code.replaceAll("-fe0f", "");
const TONES = ["\u{1f3fb}", "\u{1f3fc}", "\u{1f3fd}", "\u{1f3fe}", "\u{1f3ff}"];
const PEOPLE = /[\u{1f468}\u{1f469}\u{1f9d1}\u{1f466}-\u{1f467}\u{1f9d2}]/gu;

/** Like on phones, people come right after the faces. */
const GROUPS = [
  ["Smileys & People", [0, 1]],
  ["Animals & Nature", [2]],
  ["Food & Drink", [3]],
  ["Activities", [5]],
  ["Travel & Places", [4]],
  ["Objects", [6]],
  ["Symbols", [7]],
  ["Flags", [8]],
];

await make("public/emoji", ["@lobehub/fluent-emoji-3d", "unicode-emoji-json", "emojilib"], async (folder) => {
  const from = "node_modules/@lobehub/fluent-emoji-3d/assets";
  const files = new Map((await readdir(from)).map((file) => [plain(file.replace(".webp", "")), file]));
  const has = (emoji) => files.get(plain(codeOf(emoji)));
  const groups = Object.values(await json("unicode-emoji-json/data-by-group.json")).map((g) => g.emojis);
  const words = await json("emojilib/dist/emoji-en-US.json");
  const wanted = [];

  /** "👋#", where # is the place of the skin tone. Only if there are pictures for all tones. */
  const toned = (emoji) => {
    const bare = emoji.replace("\ufe0f", "");
    const patterns = [emoji.replace(PEOPLE, "$&#"), bare.replace(/^./u, "$&#")];
    return patterns.find((p) => p.includes("#") && TONES.every((tone) => has(p.replaceAll("#", tone))));
  };
  const list = GROUPS.map(([name, parts]) => ({
    name,
    emojis: parts
      .flatMap((i) => groups[i])
      .filter(({ emoji }) => has(emoji))
      .map(({ emoji, name: label, skin_tone_support }) => {
        const tones = skin_tone_support ? toned(emoji) : undefined;
        wanted.push(emoji, ...(tones ? TONES.map((tone) => tones.replaceAll("#", tone)) : []));
        const own = new Set(label.toLowerCase().split(/\W+/));
        const tags = (words[emoji] ?? []).map((w) => w.replaceAll("_", " ")).filter((w) => !own.has(w));
        return [emoji, label.replace(/^flag: /, ""), tags.join(" "), ...(tones ? [tones] : [])];
      }),
  }));
  // The package has the second and the third skin tone the wrong way round.
  const swapped = (emoji) => emoji.replace(/[\u{1f3fc}\u{1f3fd}]/gu, (tone) => (tone === "\u{1f3fc}" ? "\u{1f3fd}" : "\u{1f3fc}"));
  await Promise.all(wanted.map((emoji) => cp(join(from, has(swapped(emoji))), join(folder, `${codeOf(emoji)}.webp`))));
  await writeFile(join(folder, "list.json"), JSON.stringify(list));
  await writeFile(
    join(folder, "LICENSE.txt"),
    `Emojis: Fluent Emoji, Copyright (c) Microsoft Corporation, MIT License.
https://github.com/microsoft/fluentui-emoji
Packaged by LobeHub, MIT License. https://github.com/lobehub/fluent-emoji
Country flags: Noto Emoji, Google, Apache License 2.0 and public domain.
https://github.com/googlefonts/noto-emoji
Names and search words: unicode-emoji-json and emojilib, MIT License.
`,
  );
  console.log(`Emojis: ${list.reduce((n, g) => n + g.emojis.length, 0)} with ${wanted.length} pictures`);
});

await make("public/pdf", ["pdfjs-dist"], async (folder) => {
  const from = "node_modules/pdfjs-dist";
  for (const file of ["pdf.min.mjs", "pdf.worker.min.mjs"]) await cp(join(from, "legacy/build", file), join(folder, file));
  for (const part of ["cmaps", "standard_fonts", "wasm", "iccs"]) await cp(join(from, part), join(folder, part), { recursive: true });
  await cp(join(from, "LICENSE"), join(folder, "LICENSE.txt"));
  console.log("PDF reader copied");
});
