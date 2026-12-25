import { expect, readStore, saved, test } from "./helpers";

test("income and expenses of a month", async ({ page }) => {
  await page.keyboard.press("w");
  await page.mouse.click(640, 400);
  const dialog = page.getByRole("dialog", { name: "Money" });
  const left = dialog.getByTestId("money-left");
  await dialog.getByLabel("Currency").selectOption("INR");
  const add = async (kind: string, amount: string, category: string, monthly = false) => {
    await dialog.getByRole("radio", { name: kind, exact: true }).click();
    await dialog.getByLabel("Amount in INR").fill(amount);
    await dialog.getByRole("radio", { name: category, exact: true }).click();
    if (monthly) await dialog.getByRole("button", { name: "Every month" }).click();
    await dialog.getByRole("button", { name: "Add", exact: true }).click();
  };
  await dialog.getByLabel("Amount in INR").fill("abc");
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Add", exact: true })).toBeDisabled();
  await add("Income", "50,000", "Salary", true);
  await expect(left).toHaveText("₹50,000");
  await add("Expense", "12500.50", "Home");
  await expect(left).toHaveText("₹37,499.50");

  // A client is saved once, then stays chosen for the next entry.
  await dialog.getByRole("button", { name: "New client" }).click();
  await dialog.getByLabel("Client name").fill("Nawab Builders");
  await page.keyboard.press("Enter");
  const chip = dialog.getByRole("radio", { name: "Nawab Builders" });
  await expect(chip).toBeChecked();
  await expect(dialog.getByLabel("Amount in INR")).toBeFocused();
  await add("Income", "8000", "Freelance");
  await expect(chip).toBeChecked();
  await expect(dialog.getByRole("radio", { name: "Freelance" })).toBeChecked();
  await dialog.getByLabel("Amount in INR").fill("2000");
  await page.keyboard.press("Enter");
  const clients = dialog.getByRole("region", { name: "Clients" });
  await expect(clients.getByRole("listitem")).toHaveCount(1);
  // Nothing arrived yet: it waits, and counts once it is paid.
  const waiting = dialog.getByRole("region", { name: "To be paid" });
  await expect(clients).toContainText("₹10,000 to be paid");
  await expect(left).toHaveText("₹37,499.50");
  await waiting.getByRole("button", { name: "Paid: Nawab Builders, ₹8,000", exact: true }).click();
  await expect(waiting.getByRole("listitem")).toHaveCount(1);
  await expect(left).toHaveText("₹45,499.50");
  await dialog.getByRole("button", { name: /^Paid by clients/ }).click();
  await dialog.getByRole("button", { name: "Not paid: Nawab Builders, ₹8,000" }).click();
  await expect(waiting.getByRole("listitem")).toHaveCount(2);

  // One client alone, under another name, then forgotten. The money stays.
  await clients.getByRole("button", { name: /Nawab Builders/ }).first().click();
  await expect(dialog.getByRole("button", { name: /^Delete / })).toHaveCount(2);
  await dialog.getByRole("button", { name: "All paid" }).click();
  await expect(waiting).toBeHidden();
  await expect(left).toHaveText("₹47,499.50");
  await dialog.getByRole("button", { name: "Rename Nawab Builders" }).click();
  await dialog.getByLabel("New name").fill("Nawab");
  await page.keyboard.press("Enter");
  await expect(clients.getByRole("listitem")).toContainText("Nawab");
  await dialog.getByRole("button", { name: "Remove client Nawab" }).click();
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(clients.getByRole("listitem")).toHaveCount(0);
  await expect(left).toHaveText("₹47,499.50");
  for (let i = 0; i < 2; i++) await dialog.getByRole("button", { name: /^Delete Freelance/ }).first().click();
  // Escape only leaves the name, not the window.
  await dialog.getByRole("button", { name: "New client" }).click();
  await page.keyboard.press("Escape");
  await expect(dialog.getByLabel("Client name")).toBeHidden();
  await expect(dialog).toBeVisible();

  // Only the salary repeats.
  await dialog.getByRole("button", { name: "Next month" }).click();
  await expect(left).toHaveText("₹50,000");
  await dialog.getByRole("button", { name: "This month" }).click();

  await dialog.getByRole("button", { name: /^Change Home/ }).click();
  await dialog.getByLabel("Amount in INR").fill("10000");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(left).toHaveText("₹40,000");
  await dialog.getByRole("button", { name: /^Delete Home/ }).click();
  await expect(left).toHaveText("₹50,000");

  await dialog.getByLabel("Name").fill("Household");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await saved(page);
  expect(await readStore(page, "elements")).toMatchObject([{ type: "money", title: "Household", currency: "INR", entries: [{ amount: 5000000, monthly: true }] }]);

  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();
  // The page may still be getting ready for the first click.
  await expect(async () => {
    await page.mouse.dblclick(640, 400);
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(left).toHaveText("₹50,000");
});
