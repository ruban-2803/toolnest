import { getFailureCategory, getFileSizeRange, trackEvent } from "./analytics.js";
import { checkPdfSelection, getJpegOrientation, webpHasAlpha } from "./pdf-helpers.js";

export function parsePageRanges(source, pageCount) {
  if (!Number.isInteger(pageCount) || pageCount < 1) {
    throw new Error("The PDF does not contain any pages.");
  }
  const expression = source.trim();
  if (!expression) throw new Error("Enter at least one page number or range.");

  const pages = [];
  const seen = new Set();
  for (const rawPart of expression.split(",")) {
    const part = rawPart.trim();
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/u.exec(part);
    if (!match) throw new Error(`Invalid page selection "${part}". Use page numbers and ranges such as 1-3,5.`);

    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : start;
    if (start < 1 || end < 1 || start > pageCount || end > pageCount) {
      throw new Error(`Page numbers must be between 1 and ${pageCount}.`);
    }
    if (start > end) throw new Error(`The range "${part}" ends before it starts.`);
    for (let page = start; page <= end; page += 1) {
      if (seen.has(page)) throw new Error(`Page ${page} is included more than once.`);
      seen.add(page);
      pages.push(page - 1);
    }
  }
  return pages;
}

function setStatus(element, message, state = "") {
  element.textContent = message;
  element.className = `converter-status${state ? ` ${state}` : ""}`;
}

function revokeDownload(link) {
  if (link.dataset.objectUrl) URL.revokeObjectURL(link.dataset.objectUrl);
  delete link.dataset.objectUrl;
  link.removeAttribute("href");
  link.hidden = true;
}

function loadPdf(file, PDFDocument) {
  return file.arrayBuffer()
    .then((bytes) => PDFDocument.load(bytes))
    .catch((error) => {
      if (/encrypt/iu.test(String(error?.message ?? ""))) {
        throw new Error(`"${file.name}" is password-protected. Remove the password in your PDF reader, then try again.`);
      }
      throw new Error(`Could not read "${file.name}". Make sure it is a valid, unencrypted PDF file.`);
    });
}

function makeArrowIcon(direction) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", direction === "up" ? "M12 19V5M5 12l7-7 7 7" : "M12 5v14m7-7-7 7-7-7");
  svg.append(path);
  return svg;
}

function renderFileList(root, entries, { images, canReorder, onChange }) {
  root.replaceChildren();
  for (const [index, entry] of entries.entries()) {
    const row = document.createElement("div");
    row.className = images ? "pdf-file-row pdf-image-row" : "pdf-file-row";

    if (images) {
      const thumbnail = document.createElement("img");
      thumbnail.src = entry.url;
      thumbnail.alt = `Preview of ${entry.file.name}`;
      thumbnail.className = "pdf-thumbnail";
      row.append(thumbnail);
    }

    const name = document.createElement("span");
    name.className = "pdf-file-name";
    name.textContent = `${entry.file.name} · ${(entry.file.size / 1024).toFixed(1)} KB`;
    row.append(name);

    if (canReorder) {
      const order = document.createElement("span");
      order.className = "pdf-row-controls";
      const up = document.createElement("button");
      up.type = "button";
      up.className = "pdf-row-button";
      up.append(makeArrowIcon("up"));
      up.setAttribute("aria-label", `Move ${entry.file.name} up`);
      up.disabled = index === 0;
      up.addEventListener("click", () => onChange(index, index - 1));
      const down = document.createElement("button");
      down.type = "button";
      down.className = "pdf-row-button";
      down.append(makeArrowIcon("down"));
      down.setAttribute("aria-label", `Move ${entry.file.name} down`);
      down.disabled = index === entries.length - 1;
      down.addEventListener("click", () => onChange(index, index + 1));
      order.append(up, down);
      row.append(order);
    }

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "pdf-remove-button";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", `Remove ${entry.file.name}`);
    remove.addEventListener("click", () => onChange(index, null));
    row.append(remove);
    root.append(row);
  }
}

function isJpeg(file) {
  return file.type === "image/jpeg" || (!file.type && /\.jpe?g$/iu.test(file.name));
}

function isPng(file) {
  return file.type === "image/png" || (!file.type && /\.png$/iu.test(file.name));
}

function isWebp(file) {
  return file.type === "image/webp" || (!file.type && /\.webp$/iu.test(file.name));
}

/** Decodes an image with the browser and re-encodes it (applies EXIF rotation). */
async function redrawImage(file, type) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    if (bitmap.width * bitmap.height > 40_000_000) {
      throw new Error(`"${file.name}" has too many pixels to add safely in the browser.`);
    }
    const canvas = globalThis.document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser could not create an image canvas.");
    if (type === "image/jpeg") {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.drawImage(bitmap, 0, 0);
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((result) => result ? resolve(result) : reject(new Error(`Could not decode "${file.name}" as an image.`)), type, 0.92);
    });
    canvas.width = 1;
    canvas.height = 1;
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    bitmap?.close();
  }
}

/**
 * Adds one image to the PDF with as little re-encoding as possible:
 * - upright JPGs are embedded byte-for-byte (no quality loss, small files);
 * - PNGs are embedded directly (lossless, keeps transparency);
 * - rotated phone photos, WEBP and anything pdf-lib cannot read are redrawn
 *   by the browser first (JPEG for opaque images, PNG when transparency matters).
 */
async function embedImage(file, pdfDocument) {
  if (!isJpeg(file) && !isPng(file) && !isWebp(file)) {
    throw new Error(`"${file.name}" is not a supported JPG, PNG or WEBP image.`);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    if (isJpeg(file) && getJpegOrientation(bytes) === 1) return await pdfDocument.embedJpg(bytes);
    if (isPng(file)) return await pdfDocument.embedPng(bytes);
  } catch (error) {
    console.warn(`Embedding "${file.name}" directly failed; redrawing it instead.`, error);
  }
  const keepTransparency = isPng(file) || (isWebp(file) && webpHasAlpha(bytes));
  return keepTransparency
    ? pdfDocument.embedPng(await redrawImage(file, "image/png"))
    : pdfDocument.embedJpg(await redrawImage(file, "image/jpeg"));
}

async function createImagesPdf(entries, card, PDFDocument, onProgress) {
  const document = await PDFDocument.create();
  const useA4 = card.querySelector("[data-page-size]").value === "a4";
  const orientation = card.querySelector("[data-orientation]").value;
  const a4Portrait = [595.28, 841.89];

  for (const [index, entry] of entries.entries()) {
    onProgress?.(index + 1, entries.length);
    const image = await embedImage(entry.file, document);
    const { width, height } = image;
    let pageWidth;
    let pageHeight;
    if (useA4) {
      [pageWidth, pageHeight] = orientation === "landscape" ? [a4Portrait[1], a4Portrait[0]] : a4Portrait;
    } else {
      const scale = Math.min(0.75, 14400 / Math.max(width, height));
      pageWidth = width * scale;
      pageHeight = height * scale;
    }
    const page = document.addPage([pageWidth, pageHeight]);
    const scale = Math.min(pageWidth / image.width, pageHeight / image.height);
    const drawWidth = image.width * scale;
    const drawHeight = image.height * scale;
    page.drawImage(image, {
      x: (pageWidth - drawWidth) / 2,
      y: (pageHeight - drawHeight) / 2,
      width: drawWidth,
      height: drawHeight
    });
  }
  return document.save();
}

export async function mergePdfs(entries, PDFDocument) {
  const output = await PDFDocument.create();
  for (const { file } of entries) {
    const source = await loadPdf(file, PDFDocument);
    const pages = await output.copyPages(source, source.getPageIndices());
    pages.forEach((page) => output.addPage(page));
  }
  return output.save();
}

export async function splitPdf(file, ranges, PDFDocument) {
  const source = await loadPdf(file, PDFDocument);
  const indices = parsePageRanges(ranges, source.getPageCount());
  const output = await PDFDocument.create();
  const pages = await output.copyPages(source, indices);
  pages.forEach((page) => output.addPage(page));
  return output.save();
}

export async function rotatePdf(file, rotation, PDFDocument, makeDegrees) {
  const document = await loadPdf(file, PDFDocument);
  for (const page of document.getPages()) {
    page.setRotation(makeDegrees((page.getRotation().angle + rotation) % 360));
  }
  return document.save();
}

export async function compressPdf(file, PDFDocument) {
  const document = await loadPdf(file, PDFDocument);
  if (document.getPageCount() > 200) {
    throw new Error("This PDF has more than 200 pages. Split it into smaller documents first.");
  }
  return document.save({ useObjectStreams: true, objectsPerTick: 25 });
}

function installPdfTool(card) {
  const tool = card.dataset.pdfTool;
  const input = card.querySelector('input[type="file"]');
  const list = card.querySelector("[data-file-list]");
  const orderHint = card.querySelector("[data-order-hint]");
  const pageCount = card.querySelector("[data-page-count]");
  const processButton = card.querySelector("[data-process]");
  const resetButton = card.querySelector("[data-reset]");
  const status = card.querySelector("[data-status]");
  const download = card.querySelector("[data-download]");
  let entries = [];
  let busy = false;

  function render() {
    renderFileList(list, entries, {
      images: tool === "images-to-pdf",
      canReorder: tool === "images-to-pdf" || tool === "merge-pdf",
      onChange: (from, to) => {
        if (to === null) {
          const [removed] = entries.splice(from, 1);
          if (removed.url) URL.revokeObjectURL(removed.url);
        } else {
          const [moved] = entries.splice(from, 1);
          entries.splice(to, 0, moved);
        }
        render();
        revokeDownload(download);
        setStatus(status, entries.length ? "Selection updated. Ready to process." : "Choose files to get started.");
      }
    });
    orderHint.hidden = !(tool === "images-to-pdf" || tool === "merge-pdf") || entries.length < 2;
  }

  function clearSelection() {
    for (const entry of entries) if (entry.url) URL.revokeObjectURL(entry.url);
    entries = [];
    input.value = "";
    list.replaceChildren();
    pageCount.textContent = "";
    orderHint.hidden = true;
    revokeDownload(download);
  }

  input.addEventListener("change", async () => {
    const selectedFiles = [...(input.files ?? [])];
    const totalBytes = selectedFiles.reduce((total, file) => total + file.size, 0);
    trackEvent("file_selected", {
      toolId: document.body.dataset.toolId,
      inputFormat: tool === "images-to-pdf" ? undefined : "pdf",
      outputFormat: "pdf",
      fileSizeRange: selectedFiles.length ? getFileSizeRange(totalBytes) : undefined,
      fileCount: selectedFiles.length
    });
    clearSelection();
    entries = selectedFiles.map((file) => ({
      file,
      ...(tool === "images-to-pdf" ? { url: URL.createObjectURL(file) } : {})
    }));
    render();
    if (!entries.length) {
      setStatus(status, "Choose files to get started.");
      return;
    }
    if (tool === "merge-pdf" && entries.length < 2) {
      setStatus(status, "Select at least two PDF files to merge.", "error");
      return;
    }
    const limitError = checkPdfSelection(tool, selectedFiles);
    if (limitError) {
      setStatus(status, limitError, "error");
      return;
    }
    setStatus(status, "Selection ready. Files will be processed locally.");
    if (tool === "split-pdf" || tool === "rotate-pdf") {
      pageCount.textContent = "Reading PDF page count…";
      const selectedFile = entries[0].file;
      try {
        const { PDFDocument } = await import("pdf-lib");
        const pdf = await loadPdf(selectedFile, PDFDocument);
        if (entries[0]?.file !== selectedFile) return;
        pageCount.textContent = `This PDF has ${pdf.getPageCount()} page${pdf.getPageCount() === 1 ? "" : "s"}.`;
      } catch (error) {
        if (entries[0]?.file !== selectedFile) return;
        pageCount.textContent = "";
        setStatus(status, error instanceof Error ? error.message : "Could not read this PDF.", "error");
        trackEvent("conversion_failed", {
          toolId: document.body.dataset.toolId,
          inputFormat: "pdf",
          outputFormat: "pdf",
          fileSizeRange: getFileSizeRange(selectedFile.size),
          failureCategory: getFailureCategory(error),
          fileCount: 1
        });
      }
    }
  });

  processButton.addEventListener("click", async () => {
    if (!entries.length) {
      setStatus(status, "Choose files before starting.", "error");
      trackEvent("conversion_failed", {
        toolId: document.body.dataset.toolId,
        outputFormat: "pdf",
        failureCategory: "invalid_file"
      });
      input.focus();
      return;
    }
    if (tool === "merge-pdf" && entries.length < 2) {
      setStatus(status, "Select at least two PDF files to merge.", "error");
      trackEvent("conversion_failed", {
        toolId: document.body.dataset.toolId,
        inputFormat: "pdf",
        outputFormat: "pdf",
        failureCategory: "invalid_file",
        fileCount: entries.length
      });
      return;
    }
    const limitError = checkPdfSelection(tool, entries.map((entry) => entry.file));
    if (limitError) {
      setStatus(status, limitError, "error");
      trackEvent("conversion_failed", {
        toolId: document.body.dataset.toolId,
        inputFormat: tool === "images-to-pdf" ? undefined : "pdf",
        outputFormat: "pdf",
        failureCategory: "size_limit",
        fileCount: entries.length
      });
      return;
    }
    busy = true;
    const selectedEntries = [...entries];
    const startedAt = performance.now();
    const totalBytes = selectedEntries.reduce((total, entry) => total + entry.file.size, 0);
    trackEvent("conversion_started", {
      toolId: document.body.dataset.toolId,
      inputFormat: tool === "images-to-pdf" ? undefined : "pdf",
      outputFormat: "pdf",
      fileSizeRange: getFileSizeRange(totalBytes),
      fileCount: selectedEntries.length
    });
    processButton.disabled = true;
    resetButton.disabled = true;
    input.disabled = true;
    list.querySelectorAll("button").forEach((button) => { button.disabled = true; });
    revokeDownload(download);
    setStatus(status, "Processing in your browser. Large files may take a little while…");
    try {
      const { PDFDocument, degrees } = await import("pdf-lib");
      let bytes;
      let filename;
      if (tool === "images-to-pdf") {
        bytes = await createImagesPdf(selectedEntries, card, PDFDocument, (current, total) => {
          setStatus(status, `Adding image ${current} of ${total}…`);
        });
        filename = "images.pdf";
      } else if (tool === "merge-pdf") {
        bytes = await mergePdfs(selectedEntries, PDFDocument);
        filename = "merged.pdf";
      } else if (tool === "split-pdf") {
        bytes = await splitPdf(selectedEntries[0].file, card.querySelector("[data-page-ranges]").value, PDFDocument);
        filename = `${selectedEntries[0].file.name.replace(/\.pdf$/iu, "") || "document"}-pages.pdf`;
      } else {
        bytes = await rotatePdf(selectedEntries[0].file, Number(card.querySelector("[data-rotation]").value), PDFDocument, degrees);
        filename = `${selectedEntries[0].file.name.replace(/\.pdf$/iu, "") || "document"}-rotated.pdf`;
      }
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      download.dataset.objectUrl = url;
      download.href = url;
      download.download = filename;
      download.hidden = false;
      setStatus(status, "Done — your PDF is ready to download. Your files were not uploaded.", "success");
      trackEvent("conversion_success", {
        toolId: document.body.dataset.toolId,
        inputFormat: tool === "images-to-pdf" ? undefined : "pdf",
        outputFormat: "pdf",
        fileSizeRange: getFileSizeRange(totalBytes),
        fileCount: selectedEntries.length,
        durationMs: performance.now() - startedAt
      });
    } catch (error) {
      setStatus(status, error instanceof Error ? error.message : "PDF processing failed. Check the file and try again.", "error");
      trackEvent("conversion_failed", {
        toolId: document.body.dataset.toolId,
        inputFormat: tool === "images-to-pdf" ? undefined : "pdf",
        outputFormat: "pdf",
        fileSizeRange: getFileSizeRange(totalBytes),
        failureCategory: getFailureCategory(error),
        fileCount: selectedEntries.length,
        durationMs: performance.now() - startedAt
      });
    } finally {
      busy = false;
      processButton.disabled = false;
      resetButton.disabled = false;
      input.disabled = false;
      list.querySelectorAll(".pdf-remove-button, .pdf-row-button").forEach((button) => { button.disabled = false; });
      render();
    }
  });

  resetButton.addEventListener("click", () => {
    if (busy) return;
    clearSelection();
    if (tool === "images-to-pdf") {
      card.querySelector("[data-orientation]").value = "portrait";
      card.querySelector("[data-page-size]").value = "a4";
    }
    if (tool === "split-pdf") card.querySelector("[data-page-ranges]").value = "";
    if (tool === "rotate-pdf") card.querySelector("[data-rotation]").value = "90";
    setStatus(status, "Choose files to get started.");
  });

  window.addEventListener("pagehide", () => {
    for (const entry of entries) if (entry.url) URL.revokeObjectURL(entry.url);
    if (download.dataset.objectUrl) URL.revokeObjectURL(download.dataset.objectUrl);
  }, { once: true });
}

if (typeof document !== "undefined") {
  document.querySelectorAll("[data-pdf-tool]").forEach(installPdfTool);
}
