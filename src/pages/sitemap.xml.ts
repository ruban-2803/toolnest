import type { APIRoute } from "astro";

const routeFiles = Object.keys(import.meta.glob("./**/*.astro"));

export const GET: APIRoute = ({ site }) => {
  if (!site) {
    throw new Error("Set the Astro site URL to generate the sitemap.");
  }

  const paths = routeFiles.map((file) => {
    const route = file.replace(/^\.\//, "").replace(/\.astro$/, "").replace(/\/index$/, "");
    return route === "index" ? "/" : `/${route}/`;
  });
  const urls = paths.map((path) => `  <url><loc>${new URL(path, site).href}</loc></url>`).join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8"
    }
  });
};
