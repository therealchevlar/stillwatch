import { test, expect } from "@playwright/test";
import { iou, type Detection } from "../../src/lib/vision";
type ObservedWindow = Window & {
  __visionWorker: Worker;
  __visionResults: Array<{ frameId?: string; detections: Detection[] }>;
};
test("power bank uses custom category and actual reference search across the frame", async ({
  page,
  context,
}) => {
  test.setTimeout(180000);
  await context.grantPermissions(["camera"]);
  // Observe the real worker protocol; no model or result is replaced.
  await page.addInitScript(() => {
    const OriginalWorker = window.Worker;
    const w = window as unknown as ObservedWindow;
    w.__visionResults = [];
    window.Worker = class extends OriginalWorker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        w.__visionWorker = this;
        this.addEventListener("message", (e) => {
          if (e.data.type === "result") w.__visionResults.push(e.data);
        });
      }
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Add subject", exact: true }).click();
  await expect(
    page.getByLabel("Subject category", { exact: true }),
  ).toHaveValue("custom object");
  await page.getByLabel("Subject name", { exact: true }).fill("My power bank");
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 96;
    c.height = 192;
    const g = c.getContext("2d")!;
    g.fillStyle = "rgb(35,35,35)";
    g.fillRect(0, 0, 96, 192);
    g.fillStyle = "rgb(180,195,215)";
    g.fillRect(16, 61, 64, 19);
    g.fillRect(26, 111, 44, 14);
    g.fillStyle = "rgb(20,200,80)";
    g.fillRect(9, 161, 9, 9);
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.getByLabel("Subject photos", { exact: true }).setInputFiles({
    name: "powerbank.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  await expect(page.getByAltText("Subject photo 1")).toBeVisible();
  await page
    .getByRole("checkbox", { name: /I have permission to use these photos/ })
    .check();
  await page.getByRole("button", { name: "Save subject", exact: true }).click();
  await expect(page.locator(".subject-card")).toContainText(
    "Custom object / anything",
  );
  await page.getByRole("button", { name: "Use subject", exact: true }).click();
  await page
    .getByRole("button", { name: "Start monitoring", exact: true })
    .click();
  await expect(
    page.getByText(
      "Named subject loaded. Matching runs locally on this device.",
    ),
  ).toBeVisible({ timeout: 120000 });
  await page
    .getByRole("button", { name: "Pause analysis", exact: true })
    .click();
  await page.waitForTimeout(500);
  await page.evaluate(async (png) => {
    const image = new Image();
    image.src = "data:image/png;base64," + png;
    await image.decode();
    const c = document.createElement("canvas");
    c.width = 640;
    c.height = 480;
    const g = c.getContext("2d")!;
    g.fillStyle = "rgb(245,245,245)";
    g.fillRect(0, 0, 640, 480);
    g.drawImage(image, 272, 144);
    const bitmap = await createImageBitmap(c);
    (window as unknown as ObservedWindow).__visionWorker.postMessage(
      {
        type: "frame",
        frameId: "custom-positive",
        bitmap,
        object: "custom object",
        similarity: 0.8,
      },
      [bitmap],
    );
  }, png);
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          (window as unknown as ObservedWindow).__visionResults.some(
            (r) => r.frameId === "custom-positive",
          ),
        ),
      { timeout: 30000 },
    )
    .toBe(true);
  const positive = await page.evaluate(() =>
    (window as unknown as ObservedWindow).__visionResults.find(
      (r) => r.frameId === "custom-positive",
    )!,
  );
  expect(
    positive.detections.some(
      (d) =>
        d.class === "custom object" &&
        (d.similarity ?? 0) >= 0.8 &&
        iou(d.bbox, [272, 144, 96, 192]) > 0.65,
    ),
  ).toBe(true);
  await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 640;
    c.height = 480;
    const g = c.getContext("2d")!;
    g.fillStyle = "white";
    g.fillRect(0, 0, 640, 480);
    const bitmap = await createImageBitmap(c);
    (window as unknown as ObservedWindow).__visionWorker.postMessage(
      {
        type: "frame",
        frameId: "custom-negative",
        bitmap,
        object: "custom object",
        similarity: 0.8,
      },
      [bitmap],
    );
  });
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          (window as unknown as ObservedWindow).__visionResults.some(
            (r) => r.frameId === "custom-negative",
          ),
        ),
      { timeout: 30000 },
    )
    .toBe(true);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as ObservedWindow).__visionResults.find(
          (r) => r.frameId === "custom-negative",
        )!.detections.length,
    ),
  ).toBe(0);
  await page.getByRole("button", { name: "Stop monitoring" }).click();
});
