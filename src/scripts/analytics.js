const EVENT_NAMES = new Set([
  "tool_opened",
  "file_selected",
  "conversion_started",
  "conversion_success",
  "conversion_failed",
  "file_downloaded",
  "batch_conversion_started",
  "batch_conversion_completed",
  "feedback_submitted",
  "client_error",
  "asset_load_failed",
  "page_performance"
]);

const TOOL_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const FORMATS = new Set(["png", "jpg", "jpeg", "webp", "pdf", "csv", "json", "yaml", "xml", "text", "zip"]);
const FAILURE_CATEGORIES = new Set([
  "invalid_file",
  "unsupported_format",
  "size_limit",
  "decode_failed",
  "encode_failed",
  "parse_failed",
  "password_protected",
  "processing_error",
  "runtime_error",
  "resource_load"
]);

function boundedCount(value) {
  return Number.isInteger(value) && value >= 0 && value <= 50 ? value : undefined;
}

export function sanitizeAnalyticsProperties(properties = {}) {
  const safe = {};
  if (typeof properties.toolId === "string" && TOOL_ID_PATTERN.test(properties.toolId)) safe.toolId = properties.toolId;
  if (FORMATS.has(properties.inputFormat)) safe.inputFormat = properties.inputFormat;
  if (FORMATS.has(properties.outputFormat)) safe.outputFormat = properties.outputFormat;
  if (["yes", "no"].includes(properties.feedbackVote)) safe.feedbackVote = properties.feedbackVote;
  if (["lt1mb", "1-10mb", "10-50mb", "gt50mb"].includes(properties.fileSizeRange)) safe.fileSizeRange = properties.fileSizeRange;
  if (FAILURE_CATEGORIES.has(properties.failureCategory)) safe.failureCategory = properties.failureCategory;
  // A built-in preset ID such as "ibps-photo" (never user-entered text).
  if (typeof properties.preset === "string" && properties.preset.length <= 40 && TOOL_ID_PATTERN.test(properties.preset)) safe.preset = properties.preset;

  const fileCount = boundedCount(properties.fileCount);
  const successCount = boundedCount(properties.successCount);
  const failureCount = boundedCount(properties.failureCount);
  if (fileCount !== undefined) safe.fileCount = fileCount;
  if (successCount !== undefined) safe.successCount = successCount;
  if (failureCount !== undefined) safe.failureCount = failureCount;
  if (Number.isFinite(properties.durationMs) && properties.durationMs >= 0 && properties.durationMs <= 86_400_000) {
    safe.durationMs = Math.round(properties.durationMs);
  }
  return safe;
}

export function getFileSizeRange(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return undefined;
  if (bytes < 1024 * 1024) return "lt1mb";
  if (bytes < 10 * 1024 * 1024) return "1-10mb";
  if (bytes < 50 * 1024 * 1024) return "10-50mb";
  return "gt50mb";
}

export function getFailureCategory(error) {
  const message = error instanceof Error ? error.message.toLocaleLowerCase() : "";
  if (/password/u.test(message) || (error instanceof Error && error.name === "PasswordException")) return "password_protected";
  if (/too large|exceed|limit|maximum|pixels|megapixel|dimensions/u.test(message)) return "size_limit";
  if (/format|type|choose a|valid .*file/u.test(message)) return "unsupported_format";
  if (/json|yaml|xml|csv|parse|syntax/u.test(message)) return "parse_failed";
  if (/decode|read|corrupt|damaged/u.test(message)) return "decode_failed";
  if (/encrypt|password/u.test(message)) return "password_protected";
  if (/encode|canvas|output/u.test(message)) return "encode_failed";
  if (/invalid|empty|enter|select|choose/u.test(message)) return "invalid_file";
  return "processing_error";
}

const MAX_PENDING_EVENTS = 50;
const PROVIDER_WAIT_MS = 10_000;
const pendingEvents = [];
let flushTimer;

function configuredProvider() {
  return globalThis.document?.querySelector('meta[name="zeftora-analytics"]')?.dataset.provider ?? "none";
}

/** Returns the provider's send function, or undefined while it is still loading. */
function providerSender(provider) {
  if (provider === "umami" && typeof globalThis.umami?.track === "function") {
    return (name, properties) => globalThis.umami.track(name, properties);
  }
  if (provider === "custom" && typeof globalThis.zeftoraAnalyticsProvider === "function") {
    return (name, properties) => globalThis.zeftoraAnalyticsProvider(name, properties);
  }
  return undefined;
}

function send(sender, event) {
  try {
    const result = sender(event.name, event.properties);
    if (result && typeof result.then === "function") {
      Promise.resolve(result).catch((error) => {
        console.warn("Analytics provider failed; the tool operation will continue.", error);
      });
    }
  } catch (error) {
    console.warn("Analytics provider failed; the tool operation will continue.", error);
  }
}

/**
 * Events fired before the provider's script has loaded (for example
 * tool_opened during page start-up) wait briefly, then are sent in order.
 * If the provider never loads (blocked by an ad blocker), they are dropped.
 */
function schedulePendingFlush(provider) {
  if (flushTimer || typeof globalThis.setInterval !== "function") return;
  const startedAt = Date.now();
  flushTimer = globalThis.setInterval(() => {
    const sender = providerSender(provider);
    if (sender) {
      for (const event of pendingEvents.splice(0)) send(sender, event);
    }
    if (sender || Date.now() - startedAt > PROVIDER_WAIT_MS) {
      pendingEvents.length = 0;
      globalThis.clearInterval(flushTimer);
      flushTimer = undefined;
    }
  }, 250);
}

function debugEnabled() {
  try {
    return globalThis.localStorage?.getItem("zeftora-analytics-debug") === "1";
  } catch {
    return false;
  }
}

/**
 * Records a tool event. Only allowlisted, non-identifying properties are kept
 * (see sanitizeAnalyticsProperties). Never throws: a failing or missing
 * analytics provider must not interrupt a conversion.
 */
export function trackEvent(name, properties = {}) {
  if (!EVENT_NAMES.has(name)) return false;
  const safeProperties = sanitizeAnalyticsProperties(properties);
  const event = { name, properties: safeProperties };

  try {
    if (typeof globalThis.window?.dispatchEvent === "function" && typeof globalThis.CustomEvent === "function") {
      globalThis.window.dispatchEvent(new CustomEvent("zeftora:analytics", { detail: event }));
    }
    if (debugEnabled()) console.info("[analytics]", name, safeProperties);
  } catch (error) {
    console.warn("Analytics event listener failed.", error);
  }

  const provider = configuredProvider();
  if (provider === "none") return true;
  const sender = providerSender(provider);
  if (sender) {
    send(sender, event);
  } else if (pendingEvents.length < MAX_PENDING_EVENTS) {
    pendingEvents.push(event);
    schedulePendingFlush(provider);
  }
  return true;
}
