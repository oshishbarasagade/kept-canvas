import type { Page } from "@playwright/test";
import { addNote, drag, drop, expect, newCanvas, openCanvas, readStore, saved, showTools, test, tool } from "./helpers";

const items = async (page: Page) => {
  await saved(page);
  return readStore(page, "elements");
};
const byText = async (page: Page, text: string) => (await items(page)).find((el) => el.text === text)!;
/** Tiles that don't fit are behind "More". */
const action = async (page: Page, name: string) => {
  const button = page.getByRole("button", { name, exact: true });
  if (!(await button.isVisible())) await page.getByRole("button", { name: "More actions" }).click();
  await button.click();
};
const selectAll = async (page: Page) => {
  await showTools(page);
  await page.keyboard.press("Control+a");
};

test("aligns items and spaces them evenly", async ({ page }) => {
  await addNote(page, 300, 200, "a");
  await addNote(page, 620, 300, "b");
  await addNote(page, 1000, 420, "c");
  await selectAll(page);
  await page.getByRole("button", { name: "Align", exact: true }).click();
  await page.getByRole("button", { name: "Align top" }).click();
  expect(new Set((await items(page)).map((el) => el.y))).toEqual(new Set([120]));
  await page.getByRole("button", { name: "Same space across" }).click();
  expect((await byText(page, "b")).x).toBe(530);
  await page.keyboard.press("Control+z");
  expect((await byText(page, "b")).x).toBe(500);
});

test("tidies up photos in one step", async ({ page }) => {
  await drop(page, ["red.png"], 300, 250);
  await drop(page, ["red.png"], 700, 330);
  await drop(page, ["red.png"], 500, 600);
  const before = await items(page);
  await showTools(page);
  await page.mouse.click(1000, 700, { button: "right" });
  await page.getByRole("menuitem", { name: "Tidy up all photos" }).click();
  const after = await items(page);
  expect(new Set(after.map((el) => el.width)).size).toBe(1);
  expect(new Set(after.map((el) => el.x)).size).toBe(2);
  expect(new Set(after.map((el) => el.y)).size).toBe(2);
  await page.keyboard.press("Control+z");
  expect(await items(page)).toEqual(before);
});

test("a group is selected and moved as one, and copies are their own group", async ({ page }) => {
  await addNote(page, 300, 250, "a");
  await addNote(page, 600, 250, "b");
  await selectAll(page);
  await page.keyboard.press("Control+g");
  await showTools(page);
  await drag(page, [300, 300], [300, 400]);
  expect([(await byText(page, "a")).y, (await byText(page, "b")).y]).toEqual([270, 270]);
  await page.keyboard.press("Control+d");
  const groups = (await items(page)).map((el) => el.group);
  expect(groups).toHaveLength(4);
  expect(new Set(groups).size).toBe(2);
  await page.keyboard.press("Control+Shift+g");
  expect((await items(page)).filter((el) => el.group)).toHaveLength(2);
});

test("labels are shown, searched and filtered", async ({ page }) => {
  await addNote(page, 400, 300, "Paint the door");
  await addNote(page, 800, 300, "Other");
  await page.mouse.click(400, 350);
  await action(page, "Labels");
  await page.getByRole("button", { name: "Urgent" }).click();
  await page.getByLabel("New label").fill("House");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  expect((await byText(page, "Paint the door")).labels).toEqual([
    { text: "Urgent", color: "rose" },
    { text: "House", color: "sky" },
  ]);
  await page.keyboard.press("Control+f");
  await page.keyboard.type("house");
  await expect(page.getByRole("option")).toHaveCount(1);
  await page.getByLabel("Search notes").last().fill("");
  await page.getByRole("button", { name: "Urgent" }).click();
  await expect(page.getByRole("option")).toContainText("Paint the door");
});

test("notes are formatted while writing", async ({ page }) => {
  await tool(page, "Add note");
  await page.mouse.click(600, 400);
  await page.getByRole("button", { name: "Heading" }).click();
  await page.keyboard.type("Trip");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Bullet list" }).click();
  await page.keyboard.type("Tickets");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Bags");
  await page.keyboard.press("Shift+Control+ArrowLeft");
  await page.keyboard.press("Control+b");
  await expect(page.getByRole("textbox", { name: "Note" })).toHaveValue("# Trip\n- Tickets\n- **Bags**");
  await page.keyboard.press("Escape");
  expect((await items(page))[0].text).toBe("# Trip\n- Tickets\n- **Bags**");
  await page.keyboard.press("Control+z");
  expect(await items(page)).toEqual([]);
});

test("a link in a note leads to an item on another canvas, and back", async ({ page }) => {
  await addNote(page, 600, 400, "Shopping list");
  await page.getByRole("button", { name: "Workspace and canvases" }).click();
  await page.getByRole("button", { name: "New canvas" }).click();
  await expect(page.getByTestId("canvas-name")).toHaveText("My Canvas 2");
  await tool(page, "Add note");
  await page.mouse.click(600, 400);
  await page.getByRole("button", { name: "Link to a note or canvas" }).click();
  await page.getByLabel("Search notes and canvases").fill("shop");
  await page.getByRole("button", { name: "Shopping list" }).click();
  await expect(page.getByRole("textbox", { name: "Note" })).toHaveValue("[[Shopping list]]");
  await page.keyboard.press("Escape");
  await showTools(page);
  await page.mouse.click(520, 350);
  await expect(page.getByTestId("canvas-name")).toHaveText("My Canvas");
  await expect(page.getByTestId("selection")).toBeVisible();
  await page.getByRole("button", { name: "Back to My Canvas 2" }).click();
  await expect(page.getByTestId("canvas-name")).toHaveText("My Canvas 2");
  await expect(page.getByRole("button", { name: /^Back to My/ })).toHaveCount(0);
});

test("tasks get a day and a time", async ({ page }) => {
  await tool(page, "To-do list");
  await page.mouse.click(600, 400);
  await page.keyboard.type("Pay rent\nCall");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Dates" }).click();
  const dialog = page.getByRole("dialog", { name: "Dates" });
  await dialog.getByRole("button", { name: "Today", exact: true }).click();
  await dialog.getByRole("button", { name: /^Call/ }).click();
  await dialog.getByRole("button", { name: "Next month" }).click();
  await dialog.getByRole("button", { name: "Choose time" }).click();
  await dialog.getByRole("button", { name: "PM", exact: true }).click();
  await dialog.getByRole("group", { name: "Hour" }).getByRole("button", { name: "5", exact: true }).click();
  await dialog.getByRole("group", { name: "Minute" }).getByRole("button", { name: "30" }).click();
  await dialog.getByRole("button", { name: "One minute later" }).click();
  await dialog.getByRole("button", { name: "One minute earlier" }).click();
  await dialog.getByRole("button", { name: "Calendar" }).click();
  const now = await page.evaluate(() => new Date().toLocaleDateString("sv"));
  // A time without a day means today, which the calendar then shows.
  await expect(dialog.locator(`[data-day="${now}"]`)).toHaveAttribute("aria-pressed", "true");
  await dialog.locator(`[data-day="${now}"]`).focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await dialog.getByRole("button", { name: "Done" }).click();
  const week = await page.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toLocaleDateString("sv");
  });
  const [list] = await items(page);
  expect(list.items).toEqual([
    { text: "Pay rent", done: false, due: now },
    { text: "Call", done: false, due: week, time: "17:30" },
  ]);
  // A click on a date opens it again.
  await page.mouse.click(list.x + list.width - 40, list.y + 54);
  await expect(dialog.getByRole("heading", { name: "Call" })).toBeVisible();
  await dialog.getByRole("button", { name: "Remove time" }).click();
  await dialog.getByRole("button", { name: "Remove date" }).click();
  await dialog.getByRole("button", { name: "Done" }).click();
  expect((await items(page))[0].items[1]).toEqual({ text: "Call", done: false });
});

test("a repeating task comes back, reminds, and shows up in the list of all tasks", async ({ page }) => {
  const at = (time: string, days = 0) => {
    const date = new Date(2027, 0, 4 + days);
    return new Date(`${date.toLocaleDateString("sv")}T${time}`);
  };
  await page.clock.setSystemTime(at("10:00"));
  await page.reload();
  await tool(page, "To-do list");
  await page.mouse.click(600, 400);
  await page.keyboard.type("Water plants\nSome day");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Dates" }).click();
  const dialog = page.getByRole("dialog", { name: "Dates" });
  await dialog.getByRole("button", { name: "12 PM" }).click();
  await dialog.getByLabel("Repeat").selectOption("day");
  await dialog.getByLabel("Reminder").selectOption("10");
  await dialog.getByRole("button", { name: "Done" }).click();
  await saved(page);

  await page.clock.setSystemTime(at("11:50:05"));
  await expect(page.getByText("Water plants: Today, 12:00 PM")).toBeVisible({ timeout: 10_000 });
  // Only once.
  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await page.waitForTimeout(700);
  await expect(page.getByText("Water plants: Today")).toHaveCount(0);

  // The box on the canvas moves the task to tomorrow.
  const [list] = await items(page);
  await page.mouse.click(list.x + 22, list.y + 28);
  await expect(page.getByText("Done. Next: Tomorrow, 12:00 PM")).toBeVisible();
  expect((await items(page))[0].items[0]).toEqual({
    text: "Water plants", done: false, due: "2027-01-05", time: "12:00", repeat: "day", remind: 10,
  });

  // A reminder that came while the app was closed follows. The list works from another canvas too.
  await newCanvas(page);
  await saved(page);
  await page.clock.setSystemTime(at("13:00", 1));
  await page.reload();
  await expect(page.getByText("Water plants: Today, 12:00 PM")).toBeVisible();
  await page.getByRole("button", { name: "Upcoming tasks" }).click();
  const upcoming = page.getByRole("dialog", { name: "Upcoming tasks" });
  await expect(upcoming.getByRole("region", { name: "Overdue" })).toContainText("Water plants");
  await upcoming.getByRole("checkbox", { name: "Done: Water plants" }).click();
  await expect(upcoming.getByRole("region", { name: "Tomorrow" })).toContainText("Water plants");
  await upcoming.getByRole("checkbox", { name: "Done: Some day" }).click();
  await expect(upcoming.getByRole("checkbox", { name: "Done: Some day" })).toBeChecked();
  expect((await items(page)).find((el) => el.type === "todo").items).toMatchObject([
    { done: false, due: "2027-01-06" },
    { text: "Some day", done: true },
  ]);
  await upcoming.getByRole("button", { name: /^Water plants/ }).click();
  await expect(page.getByTestId("canvas-name")).toHaveText("My Canvas");
});

test("a card opens a canvas inside the canvas", async ({ page }) => {
  await tool(page, "Add canvas");
  await page.mouse.click(600, 400);
  await page.getByLabel("Name of the new canvas").fill("Kitchen");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Open canvas" })).toBeVisible();
  await saved(page);
  await page.mouse.dblclick(600, 400);
  await expect(page.getByTestId("canvas-name")).toHaveText("Kitchen");
  await addNote(page, 500, 400, "Tiles");
  await page.getByRole("button", { name: "Back to My Canvas" }).click();
  await expect(page.getByTestId("canvas-name")).toHaveText("My Canvas");
  await page.reload();
  await expect(page.getByTestId("canvas-name")).toHaveText("My Canvas");
  await page.mouse.dblclick(600, 400);
  await expect(page.getByTestId("canvas-name")).toHaveText("Kitchen");
  await openCanvas(page, "My Canvas");
  await page.getByRole("button", { name: "Workspace and canvases" }).click();
  await page.getByRole("button", { name: "Delete Kitchen" }).click();
  await page.getByRole("button", { name: "Confirm deleting Kitchen" }).click();
  await expect(page.getByText("Deleted “Kitchen”")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.mouse.dblclick(600, 400);
  await expect(page.getByText("This canvas was deleted.")).toBeVisible();
});

test("tables are filled with the keyboard and grow", async ({ page }) => {
  await tool(page, "Table");
  await page.mouse.click(600, 400);
  await page.keyboard.type("Item");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Price");
  await page.getByRole("button", { name: "Delete column" }).click();
  await page.keyboard.press("Enter");
  await page.keyboard.type("Lamp");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Chair");
  await page.getByRole("button", { name: "Add column" }).click();
  await page.keyboard.type("40");
  await page.keyboard.press("Escape");
  const [table] = await items(page);
  expect(table.cells).toEqual([["Item", "", ""], ["Lamp", "", ""], ["", "", ""], ["Chair", "40", ""]]);
  expect(table.width).toBe(360);
  await page.keyboard.press("Control+z");
  expect(await items(page)).toEqual([]);
});

test("arrows can be bent and carry text", async ({ page }) => {
  await tool(page, "Arrow");
  await drag(page, [400, 400], [800, 400]);
  const at = (await page.getByTestId("arrow-middle").boundingBox())!;
  await drag(page, [at.x + 12, at.y + 12], [600, 500]);
  let [arrow] = await items(page);
  expect(arrow.bend).toBeCloseTo(0.25, 1);
  expect(arrow.height).toBeGreaterThan(90);
  await page.getByTestId("arrow-middle").dblclick();
  await page.keyboard.type("leads to");
  await page.keyboard.press("Enter");
  [arrow] = await items(page);
  expect(arrow.text).toBe("leads to");
  // The curve can be clicked, the straight way between the ends not.
  await showTools(page);
  await page.mouse.click(600, 400);
  await expect(page.getByTestId("arrow-middle")).toHaveCount(0);
  await page.mouse.click(600, 500);
  await page.getByRole("button", { name: "Curve" }).click();
  expect((await items(page))[0].bend).toBeUndefined();
});
