export function formatSitemapPath(file) {
  const route = file.replace(/^\.\//, "").replace(/\.astro$/, "").replace(/\/index$/, "");
  return route === "index" ? "/" : `/${route}/`;
}
