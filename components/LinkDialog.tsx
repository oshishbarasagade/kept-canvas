import { useState } from "react";
import { addLink, changeLink } from "@/lib/actions";
import { getState, useStore } from "@/lib/store";
import { parseUrl } from "@/lib/url";
import { Dialog } from "./Dialog";

const FIELD =
  "h-9 w-full rounded-[9px] bg-well px-3 ring-1 transition-shadow outline-none ring-inset select-text placeholder:text-faint";

/** Adds a link, or changes an existing one. */
export function LinkDialog() {
  const linking = useStore((s) => s.linking)!;
  const existing = linking.id ? getState().elements[linking.id] : undefined;
  const link = existing?.type === "link" ? existing : null;
  const [url, setUrl] = useState(link?.url ?? "");
  const [title, setTitle] = useState(link?.title ?? "");
  const [caption, setCaption] = useState(link?.caption ?? "");
  const [invalid, setInvalid] = useState(false);
  const close = () => useStore.setState({ linking: null });
  const heading = link ? "Edit link" : "Add link";

  function save() {
    const address = parseUrl(url);
    if (!address) return setInvalid(true);
    close();
    if (link) changeLink(link.id, address, title.trim(), caption.trim());
    else addLink(address, title.trim(), linking.at);
  }

  return (
    <Dialog label={heading} onClose={close} className="m-auto w-[360px] p-5">
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <h2 className="text-[calc(15px*var(--text))] font-semibold tracking-[-0.01em]">{heading}</h2>
        <label className="mt-4 block">
          <span className="mb-1.5 block text-muted">Address</span>
          <input
            autoFocus
            type="url"
            value={url}
            placeholder="example.com"
            spellCheck={false}
            aria-invalid={invalid}
            aria-describedby={invalid ? "link-error" : undefined}
            onChange={(event) => {
              setUrl(event.target.value);
              setInvalid(false);
            }}
            className={`${FIELD} ${invalid ? "ring-bad" : "ring-tint/[0.09] focus:ring-tint/30"}`}
          />
        </label>
        {invalid && (
          <p id="link-error" role="alert" className="mt-1.5 text-bad">
            Enter a web address, such as example.com.
          </p>
        )}
        <label className="mt-3 block">
          <span className="mb-1.5 block text-muted">Title (optional)</span>
          <input
            data-focus={linking.field === "title" || undefined}
            value={title}
            placeholder={link?.preview?.title}
            maxLength={200}
            onChange={(event) => setTitle(event.target.value)}
            className={`${FIELD} ring-tint/[0.09] focus:ring-tint/30`}
          />
        </label>
        {link && (
          <label className="mt-3 block">
            <span className="mb-1.5 block text-muted">Caption (optional)</span>
            <input
              data-focus={linking.field === "caption" || undefined}
              value={caption}
              maxLength={500}
              onChange={(event) => setCaption(event.target.value)}
              className={`${FIELD} ring-tint/[0.09] focus:ring-tint/30`}
            />
          </label>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={close}
            className="h-8 rounded-[9px] px-3.5 font-medium text-muted transition-colors hover:bg-hover hover:text-ink"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="h-8 rounded-[9px] bg-ink px-4 font-medium text-on-ink transition-opacity hover:opacity-90"
          >
            {link ? "Save" : "Add"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
