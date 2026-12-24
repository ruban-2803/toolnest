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

export function trackEvent(name, properties = {}) {
  if (!EVENT_NAMES.has(name)) return false;
  const safeProperties = sanitizeAnalyticsProperties(properties);
  const event = { name, properties: safeProperties };

  try {
    if (typeof globalThis.window?.dispatchEvent === "function" && typeof globalThis.CustomEvent === "function") {
      globalThis.window.dispatchEvent(new CustomEvent("zeftora:analytics", { detail: event }));
    }
  } catch (error) {
    console.warn("Analytics event listener failed.", error);
  }

  const provider = globalThis.document?.querySelector('meta[name="zeftora-analytics"]')?.dataset.provider ?? "none";
  try {
    let result;
    if (provider === "umami" && typeof globalThis.umami?.track === "function") {
      result = globalThis.umami.track(name, safeProperties);
    } else if (provider === "custom" && typeof globalThis.zeftoraAnalyticsProvider === "function") {
      result = globalThis.zeftoraAnalyticsProvider(name, safeProperties);
    }
    if (result && typeof result.then === "function") {
      Promise.resolve(result).catch((error) => {
        console.warn("Analytics provider failed; the tool operation will continue.", error);
      });
    }
  } catch (error) {
    console.warn("Analytics provider failed; the tool operation will continue.", error);
  }
  return true;
}
