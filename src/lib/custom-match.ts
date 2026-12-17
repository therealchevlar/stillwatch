import { iou, type Box } from "./vision";
export const CUSTOM_OBJECT = "custom object";
const SIZE = 16;
export type Appearance = {
  pixels: Float32Array;
  aspect: number;
  mean: number[];
  variance: number;
};

/** Compute a fast 64x48 grayscale downsample and return % of pixels that changed vs previous frame. */
export function computeMotion(
  image: { data: Uint8ClampedArray; width: number; height: number },
  previous?: Uint8Array,
): { gray: Uint8Array; percent: number; boxes: Box[] } {
  const gw = 64,
    gh = 48;
  const gray = new Uint8Array(gw * gh);
  let changed = 0;
  const cellChanged = new Uint8Array(8 * 6);
  for (let y = 0; y < gh; y++) {
    const sy = Math.min(
      image.height - 1,
      Math.floor(((y + 0.5) * image.height) / gh),
    );
    for (let x = 0; x < gw; x++) {
      const sx = Math.min(
        image.width - 1,
        Math.floor(((x + 0.5) * image.width) / gw),
      );
      const idx = (sy * image.width + sx) * 4;
      const lum =
        (image.data[idx] * 77 +
          image.data[idx + 1] * 150 +
          image.data[idx + 2] * 29) >>
        8;
      const gi = y * gw + x;
      gray[gi] = lum;
      if (previous && Math.abs(lum - previous[gi]) > 22) {
        changed++;
        const cx = Math.min(7, Math.floor((x * 8) / gw));
        const cy = Math.min(5, Math.floor((y * 6) / gh));
        cellChanged[cy * 8 + cx]++;
      }
    }
  }
  const boxes: Box[] = [];
  if (previous) {
    const cellW = image.width / 8;
    const cellH = image.height / 6;
    for (let cy = 0; cy < 6; cy++) {
      for (let cx = 0; cx < 8; cx++) {
        if (cellChanged[cy * 8 + cx] >= 8) {
          boxes.push([
            Math.max(0, (cx - 0.3) * cellW),
            Math.max(0, (cy - 0.3) * cellH),
            Math.min(image.width, cellW * 1.6),
            Math.min(image.height, cellH * 1.6),
          ]);
        }
      }
    }
  }
  return {
    gray,
    percent: previous ? Math.round((changed / (gw * gh)) * 100) : 0,
    boxes,
  };
}

export function describeRegion(
  image: { data: Uint8ClampedArray; width: number; height: number },
  box: Box,
): Appearance {
  const pixels = new Float32Array(SIZE * SIZE * 3);
  const sum = [0, 0, 0],
    sum2 = [0, 0, 0];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const px = Math.min(
          image.width - 1,
          Math.max(0, Math.floor(box[0] + ((x + 0.5) * box[2]) / SIZE)),
        ),
        py = Math.min(
          image.height - 1,
          Math.max(0, Math.floor(box[1] + ((y + 0.5) * box[3]) / SIZE)),
        ),
        index = (py * image.width + px) * 4,
        at = (y * SIZE + x) * 3;
      for (let c = 0; c < 3; c++) {
        const value = image.data[index + c];
        pixels[at + c] = value;
        sum[c] += value;
        sum2[c] += value * value;
      }
    }
  const mean = sum.map((s) => s / (SIZE * SIZE));
  return {
    pixels,
    aspect: box[2] / box[3],
    mean,
    variance: Math.max(
      0,
      sum2.reduce((v, s, c) => v + s / (SIZE * SIZE) - mean[c] ** 2, 0) / 3,
    ),
  };
}
export function appearanceSimilarity(a: Appearance, b: Appearance) {
  let error = 0,
    dot = 0;
  for (let i = 0; i < a.pixels.length; i++) {
    error += (a.pixels[i] - b.pixels[i]) ** 2;
    dot += (a.pixels[i] - a.mean[i % 3]) * (b.pixels[i] - b.mean[i % 3]);
  }
  const color = Math.max(0, 1 - Math.sqrt(error / a.pixels.length) / 255);
  // Featureless references are ambiguous: color alone never earns a high score.
  const correlation =
    a.variance > 16 && b.variance > 16
      ? Math.max(
          0,
          Math.min(
            1,
            dot / (a.pixels.length * Math.sqrt(a.variance * b.variance)),
          ),
        )
      : 0;
  return 0.45 * color + 0.55 * correlation;
}
export type Proposal = { bbox: Box; appearance: number };
export function customProposals(
  image: { data: Uint8ClampedArray; width: number; height: number },
  references: Appearance[],
  previous: Box[] = [],
  motionHints: Box[] = [],
): Proposal[] {
  if (!references.length) return [];
  const candidates: Proposal[] = [];
  const aspects = [
    ...new Set(
      references.map((r) =>
        Math.max(0.2, Math.min(5, Math.round(r.aspect * 10) / 10)),
      ),
    ),
  ];
  const score = (box: Box) => {
    const a = describeRegion(image, box);
    const similarity = Math.max(
      ...references.map((r) => appearanceSimilarity(r, a)),
    );
    if (similarity >= 0.55)
      candidates.push({ bbox: box, appearance: similarity });
  };
  for (const hint of motionHints.slice(0, 12)) {
    for (const aspect of aspects) {
      const h = Math.min(image.height, Math.max(24, hint[3]));
      const w = Math.min(image.width, Math.max(24, h * aspect));
      score([
        Math.max(0, Math.min(image.width - w, hint[0] + (hint[2] - w) * 0.5)),
        Math.max(0, Math.min(image.height - h, hint[1] + (hint[3] - h) * 0.5)),
        w,
        h,
      ]);
    }
  }
  for (const old of previous)
    for (const scale of [0.9, 1, 1.1])
      for (const dx of [-0.12, 0, 0.12])
        for (const dy of [-0.12, 0, 0.12]) {
          const w = Math.min(image.width, old[2] * scale),
            h = Math.min(image.height, old[3] * scale);
          score([
            Math.max(0, Math.min(image.width - w, old[0] + dx * old[2])),
            Math.max(0, Math.min(image.height - h, old[1] + dy * old[3])),
            w,
            h,
          ]);
        }
  for (const aspect of aspects)
    for (const fraction of [0.12, 0.18, 0.27, 0.4, 0.6, 0.85, 1]) {
      const h = Math.min(image.height * fraction, image.width / aspect),
        w = h * aspect;
      const nx = Math.min(
          16,
          Math.ceil((image.width - w) / Math.max(16, w * 0.25)),
        ),
        ny = Math.min(
          12,
          Math.ceil((image.height - h) / Math.max(16, h * 0.25)),
        );
      for (let y = 0; y <= ny; y++)
        for (let x = 0; x <= nx; x++)
          score([
            nx ? (x * (image.width - w)) / nx : 0,
            ny ? (y * (image.height - h)) / ny : 0,
            w,
            h,
          ]);
    }
  const best: Proposal[] = [];
  for (const p of candidates.sort((a, b) => b.appearance - a.appearance)) {
    if (best.every((b) => iou(b.bbox, p.bbox) < 0.4)) best.push(p);
    if (best.length === 4) break;
  }
  return best;
}
