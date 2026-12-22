import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { openAsBlob } from "node:fs";
import { basename, isAbsolute, join } from "node:path";
import { EXTENSIONS, sniff } from "../lib/media";
import {
  type CanvasRequest,
  failedName,
  INBOX,
  REQUEST_FORMAT,
  REQUEST_NAME,
  REQUEST_VERSION,
} from "../lib/requests";
import { ProblemError } from "./workspace";

/** How long to wait for Kept. After that, the request stays until the app is opened. */
const WAIT = Number(process.env.KEPT_WAIT) || 15_000;

/** `stored` is the name of the copy in the inbox. */
export type OutgoingFile = { path: string; name: string; stored: string };

/** Only real images, videos and sounds are copied, whatever their names say. */
export async function prepareMedia(path: string): Promise<OutgoingFile> {
  if (!isAbsolute(path)) throw new ProblemError(`“${path}” has to be an absolute path.`);
  if (!(await stat(path).catch(() => null))?.isFile()) throw new ProblemError(`There is no file “${path}”.`);
  const type = await sniff(await openAsBlob(path));
  if (!type) throw new ProblemError(`“${basename(path)}” isn’t an image, video or audio file that Kept supports.`);
  return { path, name: basename(path), stored: `${crypto.randomUUID()}.${EXTENSIONS[type.mime] ?? "bin"}` };
}

const exists = (path: string) => stat(path).then(() => true, () => false);

/** An edit builds on what the folder shows, which does not include changes that still wait. */
async function refuseSecondEdit(inbox: string, ids: string[]) {
  for (const name of (await readdir(inbox)).filter((n) => REQUEST_NAME.test(n))) {
    const waiting = await readFile(join(inbox, name), "utf8").then((t) => JSON.parse(t) as CanvasRequest, () => null);
    if (waiting?.edit?.some((e) => ids.includes(e.id))) {
      throw new ProblemError("An earlier change to this item is still waiting. It is made when Kept is open. Then try again.");
    }
  }
}

/** Hands a request to the app and waits until it is done. */
export async function sendRequest(
  folder: string,
  content: Omit<CanvasRequest, "format" | "version">,
  files: OutgoingFile[],
): Promise<string> {
  const inbox = join(folder, INBOX);
  await mkdir(inbox, { recursive: true });
  await refuseSecondEdit(inbox, content.edit.map((e) => e.id));
  const name = `${Date.now()}-${crypto.randomUUID()}.json`;
  const request: CanvasRequest = { format: REQUEST_FORMAT, version: REQUEST_VERSION, ...content };
  try {
    for (const file of files) await copyFile(file.path, join(inbox, file.stored));
    // Renamed at the end, so that the app never sees half a request.
    await writeFile(join(inbox, `${name}.tmp`), JSON.stringify(request));
    await rename(join(inbox, `${name}.tmp`), join(inbox, name));
  } catch (error) {
    for (const file of [...files.map((f) => f.stored), `${name}.tmp`]) await rm(join(inbox, file), { force: true });
    throw new ProblemError(`The request can’t be written to the Kept folder: ${(error as Error).message}`);
  }
  for (const end = Date.now() + WAIT; Date.now() < end; ) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    if (await exists(join(inbox, name))) continue;
    const failed = join(inbox, failedName(name));
    const reason = await readFile(failed, "utf8").catch(() => null);
    if (reason === null) return "Done.";
    await rm(failed, { force: true });
    throw new ProblemError(reason);
  }
  return "Not done yet: Kept hasn’t picked this up. It is saved, and happens by itself once Kept is open in the browser with this folder connected. Don’t send it again.";
}
