import { getFailureCategory, trackEvent } from "./analytics.js";
import { countText, formatReadingTime } from "./text-stats.js";

const counterInput = document.querySelector("#counter-input");
if (counterInput) {
  const wordCount = document.querySelector("#word-count");
  const charCount = document.querySelector("#char-count");
  const noSpaceCount = document.querySelector("#no-space-count");
  const sentenceCount = document.querySelector("#sentence-count");
  const counterStatus = document.querySelector("#counter-status");

  const paragraphCount = document.querySelector("#paragraph-count");
  const readingTime = document.querySelector("#reading-time");

  function updateCounter() {
    const text = counterInput.value;
    const stats = countText(text);
    wordCount.textContent = stats.words.toLocaleString();
    charCount.textContent = stats.characters.toLocaleString();
    noSpaceCount.textContent = stats.charactersNoSpaces.toLocaleString();
    sentenceCount.textContent = stats.sentences.toLocaleString();
    if (paragraphCount) paragraphCount.textContent = stats.paragraphs.toLocaleString();
    if (readingTime) readingTime.textContent = formatReadingTime(stats.readingMinutes);
    counterStatus.textContent = text.length ? `${text.length.toLocaleString()} characters analysed` : "Your text stays in this browser.";
  }

  counterInput.addEventListener("input", updateCounter);
  document.querySelector("#counter-clear").addEventListener("click", () => {
    counterInput.value = "";
    updateCounter();
    counterInput.focus();
  });
}

const formatterInput = document.querySelector("#formatter-input");
if (formatterInput) {
  const formatterStatus = document.querySelector("#formatter-status");
  const transforms = {
    upper: (value) => value.toUpperCase(),
    lower: (value) => value.toLowerCase(),
    title: (value) => value.toLowerCase().replace(/\b[\p{L}\p{N}]/gu, (character) => character.toUpperCase()),
    sentence: (value) => value.toLowerCase().replace(/(^\s*|[.!?]\s+)([\p{L}])/gu, (match, prefix, letter) => prefix + letter.toUpperCase()),
    trim: (value) => value.split("\n").map((line) => line.replace(/\s+/gu, " ").trim()).join("\n").trim(),
    lines: (value) => value.split("\n").filter((line) => line.trim()).join("\n")
  };

  document.querySelectorAll("[data-format]").forEach((button) => {
    button.addEventListener("click", () => {
      const startedAt = performance.now();
      trackEvent("conversion_started", { toolId: document.body.dataset.toolId, inputFormat: "text", outputFormat: "text", fileCount: 1 });
      if (!formatterInput.value) {
        formatterStatus.textContent = "Add some text first.";
        formatterInput.focus();
        trackEvent("conversion_failed", {
          toolId: document.body.dataset.toolId,
          inputFormat: "text",
          outputFormat: "text",
          failureCategory: "invalid_file",
          fileCount: 1
        });
        return;
      }
      try {
        formatterInput.value = transforms[button.dataset.format](formatterInput.value);
        formatterStatus.textContent = "Text updated. Your original text was replaced.";
        trackEvent("conversion_success", {
          toolId: document.body.dataset.toolId,
          inputFormat: "text",
          outputFormat: "text",
          fileCount: 1,
          durationMs: performance.now() - startedAt
        });
      } catch (error) {
        formatterStatus.textContent = error instanceof Error ? error.message : "Text could not be formatted.";
        trackEvent("conversion_failed", {
          toolId: document.body.dataset.toolId,
          inputFormat: "text",
          outputFormat: "text",
          failureCategory: getFailureCategory(error),
          fileCount: 1,
          durationMs: performance.now() - startedAt
        });
      }
    });
  });
  document.querySelector("#formatter-clear").addEventListener("click", () => {
    formatterInput.value = "";
    formatterStatus.textContent = "Text cleared.";
  });
  document.querySelector("#formatter-copy").addEventListener("click", async () => {
    if (!formatterInput.value) {
      formatterStatus.textContent = "There is no text to copy.";
      return;
    }
    try {
      await navigator.clipboard.writeText(formatterInput.value);
      formatterStatus.textContent = "Copied to clipboard.";
    } catch {
      formatterStatus.textContent = "Clipboard access unavailable. Select and copy the text manually.";
    }
  });
}

const jsonInput = document.querySelector("#json-input");
if (jsonInput) {
  const jsonStatus = document.querySelector("#json-status");

  function processJSON(mode) {
    const source = jsonInput.value.trim();
    const startedAt = performance.now();
    trackEvent("conversion_started", { toolId: document.body.dataset.toolId, inputFormat: "json", outputFormat: "json", fileCount: 1 });
    if (!source) {
      jsonStatus.textContent = "Paste JSON above to get started.";
      jsonStatus.className = "json-status";
      trackEvent("conversion_failed", {
        toolId: document.body.dataset.toolId,
        inputFormat: "json",
        outputFormat: "json",
        failureCategory: "invalid_file",
        fileCount: 1
      });
      return;
    }
    try {
      const parsed = JSON.parse(source);
      if (mode === "format") jsonInput.value = JSON.stringify(parsed, null, 2);
      if (mode === "minify") jsonInput.value = JSON.stringify(parsed);
      jsonStatus.textContent = mode === "validate" ? "Valid JSON — no syntax errors found." : `Success — JSON ${mode === "format" ? "formatted." : "minified."}`;
      jsonStatus.className = "json-status success";
      trackEvent("conversion_success", {
        toolId: document.body.dataset.toolId,
        inputFormat: "json",
        outputFormat: "json",
        fileCount: 1,
        durationMs: performance.now() - startedAt
      });
    } catch (error) {
      jsonStatus.textContent = `Invalid JSON: ${error.message}`;
      jsonStatus.className = "json-status error";
      trackEvent("conversion_failed", {
        toolId: document.body.dataset.toolId,
        inputFormat: "json",
        outputFormat: "json",
        failureCategory: getFailureCategory(error),
        fileCount: 1,
        durationMs: performance.now() - startedAt
      });
    }
  }

  document.querySelector("#json-format").addEventListener("click", () => processJSON("format"));
  document.querySelector("#json-minify").addEventListener("click", () => processJSON("minify"));
  document.querySelector("#json-validate").addEventListener("click", () => processJSON("validate"));
  document.querySelector("#json-clear").addEventListener("click", () => {
    jsonInput.value = "";
    jsonStatus.textContent = "JSON cleared.";
    jsonStatus.className = "json-status";
  });
  document.querySelector("#json-copy").addEventListener("click", async () => {
    if (!jsonInput.value) {
      jsonStatus.textContent = "There is no JSON to copy.";
      return;
    }
    try {
      await navigator.clipboard.writeText(jsonInput.value);
      jsonStatus.textContent = "Copied to clipboard.";
      jsonStatus.className = "json-status success";
    } catch {
      jsonStatus.textContent = "Clipboard access unavailable. Select and copy manually.";
      jsonStatus.className = "json-status error";
    }
  });
}

document.querySelectorAll("[data-tool-select]").forEach((button) => {
  button.addEventListener("click", () => {
    const selectedTool = button.dataset.toolSelect;
    document.querySelectorAll("[data-tool-select]").forEach((item) => item.classList.toggle("active", item === button));
    document.querySelectorAll("[data-tool-panel]").forEach((panel) => {
      const active = panel.dataset.toolPanel === selectedTool;
      panel.hidden = !active;
      panel.classList.toggle("active", active);
    });
  });
});
