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
