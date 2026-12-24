// Pure sizing rules for the Resize Image tool (covered by unit tests).

export const IMAGE_LIMITS = {
  maxFileBytes: 20 * 1024 * 1024,
  maxPixels: 24_000_000,
  maxDimension: 12_000,
  maxBatchFiles: 10,
  maxBatchBytes: 50 * 1024 * 1024
};

/**
 * Output size for one image.
 * keepRatio: the image is scaled to fit inside width × height without being
 * stretched (for a single image the two fields are linked, so this equals the
 * entered size). Otherwise the image is stretched to exactly width × height.
 */
export function computeResizeDimensions(sourceWidth, sourceHeight, width, height, keepRatio) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
      width > IMAGE_LIMITS.maxDimension || height > IMAGE_LIMITS.maxDimension) {
    throw new Error(`Enter whole-number dimensions from 1 to ${IMAGE_LIMITS.maxDimension.toLocaleString("en")} pixels.`);
  }
  let outputWidth = width;
  let outputHeight = height;
  if (keepRatio) {
    const scale = Math.min(width / sourceWidth, height / sourceHeight);
    outputWidth = Math.max(1, Math.round(sourceWidth * scale));
    outputHeight = Math.max(1, Math.round(sourceHeight * scale));
  }
  if (outputWidth * outputHeight > IMAGE_LIMITS.maxPixels) {
    throw new Error("The requested output exceeds the 24-megapixel limit.");
  }
  return { width: outputWidth, height: outputHeight };
}
