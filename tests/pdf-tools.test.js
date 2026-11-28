import assert from "node:assert/strict";
import test from "node:test";
import { parsePageRanges } from "../src/scripts/pdf-tools.js";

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
