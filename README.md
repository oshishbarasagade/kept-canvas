# Kept

**Your Workspace. Your Device. Your Data.**

**[Open the app: kept-canvas.vercel.app](https://kept-canvas.vercel.app)**

A minimal infinite canvas for images, videos and notes. No account, no cloud, no subscription:
everything is stored in your browser and works offline. Free and open source under the MIT License.

## Run it

Requires Node.js 20 or newer.

```bash
npm install
npm run dev        # development, http://localhost:3000
npm run build      # finished app in ./out
npm start          # serves ./out on http://localhost:3000
```

`out` contains plain static files. Host it on any static host, at the root of a domain and over
HTTPS (browsers require it for offline support; `localhost` also works).

## Use it

| Action | How |
| --- | --- |
| Pan | Drag empty canvas, scroll, hold Space, or use the middle mouse button |
| Zoom | Ctrl/⌘ + scroll, pinch, or Ctrl/⌘ + `+` / `-` / `0` |
| Add | Drop or paste files, or press `N` note, `T` text, `I` image, `M` video |
| Edit text | Double-click, or Enter. On touch screens, tap a selected note |
| Select several | Shift + click, or Ctrl/⌘ + A |
| Delete, undo, redo | Delete, Ctrl/⌘ + Z, Ctrl/⌘ + Shift + Z |

Images: JPG, PNG, WebP, GIF. Videos: MP4, WebM, and MOV where the browser supports the codec.
Moving an item brings it to the front.

## Your data

- The workspace lives in this browser's IndexedDB. Clearing the site's data deletes it, so export a
  backup now and then.
- Capacity depends on the browser's quota. Settings shows how much is used.
- A backup is a ZIP with `manifest.json`, `elements.json`, `settings.json` and the original files in
  `assets/`. It is checked completely before anything is imported, and an import succeeds as a whole
  or changes nothing. One backup can hold up to 1.7 GB of media.
- Deleted media stays on disk until the next launch, so that undo works.
- App updates are installed in the background and start once all of the app's tabs are closed.

## How it works

| Path | Purpose |
| --- | --- |
| `lib/store.ts` | App state, undo history, view (Zustand) |
| `lib/saver.ts` | Autosave: debounced, batched, retried, safe on tab close |
| `lib/db.ts` | Database with `elements`, `assets`, `settings` (Dexie) |
| `lib/backup.ts` | Export, validation and import (JSZip) |
| `lib/tab-lock.ts` | Lets one tab edit at a time |
| `components/Canvas.tsx` | Mouse, touch, wheel, drop and paste |
| `components/ElementNodes.tsx` | Canvas drawing (React-Konva) |
| `components/LiveMedia.tsx` | Videos and animated images |
| `scripts/` | Service worker generation and local server |

Videos are real `<video>` elements below the canvas. The canvas cuts an opening where a video
belongs, so playback stays native and efficient while notes and images can still overlap it.

## Test

```bash
npm test           # unit tests
npm run test:e2e   # builds, then tests the real app (needs Google Chrome)
```

The Inter typeface is included under the SIL Open Font License, see `app/fonts/OFL.txt`.
