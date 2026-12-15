import { expect, test } from "@playwright/test";

test("new Ludi rooms and board previews offer only two to four seats", async ({ page }) => {
  await page.goto("/");

  const capacity = page.getByTestId("select-capacity");
  await expect(capacity.locator("option")).toHaveCount(3);
  expect(await capacity.locator("option").allTextContents()).toEqual([
    "2 players",
    "3 players",
    "4 players",
  ]);

  const preview = page.getByLabel("Preview board topology");
  await expect(preview.locator("option")).toHaveCount(3);
  expect(await preview.locator("option").allTextContents()).toEqual([
    "Classic cross · 2 seats",
    "Classic cross · 3 seats",
    "Classic cross · 4 seats",
  ]);
  await expect(page.locator("footer")).toContainText("2–4 players · Private rooms");
});
