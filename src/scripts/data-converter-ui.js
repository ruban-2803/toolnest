import { getFailureCategory, trackEvent } from "./analytics.js";

function setStatus(status, message, state = "") {
  status.textContent = message;
  status.className = `converter-status${state ? ` ${state}` : ""}`;
}

function revokeDownload(link) {
  if (link.dataset.objectUrl) {
    URL.revokeObjectURL(link.dataset.objectUrl);
    delete link.dataset.objectUrl;
  }
  link.removeAttribute("href");
  link.hidden = true;
}

if (typeof document !== "undefined") {
  document.querySelectorAll("[data-data-converter]").forEach((converter) => {
    const format = converter.dataset.dataConverter;
    if (!["json-to-yaml", "yaml-to-json", "json-to-xml", "xml-to-json"].includes(format)) return;

    const input = converter.querySelector("[data-input]");
    const output = converter.querySelector("[data-output]");
    const rootInput = converter.querySelector("[data-root]");
    const status = converter.querySelector("[data-status]");
    const download = converter.querySelector("[data-download]");
    const convertButton = converter.querySelector("[data-convert]");
    const sampleButton = converter.querySelector("[data-sample]");
    const resetButton = converter.querySelector("[data-reset]");

    function clearOutput(message = "Input changed. Convert again to update the result.") {
      output.value = "";
      revokeDownload(download);
      setStatus(status, message);
    }

    input.addEventListener("input", () => clearOutput());
    rootInput?.addEventListener("input", () => clearOutput("Root element changed. Convert again to update the result."));

    convertButton.addEventListener("click", async () => {
      revokeDownload(download);
      output.value = "";
      convertButton.disabled = true;
      setStatus(status, "Loading converter and processing locally in your browser…");
      const startedAt = performance.now();
      const [inputFormat, outputFormat] = format.split("-to-");
      trackEvent("conversion_started", {
        toolId: document.body.dataset.toolId,
        inputFormat,
        outputFormat,
        fileCount: 1
      });
      try {
        const converterModule = await import("./data-converters.js");
        const convert = {
          "json-to-yaml": converterModule.jsonToYAML,
          "yaml-to-json": converterModule.yamlToJSON,
          "json-to-xml": converterModule.jsonToXML,
          "xml-to-json": converterModule.xmlToJSON
        }[format];
        if (!convert) throw new Error("Unsupported data conversion.");
        const result = format === "json-to-xml"
          ? convert(input.value, rootInput.value.trim() || converter.dataset.rootName)
          : convert(input.value);
        output.value = result;
        const blob = new Blob([result], {
          type: format.endsWith("yaml") ? "text/yaml;charset=utf-8"
            : format.endsWith("xml") ? "application/xml;charset=utf-8"
              : "application/json;charset=utf-8"
        });
        download.href = URL.createObjectURL(blob);
        download.dataset.objectUrl = download.href;
        download.download = `${format}.${converter.dataset.extension}`;
        download.hidden = false;
        setStatus(status, "Conversion complete. Your data was not uploaded.", "success");
        trackEvent("conversion_success", {
          toolId: document.body.dataset.toolId,
          inputFormat,
          outputFormat,
          fileCount: 1,
          durationMs: performance.now() - startedAt
        });
      } catch (error) {
        setStatus(status, error instanceof Error ? error.message : "Conversion failed. Check your input and try again.", "error");
        trackEvent("conversion_failed", {
          toolId: document.body.dataset.toolId,
          inputFormat,
          outputFormat,
          failureCategory: getFailureCategory(error),
          fileCount: 1,
          durationMs: performance.now() - startedAt
        });
      } finally {
        convertButton.disabled = false;
      }
    });

    converter.querySelector("[data-copy]").addEventListener("click", async () => {
      if (!output.value) {
        setStatus(status, "There is no converted output to copy.", "error");
        return;
      }
      try {
        await navigator.clipboard.writeText(output.value);
        setStatus(status, "Output copied to clipboard.", "success");
      } catch {
        setStatus(status, "Clipboard access is unavailable. Select the output and copy it manually.", "error");
      }
    });

    sampleButton.addEventListener("click", () => {
      input.value = converter.dataset.sampleInput ?? "";
      clearOutput("Sample input loaded. Select Convert when you are ready.");
      input.focus();
    });

    resetButton.addEventListener("click", () => {
      input.value = "";
      output.value = "";
      if (rootInput) rootInput.value = converter.dataset.rootName;
      revokeDownload(download);
      setStatus(status, "Input and output cleared. Your data stays in this browser.");
      input.focus();
    });
  });
}
