import { expect, newCanvas, readStore, saved, test } from "./helpers";

const card = async (page: import("@playwright/test").Page) => (await readStore(page, "elements")).find((el) => el.type === "plan");

test("plans habits, works with the clock and shows how it went", async ({ page }) => {
  await page.clock.install({ time: new Date("2027-01-05T10:00:00") });
  await page.reload();
  await page.getByTestId("canvas").click({ position: { x: 100, y: 500 } });
  await page.keyboard.press("h");
  await page.mouse.click(640, 400);
  const dialog = page.getByRole("dialog", { name: "Habits" });

  await dialog.getByRole("button", { name: "Study" }).click();
  await dialog.getByRole("button", { name: "Add habit" }).click();
  await dialog.getByRole("button", { name: "Add a habit" }).click();
  await dialog.getByLabel("Name of the habit").fill("Gym");
  await dialog.getByRole("button", { name: "Remind me at" }).click();
  await dialog.getByRole("group", { name: "Minute" }).getByRole("button", { name: "00" }).click();
  // Escape closes the panel only.
  await page.keyboard.press("Escape");
  await expect(dialog.getByRole("group", { name: "Minute" })).toBeHidden();
  await expect(dialog.getByRole("button", { name: "Remind me at" })).toContainText("6:00");
  await dialog.getByRole("button", { name: "Add habit" }).click();
  await expect(dialog.getByTestId("plan-total")).toHaveText("0 of 3 h");

  // By hand, and with fewer hours on a busy day.
  await dialog.getByRole("button", { name: "Half an hour more Gym" }).click();
  await dialog.getByRole("radio", { name: "Busy day" }).click();
  await expect(dialog.getByTestId("plan-total")).toHaveText("0.5 of 1.5 h");
  await dialog.getByRole("radio", { name: "Full day" }).click();

  // The clock goes on while the window is closed and after a reload.
  await dialog.getByRole("button", { name: "Start Study" }).click();
  await page.clock.fastForward("30:00");
  await dialog.getByRole("button", { name: "Close" }).click();
  await saved(page);
  await page.reload();
  await page.clock.fastForward("25:00");
  await expect(page.getByText("Time for a short break", { exact: false })).toBeVisible();
  await page.clock.fastForward("01:05:00");
  await expect(page.getByText("Study is done. You reached your 2 h for today")).toBeVisible();

  // Also from another canvas.
  await newCanvas(page);
  await page.getByRole("button", { name: "Clock, Study" }).click();
  await page.getByRole("button", { name: "Pause" }).click();
  await page.clock.fastForward("30:00");
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await page.getByRole("button", { name: "Add a note" }).click();
  await expect(dialog.getByRole("listitem", { name: "Study" }).getByTestId("hours")).toHaveText("2 of 2 h");
  await dialog.getByLabel("What you did, Study").fill("Chapter four");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Clock, Study" })).toBeHidden();

  await dialog.getByRole("radio", { name: "Stats" }).click();
  const day = dialog.getByRole("complementary", { name: "Day" });
  await expect(day).toContainText("Chapter four");
  await dialog.getByRole("radio", { name: "Year" }).click();
  await expect(dialog.getByRole("region", { name: "Study" }).getByRole("button")).toHaveCount(365);
  await day.getByRole("button", { name: "Previous day" }).click();
  await expect(day).toContainText("Nothing was planned on this day.");
  await dialog.getByRole("button", { name: "Close" }).click();

  // At the time that was set, and in the evening.
  await page.clock.fastForward("05:40:00");
  await expect(page.getByText("Time for Gym. 30 min to go today")).toBeVisible();
  await page.clock.fastForward("03:05:00");
  await expect(page.getByText("Still open today. Gym 30 min")).toBeVisible();

  await saved(page);
  const el = await card(page);
  expect(Object.values(el.days["2027-01-05"].done).sort()).toEqual([120, 30].sort());
  expect(Object.values(el.days["2027-01-05"].notes)).toEqual(["Chapter four"]);
});

test("follows goals, also the income of a Money card", async ({ page }) => {
  await page.keyboard.press("w");
  await page.mouse.click(300, 300);
  const money = page.getByRole("dialog", { name: "Money" });
  await money.getByRole("radio", { name: "Income" }).click();
  await money.getByLabel("Amount").fill("400");
  await page.keyboard.press("Enter");
  await money.getByRole("button", { name: "Close" }).click();
  await page.keyboard.press("Escape");

  await page.keyboard.press("h");
  await page.mouse.click(800, 400);
  const dialog = page.getByRole("dialog", { name: "Habits" });
  await dialog.getByRole("radio", { name: "Goals" }).click();
  await dialog.getByRole("button", { name: "Add a goal" }).click();
  await dialog.getByLabel("Name of the goal").fill("Apps");
  await dialog.getByLabel("Target").fill("13");
  await dialog.getByRole("button", { name: "Until" }).click();
  await dialog.getByRole("button", { name: "No end" }).click();
  await expect(dialog.getByRole("button", { name: "Until" })).toHaveText("No end");
  await dialog.getByLabel("Target").press("Enter");
  const apps = dialog.getByRole("listitem", { name: "Apps" });
  await apps.getByRole("button", { name: "More Apps" }).click();
  await expect(apps).toContainText("1 of 13");

  await dialog.getByRole("button", { name: "Add a goal" }).click();
  await dialog.getByRole("radio", { name: "Monthly income" }).click();
  await dialog.getByLabel("Name of the goal").fill("Income");
  await dialog.getByLabel("Target").fill("1000");
  await dialog.getByRole("button", { name: "Money card" }).click();
  await dialog.getByRole("option", { name: "Money" }).click();
  await dialog.getByLabel("Target").press("Enter");
  await expect(dialog.getByRole("listitem", { name: "Income" })).toContainText("400");
  await expect(dialog.getByRole("listitem", { name: "Income" })).toContainText("40%");
  await page.keyboard.press("Escape");
  await saved(page);
  expect((await card(page)).goals).toHaveLength(2);
});
