import { test, expect } from "@playwright/test";
test.use({ serviceWorkers: "allow" });
test("warm cached shell and object model work offline", async ({
  page,
  context,
}) => {
  test.setTimeout(180000);
  await context.grantPermissions(["camera"]);
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener(
          "controllerchange",
          () => resolve(),
          { once: true },
        ),
      );
  });
  await page.getByRole("button", { name: "Enable camera" }).click();
  await expect(page.locator(".performance")).toContainText(/\d+\.\d fps/, {
    timeout: 120000,
  });
  await page.getByRole("button", { name: "Stop monitoring" }).click();
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Keep an eye on what matters." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Enable camera" }).click();
  await expect(page.locator(".performance")).toContainText(/\d+\.\d fps/, {
    timeout: 60000,
  });
  await expect(page.locator(".message.error")).toHaveCount(0);
  await page.getByRole("button", { name: "Stop monitoring" }).click();
});
