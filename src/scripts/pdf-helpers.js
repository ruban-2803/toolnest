// Small, dependency-free helpers for the PDF tools. They only inspect bytes and
// numbers, so they run in Node tests as well as in the browser.

export const PDF_LIMITS = {
  /** Images to PDF */
  maxImages: 50,
  maxImageBytes: 20 * 1024 * 1024,
  maxImagesTotalBytes: 100 * 1024 * 1024,
  /** Merge PDF */
  maxMergeFiles: 30,
  maxMergeTotalBytes: 100 * 1024 * 1024,
  /** Split, rotate, compress and PDF to JPG */
  maxPdfBytes: 100 * 1024 * 1024,
  /** PDF to JPG */
  maxRasterPages: 50,
  /** Strong (image-based) compression */
  maxStrongCompressPages: 150
};

const MB = 1024 * 1024;

/**
 * Checks a file selection against the size and count limits of a PDF tool.
 * Returns a visitor-friendly error message, or null when the selection is fine.
 */
export function checkPdfSelection(tool, files) {
  const totalBytes = files.reduce((total, file) => total + file.size, 0);
  if (tool === "images-to-pdf") {
    if (files.length > PDF_LIMITS.maxImages) return `Choose no more than ${PDF_LIMITS.maxImages} images at a time.`;
    const large = files.find((file) => file.size > PDF_LIMITS.maxImageBytes);
    if (large) return `"${large.name}" is larger than the ${PDF_LIMITS.maxImageBytes / MB} MB limit per image.`;
    if (totalBytes > PDF_LIMITS.maxImagesTotalBytes) return `The selected images add up to more than ${PDF_LIMITS.maxImagesTotalBytes / MB} MB. Create the PDF in smaller batches.`;
    return null;
  }
  if (tool === "merge-pdf") {
    if (files.length > PDF_LIMITS.maxMergeFiles) return `Choose no more than ${PDF_LIMITS.maxMergeFiles} PDF files at a time.`;
    if (totalBytes > PDF_LIMITS.maxMergeTotalBytes) return `The selected PDFs add up to more than ${PDF_LIMITS.maxMergeTotalBytes / MB} MB. Merge them in smaller groups.`;
    return null;
  }
  const large = files.find((file) => file.size > PDF_LIMITS.maxPdfBytes);
  if (large) return `This PDF is larger than the ${PDF_LIMITS.maxPdfBytes / MB} MB limit.`;
  return null;
}

/**
 * Reads the EXIF orientation (1–8) of a JPEG. Returns 1 ("upright") when the
 * file has no orientation tag. Phone cameras often store photos sideways and
 * rely on this tag; PDF viewers ignore it, so rotated photos must be redrawn.
 * @param {Uint8Array} bytes
 */
export function getJpegOrientation(bytes) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return 1;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return 1;
    const marker = bytes[offset + 1];
    if (marker === 0xd9 || marker === 0xda) return 1; // end of image / start of image data
    const length = view.getUint16(offset + 2);
    if (length < 2) return 1;
    const isExif = marker === 0xe1 && offset + 10 <= bytes.length &&
      view.getUint32(offset + 4) === 0x45786966 && view.getUint16(offset + 8) === 0; // "Exif\0\0"
    if (isExif) {
      const tiff = offset + 10;
      if (tiff + 8 > bytes.length) return 1;
      const littleEndian = view.getUint16(tiff) === 0x4949;
      const firstIfd = tiff + view.getUint32(tiff + 4, littleEndian);
      if (firstIfd + 2 > bytes.length) return 1;
      const entries = view.getUint16(firstIfd, littleEndian);
      for (let index = 0; index < entries; index += 1) {
        const entry = firstIfd + 2 + index * 12;
        if (entry + 12 > bytes.length) return 1;
        if (view.getUint16(entry, littleEndian) === 0x0112) {
          const value = view.getUint16(entry + 8, littleEndian);
          return value >= 1 && value <= 8 ? value : 1;
        }
      }
      return 1;
    }
    offset += 2 + length;
  }
  return 1;
}

/**
 * True when a WEBP file may contain transparency. Lossy "VP8 " images never
 * do; "VP8L" and extended "VP8X" files declare it in a flag.
 * @param {Uint8Array} bytes
 */
export function webpHasAlpha(bytes) {
  if (bytes.length < 21) return true;
  const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  if (chunk === "VP8 ") return false;
  if (chunk === "VP8X") return (bytes[20] & 0x10) !== 0;
  if (chunk === "VP8L" && bytes.length >= 25) return (bytes[24] & 0x10) !== 0;
  return true;
}

/**
 * Scale factor for rendering a PDF page (measured in points, 72 per inch) at
 * the requested DPI without exceeding a maximum edge length or pixel count.
 */
export function computeRenderScale(widthPt, heightPt, dpi, maxDimension = 4000, maxPixels = 16_000_000) {
  if (!(widthPt > 0) || !(heightPt > 0)) throw new Error("This PDF page has no visible size.");
  let scale = dpi / 72;
  scale = Math.min(scale, maxDimension / Math.max(widthPt, heightPt));
  scale = Math.min(scale, Math.sqrt(maxPixels / (widthPt * heightPt)));
  return Math.max(scale, 0.1);
}

/** Compression presets for the Compress PDF tool. */
export const PDF_COMPRESSION_LEVELS = {
  lossless: { label: "Lossless", raster: false },
  balanced: { label: "Strong", raster: true, dpi: 150, quality: 0.72 },
  maximum: { label: "Maximum", raster: true, dpi: 100, quality: 0.55 }
};
