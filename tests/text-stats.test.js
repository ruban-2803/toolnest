import assert from "node:assert/strict";
import test from "node:test";
import { countText, formatReadingTime } from "../src/scripts/text-stats.js";

test("word counter counts words, sentences, paragraphs and characters", () => {
  const stats = countText("Hello world. This is a test!\n\nSecond paragraph here?");
  assert.equal(stats.words, 9);
  assert.equal(stats.sentences, 3);
  assert.equal(stats.paragraphs, 2);
  assert.equal(stats.characters, 52);
  assert.equal(stats.charactersNoSpaces, 43);
});

test("empty and whitespace-only text count as zero", () => {
  assert.deepEqual(countText("   \n "), { words: 0, characters: 5, charactersNoSpaces: 0, sentences: 0, paragraphs: 0, readingMinutes: 0 });
  assert.equal(countText("...").sentences, 0, "punctuation alone is not a sentence");
});

test("reading time is rounded to whole minutes", () => {
  assert.equal(formatReadingTime(0), "0 min");
  assert.equal(formatReadingTime(0.4), "< 1 min");
  assert.equal(formatReadingTime(2.6), "3 min");
});
