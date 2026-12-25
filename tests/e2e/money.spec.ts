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

  // The second spelling is the same client.
  await dialog.getByLabel("Client", { exact: true }).fill("Nawab Builders");
  await add("Income", "8000", "Freelance");
  await dialog.getByLabel("Client", { exact: true }).fill("nawab builders");
  await add("Income", "2000", "Freelance");
  const clients = dialog.getByRole("region", { name: "Clients" });
  await expect(clients.getByRole("listitem")).toHaveCount(1);
  await expect(clients).toContainText("₹10,000");
  for (let i = 0; i < 2; i++) await dialog.getByRole("button", { name: /^Delete Nawab/ }).first().click();
  await expect(clients).toBeHidden();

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
