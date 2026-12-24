// "Compress to a target size" search, kept free of browser APIs so it can be unit-tested.
//
// Strategy: keep the original dimensions and look for the highest quality whose output
// fits the target. Only when even the lowest acceptable quality is too large are the
// dimensions reduced, then the quality search repeats at the smaller size.

/** Size limits use 1 KB = 1000 bytes, so the result also fits forms that count 1 KB as 1024 bytes. */
export const TARGET_SIZE_LIMITS = { minKB: 5, maxKB: 10_000 };
export const TARGET_SIZE_PRESETS_KB = [20, 50, 100, 200, 500];

const MAX_QUALITY = 0.92;
const MIN_QUALITY = 0.4; // below this JPG/WEBP artifacts get ugly; shrinking looks better
const QUALITY_STEPS = 6;
const MAX_ROUNDS = 8;
const MIN_DIMENSION = 16;
const FAR_OVER = 6;
const QUALITY_SAVING = 5;
const RESIZE_REFINE_STEPS = 2;

// File size grows roughly with pixel count, so scale by the square root of the overshoot
// (with a little margin), shrinking at least 10% and at most 50% per round.
function shrinkFactor(targetBytes, sizeBytes) {
  return Math.min(0.9, Math.max(0.5, Math.sqrt(targetBytes / sizeBytes) * 0.95));
}

export function parseTargetKB(value) {
  const kb = Number(value);
  if (!Number.isFinite(kb) || kb < TARGET_SIZE_LIMITS.minKB || kb > TARGET_SIZE_LIMITS.maxKB) {
    throw new Error(`Enter a target size from ${TARGET_SIZE_LIMITS.minKB} to ${TARGET_SIZE_LIMITS.maxKB.toLocaleString("en")} KB.`);
  }
  return kb;
}

/**
 * encode(width, height, quality) must resolve to an object with a `size` in bytes (e.g. a Blob).
 * Resolves to { output, width, height, quality, resized } for the largest output that fits.
 */
export async function compressToTarget(encode, { width, height, targetBytes }) {
  const dimensions = (scale) => [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
  const fitsTarget = (output) => output.size <= targetBytes;
  let scale = 1;
  let tooBig = null; // the smallest scale known not to fit even at the lowest quality

  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const [w, h] = dimensions(scale);
    const best = await encode(w, h, MAX_QUALITY);
    if (fitsTarget(best) && tooBig === null) return { output: best, width: w, height: h, quality: MAX_QUALITY, resized: false };

    let fit = fitsTarget(best) ? { scale, output: best, quality: MAX_QUALITY } : null;
    if (!fit) {
      const canShrink = Math.min(w, h) > MIN_DIMENSION;
      // Lowering quality shrinks a file roughly 2.5-4x, so when the overshoot is far larger,
      // skip the (slow, full-size) low-quality attempt. The shrink assumes the generous end
      // (5x) so the image is not made smaller than necessary; another round fixes any shortfall.
      if (canShrink && best.size > targetBytes * FAR_OVER) {
        tooBig = scale;
        scale *= shrinkFactor(targetBytes, best.size / QUALITY_SAVING);
        continue;
      }
      const lowest = await encode(w, h, MIN_QUALITY);
      if (!fitsTarget(lowest)) {
        if (!canShrink) break;
        tooBig = scale;
        scale *= shrinkFactor(targetBytes, lowest.size);
        continue;
      }
      fit = { scale, output: lowest, quality: MIN_QUALITY };
    }

    // Shrinking happens in coarse steps; win back resolution between "fits" and "too big".
    if (tooBig !== null) {
      for (let step = 0; step < RESIZE_REFINE_STEPS; step += 1) {
        const middle = (fit.scale + tooBig) / 2;
        const [mw, mh] = dimensions(middle);
        const [fw] = dimensions(fit.scale);
        if (mw === fw) break;
        const output = await encode(mw, mh, MIN_QUALITY);
        if (fitsTarget(output)) fit = { scale: middle, output, quality: MIN_QUALITY };
        else tooBig = middle;
      }
    }

    // Highest quality that still fits at the chosen size.
    const [fw, fh] = dimensions(fit.scale);
    if (fit.quality < MAX_QUALITY) {
      let low = fit.quality;
      let high = MAX_QUALITY;
      for (let step = 0; step < QUALITY_STEPS; step += 1) {
        const quality = (low + high) / 2;
        const output = await encode(fw, fh, quality);
        if (fitsTarget(output)) { fit = { ...fit, output, quality }; low = quality; } else high = quality;
      }
    }
    return { output: fit.output, width: fw, height: fh, quality: fit.quality, resized: fw !== width || fh !== height };
  }
  throw new Error("This image can't be made that small without becoming unusable. Try a larger target size.");
}
