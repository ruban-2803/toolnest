import assert from "node:assert/strict";
import test from "node:test";
import { degrees, PDFDocument } from "pdf-lib";
import { compressPdf, mergePdfs, parsePageRanges, rotatePdf, splitPdf } from "../src/scripts/pdf-tools.js";
import { formatSitemapPath } from "../src/scripts/sitemap-paths.js";

async function createPdf(pageSizes) {
  const pdf = await PDFDocument.create();
  for (const size of pageSizes) pdf.addPage(size);
  return pdf.save();
}

function file(name, bytes) {
  return { name, arrayBuffer: async () => bytes };
}

test("page ranges support ordered pages and ranges", () => {
  assert.deepEqual(parsePageRanges("1-3, 5, 7-8", 8), [0, 1, 2, 4, 6, 7]);
  assert.deepEqual(parsePageRanges("3,1-2", 3), [2, 0, 1]);
});

test("page ranges reject malformed, reversed, repeated, and out-of-bounds selections", () => {
  assert.throws(() => parsePageRanges("", 4), /Enter at least one/u);
  assert.throws(() => parsePageRanges("1,,2", 4), /Invalid page selection/u);
  assert.throws(() => parsePageRanges("3-2", 4), /ends before it starts/u);
  assert.throws(() => parsePageRanges("1,1", 4), /included more than once/u);
  assert.throws(() => parsePageRanges("1-5", 4), /between 1 and 4/u);
});

test("mergePdfs combines PDFs and preserves the total page count", async () => {
  const first = file("first.pdf", await createPdf([[200, 300], [400, 500]]));
  const second = file("second.pdf", await createPdf([[600, 700]]));

  const merged = await PDFDocument.load(await mergePdfs([{ file: first }, { file: second }], PDFDocument));

  assert.equal(merged.getPageCount(), 3);
});

test("compressPdf rewrites a valid document without losing its pages", async () => {
  const source = file("source.pdf", await createPdf([[200, 300], [400, 500]]));

  const compressed = await PDFDocument.load(await compressPdf(source, PDFDocument));

  assert.equal(compressed.getPageCount(), 2);
});

test('splitPdf extracts pages in the requested "2,1" order', async () => {
  const source = file("source.pdf", await createPdf([[200, 300], [400, 500]]));

  const split = await PDFDocument.load(await splitPdf(source, "2,1", PDFDocument));
  const sizes = split.getPages().map((page) => page.getSize());

  assert.deepEqual(sizes, [{ width: 400, height: 500 }, { width: 200, height: 300 }]);
});

test("rotatePdf applies 90, 180, and 270 degree rotations with modulo wrapping", async () => {
  const bytes = await createPdf([[200, 300], [200, 300], [200, 300]]);
  const sourcePdf = await PDFDocument.load(bytes);
  for (const page of sourcePdf.getPages()) page.setRotation(degrees(270));
  const source = file("rotations.pdf", await sourcePdf.save());

  const outputs = await Promise.all([90, 180, 270].map(async (rotation) => {
    const bytes = await rotatePdf(source, rotation, PDFDocument, degrees);
    const rotated = await PDFDocument.load(bytes);
    return rotated.getPages().map((page) => page.getRotation().angle);
  }));

  assert.deepEqual(outputs, [[0, 0, 0], [90, 90, 90], [180, 180, 180]]);
});

test("PDF processing reports a friendly error containing the filename for invalid bytes", async () => {
  const corrupted = file("broken.pdf", new Uint8Array([0, 1, 2, 3]));

  await assert.rejects(mergePdfs([{ file: corrupted }], PDFDocument), {
    message: 'Could not read "broken.pdf". Make sure it is a valid, unencrypted PDF file.'
  });
});

test("sitemap route paths have trailing slashes while the root remains canonical", () => {
  const paths = ["./index.astro", "./about.astro", "./tools/csv-to-json.astro", "./tools/index.astro"]
    .map(formatSitemapPath);

  assert.deepEqual(paths, ["/", "/about/", "/tools/csv-to-json/", "/tools/"]);
  assert.ok(paths.every((path) => path === "/" || path.endsWith("/")));
});

test("JPEG orientation is read from EXIF and defaults to upright", async () => {
  const { getJpegOrientation } = await import("../src/scripts/pdf-helpers.js");
  // SOI, APP1 "Exif\0\0", little-endian TIFF with one IFD entry: Orientation = 6
  const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, 0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0];
  const app1Length = exif.length + 2;
  const rotated = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, app1Length >> 8, app1Length & 0xff, ...exif, 0xff, 0xd9]);
  assert.equal(getJpegOrientation(rotated), 6);
  assert.equal(getJpegOrientation(new Uint8Array([0xff, 0xd8, 0xff, 0xd9])), 1);
  assert.equal(getJpegOrientation(new Uint8Array([1, 2, 3])), 1);
});

test("WEBP transparency flags are detected", async () => {
  const { webpHasAlpha } = await import("../src/scripts/pdf-helpers.js");
  const header = (chunk, flagByteIndex, flag) => {
    const bytes = new Uint8Array(30);
    bytes.set([..."RIFF"].map((c) => c.charCodeAt(0)), 0);
    bytes.set([..."WEBP"].map((c) => c.charCodeAt(0)), 8);
    bytes.set([...chunk].map((c) => c.charCodeAt(0)), 12);
    if (flagByteIndex) bytes[flagByteIndex] = flag;
    return bytes;
  };
  assert.equal(webpHasAlpha(header("VP8 ")), false);
  assert.equal(webpHasAlpha(header("VP8X", 20, 0x10)), true);
  assert.equal(webpHasAlpha(header("VP8X", 20, 0)), false);
  assert.equal(webpHasAlpha(header("VP8L", 24, 0x10)), true);
});

test("render scale honours DPI, edge-length and pixel limits", async () => {
  const { computeRenderScale } = await import("../src/scripts/pdf-helpers.js");
  assert.equal(computeRenderScale(595, 842, 72), 1);
  assert.ok(Math.abs(computeRenderScale(595, 842, 150) - 150 / 72) < 1e-9);
  // A huge poster page is capped at 4000 px on its long edge.
  assert.ok(computeRenderScale(10000, 5000, 150) * 10000 <= 4000 + 1e-6);
  assert.throws(() => computeRenderScale(0, 100, 150));
});

test("PDF selections are checked against size and count limits", async () => {
  const { checkPdfSelection, PDF_LIMITS } = await import("../src/scripts/pdf-helpers.js");
  const sized = (name, size) => ({ name, size });
  assert.equal(checkPdfSelection("merge-pdf", [sized("a.pdf", 10), sized("b.pdf", 10)]), null);
  assert.match(checkPdfSelection("merge-pdf", Array.from({ length: PDF_LIMITS.maxMergeFiles + 1 }, (_, i) => sized(`${i}.pdf`, 1))), /no more than/u);
  assert.match(checkPdfSelection("images-to-pdf", [sized("big.jpg", PDF_LIMITS.maxImageBytes + 1)]), /big\.jpg/u);
  assert.match(checkPdfSelection("split-pdf", [sized("x.pdf", PDF_LIMITS.maxPdfBytes + 1)]), /limit/u);
});
