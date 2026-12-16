import { test, expect } from "@playwright/test";
test("guest workspace, rule editor, evidence opt-in, history and deletion", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Keep an eye on what matters." }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Enable camera" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Create target" }).click();
  await page.getByRole("button", { name: "Describe it", exact: true }).click();
  await page
    .getByPlaceholder("e.g. Red car, three or more people")
    .fill("Red car");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByLabel("Rule name")).toHaveValue("Red car");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Save monitoring target" }).click();
  await expect(
    page.getByRole("heading", { name: "Red car", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(
    page.getByRole("checkbox", { name: /Detection screenshots/ }),
  ).not.toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: /Event clips/ }),
  ).not.toBeChecked();
  await page.getByRole("checkbox", { name: /Detection screenshots/ }).check();
  await page.reload();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(
    page.getByRole("checkbox", { name: /Detection screenshots/ }),
  ).toBeChecked();
  await page
    .getByRole("button", { name: "Delete all local data", exact: true })
    .click();
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(
    page.getByRole("checkbox", { name: /Detection screenshots/ }),
  ).not.toBeChecked();
  await page.getByRole("button", { name: /^Event history/ }).click();
  await expect(
    page.getByRole("heading", { name: "Nothing to report yet." }),
  ).toBeVisible();
});
test("permission denial and no-camera recovery are explained", async ({
  page,
}) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Denied", "NotAllowedError");
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Enable camera" }).click();
  await expect(page.locator(".message.error")).toContainText(
    "Camera permission was denied",
  );
});
test("no camera and model failures do not display fake monitoring", async ({
  page,
}) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Missing", "NotFoundError");
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Enable camera" }).click();
  await expect(page.locator(".message.error")).toContainText("No camera found");
  await expect(page.getByText("Camera active", { exact: true })).toHaveCount(0);
});
test("model download failure stops camera", async ({ page, context }) => {
  await context.grantPermissions(["camera"]);
  await context.route("https://storage.googleapis.com/**", (r) => r.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Enable camera" }).click();
  await expect(page.locator(".message.error")).toContainText(
    "Model could not load",
    {
      timeout: 45000,
    },
  );
  await expect(
    page.getByRole("button", { name: "Enable camera" }),
  ).toBeVisible();
});
test("mobile layout fits and guided setup remains usable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Create target" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Make yourself at home." }),
  ).toBeVisible();
});
test("notification route rejects cross-site requests and arbitrary destinations", async ({
  request,
}) => {
  const response = await request.post("/api/notify", {
    data: { name: "person" },
  });
  expect(response.status()).toBe(403);
  const invalid = await request.post("/api/notify", {
    headers: { Origin: "http://localhost:3000" },
    data: { name: "person", to: "bad@example.com" },
  });
  expect(invalid.status()).toBe(400);
});
