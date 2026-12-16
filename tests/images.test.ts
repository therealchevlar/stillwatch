import { describe, it, expect } from "vitest";
import { validateReference } from "../src/lib/images";
function png(width: number, height: number) {
  const b = new Uint8Array(24);
  b.set([137, 80, 78, 71, 13, 10, 26, 10], 0);
  b.set([73, 72, 68, 82], 12);
  new DataView(b.buffer).setUint32(16, width);
  new DataView(b.buffer).setUint32(20, height);
  return new File([b], "ref.png", { type: "image/png" });
}
describe("image upload preflight", () => {
  it("reads dimensions before decoding", async () =>
    expect(await validateReference(png(224, 224))).toEqual({
      width: 224,
      height: 224,
    }));
  it("rejects decompression bombs before decoder allocation", async () => {
    await expect(validateReference(png(30000, 30000))).rejects.toThrow(
      "24 megapixels",
    );
  });
  it("rejects malformed/mislabeled files", async () => {
    await expect(
      validateReference(
        new File(["<svg/>"], "test.png", { type: "image/png" }),
      ),
    ).rejects.toThrow("genuine JPEG");
    await expect(
      validateReference(
        new File([await png(200, 200).arrayBuffer()], "test.jpg", {
          type: "image/jpeg",
        }),
      ),
    ).rejects.toThrow("genuine JPEG");
  });
  it("bounds compressed byte size", async () => {
    await expect(
      validateReference(
        new File([new Uint8Array(8 * 1024 * 1024 + 1)], "big.png", {
          type: "image/png",
        }),
      ),
    ).rejects.toThrow("under 8 MB");
  });
});
