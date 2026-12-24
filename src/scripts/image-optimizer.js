// Resize Image, Compress Image and Compress Image to KB. One image or a batch of
// up to 10; every image is decoded and re-encoded locally with the browser's canvas.
import { getFailureCategory, getFileSizeRange, trackEvent } from "./analytics.js";
import { computeResizeDimensions, IMAGE_LIMITS } from "./image-sizing.js";
import { createZip, uniqueFilename } from "./zip-download.js";
import { compressToTarget, parseTargetKB, TARGET_SIZE_LIMITS } from "./target-size.js";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function imageFormat(type) {
  if (type === "image/jpeg") return "jpg";
  return type?.startsWith("image/") ? type.slice("image/".length) : undefined;
}

function fileType(file) {
  if (file.type) return file.type;
  if (/\.jpe?g$/iu.test(file.name)) return "image/jpeg";
  if (/\.png$/iu.test(file.name)) return "image/png";
  if (/\.webp$/iu.test(file.name)) return "image/webp";
  return "";
}

function formatKB(bytes) {
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function setStatus(status, message, state = "") {
  status.textContent = message;
  status.className = `converter-status${state ? ` ${state}` : ""}`;
}

function setDownload(link, blob, filename) {
  revokeDownload(link);
  const url = URL.createObjectURL(blob);
  link.dataset.objectUrl = url;
  link.href = url;
  link.download = filename;
  link.hidden = false;
}

function revokeDownload(link) {
  if (!link) return;
  if (link.dataset.objectUrl) URL.revokeObjectURL(link.dataset.objectUrl);
  delete link.dataset.objectUrl;
  link.removeAttribute("href");
  link.hidden = true;
}

function validateFile(file) {
  if (!ALLOWED_TYPES.has(fileType(file))) return "Choose a JPG, PNG or WEBP image.";
  if (file.size === 0) return "The selected file is empty.";
  if (file.size > IMAGE_LIMITS.maxFileBytes) return "This image is larger than the 20 MB limit.";
  return null;
}

function validateSelection(files) {
  if (files.length > IMAGE_LIMITS.maxBatchFiles) return `Choose no more than ${IMAGE_LIMITS.maxBatchFiles} images at a time.`;
  const total = files.reduce((sum, file) => sum + file.size, 0);
  if (files.length > 1 && total > IMAGE_LIMITS.maxBatchBytes) return "The selected images add up to more than 50 MB. Process them in smaller batches.";
  return null;
}

function encodeCanvas(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Your browser could not encode this image.")), type, quality);
  });
}

/** Resizes or re-encodes one image according to the current settings. */
async function processImage(file, settings) {
  const problem = validateFile(file);
  if (problem) throw new Error(problem);
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    if (bitmap.width * bitmap.height > IMAGE_LIMITS.maxPixels) {
      throw new Error("This image exceeds the 24-megapixel processing limit.");
    }
    const type = settings.mode === "resize-image" ? fileType(file) : settings.outputType;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser could not create an image canvas.");
    let drawnSize = "";
    const encode = async (width, height, quality) => {
      // Redraw only when the size changes; quality-only retries reuse the drawn canvas.
      if (drawnSize !== `${width}x${height}`) {
        drawnSize = `${width}x${height}`;
        canvas.width = width;
        canvas.height = height;
        if (type === "image/jpeg") {
          context.fillStyle = "#fff";
          context.fillRect(0, 0, width, height);
        }
        context.imageSmoothingQuality = "high";
        context.drawImage(bitmap, 0, 0, width, height);
      }
      const blob = await encodeCanvas(canvas, type, quality);
      if (blob.type !== type) throw new Error(`Your browser does not support ${imageFormat(type).toUpperCase()} output.`);
      return blob;
    };
    let result;
    try {
      if (settings.mode === "compress-to-size") {
        const found = await compressToTarget(encode, { width: bitmap.width, height: bitmap.height, targetBytes: settings.targetKB * 1000 });
        result = { blob: found.output, width: found.width, height: found.height, resized: found.resized };
      } else {
        const { width, height } = settings.mode === "resize-image"
          ? computeResizeDimensions(bitmap.width, bitmap.height, settings.width, settings.height, settings.keepRatio)
          : { width: bitmap.width, height: bitmap.height };
        result = { blob: await encode(width, height, settings.quality), width, height, resized: false };
      }
    } finally {
      canvas.width = 1;
      canvas.height = 1;
    }
    const extension = imageFormat(type);
    const base = file.name.replace(/\.[^.]+$/u, "").replace(/[<>:"/\\|?*\u0000-\u001f]/gu, "_").trim() || "image";
    const suffix = settings.mode === "resize-image" ? "resized" : settings.mode === "compress-to-size" ? `${settings.targetKB}kb` : "compressed";
    return {
      ...result,
      type,
      sourceWidth: bitmap.width,
      sourceHeight: bitmap.height,
      filename: `${base}-${suffix}.${extension}`
    };
  } finally {
    bitmap?.close();
  }
}

function describeResult(file, result, mode, targetKB) {
  if (mode === "compress-to-size") {
    const dimensions = result.resized
      ? `${result.width} × ${result.height} (reduced from ${result.sourceWidth} × ${result.sourceHeight} to fit)`
      : `${result.width} × ${result.height}`;
    return `${imageFormat(result.type).toUpperCase()} · ${dimensions} · ${formatKB(file.size)} → ${formatKB(result.blob.size)}, within ${targetKB} KB`;
  }
  const sizeNote = result.blob.size < file.size
    ? `${Math.round((1 - result.blob.size / file.size) * 100)}% smaller`
    : "not smaller than the original";
  const label = mode === "resize-image" ? `${result.width} × ${result.height}` : imageFormat(result.type).toUpperCase();
  return `${label} · ${formatKB(file.size)} → ${formatKB(result.blob.size)} (${sizeNote})`;
}

function installOptimizer(card) {
  const mode = card.dataset.imageOptimizer;
  const input = card.querySelector('input[type="file"]');
  const widthInput = card.querySelector("[data-width]");
  const heightInput = card.querySelector("[data-height]");
  const keepRatio = card.querySelector("[data-keep-ratio]");
  const batchNote = card.querySelector("[data-batch-note]");
  const outputFormat = card.querySelector("[data-output-format]");
  const quality = card.querySelector("[data-quality]");
  const qualityLabel = card.querySelector("[data-quality-label]");
  const selectedFile = card.querySelector("[data-selected-file]");
  const processButton = card.querySelector("[data-process]");
  const resetButton = card.querySelector("[data-reset]");
  const status = card.querySelector("[data-status]");
  const download = card.querySelector("[data-download]");
  const zipButton = card.querySelector("[data-zip-prepare]");
  const zipDownload = card.querySelector("[data-zip-download]");
  const results = card.querySelector("[data-batch-results]");
  const targetInput = card.querySelector("[data-target-kb]");
  const presetButtons = [...card.querySelectorAll("[data-target-preset]")];
  const defaultFormat = outputFormat?.value;
  const defaultTarget = targetInput?.value;
  const usesOutputFormat = mode === "compress-image" || mode === "compress-to-size";
  const processLabel = processButton.textContent;
  let originalRatio = 1;
  let busy = false;
  let outputs = [];
  let runId = 0;
  let lastTargetKB;

  const toolId = () => document.body.dataset.toolId;
  const outputFormatFor = (file) => usesOutputFormat ? imageFormat(outputFormat.value) : imageFormat(file ? fileType(file) : "");

  function clearOutputs() {
    runId += 1;
    revokeDownload(download);
    revokeDownload(zipDownload);
    if (zipButton) zipButton.hidden = true;
    for (const link of results.querySelectorAll("a[data-object-url]")) URL.revokeObjectURL(link.dataset.objectUrl);
    results.replaceChildren();
    results.hidden = true;
    outputs = [];
  }

  function files() {
    return [...(input.files ?? [])];
  }

  function updateBatchNote() {
    if (batchNote) batchNote.hidden = !(files().length > 1 && keepRatio?.checked);
  }

  input.addEventListener("change", () => {
    clearOutputs();
    const selected = files();
    const totalBytes = selected.reduce((sum, file) => sum + file.size, 0);
    trackEvent("file_selected", {
      toolId: toolId(),
      inputFormat: imageFormat(selected[0] ? fileType(selected[0]) : ""),
      outputFormat: outputFormatFor(selected[0]),
      fileSizeRange: selected.length ? getFileSizeRange(totalBytes) : undefined,
      fileCount: selected.length
    });
    processButton.textContent = selected.length > 1 ? `${processLabel} (${selected.length})` : processLabel;
    selectedFile.textContent = selected.length > 1
      ? `${selected.length} images · ${formatKB(totalBytes)} total`
      : selected[0] ? `${selected[0].name} · ${formatKB(selected[0].size)}` : "No image selected";
    updateBatchNote();
    if (!selected.length) {
      if (widthInput) widthInput.value = "";
      if (heightInput) heightInput.value = "";
      setStatus(status, "Choose an image to get started.");
      return;
    }
    const problem = validateSelection(selected) ?? (selected.length === 1 ? validateFile(selected[0]) : null);
    if (problem) {
      setStatus(status, problem, "error");
      return;
    }
    if (mode === "resize-image") {
      const preview = card.querySelector("[data-file-preview]");
      const first = selected[0];
      preview.addEventListener("load", () => {
        if (files()[0] !== first) return;
        originalRatio = preview.naturalWidth / preview.naturalHeight;
        widthInput.value = String(preview.naturalWidth);
        heightInput.value = String(preview.naturalHeight);
        setStatus(status, selected.length > 1
          ? "Images ready. Enter the maximum width and height for all images."
          : "Image ready. Enter the output dimensions.");
      }, { once: true });
    } else if (mode === "compress-to-size") {
      setStatus(status, selected.length > 1 ? `${selected.length} images ready. Choose the maximum file size.` : "Image ready. Choose the maximum file size.");
    } else {
      setStatus(status, selected.length > 1 ? `${selected.length} images ready. Choose an output format and quality.` : "Image ready. Choose an output format and quality.");
    }
  });

  if (mode === "resize-image") {
    // With "Keep aspect ratio", editing one dimension updates the other.
    widthInput.addEventListener("input", () => {
      if (keepRatio.checked && widthInput.value && originalRatio > 0) {
        heightInput.value = String(Math.max(1, Math.round(Number(widthInput.value) / originalRatio)));
      }
    });
    heightInput.addEventListener("input", () => {
      if (keepRatio.checked && heightInput.value && originalRatio > 0) {
        widthInput.value = String(Math.max(1, Math.round(Number(heightInput.value) * originalRatio)));
      }
    });
    keepRatio.addEventListener("change", updateBatchNote);
  } else if (mode === "compress-to-size") {
    const syncPresets = () => {
      for (const button of presetButtons) button.setAttribute("aria-pressed", String(button.dataset.targetPreset === targetInput.value));
    };
    for (const button of presetButtons) {
      button.addEventListener("click", () => { targetInput.value = button.dataset.targetPreset; syncPresets(); });
    }
    targetInput.addEventListener("input", syncPresets);
    // Links such as /tools/compress-image-to-kb/?kb=20 preselect a size.
    const requested = Number(new URLSearchParams(location.search).get("kb"));
    if (requested >= TARGET_SIZE_LIMITS.minKB && requested <= TARGET_SIZE_LIMITS.maxKB) targetInput.value = String(Math.round(requested));
    syncPresets();
  } else {
    quality.addEventListener("input", () => { qualityLabel.textContent = `${quality.value}%`; });
  }

  function addResultRow(name, message, output) {
    const row = document.createElement("div");
    row.className = "batch-result";
    row.setAttribute("role", "listitem");
    const title = document.createElement("strong");
    title.textContent = name;
    const detail = document.createElement("span");
    detail.textContent = message;
    row.append(title, detail);
    if (output) {
      const link = document.createElement("a");
      const url = URL.createObjectURL(output.blob);
      link.href = url;
      link.dataset.objectUrl = url;
      link.download = output.filename;
      link.textContent = "Download";
      row.append(link);
    }
    results.append(row);
  }

  processButton.addEventListener("click", async () => {
    const selected = files();
    if (!selected.length) {
      setStatus(status, "Choose an image before processing.", "error");
      trackEvent("conversion_failed", { toolId: toolId(), failureCategory: "invalid_file" });
      input.focus();
      return;
    }
    const selectionProblem = validateSelection(selected);
    if (selectionProblem) {
      setStatus(status, selectionProblem, "error");
      trackEvent("conversion_failed", { toolId: toolId(), failureCategory: "size_limit", fileCount: selected.length });
      return;
    }

    let targetKB;
    if (mode === "compress-to-size") {
      try {
        targetKB = parseTargetKB(targetInput.value);
      } catch (error) {
        setStatus(status, error.message, "error");
        targetInput.focus();
        return;
      }
    }
    lastTargetKB = targetKB;
    const settings = {
      mode,
      targetKB,
      width: Number(widthInput?.value),
      height: Number(heightInput?.value),
      keepRatio: Boolean(keepRatio?.checked),
      outputType: outputFormat?.value,
      quality: Number(quality?.value ?? 92) / 100
    };
    busy = true;
    processButton.disabled = true;
    resetButton.disabled = true;
    input.disabled = true;
    clearOutputs();
    const currentRun = runId;
    const isBatch = selected.length > 1;
    const usedNames = new Set();
    let failures = 0;
    if (isBatch) {
      results.hidden = false;
      trackEvent("batch_conversion_started", {
        toolId: toolId(),
        outputFormat: usesOutputFormat ? imageFormat(settings.outputType) : undefined,
        fileCount: selected.length
      });
    }

    for (const [index, file] of selected.entries()) {
      if (currentRun !== runId) break;
      setStatus(status, isBatch ? `Processing image ${index + 1} of ${selected.length} in your browser…` : "Processing image in your browser…");
      const startedAt = performance.now();
      const eventBase = {
        toolId: toolId(),
        inputFormat: imageFormat(fileType(file)),
        outputFormat: outputFormatFor(file),
        fileSizeRange: getFileSizeRange(file.size),
        fileCount: 1
      };
      trackEvent("conversion_started", eventBase);
      try {
        const result = await processImage(file, settings);
        result.filename = uniqueFilename(result.filename, usedNames);
        outputs.push(result);
        if (isBatch) addResultRow(file.name, describeResult(file, result, mode, targetKB), result);
        else {
          setDownload(download, result.blob, result.filename);
          setStatus(status, `Done: ${describeResult(file, result, mode, targetKB)}.`, "success");
        }
        trackEvent("conversion_success", { ...eventBase, durationMs: performance.now() - startedAt });
      } catch (error) {
        failures += 1;
        const message = error instanceof Error ? error.message : "Could not process this image. Try another file.";
        if (isBatch) addResultRow(file.name, message);
        else setStatus(status, message, "error");
        trackEvent("conversion_failed", { ...eventBase, failureCategory: getFailureCategory(error), durationMs: performance.now() - startedAt });
      }
    }

    if (isBatch && currentRun === runId) {
      if (zipButton) zipButton.hidden = outputs.length < 2;
      trackEvent("batch_conversion_completed", {
        toolId: toolId(),
        outputFormat: usesOutputFormat ? imageFormat(settings.outputType) : undefined,
        fileCount: selected.length,
        successCount: outputs.length,
        failureCount: failures
      });
      setStatus(status, `${outputs.length} of ${selected.length} images processed${failures ? `; ${failures} failed` : ""}. Download them below${outputs.length > 1 ? " or as one ZIP file" : ""}.`, failures ? "error" : "success");
    }
    busy = false;
    processButton.disabled = false;
    resetButton.disabled = false;
    input.disabled = false;
  });

  zipButton?.addEventListener("click", async () => {
    if (outputs.length < 2) return;
    const currentRun = runId;
    zipButton.disabled = true;
    setStatus(status, "Preparing your ZIP file…");
    try {
      const archive = await createZip(outputs);
      if (currentRun !== runId) return;
      setDownload(zipDownload, archive, mode === "resize-image" ? "resized-images.zip" : mode === "compress-to-size" ? `images-under-${lastTargetKB}kb.zip` : "compressed-images.zip");
      zipButton.hidden = true;
      setStatus(status, "ZIP is ready. Select Download ZIP to save all images.", "success");
    } catch (error) {
      setStatus(status, "Could not prepare the ZIP file. Download the images individually instead.", "error");
      trackEvent("conversion_failed", { toolId: toolId(), outputFormat: "zip", failureCategory: getFailureCategory(error) });
    } finally {
      zipButton.disabled = false;
    }
  });

  resetButton.addEventListener("click", () => {
    if (busy) return;
    input.value = "";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    if (keepRatio) keepRatio.checked = true;
    if (outputFormat) outputFormat.value = defaultFormat;
    if (targetInput) {
      targetInput.value = defaultTarget;
      targetInput.dispatchEvent(new Event("input"));
    }
    if (quality) {
      quality.value = "80";
      qualityLabel.textContent = "80%";
    }
    updateBatchNote();
    setStatus(status, "Choose an image to get started.");
  });

  window.addEventListener("pagehide", clearOutputs, { once: true });
}

if (typeof document !== "undefined") {
  document.querySelectorAll("[data-image-optimizer]").forEach(installOptimizer);
}
