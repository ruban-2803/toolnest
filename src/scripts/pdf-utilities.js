// Compress PDF, Compress PDF to KB and PDF to JPG. All run entirely in the browser:
// pdf-lib rewrites PDFs, PDF.js renders pages to a canvas.
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { compressPdf } from "./pdf-tools.js";
import { computeRenderScale, PDF_COMPRESSION_LEVELS, PDF_LIMITS } from "./pdf-helpers.js";
import { getFailureCategory, getFileSizeRange, trackEvent } from "./analytics.js";
import { createZip } from "./zip-download.js";
import { parsePdfTargetKB, PDF_TARGET_LIMITS, PDF_TARGET_QUALITY, planPdfRaster, startDpi } from "./pdf-target.js";
import { installTargetSizeField } from "./target-size-ui.js";

const MB = 1024 * 1024;
const JPG_PAGE_DPI = 144;

function setStatus(status, message, state = "") {
  status.textContent = message;
  status.className = `converter-status${state ? ` ${state}` : ""}`;
}

function formatSize(bytes) {
  return bytes < MB ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / MB).toFixed(2)} MB`;
}

function baseName(file) {
  return file.name.replace(/\.pdf$/iu, "").replace(/[<>:"/\\|?*\u0000-\u001f]/gu, "_").trim() || "document";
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

function clearResults(results) {
  for (const image of results.querySelectorAll("img[data-object-url]")) {
    URL.revokeObjectURL(image.dataset.objectUrl);
  }
  results.replaceChildren();
}

function friendlyPdfError(error, file) {
  if (error?.name === "PasswordException") {
    return `"${file.name}" is password-protected. Remove the password in your PDF reader, then try again.`;
  }
  if (error?.name === "InvalidPDFException" || error?.name === "FormatError") {
    return `Could not read "${file.name}". Make sure it is a valid PDF file.`;
  }
  const message = error instanceof Error ? error.message : "PDF processing failed. Check the file and try again.";
  return /could not read|password-protected/iu.test(message) ? message : `Could not process "${file.name}". ${message}`;
}

async function loadPdfJs(file) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  return pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
}

function encodeJpeg(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((result) => result ? resolve(result) : reject(new Error("Your browser could not encode a page image.")), "image/jpeg", quality);
  });
}

/** Renders one PDF.js page to a white-backed canvas; call release() when done. */
async function renderPageCanvas(page, dpi) {
  const base = page.getViewport({ scale: 1 });
  const scale = computeRenderScale(base.width, base.height, dpi);
  const viewport = page.getViewport({ scale });
  const canvas = globalThis.document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser could not create an image canvas.");
  // JPEG has no transparency: paint white first so empty areas are not black.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: context, viewport }).promise;
  return {
    canvas,
    widthPt: base.width,
    heightPt: base.height,
    release() {
      canvas.width = 1;
      canvas.height = 1;
      page.cleanup();
    }
  };
}

/** Renders one PDF.js page to a JPEG blob. The canvas is released afterwards. */
async function renderPageToJpeg(page, dpi, quality) {
  const rendered = await renderPageCanvas(page, dpi);
  try {
    return { blob: await encodeJpeg(rendered.canvas, quality), widthPt: rendered.widthPt, heightPt: rendered.heightPt };
  } finally {
    rendered.release();
  }
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

/** Builds a PDF whose pages are JPEGs at the given DPI and quality. */
async function buildRasterPdf(source, PDFDocument, dpi, quality, onProgress) {
  const output = await PDFDocument.create();
  for (let pageNumber = 1; pageNumber <= source.numPages; pageNumber += 1) {
    onProgress(pageNumber, source.numPages);
    const { blob, widthPt, heightPt } = await renderPageToJpeg(await source.getPage(pageNumber), dpi, quality);
    const image = await output.embedJpg(new Uint8Array(await blob.arrayBuffer()));
    output.addPage([widthPt, heightPt]).drawImage(image, { x: 0, y: 0, width: widthPt, height: heightPt });
    await nextFrame();
  }
  return output.save({ useObjectStreams: true });
}

/**
 * Compress to at most targetBytes: lossless first (text stays selectable); otherwise pages
 * become JPEGs at a quality and DPI planned from measurements (see pdf-target.js).
 * Resolves to { bytes, method: "original" | "lossless" | "raster", dpi? }.
 */
async function compressPdfToTarget(file, targetBytes, onStatus) {
  const { PDFDocument } = await import("pdf-lib");
  onStatus("Trying lossless compression…");
  const original = new Uint8Array(await file.arrayBuffer());
  const lossless = await compressPdf(file, PDFDocument);
  if (original.length <= targetBytes && original.length <= lossless.length) return { bytes: original, method: "original" };
  if (lossless.length <= targetBytes) return { bytes: lossless, method: "lossless" };

  const source = await loadPdfJs(file);
  try {
    const pageCount = source.numPages;
    if (pageCount > PDF_LIMITS.maxStrongCompressPages) {
      throw new Error(`This PDF has ${pageCount} pages. Compressing to a target size supports up to ${PDF_LIMITS.maxStrongCompressPages} pages; split it first.`);
    }
    const impossible = () => new Error(`This PDF cannot be made smaller than ${Math.round(targetBytes / 1000)} KB while staying readable. Try a larger size, or split it into smaller PDFs.`);
    let dpi = startDpi(targetBytes, pageCount);
    let raisedDpi = false;
    let best = null; // the largest built file that fits
    for (let round = 0; round < 6; round += 1) {
      const pages = [];
      for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
        onStatus(`Measuring page ${pageNumber} of ${pageCount}…`);
        const rendered = await renderPageCanvas(await source.getPage(pageNumber), dpi);
        try {
          const [low, mid, high] = await Promise.all(
            [PDF_TARGET_QUALITY.low, PDF_TARGET_QUALITY.mid, PDF_TARGET_QUALITY.high].map((quality) => encodeJpeg(rendered.canvas, quality))
          );
          pages.push({ low: low.size, mid: mid.size, high: high.size });
        } finally {
          rendered.release();
        }
        await nextFrame();
      }
      let safety = 0.96;
      let plan = planPdfRaster({ pages, targetBytes, dpi, safety });
      // Plenty of room even at high quality: measure once more at a sharper resolution.
      if (plan.sharperDpi && !raisedDpi && !best) {
        raisedDpi = true;
        dpi = plan.sharperDpi;
        continue;
      }
      let lastQuality = 0;
      for (let build = 0; build < 3 && plan.quality; build += 1) {
        if (best && plan.quality < lastQuality + 0.02) break; // a retry would not be sharper
        lastQuality = plan.quality;
        const bytes = await buildRasterPdf(source, PDFDocument, dpi, plan.quality, (page, total) => onStatus(`Compressing page ${page} of ${total}…`));
        if (bytes.length <= targetBytes) {
          if (!best || bytes.length > best.bytes.length) best = { bytes, method: "raster", dpi };
          // Well under the target with room to improve: correct the budget upward once.
          if (bytes.length >= targetBytes * 0.9 || plan.quality >= PDF_TARGET_QUALITY.high) return best;
        }
        // Adjust the budget by the observed error (down when over, up when far under) and re-plan.
        safety = Math.min(0.99, safety * (targetBytes / bytes.length) * 0.98);
        plan = planPdfRaster({ pages, targetBytes, dpi, safety });
      }
      if (best) return best;
      if (plan.impossible) throw impossible();
      dpi = plan.dpi ?? Math.floor(dpi * 0.85);
    }
    throw impossible();
  } finally {
    await source.destroy().catch(() => {});
  }
}

/**
 * Strong compression: every page becomes a JPEG image in a new PDF.
 * Text stops being selectable, but scans and image-heavy files shrink a lot.
 */
async function rasterizePdf(file, level, onProgress) {
  const [{ PDFDocument }, source] = await Promise.all([import("pdf-lib"), loadPdfJs(file)]);
  try {
    if (source.numPages > PDF_LIMITS.maxStrongCompressPages) {
      throw new Error(`This PDF has ${source.numPages} pages. Strong compression supports up to ${PDF_LIMITS.maxStrongCompressPages} pages; split it first or use Lossless.`);
    }
    return await buildRasterPdf(source, PDFDocument, level.dpi, level.quality, onProgress);
  } finally {
    await source.destroy().catch(() => {});
  }
}

function installUtility(card) {
  const mode = card.dataset.pdfUtility;
  const isRasterizer = mode === "pdf-to-jpg";
  const outputFormat = isRasterizer ? "jpg" : "pdf";
  const input = card.querySelector('input[type="file"]');
  const selectedFile = card.querySelector("[data-selected-file]");
  const processButton = card.querySelector("[data-process]");
  const resetButton = card.querySelector("[data-reset]");
  const status = card.querySelector("[data-status]");
  const download = card.querySelector("[data-download]");
  const zipButton = card.querySelector("[data-zip-prepare]");
  const zipDownload = card.querySelector("[data-zip-download]");
  const levelSelect = card.querySelector("[data-compression-level]");
  const levelNote = card.querySelector("[data-level-note]");
  const results = card.querySelector("[data-results]");
  const targetInput = card.querySelector("[data-target-kb]");
  const targetField = installTargetSizeField(card, PDF_TARGET_LIMITS);
  let pageImages = [];
  let busy = false;
  let runId = 0;

  const track = (name, file, extra = {}) => trackEvent(name, {
    toolId: document.body.dataset.toolId,
    inputFormat: "pdf",
    outputFormat,
    fileSizeRange: file ? getFileSizeRange(file.size) : undefined,
    fileCount: file ? 1 : 0,
    ...extra
  });

  function clearOutputs() {
    runId += 1;
    revokeDownload(download);
    revokeDownload(zipDownload);
    if (zipButton) zipButton.hidden = true;
    clearResults(results);
    pageImages = [];
  }

  function validate(file) {
    if (!file) return "Choose a PDF before processing.";
    if (file.type !== "application/pdf" && !/\.pdf$/iu.test(file.name)) return "Choose a PDF file.";
    if (file.size === 0) return "The selected file is empty.";
    if (file.size > PDF_LIMITS.maxPdfBytes) return `This PDF is larger than the ${PDF_LIMITS.maxPdfBytes / MB} MB limit.`;
    return null;
  }

  function syncLevelNote() {
    if (!levelSelect || !levelNote) return;
    const level = PDF_COMPRESSION_LEVELS[levelSelect.value];
    levelNote.hidden = !level?.raster;
  }
  levelSelect?.addEventListener("change", () => {
    syncLevelNote();
    revokeDownload(download);
  });
  syncLevelNote();

  input.addEventListener("change", () => {
    clearOutputs();
    const file = input.files?.[0];
    track("file_selected", file);
    selectedFile.textContent = file ? `${file.name} · ${formatSize(file.size)}` : "No PDF selected";
    if (!file) {
      setStatus(status, "Choose a PDF to get started.");
      return;
    }
    const problem = validate(file);
    if (problem) {
      setStatus(status, problem, "error");
      return;
    }
    setStatus(status, "PDF ready. Processing stays in your browser.");
  });

  processButton.addEventListener("click", async () => {
    const file = input.files?.[0];
    const problem = validate(file);
    if (problem) {
      setStatus(status, problem, "error");
      track("conversion_failed", file, { failureCategory: file ? getFailureCategory(new Error(problem)) : "invalid_file" });
      if (!file) input.focus();
      return;
    }
    let targetKB;
    if (mode === "compress-pdf-to-kb") {
      try {
        targetKB = parsePdfTargetKB(targetInput.value);
      } catch (error) {
        setStatus(status, error.message, "error");
        targetInput.focus();
        return;
      }
    }

    busy = true;
    processButton.disabled = true;
    resetButton.disabled = true;
    input.disabled = true;
    if (levelSelect) levelSelect.disabled = true;
    if (targetInput) targetInput.disabled = true;
    clearOutputs();
    const currentRun = runId;
    setStatus(status, "Reading the PDF locally…");
    const startedAt = performance.now();
    track("conversion_started", file);

    try {
      if (mode === "compress-pdf-to-kb") {
        const result = await compressPdfToTarget(file, targetKB * 1000, (message) => setStatus(status, message));
        const blob = new Blob([result.bytes], { type: "application/pdf" });
        setDownload(download, blob, `${baseName(file)}-${targetKB}kb.pdf`);
        const sizes = `${formatSize(file.size)} → ${formatSize(blob.size)}, within ${targetKB.toLocaleString("en")} KB`;
        const how = {
          original: `This PDF is already within ${targetKB.toLocaleString("en")} KB (${formatSize(file.size)}), so nothing needed to change.`,
          lossless: `Done: ${sizes}. Lossless compression was enough, so text and links are unchanged.`,
          raster: `Done: ${sizes}. Pages were turned into images at ${result.dpi} DPI, so text can no longer be selected or searched.`
        };
        setStatus(status, how[result.method], "success");
      } else if (mode === "compress-pdf") {
        const level = PDF_COMPRESSION_LEVELS[levelSelect?.value] ?? PDF_COMPRESSION_LEVELS.lossless;
        let bytes;
        if (level.raster) {
          bytes = await rasterizePdf(file, level, (page, total) => setStatus(status, `Compressing page ${page} of ${total}…`));
        } else {
          setStatus(status, "Rewriting the PDF structure locally…");
          const { PDFDocument } = await import("pdf-lib");
          bytes = await compressPdf(file, PDFDocument);
        }
        const blob = new Blob([bytes], { type: "application/pdf" });
        setDownload(download, blob, `${baseName(file)}-compressed.pdf`);
        const saved = Math.round((1 - blob.size / file.size) * 100);
        let message;
        if (blob.size < file.size) {
          message = `Done: ${formatSize(file.size)} → ${formatSize(blob.size)} (${saved}% smaller).`;
        } else if (level.raster) {
          message = `This PDF did not get smaller (${formatSize(file.size)} → ${formatSize(blob.size)}). It is probably already efficient; keep your original file.`;
        } else {
          message = `This PDF is already compact (${formatSize(file.size)} → ${formatSize(blob.size)}). For scanned or image-heavy PDFs, try the Strong level.`;
        }
        setStatus(status, message, blob.size < file.size ? "success" : "");
      } else {
        const pdf = await loadPdfJs(file);
        try {
          if (pdf.numPages > PDF_LIMITS.maxRasterPages) {
            throw new Error(`This PDF has ${pdf.numPages} pages. Convert up to ${PDF_LIMITS.maxRasterPages} pages per run; use Split PDF to divide it first.`);
          }
          const quality = Number(card.querySelector("[data-quality]").value);
          const name = baseName(file);
          for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
            if (currentRun !== runId) return;
            setStatus(status, `Rendering page ${pageNumber} of ${pdf.numPages}…`);
            const page = await pdf.getPage(pageNumber);
            const { blob } = await renderPageToJpeg(page, JPG_PAGE_DPI, quality);
            const filename = `${name}-page-${String(pageNumber).padStart(2, "0")}.jpg`;
            pageImages.push({ filename, blob });
            const url = URL.createObjectURL(blob);
            const section = document.createElement("article");
            section.className = "pdf-jpg-page";
            const preview = document.createElement("img");
            preview.src = url;
            preview.alt = `Preview of page ${pageNumber}`;
            preview.dataset.objectUrl = url;
            preview.loading = "lazy";
            const link = document.createElement("a");
            link.className = "small-primary";
            link.href = url;
            link.download = filename;
            link.textContent = `Download page ${pageNumber}`;
            section.append(preview, link);
            results.append(section);
            await new Promise((resolve) => requestAnimationFrame(resolve));
          }
          if (zipButton) zipButton.hidden = pageImages.length < 2;
          setStatus(status, `${pdf.numPages} page${pdf.numPages === 1 ? "" : "s"} converted to JPG. Download pages individually${pageImages.length > 1 ? " or all together as a ZIP" : ""}.`, "success");
        } finally {
          await pdf.destroy().catch(() => {});
        }
      }
      track("conversion_success", file, {
        fileCount: isRasterizer ? pageImages.length : 1,
        durationMs: performance.now() - startedAt
      });
    } catch (error) {
      setStatus(status, friendlyPdfError(error, file), "error");
      clearOutputs();
      track("conversion_failed", file, { failureCategory: getFailureCategory(error), durationMs: performance.now() - startedAt });
    } finally {
      busy = false;
      processButton.disabled = false;
      resetButton.disabled = false;
      input.disabled = false;
      if (levelSelect) levelSelect.disabled = false;
      if (targetInput) targetInput.disabled = false;
    }
  });

  zipButton?.addEventListener("click", async () => {
    if (pageImages.length < 2) return;
    const currentRun = runId;
    zipButton.disabled = true;
    setStatus(status, "Preparing your ZIP file…");
    try {
      const archive = await createZip(pageImages);
      if (currentRun !== runId) return;
      const file = input.files?.[0];
      setDownload(zipDownload, archive, `${file ? baseName(file) : "pdf"}-pages.zip`);
      zipButton.hidden = true;
      setStatus(status, "ZIP is ready. Select Download ZIP to save all pages.", "success");
    } catch (error) {
      setStatus(status, "Could not prepare the ZIP file. Download the pages individually instead.", "error");
      trackEvent("conversion_failed", { toolId: document.body.dataset.toolId, outputFormat: "zip", failureCategory: getFailureCategory(error) });
    } finally {
      zipButton.disabled = false;
    }
  });

  resetButton.addEventListener("click", () => {
    if (busy) return;
    input.value = "";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    if (levelSelect) {
      levelSelect.value = "lossless";
      syncLevelNote();
    }
    targetField.reset();
  });

  window.addEventListener("pagehide", clearOutputs, { once: true });
}

if (typeof document !== "undefined") {
  document.querySelectorAll("[data-pdf-utility]").forEach(installUtility);
}
