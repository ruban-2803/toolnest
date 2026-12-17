import { getFailureCategory, getFileSizeRange, trackEvent } from "./analytics.js";

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_PIXELS = 24_000_000;
const MAX_DIMENSION = 12_000;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function imageFormat(type) {
  if (type === "image/jpeg") return "jpg";
  return type.startsWith("image/") ? type.slice("image/".length) : undefined;
}

function setStatus(status, message, state = "") {
  status.textContent = message;
  status.className = `converter-status${state ? ` ${state}` : ""}`;
}

function revokeDownload(link) {
  if (link.dataset.objectUrl) URL.revokeObjectURL(link.dataset.objectUrl);
  delete link.dataset.objectUrl;
  link.removeAttribute("href");
  link.hidden = true;
}

function isSupportedImage(file) {
  if (ALLOWED_TYPES.has(file.type)) return true;
  return file.type === "" && /\.(?:jpe?g|png|webp)$/iu.test(file.name);
}

async function encodeCanvas(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Your browser could not encode this image."));
    }, type, quality);
  });
}

function installOptimizer(card) {
  const mode = card.dataset.imageOptimizer;
  const input = card.querySelector('input[type="file"]');
  const widthInput = card.querySelector("[data-width]");
  const heightInput = card.querySelector("[data-height]");
  const keepRatio = card.querySelector("[data-keep-ratio]");
  const outputFormat = card.querySelector("[data-output-format]");
  const quality = card.querySelector("[data-quality]");
  const qualityLabel = card.querySelector("[data-quality-label]");
  const selectedFile = card.querySelector("[data-selected-file]");
  const processButton = card.querySelector("[data-process]");
  const resetButton = card.querySelector("[data-reset]");
  const status = card.querySelector("[data-status]");
  const download = card.querySelector("[data-download]");
  let originalRatio = 1;
  let busy = false;

  input.addEventListener("change", () => {
    revokeDownload(download);
    const file = input.files?.[0];
    trackEvent("file_selected", {
      toolId: document.body.dataset.toolId,
      inputFormat: imageFormat(file?.type ?? ""),
      outputFormat: mode === "compress-image" ? imageFormat(outputFormat.value) : imageFormat(file?.type ?? ""),
      fileSizeRange: file ? getFileSizeRange(file.size) : undefined,
      fileCount: file ? 1 : 0
    });
    selectedFile.textContent = file ? `${file.name} · ${(file.size / 1024).toFixed(1)} KB` : "No image selected";
    if (!file) {
      if (widthInput) widthInput.value = "";
      if (heightInput) heightInput.value = "";
      setStatus(status, "Choose an image to get started.");
      return;
    }
    if (!isSupportedImage(file)) {
      setStatus(status, "Choose a JPG, PNG or WEBP image.", "error");
      trackEvent("conversion_failed", {
        toolId: document.body.dataset.toolId,
        outputFormat: mode === "compress-image" ? imageFormat(outputFormat.value) : undefined,
        failureCategory: "unsupported_format",
        fileCount: 1
      });
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setStatus(status, "This image is larger than the 20 MB limit.", "error");
      trackEvent("conversion_failed", {
        toolId: document.body.dataset.toolId,
        inputFormat: imageFormat(file.type),
        outputFormat: mode === "compress-image" ? imageFormat(outputFormat.value) : imageFormat(file.type),
        fileSizeRange: getFileSizeRange(file.size),
        failureCategory: "size_limit",
        fileCount: 1
      });
      return;
    }
    if (mode === "resize-image") {
      const preview = card.querySelector("[data-file-preview]");
      preview.addEventListener("load", () => {
        if (input.files?.[0] !== file) return;
        originalRatio = preview.naturalWidth / preview.naturalHeight;
        widthInput.value = String(preview.naturalWidth);
        heightInput.value = String(preview.naturalHeight);
        setStatus(status, "Image ready. Enter the output dimensions.");
      }, { once: true });
    } else {
      setStatus(status, "Image ready. Choose an output format and quality.");
    }
  });

  if (mode === "resize-image") {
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
  } else {
    quality.addEventListener("input", () => { qualityLabel.textContent = `${quality.value}%`; });
  }

  processButton.addEventListener("click", async () => {
    const file = input.files?.[0];
    if (!file) {
      setStatus(status, "Choose an image before processing.", "error");
      trackEvent("conversion_failed", {
        toolId: document.body.dataset.toolId,
        failureCategory: "invalid_file"
      });
      input.focus();
      return;
    }
    if (!isSupportedImage(file)) {
      setStatus(status, "Choose a JPG, PNG or WEBP image.", "error");
      trackEvent("conversion_failed", {
        toolId: document.body.dataset.toolId,
        outputFormat: mode === "compress-image" ? imageFormat(outputFormat.value) : undefined,
        failureCategory: "unsupported_format",
        fileCount: 1
      });
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setStatus(status, "This image is larger than the 20 MB limit.", "error");
      trackEvent("conversion_failed", {
        toolId: document.body.dataset.toolId,
        inputFormat: imageFormat(file.type),
        outputFormat: mode === "compress-image" ? imageFormat(outputFormat.value) : imageFormat(file.type),
        fileSizeRange: getFileSizeRange(file.size),
        failureCategory: "size_limit",
        fileCount: 1
      });
      return;
    }

    busy = true;
    processButton.disabled = true;
    resetButton.disabled = true;
    input.disabled = true;
    revokeDownload(download);
    setStatus(status, "Processing image in your browser…");
    const startedAt = performance.now();
    const inputFormat = imageFormat(file.type);
    trackEvent("conversion_started", {
      toolId: document.body.dataset.toolId,
      inputFormat,
      outputFormat: mode === "compress-image" ? imageFormat(outputFormat.value) : inputFormat,
      fileSizeRange: getFileSizeRange(file.size),
      fileCount: 1
    });
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
      if (bitmap.width * bitmap.height > MAX_PIXELS) {
        throw new Error("This image exceeds the 24-megapixel processing limit.");
      }
      let outputWidth = bitmap.width;
      let outputHeight = bitmap.height;
      if (mode === "resize-image") {
        outputWidth = Number(widthInput.value);
        outputHeight = Number(heightInput.value);
        if (!Number.isInteger(outputWidth) || !Number.isInteger(outputHeight) ||
            outputWidth < 1 || outputHeight < 1 ||
            outputWidth > MAX_DIMENSION || outputHeight > MAX_DIMENSION) {
          throw new Error("Enter whole-number dimensions from 1 to 12,000 pixels.");
        }
        if (outputWidth * outputHeight > MAX_PIXELS) {
          throw new Error("The requested output exceeds the 24-megapixel limit.");
        }
      }

      const canvas = document.createElement("canvas");
      canvas.width = outputWidth;
      canvas.height = outputHeight;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Your browser could not create an image canvas.");
      if (mode === "compress-image" && outputFormat.value === "image/jpeg") {
        context.fillStyle = "#fff";
        context.fillRect(0, 0, outputWidth, outputHeight);
      }
      context.drawImage(bitmap, 0, 0, outputWidth, outputHeight);
      const type = mode === "resize-image" ? file.type || "image/png" : outputFormat.value;
      const blob = await encodeCanvas(canvas, type, Number(quality?.value ?? 92) / 100);
      if (blob.type !== type) {
        throw new Error(`Your browser does not support ${type.replace("image/", "").toUpperCase()} output.`);
      }
      const extension = type === "image/jpeg" ? "jpg" : type.slice("image/".length);
      const name = file.name.replace(/\.[^.]+$/u, "") || "image";
      const url = URL.createObjectURL(blob);
      download.dataset.objectUrl = url;
      download.href = url;
      download.download = `${name}-${mode === "resize-image" ? "resized" : "compressed"}.${extension}`;
      download.hidden = false;
      const reduction = file.size > 0 ? Math.round((1 - blob.size / file.size) * 100) : 0;
      const sizeNote = blob.size < file.size
        ? `${reduction}% smaller`
        : "the result is not smaller than the original";
      setStatus(status, `${mode === "resize-image" ? `${outputWidth} × ${outputHeight}` : type.replace("image/", "").toUpperCase()} image ready (${(blob.size / 1024).toFixed(1)} KB; ${sizeNote}).`, "success");
      trackEvent("conversion_success", {
        toolId: document.body.dataset.toolId,
        inputFormat,
        outputFormat: imageFormat(type),
        fileSizeRange: getFileSizeRange(file.size),
        fileCount: 1,
        durationMs: performance.now() - startedAt
      });
    } catch (error) {
      setStatus(status, error instanceof Error ? error.message : "Could not process this image. Try another file.", "error");
      trackEvent("conversion_failed", {
        toolId: document.body.dataset.toolId,
        inputFormat,
        outputFormat: mode === "compress-image" ? imageFormat(outputFormat.value) : inputFormat,
        fileSizeRange: getFileSizeRange(file.size),
        failureCategory: getFailureCategory(error),
        fileCount: 1,
        durationMs: performance.now() - startedAt
      });
    } finally {
      bitmap?.close();
      busy = false;
      processButton.disabled = false;
      resetButton.disabled = false;
      input.disabled = false;
    }
  });

  resetButton.addEventListener("click", () => {
    if (busy) return;
    input.value = "";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    if (keepRatio) keepRatio.checked = true;
    if (outputFormat) outputFormat.value = "image/webp";
    if (quality) {
      quality.value = "80";
      qualityLabel.textContent = "80%";
    }
    setStatus(status, "Choose an image to get started.");
    revokeDownload(download);
  });

  window.addEventListener("pagehide", () => revokeDownload(download), { once: true });
}

if (typeof document !== "undefined") {
  document.querySelectorAll("[data-image-optimizer]").forEach(installOptimizer);
}
