// Pure text statistics used by the Word Counter (also covered by unit tests).

/** Average adult silent-reading speed, in words per minute. */
export const READING_WORDS_PER_MINUTE = 238;

export function countText(text) {
  const value = String(text ?? "");
  const trimmed = value.trim();
  const words = trimmed ? trimmed.split(/\s+/u).length : 0;
  const sentences = trimmed
    ? (trimmed.match(/[^.!?]+[.!?]+|[^.!?]+$/gu) || []).filter((sentence) => /[\p{L}\p{N}]/u.test(sentence)).length
    : 0;
  const paragraphs = trimmed ? trimmed.split(/\n\s*\n/u).filter((block) => block.trim()).length : 0;
  return {
    words,
    characters: value.length,
    charactersNoSpaces: value.replace(/\s/gu, "").length,
    sentences,
    paragraphs,
    readingMinutes: words / READING_WORDS_PER_MINUTE
  };
}

export function formatReadingTime(minutes) {
  if (minutes <= 0) return "0 min";
  if (minutes < 1) return "< 1 min";
  return `${Math.round(minutes)} min`;
}
