import type { TodoItem } from "./types";

/**
 * Takes over the edited text, where every line is a task. Ticks stay with their tasks:
 * lines before and after the edited part are recognised, whatever was added or removed between.
 * `origin` is the list as it was before editing began.
 */
export function editTodo(items: TodoItem[], text: string, origin = items): TodoItem[] {
  const lines = text.split("\n");
  const shorter = Math.min(items.length, lines.length);
  let before = 0;
  while (before < shorter && items[before]!.text === lines[before]) before++;
  let after = 0;
  while (
    after < shorter - before &&
    items[items.length - 1 - after]!.text === lines[lines.length - 1 - after]
  ) {
    after++;
  }
  const edited = lines.slice(before, lines.length - after);
  const old = items.slice(before, items.length - after);
  // Enter splits a task. Its tick goes to the part that was ticked to begin with, which is
  // the second one if a new task was written in front of it.
  const known = edited.findIndex((line) => origin.some((item) => (item.done || item.due) && item.text === line));
  const heir = old.length === 1 && edited.length > 1 && known >= 0 ? known : 0;
  const changed = edited.map((line, i) => {
    const from = old.length === 1 ? (i === heir ? old[0] : undefined) : old[i];
    return { text: line, done: !!from?.done && line.trim() !== "", ...(from?.due && { due: from.due }) };
  });
  return [...items.slice(0, before), ...changed, ...items.slice(items.length - after)];
}
