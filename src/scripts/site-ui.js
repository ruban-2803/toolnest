import { trackEvent } from "./analytics.js";
import { clearRecentTools, readRecentTools, recordRecentTool } from "./recent-tools.js";

const root = document.documentElement;
root.classList.add("has-js");
const toolId = document.body.dataset.toolId;

if (toolId) {
  recordRecentTool(toolId);
  trackEvent("tool_opened", { toolId });
}

const menuButton = document.querySelector(".mobile-menu-toggle");
const navigation = document.querySelector("#primary-navigation");
const mobileNavigation = window.matchMedia("(max-width: 980px)");

function closeNavigation() {
  if (!menuButton || !navigation) return;
  menuButton.setAttribute("aria-expanded", "false");
  menuButton.setAttribute("aria-label", "Open navigation");
  navigation.hidden = mobileNavigation.matches;
}

function syncNavigation() {
  if (!menuButton || !navigation) return;
  if (mobileNavigation.matches) {
    navigation.hidden = menuButton.getAttribute("aria-expanded") !== "true";
  } else {
    navigation.hidden = false;
    menuButton.setAttribute("aria-expanded", "false");
  }
}

menuButton?.addEventListener("click", () => {
  const isExpanded = menuButton.getAttribute("aria-expanded") === "true";
  menuButton.setAttribute("aria-expanded", String(!isExpanded));
  menuButton.setAttribute("aria-label", isExpanded ? "Open navigation" : "Close navigation");
  syncNavigation();
});

navigation?.addEventListener("click", (event) => {
  if (event.target instanceof HTMLAnchorElement) closeNavigation();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeNavigation();
});

mobileNavigation.addEventListener("change", syncNavigation);
syncNavigation();

const themeButton = document.querySelector(".theme-toggle");
const themeColor = document.querySelector('meta[name="theme-color"]');
const isDarkTheme = root.dataset.theme === "dark";
themeButton?.setAttribute("aria-pressed", String(isDarkTheme));
themeButton?.setAttribute("aria-label", `Switch to ${isDarkTheme ? "light" : "dark"} theme`);
if (themeColor) themeColor.content = isDarkTheme ? "#0c1020" : "#f6f7fc";

themeButton?.addEventListener("click", () => {
  const isDark = root.dataset.theme !== "dark";
  if (isDark) root.dataset.theme = "dark";
  else delete root.dataset.theme;
  themeButton.setAttribute("aria-pressed", String(isDark));
  themeButton.setAttribute("aria-label", `Switch to ${isDark ? "light" : "dark"} theme`);
  if (themeColor) themeColor.content = isDark ? "#0c1020" : "#f6f7fc";
  try {
    localStorage.setItem("zeftora-theme", isDark ? "dark" : "light");
  } catch (error) {
    console.warn("Unable to save the theme preference.", error);
  }
});

const recentSection = document.querySelector("[data-recent-tools]");
const recentList = recentSection?.querySelector("[data-recent-list]");
const recentStatus = recentSection?.querySelector("[data-recent-status]");
const recentClearButton = recentSection?.querySelector("[data-clear-recent]");

function renderRecentTools() {
  if (!recentSection || !recentList) return;
  const links = new Map([...document.querySelectorAll("[data-searchable-tool][data-tool-id]")]
    .map((link) => [link.dataset.toolId, link]));
  const recent = readRecentTools().filter((entry) => links.has(entry.id));
  recentList.replaceChildren();
  for (const entry of recent) {
    const source = links.get(entry.id);
    const card = document.createElement("a");
    card.className = "converter-tile recent-tool-tile";
    card.href = source.href;

    const category = document.createElement("span");
    category.className = "converter-format";
    category.textContent = "RECENTLY USED";
    const title = document.createElement("strong");
    title.textContent = source.querySelector("strong")?.textContent ?? "Open tool";
    const description = document.createElement("span");
    description.textContent = "Open this tool again.";
    card.append(category, title, description);
    recentList.append(card);
  }
  recentSection.dataset.hasHistory = String(recent.length > 0);
  recentSection.hidden = recent.length === 0 || Boolean(document.querySelector("#tool-search-input")?.value.trim());
  if (recentStatus) recentStatus.textContent = `${recent.length} recently used ${recent.length === 1 ? "tool" : "tools"}. Stored in this browser only.`;
}

if (recentSection && recentList) {
  renderRecentTools();
  recentClearButton?.addEventListener("click", () => {
    clearRecentTools();
    renderRecentTools();
    if (recentStatus) recentStatus.textContent = "Recent tool history cleared.";
  });
}

document.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const download = event.target.closest("a[download]");
  if (!download || download.hidden || !toolId) return;
  trackEvent("file_downloaded", { toolId });
}, true);

// Lightweight error monitoring: report that something failed (never the
// error message, which could contain file names), at most a few times per page.
const MAX_ERROR_EVENTS_PER_PAGE = 5;
let errorEventsSent = 0;
function reportError(name, failureCategory) {
  if (errorEventsSent >= MAX_ERROR_EVENTS_PER_PAGE) return;
  errorEventsSent += 1;
  trackEvent(name, { toolId, failureCategory });
}

window.addEventListener("error", (event) => {
  const target = event.target;
  if (target instanceof HTMLScriptElement || target instanceof HTMLLinkElement || target instanceof HTMLImageElement) {
    // Ignore blob: previews and blocked third-party analytics scripts (ad blockers).
    const source = target.getAttribute("src") ?? target.getAttribute("href") ?? "";
    if (source.startsWith("blob:") || /cloudflareinsights|umami/u.test(source)) return;
    reportError("asset_load_failed", "resource_load");
    return;
  }
  reportError("client_error", "runtime_error");
}, true);

window.addEventListener("unhandledrejection", () => reportError("client_error", "runtime_error"));

window.addEventListener("load", () => {
  window.setTimeout(() => {
    const navigationEntry = performance.getEntriesByType("navigation")[0];
    if (navigationEntry?.loadEventEnd) {
      trackEvent("page_performance", { toolId, durationMs: navigationEntry.loadEventEnd });
    }
  }, 0);
}, { once: true });
