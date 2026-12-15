const root = document.documentElement;
root.classList.add("has-js");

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
