/** Inspect dimensions before handing a compressed image to the browser decoder. */
export async function validateReference(file: File) {
  if (file.size > 8 * 1024 * 1024)
    throw new Error("Reference must be under 8 MB.");
  const b = new Uint8Array(await file.arrayBuffer()),
    v = new DataView(b.buffer);
  const str = (n: number, len: number) =>
    String.fromCharCode(...b.slice(n, n + len));
  let width = 0,
    height = 0;
  if (
    file.type === "image/png" &&
    b.length >= 24 &&
    str(1, 3) === "PNG" &&
    b[0] === 137 &&
    str(12, 4) === "IHDR"
  ) {
    width = v.getUint32(16);
    height = v.getUint32(20);
  } else if (
    file.type === "image/jpeg" &&
    b[0] === 255 &&
    b[1] === 216 &&
    b[2] === 255
  ) {
    let i = 2;
    while (i + 4 < b.length) {
      if (b[i] !== 255) break;
      const marker = b[i + 1];
      if (marker === 255) {
        i++;
        continue;
      }
      if (marker === 217 || marker === 218) break;
      const size = v.getUint16(i + 2);
      if (size < 2 || i + 2 + size > b.length) break;
      if (
        [
          192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207,
        ].includes(marker) &&
        size >= 7
      ) {
        height = v.getUint16(i + 5);
        width = v.getUint16(i + 7);
        break;
      }
      i += 2 + size;
    }
  } else if (
    file.type === "image/webp" &&
    b.length >= 30 &&
    str(0, 4) === "RIFF" &&
    str(8, 4) === "WEBP"
  ) {
    const kind = str(12, 4);
    if (kind === "VP8X") {
      width = 1 + b[24] + (b[25] << 8) + (b[26] << 16);
      height = 1 + b[27] + (b[28] << 8) + (b[29] << 16);
    } else if (
      kind === "VP8 " &&
      b[23] === 157 &&
      b[24] === 1 &&
      b[25] === 42
    ) {
      width = v.getUint16(26, true) & 16383;
      height = v.getUint16(28, true) & 16383;
    } else if (kind === "VP8L" && b[20] === 47) {
      width = 1 + (b[21] | ((b[22] & 63) << 8));
      height = 1 + ((b[22] >> 6) | (b[23] << 2) | ((b[24] & 15) << 10));
    }
  }
  if (!width || !height)
    throw new Error(
      "Upload a genuine JPEG, PNG or WebP image with a valid size header.",
    );
  if (width * height > 24000000 || width > 12000 || height > 12000)
    throw new Error(
      "Reference image must be under 24 megapixels and 12,000 pixels per side.",
    );
  return { width, height };
}

export type NormalizedCrop = { x: number; y: number; w: number; h: number };

/** Crop (normalized 0..1) and scale a photo blob to <=512px JPEG for subject storage. */
export async function cropBlobToReference(
  source: Blob,
  crop?: NormalizedCrop | null,
  maxSide = 512,
): Promise<Blob> {
  const original = await createImageBitmap(source);
  try {
    const sx = crop
      ? Math.max(0, Math.min(original.width - 1, Math.round(crop.x * original.width)))
      : 0;
    const sy = crop
      ? Math.max(0, Math.min(original.height - 1, Math.round(crop.y * original.height)))
      : 0;
    const sw = crop
      ? Math.max(16, Math.min(original.width - sx, Math.round(crop.w * original.width)))
      : original.width;
    const sh = crop
      ? Math.max(16, Math.min(original.height - sy, Math.round(crop.h * original.height)))
      : original.height;

    const scale = Math.min(1, maxSide / Math.max(sw, sh));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(sw * scale));
    c.height = Math.max(1, Math.round(sh * scale));
    c.getContext("2d")!.drawImage(original, sx, sy, sw, sh, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) =>
      c.toBlob(r, "image/jpeg", 0.86),
    );
    if (!blob) throw new Error("Photo could not be processed.");
    return blob;
  } finally {
    original.close();
  }
}
