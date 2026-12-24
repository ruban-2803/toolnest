// Photo and signature requirements for common Indian exam application forms.
// Exams change these between notifications: every value only pre-fills editable fields,
// and the page tells candidates to confirm against their official notification.
// When updating, also update EXAM_PRESETS_CHECKED.

export const EXAM_PRESETS_CHECKED = "December 2026";

/**
 * width/height: output pixels. minKB/maxKB: allowed file size.
 * dpi (optional): written into the JPG so the pixel size matches the centimetre size a notice gives.
 */
export const EXAM_PRESETS = [
  { id: "ibps-photo", group: "IBPS (PO, Clerk, RRB, SO)", label: "IBPS photograph", width: 200, height: 230, minKB: 20, maxKB: 50 },
  { id: "ibps-signature", group: "IBPS (PO, Clerk, RRB, SO)", label: "IBPS signature", width: 140, height: 60, minKB: 10, maxKB: 20 },
  { id: "ibps-thumb", group: "IBPS (PO, Clerk, RRB, SO)", label: "IBPS left thumb impression", width: 240, height: 240, minKB: 20, maxKB: 50, dpi: 200 },
  { id: "ibps-declaration", group: "IBPS (PO, Clerk, RRB, SO)", label: "IBPS handwritten declaration", width: 800, height: 400, minKB: 50, maxKB: 100, dpi: 200 },
  { id: "ssc-photo", group: "SSC", label: "SSC photograph (3.5 × 4.5 cm)", width: 350, height: 450, minKB: 20, maxKB: 50, dpi: 254,
    note: "SSC CGL now captures the photograph live in the application; use this for SSC forms that still ask for an upload." },
  { id: "ssc-signature", group: "SSC", label: "SSC signature (4.0 × 2.0 cm)", width: 400, height: 200, minKB: 10, maxKB: 20, dpi: 254,
    note: "SSC notices have described the signature size differently; check the dimensions in yours." },
  { id: "upsc-photo", group: "UPSC", label: "UPSC photograph", width: 400, height: 500, minKB: 20, maxKB: 200,
    note: "UPSC has allowed 350–1000 pixels per side; recent guidance mentions 350–500. 400 × 500 fits both." },
  { id: "upsc-signature", group: "UPSC", label: "UPSC signature", width: 500, height: 350, minKB: 20, maxKB: 100,
    note: "UPSC has allowed 350–1000 pixels per side; recent guidance mentions 350–500. 500 × 350 fits both." },
  { id: "neet-photo", group: "NEET UG (NTA)", label: "NEET passport-size photograph", width: 350, height: 450, minKB: 10, maxKB: 200,
    note: "NTA sets a file size but no pixel size; 350 × 450 matches a 3.5 × 4.5 cm passport photo." },
  { id: "neet-signature", group: "NEET UG (NTA)", label: "NEET signature", width: 400, height: 200, minKB: 10, maxKB: 30,
    note: "Published signature limits have varied (from 4–30 KB to 10–100 KB); 10–30 KB satisfies all of them." }
];

export const EXAM_LIMITS = { minDimension: 50, maxDimension: 2000, maxKB: 2000 };

export function getExamPreset(id) {
  return EXAM_PRESETS.find((preset) => preset.id === id);
}

/** Validates custom settings; returns an error message or null. */
export function validateExamSettings({ width, height, minKB, maxKB }) {
  const { minDimension, maxDimension } = EXAM_LIMITS;
  for (const value of [width, height]) {
    if (!Number.isInteger(value) || value < minDimension || value > maxDimension) {
      return `Enter a width and height from ${minDimension} to ${maxDimension.toLocaleString("en")} pixels.`;
    }
  }
  if (!Number.isFinite(maxKB) || maxKB < 5 || maxKB > EXAM_LIMITS.maxKB) return `Enter a maximum size from 5 to ${EXAM_LIMITS.maxKB.toLocaleString("en")} KB.`;
  if (!Number.isFinite(minKB) || minKB < 0) return "Enter a minimum size of 0 KB or more.";
  if (minKB * 1024 >= maxKB * 1000) return "The minimum size must be smaller than the maximum size.";
  return null;
}
