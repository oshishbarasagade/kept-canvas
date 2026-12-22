// Builds the MCP server into plugin/, the plugin for Claude Code. That folder is part of the
// repository, so that people can install it without building anything. For Claude Desktop, the
// same files are packed as mcp/dist/kept.mcpb.
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import JSZip from "jszip";
import { build } from "rolldown";

const OUT = "plugin";
const SERVER = join(OUT, "server");
const PACKED = "mcp/dist";
const { version, license } = JSON.parse(await readFile("package.json", "utf8"));
const description = "Lets Claude read your Kept canvases and add to them: notes, to-dos, images and videos.";
const author = { name: "Kept", url: "https://github.com/oshishbarasagade/kept-canvas" };
const folder = {
  type: "directory",
  title: "Kept folder",
  description: "The folder connected in Kept under Settings → Folder & Workspace",
};
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

await rm(OUT, { recursive: true, force: true });
await rm(PACKED, { recursive: true, force: true });
await mkdir(join(OUT, ".claude-plugin"), { recursive: true });
await mkdir(SERVER);
await mkdir(PACKED, { recursive: true });

const bundles = await Promise.all([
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
]);

// The licenses of the packages in there ask to be passed on.
const packages = new Set(
  bundles
    .flatMap(({ output }) => output.flatMap((chunk) => Object.keys(chunk.modules ?? {})))
    .flatMap((id) => /^.*node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+/.exec(id.replace(/^\0/, ""))?.[0] ?? []),
);
const notices = [];
for (const path of packages) {
  const info = JSON.parse(await readFile(join(path, "package.json"), "utf8"));
  const file = (await readdir(path)).find((name) => /^licen[cs]e/i.test(name));
  const text = file ? await readFile(join(path, file), "utf8") : `License: ${info.license}`;
  notices.push(`${info.name} ${info.version}\n\n${text.replace(/\r/g, "").trim()}\n`);
}
await writeFile(join(OUT, "THIRD-PARTY-LICENSES.txt"), notices.sort().join(`\n${"-".repeat(80)}\n\n`));

await cp("app/fonts", join(SERVER, "fonts"), { recursive: true });
const css = await readFile("app/globals.css", "utf8");
await writeFile(join(SERVER, "page.css"), css.match(/@font-face \{[^}]*\}/g).join("\n"));
await writeFile(
  join(SERVER, "page.html"),
  '<!doctype html><meta charset="utf-8"><title>Kept</title><link rel="stylesheet" href="page.css"><script src="page.js"></script>',
);
await cp("LICENSE", join(OUT, "LICENSE"));
await cp("public/icons/icon-512.png", join(OUT, ".claude-plugin", "icon.png"));
await cp("mcp/README.md", join(OUT, "README.md"));

const zip = new JSZip();
for (const entry of await readdir(OUT, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const path = join(entry.parentPath, entry.name);
  zip.file(path.slice(OUT.length + 1).replaceAll("\\", "/"), await readFile(path));
}
zip.file("icon.png", await readFile("public/icons/icon-512.png"));
zip.file(
  "manifest.json",
  json({
    manifest_version: "0.3",
    name: "kept",
    display_name: "Kept",
    version,
    description,
    author,
    homepage: "https://kept-canvas.vercel.app",
    icon: "icon.png",
    license,
    server: {
      type: "node",
      entry_point: "server/index.mjs",
      mcp_config: { command: "node", args: ["${__dirname}/server/index.mjs", "${user_config.folder}"] },
    },
    user_config: { folder: { ...folder, required: true } },
    compatibility: { platforms: ["win32", "darwin", "linux"], runtimes: { node: ">=20.0.0" } },
  }),
);
const packed = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
await writeFile(join(PACKED, "kept.mcpb"), packed);

await writeFile(
  join(OUT, ".claude-plugin", "plugin.json"),
  json({
    name: "kept",
    displayName: "Kept",
    version,
    description,
    author,
    homepage: "https://kept-canvas.vercel.app",
    repository: author.url,
    license,
    mcpServers: {
      kept: { command: "node", args: ["${CLAUDE_PLUGIN_ROOT}/server/index.mjs", "${user_config.folder}"] },
    },
    userConfig: { folder: { ...folder, default: "" } },
  }),
);
console.log(`Plugin: ${OUT}/, Claude Desktop: ${PACKED}/kept.mcpb (${(packed.length / 1024 ** 2).toFixed(1)} MB)`);
