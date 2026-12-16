import { test, expect, type Page } from "@playwright/test";
async function addSubject(page: Page, name: string) {
  await page.getByRole("button", { name: "Add subject", exact: true }).click();
  await page.getByLabel("Subject name", { exact: true }).fill(name);
  await page
    .getByLabel("Subject category", { exact: true })
    .selectOption("person");
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 224;
    c.height = 224;
    const g = c.getContext("2d")!;
    g.fillStyle = "#3b6aaf";
    g.fillRect(0, 0, 224, 224);
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.getByLabel("Subject photos", { exact: true }).setInputFiles({
    name: "subject.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  await expect(page.getByAltText("Subject photo 1")).toBeVisible();
  await page
    .getByRole("checkbox", { name: /I have permission to use these photos/ })
    .check();
  await page.getByRole("button", { name: "Save subject", exact: true }).click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
}
test("subjects can be uploaded and named before camera access, survive reload, and be renamed/deleted", async ({
  page,
}) => {
  await page.goto("/");
  await addSubject(page, "Alex");
  expect(
    await page
      .locator("video")
      .evaluate((v) => (v as HTMLVideoElement).srcObject),
  ).toBeNull();
  await page.getByRole("button", { name: "Use subject", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Alex", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Enable camera" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Alex", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Subjects", exact: true }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page
    .getByLabel("Subject name", { exact: true })
    .fill("Alex at the door");
  await page.getByRole("button", { name: "Save subject changes" }).click();
  await expect(
    page.locator(".subject-card h3").filter({ hasText: "Alex at the door" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Delete subject Alex at the door" })
    .click();
  await expect(page.getByAltText("Reference for Alex at the door")).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(
    page.getByRole("heading", { name: "Person in view", exact: true }),
  ).toBeVisible();
});
test("named subject is used on matching tracks and genuine event metadata", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["camera"]);
  // Deterministic detections test label/alert plumbing. Actual models are tested separately.
  await page.addInitScript(() => {
    class FixtureWorker {
      onmessage: ((e: { data: object }) => void) | null = null;
      postMessage(m: {
        type: string;
        bitmap?: ImageBitmap;
        bitmaps?: ImageBitmap[];
        subjectId?: string;
      }) {
        if (m.type === "init")
          setTimeout(
            () =>
              this.onmessage?.({
                data: { type: "ready", backend: "test-fixture" },
              }),
            20,
          );
        if (m.type === "clear")
          this.onmessage?.({ data: { type: "references", count: 0 } });
        if (m.type === "subject") {
          m.bitmaps?.forEach((b) => b.close());
          setTimeout(
            () =>
              this.onmessage?.({
                data: { type: "references", count: 1, subjectId: m.subjectId },
              }),
            30,
          );
        }
        if (m.type === "frame") {
          m.bitmap?.close();
          setTimeout(
            () =>
              this.onmessage?.({
                data: {
                  type: "result",
                  detections: [
                    {
                      bbox: [90, 40, 100, 240],
                      class: "person",
                      color: "blue",
                      score: 0.94,
                      similarity: 0.96,
                    },
                  ],
                  width: 640,
                  height: 480,
                  ms: 20,
                  dark: false,
                },
              }),
            20,
          );
        }
      }
      terminate() {
        this.onmessage = null;
      }
    }
    window.Worker = FixtureWorker as unknown as typeof Worker;
  });
  await page.goto("/");
  await addSubject(page, "Door visitor");
  await page.getByRole("button", { name: "Use subject", exact: true }).click();
  await page
    .getByRole("button", { name: "Start monitoring", exact: true })
    .click();
  await expect(
    page.getByText(
      "Named subject loaded. Matching runs locally on this device.",
    ),
  ).toBeVisible();
  await expect(page.locator(".bounding-box.matched")).toContainText(
    "Door visitor",
  );
  await expect(page.locator(".detection-alert")).toContainText("Door visitor");
  await page.getByRole("button", { name: "Subjects", exact: true }).click();
  await page
    .getByRole("button", { name: "Delete subject Door visitor" })
    .click();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(
    page.getByRole("button", { name: "Enable camera" }),
  ).toBeVisible();
  await expect(page.locator(".bounding-box")).toHaveCount(0);
});
