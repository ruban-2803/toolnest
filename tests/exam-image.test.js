import assert from "node:assert/strict";
import test from "node:test";
import { computeCrop, fitSizeRange, padJpeg, setJpegDensity, sizeRangeBytes } from "../src/scripts/exam-image.js";
import { EXAM_PRESETS, getExamPreset, validateExamSettings } from "../src/config/exam-presets.js";

// Minimal JFIF JPG: SOI, APP0 (16 bytes), then a fake body and EOI.
const jfif = () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x02, 0xff, 0xd9]);

test("crop keeps the output aspect ratio and stays inside the image", () => {
  const crop = computeCrop(3000, 4000, 200, 230);
  assert.equal(crop.width, 3000);
  assert.ok(Math.abs(crop.width / crop.height - 200 / 230) < 1e-9);
  assert.ok(crop.y >= 0 && crop.y + crop.height <= 4000);
  const zoomed = computeCrop(3000, 4000, 200, 230, 2, 1, 0);
  assert.equal(zoomed.width, 1500);
  assert.equal(zoomed.x, 1500, "pan right reaches the right edge");
  assert.equal(zoomed.y, 0);
  const wide = computeCrop(4000, 3000, 140, 60);
  assert.ok(wide.height <= 3000 && Math.abs(wide.width / wide.height - 140 / 60) < 1e-9);
});

test("size range uses 1,024 bytes for the minimum and 1,000 for the maximum", () => {
  assert.deepEqual(sizeRangeBytes(20, 50), { minBytes: 20480, maxBytes: 50000 });
});

test("fitSizeRange picks the highest quality under the maximum", async () => {
  const encode = async (q) => ({ size: Math.round(10_000 + 60_000 * q) });
  const result = await fitSizeRange(encode, { minBytes: 20480, maxBytes: 50000 });
  assert.ok(result.output.size <= 50000 && result.output.size > 48000);
  assert.equal(result.needsPadding, false);
});

test("fitSizeRange reports when even the best quality is below the minimum", async () => {
  const result = await fitSizeRange(async (q) => ({ size: Math.round(4000 * q) }), { minBytes: 10240, maxBytes: 20000 });
  assert.equal(result.quality, 1);
  assert.equal(result.needsPadding, true);
});

test("fitSizeRange fails clearly when nothing fits", async () => {
  await assert.rejects(fitSizeRange(async () => ({ size: 999_999 }), { minBytes: 0, maxBytes: 20000 }), /too much detail/u);
});

test("padJpeg grows the file with comment segments after the JFIF header", () => {
  const padded = padJpeg(jfif(), 70_000);
  assert.ok(padded.length >= 70_000);
  assert.deepEqual([...padded.subarray(0, 4)], [0xff, 0xd8, 0xff, 0xe0], "SOI and JFIF stay first");
  assert.deepEqual([...padded.subarray(20, 22)], [0xff, 0xfe], "a comment follows the JFIF header");
  // Walk the segments: every comment length must be consistent.
  let offset = 20;
  while (padded[offset] === 0xff && padded[offset + 1] === 0xfe) offset += 2 + ((padded[offset + 2] << 8) | padded[offset + 3]);
  assert.deepEqual([...padded.subarray(offset, offset + 2)], [0xff, 0xdb], "original data follows the comments");
  assert.deepEqual([...padded.subarray(-2)], [0xff, 0xd9]);
  assert.equal(padJpeg(jfif(), 10).length, jfif().length, "no padding when already large enough");
});

test("setJpegDensity writes the DPI into the JFIF header", () => {
  const out = setJpegDensity(jfif(), 254);
  assert.equal(out[13], 1);
  assert.equal((out[14] << 8) | out[15], 254);
  assert.equal((out[16] << 8) | out[17], 254);
  assert.deepEqual(setJpegDensity(new Uint8Array([0xff, 0xd8, 0xff, 0xdb]), 200), new Uint8Array([0xff, 0xd8, 0xff, 0xdb]));
});

test("exam presets are unique and valid", () => {
  assert.equal(new Set(EXAM_PRESETS.map((p) => p.id)).size, EXAM_PRESETS.length);
  for (const preset of EXAM_PRESETS) {
    assert.match(preset.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
    assert.equal(validateExamSettings(preset), null, preset.id);
  }
  assert.equal(getExamPreset("ibps-photo").width, 200);
});

test("custom settings are validated", () => {
  assert.match(validateExamSettings({ width: 10, height: 200, minKB: 0, maxKB: 50 }), /from 50 to 2,000 pixels/u);
  assert.match(validateExamSettings({ width: 200, height: 200, minKB: 50, maxKB: 50 }), /minimum size must be smaller/u);
  assert.match(validateExamSettings({ width: 200, height: 200, minKB: 0, maxKB: 2 }), /maximum size from 5/u);
  assert.equal(validateExamSettings({ width: 200, height: 230, minKB: 0, maxKB: 50 }), null);
});
