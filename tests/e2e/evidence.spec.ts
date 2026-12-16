import { test, expect } from "@playwright/test";
// Fixture detections isolate alert/evidence plumbing. The separate inference
// smoke test executes the real COCO and MobileNet models, without this fixture.
for (const capture of [false, true])
  test(`event evidence is ${capture ? "saved only with opt-in" : "absent by default"}`, async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["camera"]);
    await page.addInitScript(() => {
      class FixtureWorker {
        onmessage: ((event: { data: object }) => void) | null = null;
        postMessage(message: { type: string; bitmap?: ImageBitmap }) {
          if (message.type === "init")
            setTimeout(
              () =>
                this.onmessage?.({
                  data: { type: "ready", backend: "test-fixture" },
                }),
              20,
            );
          if (message.type === "frame") {
            message.bitmap?.close();
            setTimeout(
              () =>
                this.onmessage?.({
                  data: {
                    type: "result",
                    detections: [
                      {
                        class: "person",
                        score: 0.94,
                        color: "blue",
                        bbox: [80, 40, 120, 260],
                      },
                    ],
                    width: 640,
                    height: 480,
                    ms: 15,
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
    if (capture) {
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await page
        .getByRole("checkbox", { name: /Detection screenshots/ })
        .check();
      await page.getByRole("checkbox", { name: /Event clips/ }).check();
      await page.getByRole("button", { name: "Back to monitor" }).click();
    }
    await page.getByRole("button", { name: "Enable camera" }).click();
    await expect(page.locator(".detection-alert")).toContainText(
      "Target detected",
    );
    await page.waitForTimeout(capture ? 6500 : 1200);
    await page.getByRole("button", { name: "Stop monitoring" }).click();
    await page.getByRole("button", { name: /^Event history/ }).click();
    await expect(page.locator(".event-card")).toHaveCount(1);
    if (capture) {
      await expect(page.locator(".event-card img")).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Clip", exact: true }),
      ).toBeVisible();
      const playable = await page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const r = indexedDB.open("stillwatch");
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
        const rows = await new Promise<Array<{ clip?: Blob }>>(
          (resolve, reject) => {
            const r = db.transaction("events").objectStore("events").getAll();
            r.onsuccess = () => resolve(r.result);
            r.onerror = () => reject(r.error);
          },
        );
        db.close();
        const blob = rows[0]?.clip;
        if (!blob) return false;
        const url = URL.createObjectURL(blob),
          video = document.createElement("video");
        try {
          return await new Promise<boolean>((resolve) => {
            const timer = setTimeout(() => resolve(false), 5000);
            video.onloadeddata = () => {
              clearTimeout(timer);
              resolve(video.videoWidth > 0);
            };
            video.onerror = () => {
              clearTimeout(timer);
              resolve(false);
            };
            video.src = url;
            video.load();
          });
        } finally {
          video.removeAttribute("src");
          video.load();
          URL.revokeObjectURL(url);
        }
      });
      expect(playable).toBe(true);
      const download = page.waitForEvent("download");
      await page.getByRole("button", { name: "Image", exact: true }).click();
      expect((await download).suggestedFilename()).toMatch(/\.jpg$/);
    } else {
      await expect(page.locator(".event-card img")).toHaveCount(0);
      await expect(
        page.getByText("Metadata only · no image saved"),
      ).toBeVisible();
    }
    await page
      .getByRole("button", { name: "Delete event Person in view" })
      .click();
    await expect(
      page.getByRole("heading", { name: "Nothing to report yet." }),
    ).toBeVisible();
  });
