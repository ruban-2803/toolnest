import { getFailureCategory, getFileSizeRange, trackEvent } from "./analytics.js";

const converterDetails = {
  "png-to-jpg": { input: "image/png", extension: "jpg", mime: "image/jpeg", filePattern: /\.png$/iu },
  "jpg-to-png": { input: "image/jpeg", extension: "png", mime: "image/png", filePattern: /\.jpe?g$/iu },
  "png-to-webp": { input: "image/png", extension: "webp", mime: "image/webp", filePattern: /\.png$/iu },
  "jpg-to-webp": { input: "image/jpeg", extension: "webp", mime: "image/webp", filePattern: /\.jpe?g$/iu },
  "webp-to-jpg": { input: "image/webp", extension: "jpg", mime: "image/jpeg", filePattern: /\.webp$/iu }
};
const MAX_IMAGE_FILE_BYTES = 20 * 1024 * 1024;
const MAX_BATCH_FILES = 10;
const MAX_BATCH_INPUT_BYTES = 50 * 1024 * 1024;
const MAX_BATCH_OUTPUT_BYTES = 60 * 1024 * 1024;
const objectUrls = new Set();

function createObjectURL(blob) {
  const url = URL.createObjectURL(blob);
  objectUrls.add(url);
  return url;
}

function revokeObjectURL(url) {
  URL.revokeObjectURL(url);
  objectUrls.delete(url);
}

function revokeLinkURL(link) {
  const url = link.dataset.objectUrl;
  if (!url) return;
  revokeObjectURL(url);
  delete link.dataset.objectUrl;
  link.removeAttribute("href");
}

function parseCSV(source) {
  const text = source.replace(/^\uFEFF/u, "");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  let afterQuote = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (inQuotes) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
          afterQuote = true;
        }
      } else {
        field += character;
      }
      continue;
    }

    if (afterQuote && character !== "," && character !== "\r" && character !== "\n") {
      throw new Error("Unexpected character after a quoted CSV field.");
    }

    if (character === '"') {
      if (field.length !== 0 || afterQuote) {
        throw new Error("CSV contains a quote in an unquoted field.");
      }
      inQuotes = true;
    } else if (character === ",") {
      row.push(field);
      field = "";
      afterQuote = false;
    } else if (character === "\r" || character === "\n") {
      row.push(field);
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
      field = "";
      afterQuote = false;
      if (character === "\r" && text[index + 1] === "\n") index += 1;
    } else {
      field += character;
    }
  }

  if (inQuotes) throw new Error("CSV contains an unclosed quoted field.");
  row.push(field);
  if (row.some((value) => value !== "")) rows.push(row);
  return rows;
}

export function csvToJSON(source) {
  const rows = parseCSV(source);
  if (rows.length < 2) {
    throw new Error("CSV must include a header row and at least one data row.");
  }

  const headers = rows[0];
  if (headers.some((header) => header.trim() === "")) {
    throw new Error("Every CSV column must have a non-empty header.");
  }
  if (new Set(headers).size !== headers.length) {
    throw new Error("CSV column headers must be unique.");
  }

  return rows.slice(1).map((values, index) => {
    if (values.length !== headers.length) {
      throw new Error(`Row ${index + 2} has ${values.length} fields; expected ${headers.length}.`);
    }
    return Object.fromEntries(headers.map((header, column) => [header, values[column]]));
  });
}

function escapeCSV(value) {
  const text = value == null
    ? ""
    : typeof value === "object"
      ? JSON.stringify(value)
      : String(value);
  return /[",\r\n]/u.test(text) ? `"${text.replace(/"/gu, '""')}"` : text;
}

export function jsonToCSV(source) {
  let records;
  try {
    records = JSON.parse(source);
  } catch (error) {
    throw new Error(`Invalid JSON: ${error.message}`);
  }
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error("JSON must be a non-empty array of objects.");
  }
  if (records.some((record) => record === null || typeof record !== "object" || Array.isArray(record))) {
    throw new Error("Every item in the JSON array must be an object.");
  }

  const headers = [...new Set(records.flatMap((record) => Object.keys(record)))];
  if (headers.length === 0) {
    throw new Error("JSON objects must contain at least one field.");
  }
  return [
    headers.map(escapeCSV).join(","),
    ...records.map((record) => headers.map((header) => escapeCSV(record[header])).join(","))
  ].join("\r\n");
}

function setStatus(status, message, state = "") {
  status.textContent = message;
  status.className = `converter-status${state ? ` ${state}` : ""}`;
}

function downloadResult(blob, filename, downloadLink) {
  revokeLinkURL(downloadLink);
  const url = createObjectURL(blob);
  downloadLink.dataset.objectUrl = url;
  downloadLink.href = url;
  downloadLink.download = filename;
  downloadLink.hidden = false;
}

function imageInputFormat(details) {
  return details.input === "image/jpeg" ? "jpg" : details.input.replace("image/", "");
}

async function convertImage(file, details) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    if (bitmap.width * bitmap.height > 24_000_000) {
      throw new Error("This image has too many pixels for safe browser conversion.");
    }
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser could not create an image canvas.");

    if (details.mime === "image/jpeg") {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.drawImage(bitmap, 0, 0);

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((result) => {
        if (result) resolve(result);
        else reject(new Error("Your browser could not encode this image format."));
      }, details.mime, 0.92);
    });
    if (blob.type !== details.mime) {
      throw new Error(`Your browser does not support ${details.extension.toUpperCase()} image output.`);
    }
    return { blob, width: bitmap.width, height: bitmap.height };
  } finally {
    bitmap?.close();
  }
}

function safeOutputName(file, extension) {
  const base = (file.name.replace(/\\/gu, "/").split("/").pop() ?? "")
    .replace(/\.[^.]+$/u, "")
    .replace(/[<>:"|?*\u0000-\u001f]/gu, "_")
    .replace(/^\.+/u, "")
    .trim() || "converted-image";
  return `${base}.${extension}`;
}

function uniqueOutputName(file, extension, usedNames) {
  const initial = safeOutputName(file, extension);
  if (!usedNames.has(initial)) {
    usedNames.add(initial);
    return initial;
  }
  const base = initial.replace(/\.[^.]+$/u, "");
  let suffix = 2;
  while (usedNames.has(`${base}-${suffix}.${extension}`)) suffix += 1;
  const unique = `${base}-${suffix}.${extension}`;
  usedNames.add(unique);
  return unique;
}

function appendBatchResult(resultsElement, filename, message, blob) {
  const row = document.createElement("div");
  row.className = "batch-result";
  row.setAttribute("role", "listitem");
  const detail = document.createElement("span");
  detail.textContent = message;
  const name = document.createElement("strong");
  name.textContent = filename;
  row.append(name, detail);
  if (blob) {
    const link = document.createElement("a");
    const url = createObjectURL(blob);
    link.href = url;
    link.dataset.objectUrl = url;
    link.download = filename;
    link.textContent = "Download";
    row.append(link);
  }
  resultsElement.append(row);
}

async function convertImageBatch(files, details, resultsElement, batchPrepare, batchDownload, status) {
  const converted = [];
  let outputBytes = 0;
  let failures = 0;
  const usedNames = new Set();
  resultsElement.replaceChildren();
  resultsElement.hidden = false;

  trackEvent("batch_conversion_started", {
    toolId: document.body.dataset.toolId,
    inputFormat: imageInputFormat(details),
    outputFormat: details.extension,
    fileCount: files.length
  });

  for (const [index, file] of files.entries()) {
    setStatus(status, `Converting image ${index + 1} of ${files.length} locally…`);
    const fileStartedAt = performance.now();
    try {
      if (file.size === 0) throw new Error("The selected file is empty.");
      if (file.size > MAX_IMAGE_FILE_BYTES) throw new Error("Each image must be 20 MB or smaller.");
      const validType = file.type === details.input || (file.type === "" && details.filePattern.test(file.name));
      if (!validType) throw new Error(`Choose a ${imageInputFormat(details).toUpperCase()} file for this converter.`);
      trackEvent("conversion_started", {
        toolId: document.body.dataset.toolId,
        inputFormat: imageInputFormat(details),
        outputFormat: details.extension,
        fileSizeRange: getFileSizeRange(file.size),
        fileCount: 1
      });
      const result = await convertImage(file, details);
      if (outputBytes + result.blob.size > MAX_BATCH_OUTPUT_BYTES) {
        throw new Error("Converted files exceed the 60 MB batch output limit.");
      }
      outputBytes += result.blob.size;
      const filename = uniqueOutputName(file, details.extension, usedNames);
      converted.push({ filename, blob: result.blob });
      appendBatchResult(resultsElement, filename, `${result.width} × ${result.height} · Converted`, result.blob);
      trackEvent("conversion_success", {
        toolId: document.body.dataset.toolId,
        inputFormat: imageInputFormat(details),
        outputFormat: details.extension,
        fileSizeRange: getFileSizeRange(file.size),
        fileCount: 1,
        durationMs: performance.now() - fileStartedAt
      });
    } catch (error) {
      failures += 1;
      const message = error instanceof Error ? error.message : "Conversion failed.";
      appendBatchResult(resultsElement, file.name, message);
      trackEvent("conversion_failed", {
        toolId: document.body.dataset.toolId,
        inputFormat: imageInputFormat(details),
        outputFormat: details.extension,
        fileSizeRange: getFileSizeRange(file.size),
        failureCategory: getFailureCategory(error),
        fileCount: 1,
        durationMs: performance.now() - fileStartedAt
      });
    }
  }

  batchPrepare.hidden = converted.length === 0;
  batchDownload.hidden = true;
  trackEvent("batch_conversion_completed", {
    toolId: document.body.dataset.toolId,
    inputFormat: imageInputFormat(details),
    outputFormat: details.extension,
    fileCount: files.length,
    successCount: converted.length,
    failureCount: failures
  });
  const summary = `${converted.length} of ${files.length} images converted${failures ? `; ${failures} failed` : ""}.`;
  setStatus(status, `${summary} Files were not uploaded.`, failures ? "error" : "success");
  return converted;
}

async function convertDataFile(file, format, downloadLink) {
  const source = await file.text();
  if (!source.trim()) throw new Error("The selected file is empty.");
  const result = format === "csv-to-json" ? csvToJSON(source) : jsonToCSV(source);
  const isJSON = format === "csv-to-json";
  const content = isJSON ? JSON.stringify(result, null, 2) : result;
  const extension = isJSON ? "json" : "csv";
  const mime = isJSON ? "application/json" : "text/csv";
  const name = file.name.replace(/\.[^.]+$/u, "") || "converted-file";
  downloadResult(new Blob([content], { type: `${mime};charset=utf-8` }), `${name}.${extension}`, downloadLink);
  return isJSON
    ? `${result.length} row${result.length === 1 ? "" : "s"} converted.`
    : "CSV file created.";
}

if (typeof document !== "undefined") {
  document.querySelectorAll("[data-converter]").forEach((converter) => {
    const format = converter.dataset.converter;
    const input = converter.querySelector('input[type="file"]');
    const button = converter.querySelector("[data-convert]");
    const resetButton = converter.querySelector("[data-reset]");
    const status = converter.querySelector(".converter-status");
    const selectedFile = converter.querySelector(".selected-file");
    const downloadLink = converter.querySelector(".download-result");
    const batchPrepare = converter.querySelector("[data-batch-prepare]");
    const batchDownload = converter.querySelector("[data-batch-download]");
    const batchResults = converter.querySelector("[data-batch-results]");
    const imageDetails = converterDetails[format];
    if (!input || !button || !resetButton || !status || !selectedFile || !downloadLink) return;
    let convertedBatch = [];
    let outputVersion = 0;

    function clearOutputs() {
      outputVersion += 1;
      if (batchPrepare) batchPrepare.disabled = false;
      revokeLinkURL(downloadLink);
      downloadLink.hidden = true;
      if (batchPrepare) batchPrepare.hidden = true;
      if (batchDownload) {
        revokeLinkURL(batchDownload);
        batchDownload.hidden = true;
        batchDownload.textContent = "Download ZIP";
      }
      if (batchResults) {
        for (const link of batchResults.querySelectorAll("a[data-object-url]")) revokeLinkURL(link);
        batchResults.replaceChildren();
        batchResults.hidden = true;
      }
      convertedBatch = [];
    }

    input.addEventListener("change", () => {
      const files = [...(input.files ?? [])];
      clearOutputs();
      const totalBytes = files.reduce((total, file) => total + file.size, 0);
      selectedFile.textContent = files.length > 1
        ? `${files.length} files · ${(totalBytes / 1024).toFixed(1)} KB total`
        : files[0] ? `${files[0].name} · ${(files[0].size / 1024).toFixed(1)} KB` : "No file selected";
      resetButton.hidden = files.length === 0;
      button.textContent = imageDetails && files.length > 1 ? `Convert ${files.length} images` : "Convert file";
      trackEvent("file_selected", {
        toolId: document.body.dataset.toolId,
        inputFormat: imageDetails ? imageInputFormat(imageDetails) : format === "csv-to-json" ? "csv" : "json",
        outputFormat: imageDetails ? imageDetails.extension : format === "csv-to-json" ? "json" : "csv",
        fileSizeRange: files.length ? getFileSizeRange(totalBytes) : undefined,
        fileCount: files.length
      });
      setStatus(status, files.length ? "Ready to convert." : "Choose a file to get started.");
    });

    batchPrepare?.addEventListener("click", async () => {
      if (!convertedBatch.length) return;
      const version = outputVersion;
      const batchToZip = [...convertedBatch];
      batchPrepare.disabled = true;
      setStatus(status, "Preparing your ZIP file…");
      try {
        const { zip } = await import("fflate");
        const entries = {};
        for (const item of batchToZip) {
          entries[item.filename] = new Uint8Array(await item.blob.arrayBuffer());
        }
        const archive = await new Promise((resolve, reject) => {
          zip(entries, { level: 0 }, (error, data) => error ? reject(error) : resolve(data));
        });
        const archiveUrl = createObjectURL(new Blob([archive], { type: "application/zip" }));
        if (version !== outputVersion) {
          revokeObjectURL(archiveUrl);
          return;
        }
        batchDownload.href = archiveUrl;
        batchDownload.dataset.objectUrl = archiveUrl;
        batchDownload.download = "converted-images.zip";
        batchDownload.hidden = false;
        batchPrepare.hidden = true;
        setStatus(status, "ZIP is ready. Select Download ZIP to save it.", "success");
      } catch (error) {
        setStatus(status, error instanceof Error ? `Could not prepare ZIP: ${error.message}` : "Could not prepare the ZIP file.", "error");
        trackEvent("conversion_failed", {
          toolId: document.body.dataset.toolId,
          outputFormat: "zip",
          failureCategory: getFailureCategory(error)
        });
      } finally {
        batchPrepare.disabled = false;
      }
    });

    resetButton.addEventListener("click", () => {
      input.value = "";
      input.dispatchEvent(new Event("change", { bubbles: true }));
      button.focus();
    });

    button.addEventListener("click", async () => {
      const files = [...(input.files ?? [])];
      if (files.length === 0) {
        setStatus(status, "Choose a file before converting.", "error");
        input.focus();
        return;
      }
      if (imageDetails && (files.length > MAX_BATCH_FILES ||
        files.reduce((total, file) => total + file.size, 0) > MAX_BATCH_INPUT_BYTES)) {
        const error = new Error(files.length > MAX_BATCH_FILES
          ? `Choose no more than ${MAX_BATCH_FILES} images at a time.`
          : "The total selected image size must be 50 MB or less.");
        setStatus(status, error.message, "error");
        trackEvent("conversion_failed", {
          toolId: document.body.dataset.toolId,
          inputFormat: imageInputFormat(imageDetails),
          outputFormat: imageDetails.extension,
          failureCategory: "size_limit",
          fileCount: files.length
        });
        return;
      }

      button.disabled = true;
      resetButton.disabled = true;
      input.disabled = true;
      clearOutputs();
      setStatus(status, "Reading file and converting in your browser…");
      try {
        if (imageDetails && files.length > 1) {
          convertedBatch = await convertImageBatch(files, imageDetails, batchResults, batchPrepare, batchDownload, status);
        } else {
          const file = files[0];
          const inputFormat = imageDetails ? imageInputFormat(imageDetails) : format === "csv-to-json" ? "csv" : "json";
          const outputFormat = imageDetails ? imageDetails.extension : format === "csv-to-json" ? "json" : "csv";
          const startedAt = performance.now();
          try {
            if (file.size === 0) throw new Error("The selected file is empty.");
            if (imageDetails && file.size > MAX_IMAGE_FILE_BYTES) throw new Error("The selected file must be 20 MB or smaller.");
            trackEvent("conversion_started", {
              toolId: document.body.dataset.toolId,
              inputFormat,
              outputFormat,
              fileSizeRange: getFileSizeRange(file.size),
              fileCount: 1
            });
            let message;
            if (imageDetails) {
              const validType = file.type === imageDetails.input || (file.type === "" && imageDetails.filePattern.test(file.name));
              if (!validType) throw new Error(`Choose a ${inputFormat.toUpperCase()} file for this converter.`);
              const result = await convertImage(file, imageDetails);
              downloadResult(result.blob, safeOutputName(file, imageDetails.extension), downloadLink);
              message = `${result.width} × ${result.height} image converted.`;
            } else {
              message = await convertDataFile(file, format, downloadLink);
            }
            setStatus(status, `Done — ${message} Your file was not uploaded.`, "success");
            trackEvent("conversion_success", {
              toolId: document.body.dataset.toolId,
              inputFormat,
              outputFormat,
              fileSizeRange: getFileSizeRange(file.size),
              fileCount: 1,
              durationMs: performance.now() - startedAt
            });
          } catch (error) {
            setStatus(status, error instanceof Error ? error.message : "Conversion failed. Please try another file.", "error");
            trackEvent("conversion_failed", {
              toolId: document.body.dataset.toolId,
              inputFormat,
              outputFormat,
              fileSizeRange: getFileSizeRange(file.size),
              failureCategory: getFailureCategory(error),
              fileCount: 1,
              durationMs: performance.now() - startedAt
            });
          }
        }
      } finally {
        button.disabled = false;
        resetButton.disabled = false;
        input.disabled = false;
      }
    });
  });

  window.addEventListener("pagehide", () => {
    for (const url of objectUrls) revokeObjectURL(url);
  }, { once: true });
}
