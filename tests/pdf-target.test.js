import assert from "node:assert/strict";
import test from "node:test";
import { estimatePageBytes, parsePdfTargetKB, pdfOverheadBytes, planPdfRaster, startDpi } from "../src/scripts/pdf-target.js";

test("page size estimate matches the measurements at the ends and grows in between", () => {
  const page = { low: 20_000, high: 100_000 };
  assert.equal(Math.round(estimatePageBytes(page, 0.3)), 20_000);
  assert.equal(Math.round(estimatePageBytes(page, 0.85)), 100_000);
  const middle = estimatePageBytes(page, 0.6);
  assert.ok(middle > 20_000 && middle < 100_000);
});

test("planner keeps high quality when everything fits, and suggests a sharper DPI when there is room", () => {
  assert.deepEqual(planPdfRaster({ pages: [{ low: 30_000, high: 150_000 }], targetBytes: 200_000, dpi: 150 }), { quality: 0.85 });
  const roomy = planPdfRaster({ pages: [{ low: 10_000, high: 40_000 }], targetBytes: 200_000, dpi: 150 });
  assert.equal(roomy.quality, 0.85);
  assert.equal(roomy.sharperDpi, 200, "capped at the maximum DPI");
});

test("a middle measurement corrects the estimate between low and high", () => {
  const twoPoint = estimatePageBytes({ low: 40_000, high: 105_000 }, 0.6);
  const threePoint = estimatePageBytes({ low: 40_000, mid: 50_000, high: 105_000 }, 0.6);
  assert.equal(Math.round(threePoint), 50_000);
  assert.ok(twoPoint > threePoint);
  const between = estimatePageBytes({ low: 40_000, mid: 50_000, high: 105_000 }, 0.75);
  assert.ok(between > 50_000 && between < 105_000);
});

test("planner picks the highest quality that fits the budget", () => {
  const pages = Array.from({ length: 4 }, () => ({ low: 20_000, high: 120_000 }));
  const targetBytes = 200_000;
  const plan = planPdfRaster({ pages, targetBytes, dpi: 150 });
  assert.ok(plan.quality > 0.3 && plan.quality < 0.85);
  const predicted = pages.reduce((sum, page) => sum + estimatePageBytes(page, plan.quality), 0) + pdfOverheadBytes(4);
  assert.ok(predicted <= targetBytes && predicted > targetBytes * 0.9);
});

test("planner lowers the DPI when even low quality is too big", () => {
  const plan = planPdfRaster({ pages: [{ low: 400_000, high: 1_500_000 }], targetBytes: 100_000, dpi: 150 });
  assert.ok(plan.dpi < 150 && plan.dpi >= 50, `got ${plan.dpi}`);
  assert.ok(plan.dpi < 150 * Math.sqrt(100_000 / 400_000) + 1, "about the square-root estimate");
});

test("planner gives up below the minimum DPI", () => {
  assert.deepEqual(planPdfRaster({ pages: [{ low: 400_000, high: 900_000 }], targetBytes: 100_000, dpi: 50 }), { impossible: true });
  assert.deepEqual(planPdfRaster({ pages: Array(200).fill({ low: 1, high: 2 }), targetBytes: 20_000, dpi: 150 }), { impossible: true });
});

test("start DPI depends on the space per page", () => {
  assert.equal(startDpi(1_000_000, 1), 200);
  assert.equal(startDpi(200_000, 1), 150);
  assert.equal(startDpi(200_000, 10), 80);
});

test("target sizes are validated", () => {
  assert.equal(parsePdfTargetKB("200"), 200);
  assert.throws(() => parsePdfTargetKB("5"), /from 20 to 50,000 KB/u);
});
