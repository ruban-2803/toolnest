import assert from "node:assert/strict";
import test from "node:test";
import { compressToTarget, parseTargetKB } from "../src/scripts/target-size.js";

// Fake encoder: output size proportional to pixels × quality, like a very simple JPG.
function fakeEncoder(bytesPerPixelAtFullQuality) {
  const calls = [];
  const encode = async (w, h, q) => { calls.push([w, h, q]); return { size: Math.round(w * h * bytesPerPixelAtFullQuality * q) }; };
  return { encode, calls };
}

test("an image that already fits keeps its size and high quality", async () => {
  const { encode } = fakeEncoder(0.1);
  const result = await compressToTarget(encode, { width: 400, height: 300, targetBytes: 50_000 });
  assert.equal(result.resized, false);
  assert.equal(result.quality, 0.92);
  assert.ok(result.output.size <= 50_000);
});

test("quality is lowered first and dimensions are kept when that is enough", async () => {
  const { encode } = fakeEncoder(1);
  const result = await compressToTarget(encode, { width: 400, height: 300, targetBytes: 80_000 });
  assert.equal(result.resized, false);
  assert.equal(`${result.width}x${result.height}`, "400x300");
  assert.ok(result.output.size <= 80_000);
  assert.ok(result.output.size > 70_000, "should use most of the allowed size");
});

test("a large photo is scaled down until it fits, keeping its aspect ratio", async () => {
  const { encode } = fakeEncoder(1);
  const result = await compressToTarget(encode, { width: 4000, height: 3000, targetBytes: 50_000 });
  assert.equal(result.resized, true);
  assert.ok(result.output.size <= 50_000);
  assert.ok(Math.abs(result.width / result.height - 4 / 3) < 0.01);
});

test("an impossible target fails with a helpful message", async () => {
  const encode = async () => ({ size: 1_000_000 });
  await assert.rejects(compressToTarget(encode, { width: 100, height: 100, targetBytes: 5_000 }), /larger target size/u);
});

test("target sizes are validated", () => {
  assert.equal(parseTargetKB("50"), 50);
  assert.throws(() => parseTargetKB("2"), /from 5 to 10,000 KB/u);
  assert.throws(() => parseTargetKB("abc"));
});

test("a far-too-large photo skips pointless full-size retries", async () => {
  const { encode, calls } = fakeEncoder(1);
  const result = await compressToTarget(encode, { width: 4000, height: 3000, targetBytes: 50_000 });
  const fullSize = calls.filter(([w]) => w === 4000);
  assert.equal(fullSize.length, 1, "only one encode at full size");
  assert.ok(result.output.size <= 50_000);
  assert.ok(result.output.size > 40_000, "still uses most of the allowed size");
  // In this model the largest size that fits is 125,000 pixels at the lowest quality (408 × 306).
  assert.ok(result.width >= 0.9 * 408, `not shrunk more than needed (got ${result.width} px wide)`);
});
