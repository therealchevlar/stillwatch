import { describe, it, expect } from "vitest";
import {
  appearanceSimilarity,
  customProposals,
  describeRegion,
} from "../src/lib/custom-match";
import { iou } from "../src/lib/vision";
function image(w: number, h: number, color = 245) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i + 1] = data[i + 2] = color;
    data[i + 3] = 255;
  }
  return { data, width: w, height: h };
}
function item() {
  const a = image(96, 192, 35);
  for (let y = 0; y < 192; y++)
    for (let x = 0; x < 96; x++) {
      const i = (y * 96 + x) * 4;
      if (
        (x > 15 && x < 80 && y > 60 && y < 80) ||
        (x > 25 && x < 70 && y > 110 && y < 125)
      ) {
        a.data[i] = 180;
        a.data[i + 1] = 195;
        a.data[i + 2] = 215;
      } else if (x > 8 && x < 18 && y > 160 && y < 170) {
        a.data[i] = 20;
        a.data[i + 1] = 200;
        a.data[i + 2] = 80;
      }
    }
  return a;
}
describe("category-independent reference search", () => {
  it("locates an arbitrary textured item without an object-class proposal", () => {
    const ref = item(),
      frame = image(640, 480);
    for (let y = 0; y < ref.height; y++)
      for (let x = 0; x < ref.width; x++)
        for (let c = 0; c < 4; c++)
          frame.data[((y + 144) * 640 + x + 272) * 4 + c] =
            ref.data[(y * ref.width + x) * 4 + c];
    const descriptor = describeRegion(ref, [0, 0, 96, 192]);
    const proposals = customProposals(frame, [descriptor]);
    expect(proposals.length).toBeGreaterThan(0);
    expect(iou(proposals[0].bbox, [272, 144, 96, 192])).toBeGreaterThan(0.9);
    expect(proposals[0].appearance).toBeGreaterThan(0.99);
  });
  it("rejects an unrelated blank scene and featureless references", () => {
    const ref = item(),
      descriptor = describeRegion(ref, [0, 0, 96, 192]);
    expect(customProposals(image(640, 480), [descriptor])).toEqual([]);
    const flat = describeRegion(image(96, 192, 30), [0, 0, 96, 192]);
    expect(appearanceSimilarity(flat, flat)).toBeLessThan(0.55);
  });
  it("keeps candidate verification bounded and handles missing references", () => {
    const a = item(),
      d = describeRegion(a, [0, 0, 96, 192]);
    expect(
      customProposals(image(640, 480), [d], [[10, 10, 96, 192]]).length,
    ).toBeLessThanOrEqual(4);
    expect(customProposals(image(640, 480), [])).toEqual([]);
  });
});
