import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { compressPdf } from "./pdf-tools.js";
import { getFailureCategory, getFileSizeRange, trackEvent } from "./analytics.js";

const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_RASTER_PAGES = 20;
const MAX_PAGE_DIMENSION = 4000;

function setStatus(status, message, state = "") {
  status.textContent = message;
  status.className = `converter-status${state ? ` ${state}` : ""}`;
}

function formatSize(bytes) {
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function revokeDownload(link) {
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

function installUtility(card) {
  const mode = card.dataset.pdfUtility;
  const input = card.querySelector('input[type="file"]');
  const selectedFile = card.querySelector("[data-selected-file]");
  const processButton = card.querySelector("[data-process]");
  const resetButton = card.querySelector("[data-reset]");
  const status = card.querySelector("[data-status]");
  const download = card.querySelector("[data-download]");
  const results = card.querySelector("[data-results]");
  let busy = false;

  input.addEventListener("change", () => {
    revokeDownload(download);
    clearResults(results);
    const file = input.files?.[0];
    trackEvent("file_selected", {
      toolId: document.body.dataset.toolId,
      inputFormat: "pdf",
      outputFormat: mode === "pdf-to-jpg" ? "jpg" : "pdf",
      fileSizeRange: file ? getFileSizeRange(file.size) : undefined,
      fileCount: file ? 1 : 0
    });
    selectedFile.textContent = file ? `${file.name} · ${formatSize(file.size)}` : "No PDF selected";
    if (!file) {
      setStatus(status, "Choose a PDF to get started.");
      return;
    }
    if (file.type !== "application/pdf" && !/\.pdf$/iu.test(file.name)) {
      setStatus(status, "Choose a PDF file.", "error");
      trackEvent("conversion_failed", {
        toolId: document.body.dataset.toolId,
        inputFormat: "pdf",
        outputFormat: mode === "pdf-to-jpg" ? "jpg" : "pdf",
        failureCategory: "unsupported_format",
        fileCount: 1
      });
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setStatus(status, "This PDF is larger than the 50 MB limit.", "error");
      trackEvent("conversion_failed", {
        toolId: document.body.dataset.toolId,
        inputFormat: "pdf",
        outputFormat: mode === "pdf-to-jpg" ? "jpg" : "pdf",
        fileSizeRange: getFileSizeRange(file.size),
        failureCategory: "size_limit",
        fileCount: 1
      });
      return;
    }
    setStatus(status, "PDF ready. Processing stays in your browser.");
  });

  processButton.addEventListener("click", async () => {
    const file = input.files?.[0];
    if (!file) {
      setStatus(status, "Choose a PDF before processing.", "error");
      trackEvent("conversion_failed", {
        toolId: document.body.dataset.toolId,
        outputFormat: mode === "pdf-to-jpg" ? "jpg" : "pdf",
        failureCategory: "invalid_file"
      });
      input.focus();
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setStatus(status, "This PDF is larger than the 50 MB limit.", "error");
      trackEvent("conversion_failed", {
        toolId: document.body.dataset.toolId,
        inputFormat: "pdf",
        outputFormat: mode === "pdf-to-jpg" ? "jpg" : "pdf",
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
    clearResults(results);
    setStatus(status, "Reading and processing the PDF locally…");
    const startedAt = performance.now();
    trackEvent("conversion_started", {
      toolId: document.body.dataset.toolId,
      inputFormat: "pdf",
      outputFormat: mode === "pdf-to-jpg" ? "jpg" : "pdf",
      fileSizeRange: getFileSizeRange(file.size),
      fileCount: 1
    });
    let pdfDocument;

    try {
      if (mode === "compress-pdf") {
        const { PDFDocument } = await import("pdf-lib");
        const output = await compressPdf(file, PDFDocument);
        const blob = new Blob([output], { type: "application/pdf" });
        const url = URL.createObjectURL(blob);
        download.dataset.objectUrl = url;
        download.href = url;
        download.download = `${file.name.replace(/\.pdf$/iu, "") || "document"}-compressed.pdf`;
        download.hidden = false;
        const change = Math.round((1 - blob.size / file.size) * 100);
        setStatus(status, `PDF optimized: ${formatSize(file.size)} → ${formatSize(blob.size)} (${change > 0 ? `${change}% smaller` : "already compact or larger after rewriting"}).`, "success");
        trackEvent("conversion_success", {
          toolId: document.body.dataset.toolId,
          inputFormat: "pdf",
          outputFormat: "pdf",
          fileSizeRange: getFileSizeRange(file.size),
          fileCount: 1,
          durationMs: performance.now() - startedAt
        });
      } else {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
        const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
        pdfDocument = await task.promise;
        if (pdfDocument.numPages > MAX_RASTER_PAGES) {
          const pageCount = pdfDocument.numPages;
          throw new Error(`This PDF has ${pageCount} pages. Convert PDFs with ${MAX_RASTER_PAGES} pages or fewer per run.`);
        }

        const quality = Number(card.querySelector("[data-quality]").value);
        const pageCount = pdfDocument.numPages;
        for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
          setStatus(status, `Rendering page ${pageNumber} of ${pageCount}…`);
          const page = await pdfDocument.getPage(pageNumber);
          const baseViewport = page.getViewport({ scale: 1 });
          const scale = Math.min(1.5, MAX_PAGE_DIMENSION / Math.max(baseViewport.width, baseViewport.height));
          const viewport = page.getViewport({ scale });
          const canvas = globalThis.document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          const context = canvas.getContext("2d");
          if (!context) throw new Error(`Could not create an image canvas for page ${pageNumber}.`);
          await page.render({ canvasContext: context, viewport }).promise;
          const blob = canvas.convertToBlob
            ? await canvas.convertToBlob({ type: "image/jpeg", quality })
            : await new Promise((resolve, reject) => {
                canvas.toBlob((result) => result ? resolve(result) : reject(new Error(`Could not encode page ${pageNumber}.`)), "image/jpeg", quality);
              });
          page.cleanup();
          const url = URL.createObjectURL(blob);
          const section = document.createElement("article");
          section.className = "pdf-jpg-page";
          const preview = document.createElement("img");
          preview.src = url;
          preview.alt = `Preview of page ${pageNumber}`;
          preview.dataset.objectUrl = url;
          const link = document.createElement("a");
          link.className = "small-primary";
          link.href = url;
          link.download = `${file.name.replace(/\.pdf$/iu, "") || "document"}-page-${String(pageNumber).padStart(2, "0")}.jpg`;
          link.textContent = `Download page ${pageNumber}`;
          section.append(preview, link);
          results.append(section);
          if ("width" in canvas) {
            canvas.width = 1;
            canvas.height = 1;
          }
          await new Promise((resolve) => requestAnimationFrame(resolve));
        }
        await pdfDocument.destroy();
        setStatus(status, `${pageCount} page${pageCount === 1 ? "" : "s"} converted to JPG. Download each page below.`, "success");
        trackEvent("conversion_success", {
          toolId: document.body.dataset.toolId,
          inputFormat: "pdf",
          outputFormat: "jpg",
          fileSizeRange: getFileSizeRange(file.size),
          fileCount: pageCount,
          durationMs: performance.now() - startedAt
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "PDF processing failed. Check the file and try again.";
      setStatus(status, message.includes("Could not read") ? message : `Could not process "${file.name}". ${message}`, "error");
      clearResults(results);
      trackEvent("conversion_failed", {
        toolId: document.body.dataset.toolId,
        inputFormat: "pdf",
        outputFormat: mode === "pdf-to-jpg" ? "jpg" : "pdf",
        fileSizeRange: getFileSizeRange(file.size),
        failureCategory: getFailureCategory(error),
        fileCount: 1,
        durationMs: performance.now() - startedAt
      });
    } finally {
      if (pdfDocument) {
        await pdfDocument.destroy().catch((error) => console.warn("Could not release PDF rendering resources.", error));
      }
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
    clearResults(results);
    revokeDownload(download);
  });

  window.addEventListener("pagehide", () => {
    revokeDownload(download);
    clearResults(results);
  }, { once: true });
}

if (typeof document !== "undefined") {
  document.querySelectorAll("[data-pdf-utility]").forEach(installUtility);
}
