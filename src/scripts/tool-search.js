// Homepage tool search.
// A query matches a tool when every meaningful word in the query appears in the
// tool's name, description, format label or search keywords, in any order.
// This lets "jpg to pdf", "pdf jpg" or "reduce pdf size" find the right tool.

const STOP_WORDS = new Set(["a", "an", "and", "the", "to", "into", "in", "of", "for", "my", "file", "files", "online", "free", "tool", "tools", "convert", "converter", "conversion", "how"]);
const SYNONYMS = new Map([
  ["jpeg", "jpg"],
  ["photo", "image"],
  ["photos", "image"],
  ["picture", "image"],
  ["pictures", "image"],
  ["img", "image"],
  ["shrink", "compress"],
  ["smaller", "compress"],
  ["combine", "merge"],
  ["join", "merge"]
]);

function normalizeWord(word) {
  return SYNONYMS.get(word) ?? word;
}

/** Lower-cases text and maps synonyms so "JPEG" and "jpg" compare equal. */
export function normalizeSearchText(text) {
  return String(text ?? "")
    .toLocaleLowerCase()
    .replace(/(\p{N})(\p{L})/gu, "$1 $2") // "50kb" → "50 kb"
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map(normalizeWord)
    .join(" ");
}

/** Returns the meaningful query words, or an empty array for a blank query. */
export function tokenizeQuery(query) {
  const words = normalizeSearchText(query).split(" ").filter(Boolean);
  // Bare numbers ("compress image to 300 kb") describe a setting, not a tool, so they don't filter.
  const meaningful = words.filter((word) => !STOP_WORDS.has(word) && !/^\p{N}+$/u.test(word));
  // A query made only of stop words ("to") still filters by those words.
  return meaningful.length ? meaningful : words;
}

/** True when every query word occurs in the normalized searchable text. */
export function matchesQuery(searchableText, query) {
  const tokens = tokenizeQuery(query);
  if (!tokens.length) return true;
  const haystack = ` ${normalizeSearchText(searchableText)}`;
  return tokens.every((token) => haystack.includes(` ${token}`));
}
