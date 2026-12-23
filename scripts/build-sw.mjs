// Writes out/sw.js with the list of files the app needs to run offline.
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";

const OUT = "out";
const entries = await readdir(OUT, { recursive: true, withFileTypes: true });
const paths = entries
  .filter((e) => e.isFile())
  .map((e) => relative(OUT, join(e.parentPath, e.name)).split(sep).join("/"))
  // .txt files are only used for navigation between pages, and there is just one page.
  .filter((p) => !/(^sw\.js$|^social\.png$|^about\/|^pdf\/|^emoji\/.*(webp|txt)$|\.txt$|\.map$|^404|^_not-found)/.test(p))
  .sort();

const hash = createHash("sha256");
for (const path of paths) hash.update(path).update(await readFile(join(OUT, path)));

// Large parts that are only stored once they are used. Their folders say what they were made from.
const extras = createHash("sha256");
for (const folder of ["emoji", "pdf"]) extras.update(await readFile(join(OUT, folder, "version.txt")));

const files = paths.map((p) => (p === "index.html" ? "/" : `/${p}`));
const template = await readFile("scripts/sw.template.js", "utf8");
await writeFile(
  join(OUT, "sw.js"),
  template
    .replace("__VERSION__", hash.digest("hex").slice(0, 12))
    .replace("__EXTRAS__", extras.digest("hex").slice(0, 12))
    .replace("__FILES__", JSON.stringify(files, null, 2)),
);
console.log(`Service worker: ${files.length} files available offline`);
