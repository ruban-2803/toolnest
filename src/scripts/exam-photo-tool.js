// Exam Photo & Signature Resizer: crop to an exact pixel size and fit a KB range, locally.
import { getFailureCategory, getFileSizeRange, trackEvent } from "./analytics.js";
import { getExamPreset, validateExamSettings } from "../config/exam-presets.js";
import { computeCrop, fitSizeRange, padJpeg, setJpegDensity, sizeRangeBytes } from "./exam-image.js";
import { IMAGE_LIMITS } from "./image-sizing.js";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const PREVIEW_BOX = { width: 320, height: 340 };

function fileType(file) {
  if (file.type) return file.type;
  if (/\.jpe?g$/iu.test(file.name)) return "image/jpeg";
  if (/\.png$/iu.test(file.name)) return "image/png";
  if (/\.webp$/iu.test(file.name)) return "image/webp";
  return "";
}

const formatOf = (type) => (type === "image/jpeg" ? "jpg" : type.replace("image/", ""));
const formatKB = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

function encodeJpeg(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Your browser could not encode this image.")), "image/jpeg", quality);
  });
}

function install(card) {
  const presetSelect = card.querySelector("[data-preset]");
  const presetNote = card.querySelector("[data-preset-note]");
  const widthInput = card.querySelector("[data-width]");
  const heightInput = card.querySelector("[data-height]");
  const minInput = card.querySelector("[data-min-kb]");
  const maxInput = card.querySelector("[data-max-kb]");
  const input = card.querySelector('input[type="file"]');
  const editor = card.querySelector("[data-editor]");
  const cropCanvas = card.querySelector("[data-crop]");
  const zoomInput = card.querySelector("[data-zoom]");
  const processButton = card.querySelector("[data-process]");
  const resetButton = card.querySelector("[data-reset]");
  const download = card.querySelector("[data-download]");
  const resultImage = card.querySelector("[data-result]");
  const status = card.querySelector("[data-status]");
  const toolId = () => document.body.dataset.toolId;

  let bitmap = null;
  let selectedFile = null;
  let pan = { x: 0.5, y: 0.5 };
  let resultUrl = null;
  let busy = false;

  const setStatus = (message, state = "") => {
    status.textContent = message;
    status.className = `converter-status${state ? ` ${state}` : ""}`;
  };

  const settings = () => ({
    width: Number(widthInput.value),
    height: Number(heightInput.value),
    minKB: Number(minInput.value),
    maxKB: Number(maxInput.value)
  });

  function clearResult() {
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = null;
    download.removeAttribute("href");
    download.hidden = true;
    resultImage.removeAttribute("src");
    resultImage.hidden = true;
  }

  function currentCrop() {
    const { width, height } = settings();
    if (!bitmap || !(width > 0) || !(height > 0)) return null;
    return computeCrop(bitmap.width, bitmap.height, width, height, Number(zoomInput.value), pan.x, pan.y);
  }

  function drawPreview() {
    const crop = currentCrop();
    if (!crop) return;
    const { width, height } = settings();
    // Fit the frame in the space available (phones are narrower than PREVIEW_BOX).
    const style = getComputedStyle(editor);
    const available = editor.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 4;
    const boxWidth = Math.max(120, Math.min(PREVIEW_BOX.width, available));
    const scale = Math.min(boxWidth / width, PREVIEW_BOX.height / height);
    const cssWidth = Math.round(width * scale);
    const cssHeight = Math.round(height * scale);
    const ratio = window.devicePixelRatio || 1;
    cropCanvas.style.width = `${cssWidth}px`;
    cropCanvas.style.height = `${cssHeight}px`;
    cropCanvas.width = Math.round(cssWidth * ratio);
    cropCanvas.height = Math.round(cssHeight * ratio);
    const context = cropCanvas.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, cropCanvas.width, cropCanvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, crop.x, crop.y, crop.width, crop.height, 0, 0, cropCanvas.width, cropCanvas.height);
  }

  function applyPreset(id) {
    const preset = getExamPreset(id);
    presetNote.textContent = preset?.note ?? (id === "custom" ? "Enter the sizes from your notification." : "");
    if (!preset) return;
    widthInput.value = String(preset.width);
    heightInput.value = String(preset.height);
    minInput.value = String(preset.minKB);
    maxInput.value = String(preset.maxKB);
  }

  presetSelect.addEventListener("change", () => {
    applyPreset(presetSelect.value);
    clearResult();
    drawPreview();
  });

  // Editing a value means the settings no longer match the preset.
  for (const field of [widthInput, heightInput, minInput, maxInput]) {
    field.addEventListener("input", () => {
      const preset = getExamPreset(presetSelect.value);
      const s = settings();
      if (preset && (preset.width !== s.width || preset.height !== s.height || preset.minKB !== s.minKB || preset.maxKB !== s.maxKB)) {
        presetSelect.value = "custom";
        presetNote.textContent = "Custom size.";
      }
      clearResult();
      if (field === widthInput || field === heightInput) drawPreview();
    });
  }

  // Links such as ?preset=ibps-signature open with that preset.
  const requested = new URLSearchParams(location.search).get("preset");
  if (requested && getExamPreset(requested)) {
    presetSelect.value = requested;
    applyPreset(requested);
  }

  input.addEventListener("change", async () => {
    clearResult();
    bitmap?.close();
    bitmap = null;
    selectedFile = input.files?.[0] ?? null;
    editor.hidden = true;
    if (!selectedFile) {
      setStatus("Choose an exam, then add your photo or signature.");
      return;
    }
    trackEvent("file_selected", { toolId: toolId(), inputFormat: formatOf(fileType(selectedFile)), outputFormat: "jpg", fileSizeRange: getFileSizeRange(selectedFile.size), fileCount: 1 });
    let problem = null;
    if (!ALLOWED_TYPES.has(fileType(selectedFile))) problem = "Choose a JPG, PNG or WEBP image.";
    else if (selectedFile.size === 0) problem = "The selected file is empty.";
    else if (selectedFile.size > IMAGE_LIMITS.maxFileBytes) problem = "This image is larger than the 20 MB limit.";
    if (!problem) {
      try {
        const file = selectedFile;
        const decoded = await createImageBitmap(file);
        if (file !== selectedFile) { decoded.close(); return; }
        if (decoded.width * decoded.height > IMAGE_LIMITS.maxPixels) {
          decoded.close();
          problem = "This image exceeds the 24-megapixel processing limit.";
        } else bitmap = decoded;
      } catch {
        problem = "Could not read this image. Try another file.";
      }
    }
    if (problem) {
      setStatus(problem, "error");
      return;
    }
    pan = { x: 0.5, y: 0.5 };
    zoomInput.value = "1";
    editor.hidden = false;
    drawPreview();
    setStatus("Position the image in the frame, then select Create image.");
  });

  // Dragging moves the image; the frame stays put.
  let drag = null;
  cropCanvas.addEventListener("pointerdown", (event) => {
    if (!bitmap) return;
    drag = { x: event.clientX, y: event.clientY };
    cropCanvas.setPointerCapture(event.pointerId);
  });
  cropCanvas.addEventListener("pointermove", (event) => {
    if (!drag) return;
    movePan(event.clientX - drag.x, event.clientY - drag.y);
    drag = { x: event.clientX, y: event.clientY };
  });
  const endDrag = () => { drag = null; };
  cropCanvas.addEventListener("pointerup", endDrag);
  cropCanvas.addEventListener("pointercancel", endDrag);

  function movePan(dxCss, dyCss) {
    const crop = currentCrop();
    if (!crop) return;
    const sourcePerCss = crop.width / cropCanvas.getBoundingClientRect().width;
    const spareX = bitmap.width - crop.width;
    const spareY = bitmap.height - crop.height;
    if (spareX > 0) pan.x = Math.min(1, Math.max(0, pan.x - (dxCss * sourcePerCss) / spareX));
    if (spareY > 0) pan.y = Math.min(1, Math.max(0, pan.y - (dyCss * sourcePerCss) / spareY));
    clearResult();
    drawPreview();
  }

  cropCanvas.addEventListener("keydown", (event) => {
    const step = event.shiftKey ? 40 : 8;
    // Arrow keys move the image in the direction pressed, like dragging it.
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[event.key]) {
      event.preventDefault();
      movePan(...moves[event.key]);
    } else if (event.key === "+" || event.key === "=" || event.key === "-") {
      event.preventDefault();
      zoomInput.value = String(Number(zoomInput.value) + (event.key === "-" ? -0.1 : 0.1));
      zoomInput.dispatchEvent(new Event("input"));
    }
  });

  window.addEventListener("resize", () => { if (!editor.hidden) drawPreview(); });

  zoomInput.addEventListener("input", () => {
    clearResult();
    drawPreview();
  });

  processButton.addEventListener("click", async () => {
    if (busy) return;
    const s = settings();
    const preset = presetSelect.value === "custom" ? "custom" : presetSelect.value;
    const problem = validateExamSettings(s);
    if (problem) {
      setStatus(problem, "error");
      return;
    }
    if (!bitmap) {
      setStatus(selectedFile ? "Choose a different image; this one could not be read." : "Add your photo or signature first.", "error");
      if (!selectedFile) trackEvent("conversion_failed", { toolId: toolId(), failureCategory: "invalid_file", preset });
      input.focus();
      return;
    }
    busy = true;
    processButton.disabled = true;
    resetButton.disabled = true;
    clearResult();
    setStatus("Creating your image…");
    const eventBase = { toolId: toolId(), inputFormat: formatOf(fileType(selectedFile)), outputFormat: "jpg", fileSizeRange: getFileSizeRange(selectedFile.size), fileCount: 1, preset };
    trackEvent("conversion_started", eventBase);
    const startedAt = performance.now();
    const canvas = document.createElement("canvas");
    try {
      const crop = currentCrop();
      canvas.width = s.width;
      canvas.height = s.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Your browser could not create an image canvas.");
      context.fillStyle = "#fff"; // transparent PNG signatures get a white background
      context.fillRect(0, 0, s.width, s.height);
      context.imageSmoothingQuality = "high";
      context.drawImage(bitmap, crop.x, crop.y, crop.width, crop.height, 0, 0, s.width, s.height);
      const { minBytes, maxBytes } = sizeRangeBytes(s.minKB, s.maxKB);
      const fit = await fitSizeRange((quality) => encodeJpeg(canvas, quality), { minBytes, maxBytes });
      let bytes = new Uint8Array(await fit.output.arrayBuffer());
      const dpi = getExamPreset(presetSelect.value)?.dpi;
      if (dpi) bytes = setJpegDensity(bytes, dpi);
      if (fit.needsPadding) bytes = padJpeg(bytes, minBytes + 64);
      const blob = new Blob([bytes], { type: "image/jpeg" });
      resultUrl = URL.createObjectURL(blob);
      download.href = resultUrl;
      download.download = `${preset}-${s.width}x${s.height}.jpg`;
      download.hidden = false;
      resultImage.src = resultUrl;
      resultImage.style.aspectRatio = `${s.width} / ${s.height}`;
      resultImage.hidden = false;
      setStatus(`Ready: ${s.width} × ${s.height} px · ${formatKB(blob.size)} (allowed ${s.minKB}–${s.maxKB} KB) · JPG.${fit.needsPadding ? " The picture was too simple to reach the minimum size, so blank metadata was added to the file; the picture itself is unchanged." : ""}`, "success");
      trackEvent("conversion_success", { ...eventBase, durationMs: performance.now() - startedAt });
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not create the image. Try another file.", "error");
      trackEvent("conversion_failed", { ...eventBase, failureCategory: getFailureCategory(error), durationMs: performance.now() - startedAt });
    } finally {
      canvas.width = 1;
      canvas.height = 1;
      busy = false;
      processButton.disabled = false;
      resetButton.disabled = false;
    }
  });

  resetButton.addEventListener("click", () => {
    if (busy) return;
    presetSelect.selectedIndex = 0;
    applyPreset(presetSelect.value);
    input.value = "";
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });

  window.addEventListener("pagehide", () => { clearResult(); bitmap?.close(); }, { once: true });
}

if (typeof document !== "undefined") {
  document.querySelectorAll("[data-exam-photo]").forEach(install);
}
