// Planning for "Compress PDF to KB" (pure functions, unit-tested).
//
// Every page is rendered once and encoded at a low, a middle and a high JPG quality.
// Between those measurements JPG size is interpolated on a log scale, which is accurate
// enough to choose one quality for the whole document. When even the low quality is too
// large the resolution (DPI) is reduced; when even the high quality leaves lots of room
// it is raised.

export const PDF_TARGET_PRESETS_KB = [100, 200, 300, 500, 1000];
export const PDF_TARGET_LIMITS = { minKB: 20, maxKB: 50_000 };
export const PDF_TARGET_QUALITY = { low: 0.3, mid: 0.6, high: 0.85 };
export const PDF_TARGET_DPI = { min: 50, max: 200 };

const SAFETY = 0.96; // aim slightly under the target to absorb model error

export function parsePdfTargetKB(value) {
  const kb = Number(value);
  if (!Number.isFinite(kb) || kb < PDF_TARGET_LIMITS.minKB || kb > PDF_TARGET_LIMITS.maxKB) {
    throw new Error(`Enter a target size from ${PDF_TARGET_LIMITS.minKB} to ${PDF_TARGET_LIMITS.maxKB.toLocaleString("en")} KB.`);
  }
  return kb;
}

/** Bytes pdf-lib adds around the page images (document structure plus per-page objects). */
export function pdfOverheadBytes(pageCount) {
  return 1500 + 700 * pageCount;
}

/** A sensible first DPI for the space each page gets: sharper when there is room. */
export function startDpi(targetBytes, pageCount) {
  const perPage = targetBytes / Math.max(1, pageCount);
  if (perPage >= 300_000) return 200;
  if (perPage >= 120_000) return 150;
  if (perPage >= 50_000) return 110;
  return 80;
}

/** Predicted size of one page at `quality`, from its measured sizes (mid is optional). */
export function estimatePageBytes({ low, mid, high }, quality) {
  const { low: qLow, mid: qMid, high: qHigh } = PDF_TARGET_QUALITY;
  if (quality <= qLow) return low * (quality / qLow); // below the measured range: roughly linear
  const points = mid ? [[qLow, low], [qMid, mid], [qHigh, high]] : [[qLow, low], [qHigh, high]];
  const q = Math.min(quality, qHigh);
  const index = points.findIndex(([pointQuality], i) => i > 0 && q <= pointQuality);
  const [[q0, s0], [q1, s1]] = [points[index - 1], points[index]];
  const t = (q - q0) / (q1 - q0);
  return Math.exp(Math.log(Math.max(1, s0)) + t * (Math.log(Math.max(1, s1)) - Math.log(Math.max(1, s0))));
}

/**
 * pages: [{ low, mid, high }] measured at `dpi`. Returns { quality } when a quality in the
 * measured range fits (plus `sharperDpi` when even the high quality leaves lots of room),
 * or { dpi } with a smaller resolution to measure next, or { impossible: true } when even
 * the minimum resolution cannot fit.
 */
export function planPdfRaster({ pages, targetBytes, dpi, safety = SAFETY }) {
  const budget = targetBytes * safety - pdfOverheadBytes(pages.length);
  if (budget <= 0) return { impossible: true };
  const total = (quality) => pages.reduce((sum, page) => sum + estimatePageBytes(page, quality), 0);
  const { low, high } = PDF_TARGET_QUALITY;
  if (total(high) <= budget) {
    const sharperDpi = Math.min(PDF_TARGET_DPI.max, Math.floor(dpi * Math.sqrt(budget / total(high)) * 0.97));
    return sharperDpi >= dpi + 15 ? { quality: high, sharperDpi } : { quality: high };
  }
  if (total(low) <= budget) {
    let lo = low;
    let hi = high;
    for (let step = 0; step < 12; step += 1) {
      const middle = (lo + hi) / 2;
      if (total(middle) <= budget) lo = middle; else hi = middle;
    }
    return { quality: lo };
  }
  if (dpi <= PDF_TARGET_DPI.min) return { impossible: true };
  // Size grows with pixel count (dpi squared).
  const next = Math.floor(dpi * Math.sqrt(budget / total(low)) * 0.97);
  return { dpi: Math.max(PDF_TARGET_DPI.min, Math.min(next, dpi - 5)) };
}
