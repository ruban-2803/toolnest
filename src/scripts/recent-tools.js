export const RECENT_TOOLS_KEY = "zeftora-recent-tools";
export const MAX_RECENT_TOOLS = 8;

const TOOL_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

export function normalizeRecentTools(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  return value
    .filter((entry) => entry && typeof entry === "object"
      && typeof entry.id === "string"
      && TOOL_ID_PATTERN.test(entry.id)
      && Number.isSafeInteger(entry.timestamp)
      && entry.timestamp > 0)
    .sort((left, right) => right.timestamp - left.timestamp)
    .filter((entry) => {
      if (seen.has(entry.id)) return false;
      seen.add(entry.id);
      return true;
    })
    .slice(0, MAX_RECENT_TOOLS)
    .map(({ id, timestamp }) => ({ id, timestamp }));
}

export function addRecentTool(entries, id, timestamp = Date.now()) {
  if (typeof id !== "string" || !TOOL_ID_PATTERN.test(id) ||
      !Number.isSafeInteger(timestamp) || timestamp <= 0) return normalizeRecentTools(entries);
  return normalizeRecentTools([{ id, timestamp }, ...normalizeRecentTools(entries)]);
}

export function readRecentTools() {
  try {
    return normalizeRecentTools(JSON.parse(localStorage.getItem(RECENT_TOOLS_KEY) ?? "[]"));
  } catch (error) {
    console.warn("Unable to read recent tool history.", error);
    return [];
  }
}

export function recordRecentTool(id, timestamp = Date.now()) {
  try {
    const recent = addRecentTool(readRecentTools(), id, timestamp);
    localStorage.setItem(RECENT_TOOLS_KEY, JSON.stringify(recent));
    return recent;
  } catch (error) {
    console.warn("Unable to save recent tool history.", error);
    return [];
  }
}

export function clearRecentTools() {
  try {
    localStorage.removeItem(RECENT_TOOLS_KEY);
  } catch (error) {
    console.warn("Unable to clear recent tool history.", error);
  }
}
