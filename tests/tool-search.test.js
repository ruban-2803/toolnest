import assert from "node:assert/strict";
import test from "node:test";
import { matchesQuery, tokenizeQuery } from "../src/scripts/tool-search.js";

const imagesToPdf = "IMAGES TO PDF Images to PDF Arrange JPG, PNG and WEBP images into a PDF. jpg jpeg png webp pictures photos create PDF TOOLS";
const compressPdf = "PDF OPTIMIZATION Compress PDF Optimize a PDF for a smaller, easier-to-share file. reduce size optimize shrink PDF TOOLS";
const wordCounter = "Aa Word Counter Count words, characters, and sentences. text length writing count TEXT UTILITIES";

test("search matches words in any order and ignores filler words", () => {
  assert.ok(matchesQuery(imagesToPdf, "jpg to pdf"));
  assert.ok(matchesQuery(imagesToPdf, "pdf jpg"));
  assert.ok(matchesQuery(imagesToPdf, "convert photos into a PDF online"));
  assert.ok(matchesQuery(imagesToPdf, "convert jpg to pdf"));
  assert.ok(matchesQuery(imagesToPdf, "photos pdf"));
  assert.ok(matchesQuery(compressPdf, "reduce pdf size"));
  assert.ok(!matchesQuery(wordCounter, "pdf"));
});

test("search treats JPEG and JPG as the same format and supports prefixes", () => {
  assert.ok(matchesQuery("PNG TO JPG Convert PNG images", "png to jpeg"));
  assert.ok(matchesQuery(wordCounter, "wor"));
  assert.ok(matchesQuery(compressPdf, "shrink"));
});

test("blank queries match everything and stop-word-only queries still filter", () => {
  assert.deepEqual(tokenizeQuery("   "), []);
  assert.ok(matchesQuery(wordCounter, ""));
  assert.deepEqual(tokenizeQuery("to"), ["to"]);
});

test("search ignores sizes so any KB value finds the target-size tool", () => {
  const toKb = "TARGET SIZE Compress Image to KB Shrink a photo to 20 KB, 50 KB or any size. kb 20kb 50kb reduce size form photo signature";
  assert.ok(matchesQuery(toKb, "compress image to 300 kb"));
  assert.ok(matchesQuery(toKb, "photo 15kb"));
  assert.ok(matchesQuery(toKb, "signature 20KB"));
  assert.ok(!matchesQuery(wordCounter, "50 kb"));
  assert.deepEqual(tokenizeQuery("50kb"), ["kb"]);
});
