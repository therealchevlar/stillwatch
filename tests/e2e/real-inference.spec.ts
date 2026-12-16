import { test, expect } from "@playwright/test";
// A fresh browser avoids Chromium fake-camera state leaking between cases.
test("camera granted, worker model loading, real frame processing and cleanup", async ({
  page,
  context,
}) => {
  test.setTimeout(180000);
  await context.grantPermissions(["camera"]);
  await page.goto("/");
  await page.getByRole("button", { name: "Enable camera" }).click();
  await expect(page.getByText("Camera active", { exact: true })).toBeVisible();
  await expect(page.locator(".model-loading")).not.toBeVisible({
    timeout: 120000,
  });
  await expect(page.locator(".performance")).toContainText(/\d+\.\d fps/, {
    timeout: 30000,
  });
  await expect(page.locator(".message.error")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Pause analysis", exact: true })
    .click();
  await page.getByRole("button", { name: "Create target" }).click();
  await page.getByRole("button", { name: "Reference", exact: true }).click();
  await page.getByRole("checkbox", { name: /I have permission/ }).check();
  await page.locator('input[type="file"]').setInputFiles({
    name: "bad.png",
    mimeType: "image/png",
    buffer: Buffer.from("not-a-png"),
  });
  await expect(page.locator("dialog .message.error")).toContainText(
    "genuine JPEG",
  );
  const data = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 224;
    c.height = 224;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#2354a1";
    ctx.fillRect(0, 0, 224, 224);
    return c.toDataURL("image/png");
  });
  await page.locator('input[type="file"]').setInputFiles({
    name: "reference.png",
    mimeType: "image/png",
    buffer: Buffer.from(data.split(",")[1], "base64"),
  });
  await expect(
    page.getByText("1 reference ready", { exact: true }),
  ).toBeVisible({ timeout: 120000 });
  await page.getByRole("button", { name: "Delete references now" }).click();
  await expect(
    page.getByText("0 references ready", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Add subject", exact: true }).click();
  await page
    .getByLabel("Subject name", { exact: true })
    .fill("Saved reference");
  await page
    .getByLabel("Subject category", { exact: true })
    .selectOption("person");
  await page.getByLabel("Subject photos", { exact: true }).setInputFiles({
    name: "saved.png",
    mimeType: "image/png",
    buffer: Buffer.from(data.split(",")[1], "base64"),
  });
  await expect(page.getByAltText("Subject photo 1")).toBeVisible();
  await page
    .getByRole("checkbox", { name: /I have permission to use these photos/ })
    .check();
  await page.getByRole("button", { name: "Save subject", exact: true }).click();
  await page.getByRole("button", { name: "Use subject", exact: true }).click();
  await expect(
    page.getByText(
      "Named subject loaded. Matching runs locally on this device.",
    ),
  ).toBeVisible({ timeout: 120000 });
  await page.getByRole("button", { name: "Stop monitoring" }).click();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Saved reference", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Start monitoring", exact: true })
    .click();
  await expect(
    page.getByText(
      "Named subject loaded. Matching runs locally on this device.",
    ),
  ).toBeVisible({ timeout: 120000 });
  await page.getByRole("button", { name: "Stop monitoring" }).click();
  await expect(
    page.getByRole("button", { name: "Enable camera" }),
  ).toBeVisible();
  expect(
    await page
      .locator("video")
      .evaluate((v) =>
        (v as HTMLVideoElement).srcObject instanceof MediaStream
          ? ((v as HTMLVideoElement).srcObject as MediaStream)
              .getTracks()
              .every((t) => t.readyState === "ended")
          : true,
      ),
  ).toBe(true);
});
