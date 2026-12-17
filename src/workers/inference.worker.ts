/// <reference lib="webworker" />
import * as tf from "@tensorflow/tfjs";
import { setWasmPaths } from "@tensorflow/tfjs-backend-wasm";
import * as coco from "@tensorflow-models/coco-ssd";
import * as mobile from "@tensorflow-models/mobilenet";
import { classifyColor, iou, type Box, type Color, type Detection } from "../lib/vision";
import {
  CUSTOM_OBJECT,
  computeMotion,
  customProposals,
  describeRegion,
  type Appearance,
} from "../lib/custom-match";

let detector: coco.ObjectDetection | undefined;
let embedder: mobile.MobileNet | undefined;
let references: Float32Array[] = [];
let referenceAppearances: Appearance[] = [];
let previousCustom: Box[] = [];
let lastCustomAt = 0;
let referenceVersion = 0;
let busy = false;
let prevGray: Uint8Array | undefined;
let hadDetections = false;
let idleSkipped = 0;

type SubjectMessage = {
  type: "subject";
  subjectId: string;
  bitmaps: ImageBitmap[];
};
let pendingSubject: SubjectMessage | undefined;

const send = (data: object) => self.postMessage(data);

function pixels(bitmap: ImageBitmap) {
  const c = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return {
    canvas: c,
    ctx,
    tensor: tf.browser.fromPixels(c as unknown as HTMLCanvasElement),
  };
}

async function embedding(t: tf.Tensor3D) {
  // The documented direct graph avoids TF Hub's expiring Kaggle redirects.
  embedder ??= await mobile.load({
    version: 2,
    alpha: 1,
    modelUrl:
      "https://storage.googleapis.com/tfjs-models/savedmodel/mobilenet_v2_1.0_224/model.json",
    inputRange: [0, 1],
  });
  const out = embedder.infer(t, true) as tf.Tensor;
  const data = new Float32Array(await out.data());
  out.dispose();
  return data;
}

function similarity(a: Float32Array, b: Float32Array) {
  let dot = 0,
    x = 0,
    y = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    x += a[i] * a[i];
    y += b[i] * b[i];
  }
  return dot / Math.sqrt(x * y || 1);
}

async function selectBackend(preferred: string) {
  setWasmPaths("/wasm/");
  tf.env().set("WASM_HAS_MULTITHREAD_SUPPORT", false);
  const order =
    preferred === "webgl"
      ? ["webgl", "wasm", "cpu"]
      : preferred === "wasm"
        ? ["wasm", "cpu"]
        : preferred === "cpu"
          ? ["cpu"]
          : ["webgl", "wasm", "cpu"];
  for (const name of order) {
    try {
      const ok = await tf.setBackend(name);
      if (!ok) continue;
      await tf.ready();
      return tf.getBackend();
    } catch {
      // Try next backend
    }
  }
  await tf.setBackend("cpu");
  await tf.ready();
  return tf.getBackend();
}

async function init(object?: string, preferredBackend = "auto", needsCoco = true) {
  send({ type: "status", message: "Preparing local inference…" });
  prevGray = undefined;
  hadDetections = false;
  idleSkipped = 0;
  const backend = await selectBackend(preferredBackend);
  if (needsCoco || object !== CUSTOM_OBJECT) {
    send({
      type: "status",
      message: "Downloading object model · first use may take a moment",
    });
    detector ??= await coco.load({ base: "lite_mobilenet_v2" });
  }
  send({ type: "ready", backend });
}

const handleMessage = async (e: MessageEvent) => {
  const m = e.data;
  if (m.type === "clear") {
    referenceVersion++;
    references = [];
    referenceAppearances = [];
    previousCustom = [];
    pendingSubject?.bitmaps.forEach((b) => b.close());
    pendingSubject = undefined;
    send({ type: "references", count: 0 });
    return;
  }
  if (busy) {
    if (m.type === "subject") {
      pendingSubject?.bitmaps.forEach((b) => b.close());
      pendingSubject = m;
      return;
    }
    m.bitmap?.close();
    return;
  }
  busy = true;
  try {
    if (m.type === "init")
      await init(m.object, m.backend, m.needsCoco !== false);
    if (m.type === "subject") {
      const version = referenceVersion;
      const values: Float32Array[] = [];
      const appearances: Appearance[] = [];
      try {
        for (const bitmap of m.bitmaps) {
          if (version !== referenceVersion) break;
          const { tensor, ctx } = pixels(bitmap);
          try {
            values.push(await embedding(tensor));
            appearances.push(
              describeRegion(
                ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height),
                [0, 0, ctx.canvas.width, ctx.canvas.height],
              ),
            );
          } finally {
            tensor.dispose();
          }
        }
        if (version === referenceVersion) {
          references = values;
          referenceAppearances = appearances;
          previousCustom = [];
          send({
            type: "references",
            count: references.length,
            subjectId: m.subjectId,
            lowDetail: appearances.every((a) => a.variance < 16),
          });
        }
      } finally {
        m.bitmaps.forEach((b: ImageBitmap) => b.close());
      }
    }
    if (m.type === "reference") {
      const { tensor, ctx } = pixels(m.bitmap);
      try {
        if (references.length >= 5)
          throw new Error(
            "Maximum five references. Delete references before adding more.",
          );
        const version = referenceVersion;
        const value = await embedding(tensor);
        if (version === referenceVersion) {
          references.push(value);
          referenceAppearances.push(
            describeRegion(
              ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height),
              [0, 0, ctx.canvas.width, ctx.canvas.height],
            ),
          );
          send({ type: "references", count: references.length });
        }
      } finally {
        tensor.dispose();
      }
    }
    if (m.type === "frame") {
      const start = performance.now();
      const { tensor, ctx } = pixels(m.bitmap);
      try {
        const image = ctx.getImageData(
          0,
          0,
          ctx.canvas.width,
          ctx.canvas.height,
        );
        const motion = computeMotion(image, prevGray);
        const hasPrev = Boolean(prevGray);
        prevGray = motion.gray;

        const light = ctx.getImageData(
          0,
          0,
          Math.min(32, ctx.canvas.width),
          Math.min(32, ctx.canvas.height),
        ).data;
        let brightness = 0;
        for (let i = 0; i < light.length; i += 4)
          brightness += (light[i] + light[i + 1] + light[i + 2]) / 3;
        const dark = brightness / (light.length / 4) < 35;

        if (
          m.motionGate &&
          hasPrev &&
          motion.percent < 1.5 &&
          !hadDetections &&
          idleSkipped < 4
        ) {
          idleSkipped++;
          send({
            type: "result",
            frameId: m.frameId,
            detections: [],
            ms: performance.now() - start,
            width: tensor.shape[1],
            height: tensor.shape[0],
            dark,
            motion: motion.percent,
            skipped: true,
          });
          return;
        }
        idleSkipped = 0;

        const needsCustom = Boolean(m.needsCustom) || m.object === CUSTOM_OBJECT;
        const needsCoco = m.needsCoco !== false || m.object !== CUSTOM_OBJECT;
        const predictions = needsCoco
          ? await (detector ??= await coco.load({
              base: "lite_mobilenet_v2",
            })).detect(tensor, 25, 0.25)
          : [];
        const detections: Detection[] = [];

        if (needsCustom && references.length) {
          const version = referenceVersion;
          const proposals = customProposals(
            image,
            referenceAppearances,
            previousCustom,
            motion.boxes,
          );
          const found: Detection[] = [];
          for (const proposal of proposals) {
            if (version !== referenceVersion) break;
            const [x, y, w, h] = proposal.bbox;
            const crop = tf.tidy(
              () =>
                tf.image
                  .cropAndResize(
                    tensor.expandDims(0) as tf.Tensor4D,
                    [
                      [
                        y / tensor.shape[0],
                        x / tensor.shape[1],
                        (y + h) / tensor.shape[0],
                        (x + w) / tensor.shape[1],
                      ],
                    ],
                    [0],
                    [224, 224],
                  )
                  .squeeze() as tf.Tensor3D,
            );
            try {
              const vector = await embedding(crop);
              const semantic = Math.max(
                ...references.map((ref) => similarity(vector, ref)),
              );
              const score = Math.min(
                semantic,
                0.65 * semantic + 0.35 * proposal.appearance,
              );
              if (
                score >= (m.similarity ?? 0.8) &&
                version === referenceVersion
              ) {
                const center =
                  (Math.min(image.height - 1, Math.floor(y + h / 2)) *
                    image.width +
                    Math.min(image.width - 1, Math.floor(x + w / 2))) *
                  4;
                found.push({
                  bbox: proposal.bbox,
                  class: CUSTOM_OBJECT,
                  score,
                  similarity: score,
                  color: classifyColor(
                    image.data[center],
                    image.data[center + 1],
                    image.data[center + 2],
                  ),
                });
              }
            } finally {
              crop.dispose();
            }
          }
          for (const d of found.sort((a, b) => b.score - a.score))
            if (detections.every((p) => iou(p.bbox, d.bbox) < 0.25))
              detections.push(d);
          if (detections.length) {
            previousCustom = detections.map((d) => d.bbox);
            lastCustomAt = performance.now();
          } else if (performance.now() - lastCustomAt > 4000)
            previousCustom = [];
        }

        const refObjects: string[] = Array.isArray(m.refObjects)
          ? m.refObjects
          : m.object
            ? [m.object]
            : [];

        for (const p of predictions) {
          const [x, y, w, h] = p.bbox;
          const sx = Math.max(0, Math.floor(x + w * 0.2)),
            sy = Math.max(0, Math.floor(y + h * 0.2));
          const sw = Math.max(
              1,
              Math.min(ctx.canvas.width - sx, Math.floor(w * 0.6)),
            ),
            sh = Math.max(
              1,
              Math.min(ctx.canvas.height - sy, Math.floor(h * 0.6)),
            );
          const data = ctx.getImageData(sx, sy, sw, sh).data;
          const votes: Partial<Record<Color, number>> = {};
          for (let i = 0; i < data.length; i += 16) {
            const c = classifyColor(data[i], data[i + 1], data[i + 2]);
            votes[c] = (votes[c] ?? 0) + 1;
          }
          const color =
            (Object.entries(votes).sort(
              (a, b) => b[1]! - a[1]!,
            )[0]?.[0] as Color) ?? "gray";
          let match: number | undefined;
          if (references.length && refObjects.includes(p.class)) {
            const crop = tf.tidy(
              () =>
                tf.image
                  .cropAndResize(
                    tensor.expandDims(0) as tf.Tensor4D,
                    [
                      [
                        Math.max(0, y / tensor.shape[0]),
                        Math.max(0, x / tensor.shape[1]),
                        Math.min(1, (y + h) / tensor.shape[0]),
                        Math.min(1, (x + w) / tensor.shape[1]),
                      ],
                    ],
                    [0],
                    [224, 224],
                  )
                  .squeeze() as tf.Tensor3D,
            );
            try {
              const v = await embedding(crop);
              match = Math.max(...references.map((ref) => similarity(v, ref)));
            } finally {
              crop.dispose();
            }
          }
          detections.push({
            bbox: p.bbox,
            class: p.class,
            score: p.score,
            color,
            similarity: match,
          });
        }
        hadDetections = detections.length > 0;
        send({
          type: "result",
          frameId: m.frameId,
          detections,
          ms: performance.now() - start,
          width: tensor.shape[1],
          height: tensor.shape[0],
          dark,
          motion: motion.percent,
        });
      } finally {
        tensor.dispose();
      }
    }
  } catch (error) {
    send({
      type: "error",
      scope: m.type,
      subjectId: m.subjectId,
      message:
        error instanceof Error ? error.message : "Local inference failed.",
    });
  } finally {
    busy = false;
    if (pendingSubject) {
      const next = pendingSubject;
      pendingSubject = undefined;
      queueMicrotask(() => void handleMessage({ data: next } as MessageEvent));
    }
  }
};
self.onmessage = handleMessage;
