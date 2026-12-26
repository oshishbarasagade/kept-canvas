# Kept

**Your Workspace. Your Device. Your Data.**

**[Open the app: kept-canvas.vercel.app](https://kept-canvas.vercel.app)** · [About Kept](https://kept-canvas.vercel.app/about/)

![The canvas with a frame, notes, a to-do list, audio and a link](docs/screenshot.png)

A minimal infinite canvas for images, videos and notes. No account, no cloud, no subscription:
everything is stored in your browser and works offline. Free to use, with its code open to read.
Selling it is not allowed, see [License](#license).

## Run it

Requires Node.js 20 or newer.

```bash
npm install
npm run dev        # development, http://localhost:3000
npm run build      # finished app in ./out
npm start          # serves ./out on http://localhost:3000
```

`out` contains plain static files. Host it on any static host, at the root of a domain and over
HTTPS (browsers require it for offline support; `localhost` also works). Only link previews need a
server: `api/preview.mjs` runs as a function on Vercel, and `npm start` includes it. Without it, and
in `npm run dev`, links stay plain.

## Use it

| Action | How |
| --- | --- |
| Pan | Scroll, hold Space and drag, or drag with the middle mouse button. One finger on touch screens |
| Zoom | Ctrl/⌘ + scroll, pinch, or Ctrl/⌘ + `+` / `-` / `0` |
| Add files | Drop or paste them, or press `I` image, `M` video, `U` audio |
| Write | `N` note, `T` text, `K` to-do list, `G` table. In a list, every line is a task |
| Emojis and stickers | `E`. Click one or drag it onto the canvas. Press long for skin tones. Packs for travel, study and work |
| Draw | `R` shape, `A` arrow or line, `D` pencil or eraser, `F` frame |
| Kanban board | `Q`. **Add card** at the foot of a column, then drag the card on. **Column** in the panel turns any frame into one |
| Countdown | `C`. Counts the days until a date |
| Habits and goals | `H`. A card for your year. Give each habit its hours for a full and for a busy day, start a clock while you work, and see every day as a box for the week, month or year. Goals show whether you are on time, also for income from a Money card. Reminders tell you when to start, when your hours are reached and what is still open |
| Income and expenses | `W`. A card with what is left this month. Double-click it to add amounts, save your clients, mark what they paid, repeat them every month and see who paid and where the money went |
| Voice note | The **⋯** menu of the tools. Records with the microphone, straight onto the canvas |
| PDF | `P`, or drop it. Its pages become images in a frame, up to 40 |
| Focus timer | Top right. 25 minutes of work, then 5 minutes of break |
| Canvas inside a canvas | `B` adds a card. Double-click opens its canvas, the arrow in the bar leads back |
| Link, screenshot | `L`, `S`. A pasted web address also becomes a link |
| Edit text | Double-click, or Enter. On touch screens, tap a selected note |
| Select several | Drag a box on empty canvas, Shift + click, or Ctrl/⌘ + A. Shift adds to the selection |
| Copy, cut, paste, duplicate | Ctrl/⌘ + C, X, V, D. Pasted text becomes a note |
| Save an image, video or audio file | Ctrl/⌘ + S, or right-click |
| Colour, line width, fill, opacity | **Colour** in the panel of the selected item. The last circle opens a picker for any colour |
| Crop, filters | **Crop** in the panel of an image. The file itself stays as it is |
| Bold, headings, lists, links in a note | The bar above the note while you write. It adds `**bold**`, `# `, `- ` and `[[links]]`, which show as formatting when you are done |
| Day and time for tasks | **Dates** in the panel of a to-do list, or click a date. Today and late ones stand out |
| Repeat a task, get a reminder | Also in **Dates**. Ticking a repeating task moves it to its next day. Reminders need Kept to be open |
| See the tasks of all canvases | **Upcoming tasks**, top right |
| Labels | **Labels** in the panel. The search finds and filters by them |
| Align, same spaces, tidy up | Select several items, then use the panel. Right-click on empty canvas tidies up all photos |
| Group, ungroup | Ctrl/⌘ + G, Ctrl/⌘ + Shift + G |
| Bend an arrow, write on it | Drag its middle, double-click it |
| Lock or unlock | Ctrl/⌘ + Shift + L, or **Lock** in the panel |
| Move without snapping | Hold Ctrl/⌘ while dragging |
| Bring to front, send to back | `]` and `[` |
| Search notes on all canvases | Ctrl/⌘ + F |
| Fit to screen, all shortcuts | Shift + 1, `?` |
| Delete, undo, redo | Delete, Ctrl/⌘ + Z, Ctrl/⌘ + Shift + Z |
| Keep something for later | **Unsorted**, top right. Drag it onto any canvas when it has a place |
| Bring back something deleted | The trash, bottom left |

Videos start muted and by themselves, up to eight at a time to avoid lag. The buttons in their corner
play, pause and turn on the sound.

While something is selected, the tools make room for a panel with everything you can do with it. The
arrow on top, Escape or a click on empty canvas brings the tools back.

Links show the title, text and picture of their website. **Preview** and **Link info** in the panel hide
either part, **Rename** and **Caption** add your own words. YouTube and Vimeo videos play inside the
card, once you click them.

In a table, Tab and Enter move on and add rows. Cells copied from a spreadsheet can be pasted. Deleting
the card of a canvas keeps the canvas, which stays in the list.

Arrows that start or end on an item stick to it. Frames take everything along whose middle is inside.
Shift draws even shapes and straight angles. Screenshots need a browser on a computer.

Settings has fonts, font size, theme, canvas background, grid and density. They are saved like
everything else.

Right-click, or press long on touch screens, for a menu with all actions. A copied image can be pasted
into other apps too. Browsers don't allow that for videos, so save those instead.

Click the workspace name for the list of canvases. The export menu saves a canvas or the selection
as a PNG.

Images: JPG, PNG, WebP, GIF. Videos: MP4, WebM, and MOV where the browser supports the codec.
Audio: MP3, WAV, M4A, OGG, FLAC. PDFs too.

## Use it with Claude

The MCP server in `mcp/` lets Claude read your canvases and add to them. It works with the files
of a connected folder on your computer. What Claude reads is sent to Claude, like everything else in
a chat.

1. In Kept, open **Settings → Folder & Workspace → Connect a folder** (Chrome or Edge).
2. Add it to Claude, with the same folder. Needs Node.js 20 or newer.
   - **Claude Code**, as a plugin:

     ```bash
     claude plugin marketplace add oshishbarasagade/kept-canvas
     claude plugin install kept@kept-canvas --config "folder=/path/to/your/Kept folder"
     ```

   - **Claude Desktop:** run `npm install` and `npm run build:mcp` in this project. Then open
     Settings → Extensions → Advanced settings → Install extension, and choose `mcp/dist/kept.mcpb`.
3. Start a new session.

| Tool | What Claude can do |
| --- | --- |
| `list_canvases` | See all canvases and what is on them |
| `read_canvas` | Read notes, lists, links, files, frames and what arrows connect |
| `find_items` | Search every canvas, or list all videos, links and so on |
| `list_todos` | Collect open or finished tasks |
| `view_canvas` | Look at a canvas or a frame as a picture |
| `view_image`, `view_video` | Look at an image, or at still pictures from a video |
| `add_items` | Add notes, to-do lists, headings, links and files, also in a new frame |
| `edit_todo`, `edit_note` | Tick or add tasks, extend or replace a note |

Then ask, for example, “What is still open on my canvases?”, “Look at the video beach.mp4 in Kept.” or
“Put a packing list on my canvas.”

Reading also works while Kept is closed. Changes are made by the app itself: Claude leaves a request
in the `inbox` of the folder, and Kept carries it out, at once or when it is next opened. It shows a
message each time, and undo works. Claude can’t delete anything, and an item you changed in the
meantime stays as you left it.

Pictures are drawn by the installed Chrome or Edge in the background. Claude can’t hear sound.

## Your data

- The workspace lives in this browser's IndexedDB. Clearing the site's data deletes it, so export a
  backup now and then.
- **Link previews** are the one thing that needs a server, because browsers don't let one website read
  another. The address of a new link goes to the server the app comes from, which reads the page and
  sends back title, text and picture. It keeps nothing. The result is stored in your browser like
  everything else. Settings can turn this off. A video from YouTube or Vimeo loads from there
  when you play it.
- Capacity depends on the browser's quota. Settings shows how much is used.
- **Connected folder** (Chrome and Edge on a computer): Settings can keep a copy of the workspace as
  real files in a folder. Changes go from the app to the folder. If something else changes the
  folder, updating stops until you have reviewed it, so nothing is overwritten. After a restart,
  the browser may ask for access again.
- A backup is a ZIP with `manifest.json`, `canvases.json`, `elements.json`, `settings.json` and the original files in
  `assets/`. It is checked completely before anything is imported, and an import succeeds as a whole
  or changes nothing. One ZIP can hold up to 1.7 GB of media. A connected folder has no
  such limit.
- Deleted items stay in the trash until you empty it. It is not part of backups. Their media is removed
  from the disk at the next launch after that.
- App updates are installed in the background. A tab that was just opened switches by itself, others
  offer to reload.

## How it works

| Path | Purpose |
| --- | --- |
| `lib/store.ts` | App state, undo history, view (Zustand) |
| `lib/saver.ts` | Autosave: debounced, batched, retried, safe on tab close |
| `lib/db.ts` | Database with `elements`, `assets`, `canvases`, `settings`, `trash` (Dexie) |
| `lib/backup.ts` | Export, validation and import (JSZip) |
| `lib/folder.ts`, `lib/folder-sync.ts` | Connected folder (File System Access API) |
| `lib/inbox.ts`, `lib/requests.ts` | Carries out what Claude asks for |
| `api/preview.mjs`, `lib/preview.ts` | Previews of links |
| `lib/tab-lock.ts` | Lets one tab edit at a time |
| `components/Canvas.tsx` | Mouse, touch, wheel, drop and paste |
| `lib/paint.ts` | What each item looks like, for the screen and for image export |
| `lib/columns.ts`, `lib/cards.ts` | Columns that keep their cards in order, Kanban boards, countdowns, money |
| `lib/money.ts` | Sums, months and amounts of the money card |
| `lib/emoji.ts`, `lib/photo.ts`, `lib/pdf.ts`, `lib/voice.ts`, `lib/focus.ts` | One file for each of these tools |
| `lib/create.ts`, `lib/connect.ts` | Drawing new items, arrows that stick |
| `components/ElementNodes.tsx` | Canvas drawing (React-Konva) |
| `components/LiveMedia.tsx` | Videos and animated images |
| `mcp/` | MCP server: `workspace.ts` reads the folder, `browser.ts` and `page.ts` make pictures |
| `plugin/` | The built plugin for Claude Code. Made by `npm run build:mcp`, not edited by hand |
| `scripts/` | Service worker generation, local server, and `build-extras.mjs`, which copies the emoji pictures and the PDF reader from their packages to `public/` |

Videos are real `<video>` elements below the canvas. The canvas cuts an opening where a video
belongs, so playback stays native and efficient while notes and images can still overlap it.

## Test

```bash
npm test           # unit tests
npm run test:e2e   # builds, then tests the real app (needs Google Chrome)
```

## License

Kept is under the MIT License with the [Commons Clause](https://commonsclause.com), see [LICENSE](LICENSE).
You may use it, also for your work, and you may change and share it. You may not sell it, or a paid product
or service that is mostly Kept. Versions up to 1.11.2 were published under the MIT License alone.

The parts below come from others and keep their own licenses.

Emoji pictures are [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) by Microsoft (MIT). iPhones, iPads and
Macs show the Apple emojis of their own system instead; these are not part of Kept. PDFs are read with
[PDF.js](https://github.com/mozilla/pdf.js) by Mozilla (Apache 2.0). Both are stored for offline use once you use them.

Inter, Geist, DM Sans, Roboto and Plus Jakarta Sans are included under the SIL Open Font License, see `app/fonts/OFL.txt`.
