// Pure helpers for the exam photo tool (no browser APIs, unit-tested).

/**
 * Source rectangle for a crop with the output's aspect ratio.
 * zoom 1 = the largest crop that fits; panX/panY 0..1 place it from left/top to right/bottom.
 */
export function computeCrop(sourceWidth, sourceHeight, outputWidth, outputHeight, zoom = 1, panX = 0.5, panY = 0.5) {
  const aspect = outputWidth / outputHeight;
  let width = sourceWidth;
  let height = sourceWidth / aspect;
  if (height > sourceHeight) {
    height = sourceHeight;
    width = sourceHeight * aspect;
  }
  const z = Math.max(1, zoom);
  width /= z;
  height /= z;
  const clamp = (value) => Math.min(1, Math.max(0, value));
  return { x: (sourceWidth - width) * clamp(panX), y: (sourceHeight - height) * clamp(panY), width, height };
}

/**
 * Size limits: a portal may count 1 KB as 1,000 or 1,024 bytes. The maximum uses 1,000 and
 * the minimum 1,024, so the file is inside the range under either convention.
 */
export function sizeRangeBytes(minKB, maxKB) {
  return { minBytes: Math.ceil(minKB * 1024), maxBytes: Math.floor(maxKB * 1000) };
}

const LOWEST_QUALITY = 0.2;
const QUALITY_STEPS = 7;

/**
 * Highest JPG quality whose output is at most maxBytes. encode(quality) resolves to an object
 * with `size` (e.g. a Blob). Resolves to { output, quality, needsPadding }, where needsPadding
 * means even the best quality is below minBytes (simple images such as signatures).
 */
export async function fitSizeRange(encode, { minBytes, maxBytes }) {
  let output = await encode(1);
  let quality = 1;
  if (output.size > maxBytes) {
    const lowest = await encode(LOWEST_QUALITY);
    if (lowest.size > maxBytes) {
      throw new Error("This image has too much detail to fit the maximum size at these dimensions. Try a plainer background or a larger maximum.");
    }
    output = lowest;
    quality = LOWEST_QUALITY;
    let low = LOWEST_QUALITY;
    let high = 1;
    for (let step = 0; step < QUALITY_STEPS; step += 1) {
      const middle = (low + high) / 2;
      const attempt = await encode(middle);
      if (attempt.size <= maxBytes) { output = attempt; quality = middle; low = middle; } else high = middle;
    }
  }
  return { output, quality, needsPadding: output.size < minBytes };
}

function isJfif(bytes) {
  return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff && bytes[3] === 0xe0 &&
    String.fromCharCode(...bytes.subarray(6, 11)) === "JFIF\0";
}

/** Returns a copy with the JFIF resolution set to `dpi` (unchanged if the file has no JFIF header). */
export function setJpegDensity(bytes, dpi) {
  const copy = new Uint8Array(bytes);
  if (!isJfif(copy) || !Number.isInteger(dpi) || dpi < 1 || dpi > 65535) return copy;
  copy[13] = 1; // units: dots per inch
  copy[14] = dpi >> 8; copy[15] = dpi & 0xff;
  copy[16] = dpi >> 8; copy[17] = dpi & 0xff;
  return copy;
}

/**
 * Grows a JPG to at least minBytes by adding comment (COM) segments filled with spaces.
 * Decoders skip comments, so the picture is unchanged. Inserted after the JFIF header,
 * which must stay first.
 */
export function padJpeg(bytes, minBytes) {
  if (bytes.length >= minBytes) return new Uint8Array(bytes);
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error("Not a JPG file.");
  const insertAt = isJfif(bytes) ? 4 + ((bytes[4] << 8) | bytes[5]) : 2;
  const segments = [];
  let missing = minBytes - bytes.length;
  while (missing > 0) {
    const payload = Math.min(65533, Math.max(0, missing - 4));
    const segment = new Uint8Array(4 + payload).fill(0x20);
    segment[0] = 0xff; segment[1] = 0xfe;
    segment[2] = (payload + 2) >> 8; segment[3] = (payload + 2) & 0xff;
    segments.push(segment);
    missing -= segment.length;
  }
  const extra = segments.reduce((sum, segment) => sum + segment.length, 0);
  const result = new Uint8Array(bytes.length + extra);
  result.set(bytes.subarray(0, insertAt), 0);
  let offset = insertAt;
  for (const segment of segments) { result.set(segment, offset); offset += segment.length; }
  result.set(bytes.subarray(insertAt), offset);
  return result;
}
