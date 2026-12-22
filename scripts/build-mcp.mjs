// Builds the MCP server into mcp/dist, and packs it as kept.mcpb for Claude Desktop.
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import JSZip from "jszip";
import { build } from "rolldown";

const OUT = "mcp/dist";
const SERVER = join(OUT, "server");
const { version, license } = JSON.parse(await readFile("package.json", "utf8"));

await rm(OUT, { recursive: true, force: true });
await mkdir(SERVER, { recursive: true });
await Promise.all([
  build({
    input: "mcp/server.ts",
    platform: "node",
    transform: { define: { VERSION: JSON.stringify(version) } },
    output: { file: join(SERVER, "index.mjs"), format: "esm", minify: true, codeSplitting: false },
  }),
  build({
    input: "mcp/page.ts",
    platform: "browser",
    transform: { define: { "process.env.NODE_ENV": '"production"' } },
    output: { file: join(SERVER, "page.js"), format: "iife", minify: true, codeSplitting: false },
  }),
  cp("app/fonts", join(SERVER, "fonts"), { recursive: true }),
]);
const css = await readFile("app/globals.css", "utf8");
await writeFile(join(SERVER, "page.css"), css.match(/@font-face \{[^}]*\}/g).join("\n"));
await writeFile(
  join(SERVER, "page.html"),
  '<!doctype html><meta charset="utf-8"><title>Kept</title><link rel="stylesheet" href="page.css"><script src="page.js"></script>',
);
await cp("LICENSE", join(OUT, "LICENSE"));
await cp("public/icons/icon-512.png", join(OUT, "icon.png"));
await writeFile(
  join(OUT, "manifest.json"),
  JSON.stringify(
    {
      manifest_version: "0.3",
      name: "kept",
      display_name: "Kept",
      version,
      description: "Lets Claude read your Kept canvases: notes, to-dos, images and videos. It never changes anything.",
      author: { name: "Kept", url: "https://github.com/oshishbarasagade/kept-canvas" },
      homepage: "https://kept-canvas.vercel.app",
      icon: "icon.png",
      license,
      server: {
        type: "node",
        entry_point: "server/index.mjs",
        mcp_config: { command: "node", args: ["${__dirname}/server/index.mjs", "${user_config.folder}"] },
      },
      user_config: {
        folder: {
          type: "directory",
          title: "Kept folder",
          description: "The folder connected in Kept under Settings → Folder & Workspace",
          required: true,
        },
      },
      compatibility: { platforms: ["win32", "darwin", "linux"], runtimes: { node: ">=20.0.0" } },
    },
    null,
    2,
  ),
);

const zip = new JSZip();
for (const entry of await readdir(OUT, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const path = join(entry.parentPath, entry.name);
  zip.file(path.slice(OUT.length + 1).replaceAll("\\", "/"), await readFile(path));
}
const packed = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
await writeFile(join(OUT, "kept.mcpb"), packed);
console.log(`MCP server: ${OUT}/server/index.mjs, ${OUT}/kept.mcpb (${(packed.length / 1024 ** 2).toFixed(1)} MB)`);
