import assert from "node:assert/strict";
import test from "node:test";
import { trackEvent } from "../src/scripts/analytics.js";

function useProvider(provider) {
  globalThis.document = { querySelector: () => ({ dataset: { provider } }) };
}

test("events wait for a slow-loading provider and are then sent in order", async () => {
  useProvider("umami");
  delete globalThis.umami;
  trackEvent("tool_opened", { toolId: "merge-pdf" });
  trackEvent("conversion_started", { toolId: "merge-pdf", inputFormat: "pdf", outputFormat: "pdf", fileCount: 2, filename: "secret.pdf" });
  const received = [];
  globalThis.umami = { track: (name, data) => received.push([name, data]) };
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.deepEqual(received, [
    ["tool_opened", { toolId: "merge-pdf" }],
    ["conversion_started", { toolId: "merge-pdf", inputFormat: "pdf", outputFormat: "pdf", fileCount: 2 }]
  ]);
  trackEvent("conversion_success", { toolId: "merge-pdf" });
  assert.equal(received.at(-1)[0], "conversion_success", "once loaded, events are sent immediately");
});

test("a failing provider never throws into the tool", async () => {
  useProvider("custom");
  globalThis.zeftoraAnalyticsProvider = () => { throw new Error("network down"); };
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(trackEvent("conversion_failed", { toolId: "png-to-jpg" }), true);
    globalThis.zeftoraAnalyticsProvider = () => Promise.reject(new Error("rejected"));
    assert.equal(trackEvent("conversion_failed", { toolId: "png-to-jpg" }), true);
    await new Promise((resolve) => setTimeout(resolve, 10));
  } finally {
    console.warn = originalWarn;
  }
  assert.equal(trackEvent("not_an_event", {}), false, "unknown event names are ignored");
});

test("with no provider configured nothing is sent", () => {
  useProvider("none");
  let called = false;
  globalThis.umami = { track: () => { called = true; } };
  trackEvent("tool_opened", { toolId: "merge-pdf" });
  assert.equal(called, false);
});
