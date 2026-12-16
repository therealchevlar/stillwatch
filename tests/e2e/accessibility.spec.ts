import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("workspace and target dialog pass automated WCAG A/AA checks", async ({
  page,
}) => {
  await page.goto("/");
  let result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(result.violations).toEqual([]);
  await page.getByRole("button", { name: "Create target" }).click();
  result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(result.violations).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Create target" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Add subject", exact: true }).click();
  const subjectResult = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(subjectResult.violations).toEqual([]);
});
