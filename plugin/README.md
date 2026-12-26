# Kept for Claude

Lets Claude read your canvases in [Kept](https://kept-canvas.vercel.app), a free canvas for images,
videos and notes, and add to them. Your workspace stays on your computer. Only what Claude reads in a
chat is sent to Claude.

## Set up

Needs Node.js 20 or newer, and Chrome or Edge.

1. In Kept, open **Settings → Folder & Workspace → Connect a folder**.
2. Install the plugin with the same folder:

   ```
   claude plugin marketplace add oshishbarasagade/kept-canvas
   claude plugin install kept@kept-canvas --config "folder=/path/to/your/Kept folder"
   ```

3. Start a new session and ask, for example, “What is still open on my canvases?”, “Look at the
   video beach.mp4 in Kept.” or “Put a packing list on my canvas.”

## What it can do

| Tool | Purpose |
| --- | --- |
| `list_canvases`, `read_canvas` | Notes, lists, links, files, frames and what arrows connect |
| `find_items`, `list_todos` | Search all canvases, collect open or finished tasks |
| `view_canvas`, `view_image`, `view_video` | Pictures of a canvas, an image, or moments of a video |
| `add_items` | Add notes, to-do lists, headings, links and files |
| `edit_todo`, `edit_note` | Tick or add tasks, extend or replace a note |

It reads the connected folder, and leaves requests for changes in its `inbox`. Kept carries them out
while it is open, shows a message, and undo works. Nothing can be deleted. The plugin makes no
connections to the internet. It starts Chrome or Edge in the background to draw pictures.

Source: `mcp/` in the [repository](https://github.com/oshishbarasagade/kept-canvas). MIT License with the Commons Clause: free to use, not to sell.
