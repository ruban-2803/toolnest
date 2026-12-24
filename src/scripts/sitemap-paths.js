// Pages that exist in the build but must not be listed in the sitemap.
const EXCLUDED_ROUTES = new Set(["/404/"]);

export function formatSitemapPath(file) {
  const route = file.replace(/^\.\//, "").replace(/\.astro$/, "").replace(/\/index$/, "");
  return route === "index" ? "/" : `/${route}/`;
}

export function isSitemapRoute(path) {
  return !EXCLUDED_ROUTES.has(path);
}
