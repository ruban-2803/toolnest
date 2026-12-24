// Post-build health check for the generated site in dist/.
// Run with: npm run check:dist   (after npm run build)
// Fails (exit code 1) when the build has broken internal links, links to
// missing #anchors, sitemap URLs without a page, redirects to missing pages,
// or pages that lost their canonical URL, Search Console tag or analytics beacon.
import { readFile, readdir, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { SITE_ORIGIN } from "../src/config/site.js";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const problems = [];

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map((entry) => {
    const full = `${directory}${entry.name}`;
    return entry.isDirectory() ? walk(`${full}/`) : [full];
  }));
  return nested.flat();
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** Maps a site path such as /tools/merge-pdf/ to the file Cloudflare would serve. */
async function resolvePath(pathname) {
  const clean = decodeURIComponent(pathname);
  if (clean.endsWith("/")) return (await exists(`${dist}${clean.slice(1)}index.html`)) ? `${dist}${clean.slice(1)}index.html` : null;
  if (await exists(`${dist}${clean.slice(1)}`)) return `${dist}${clean.slice(1)}`;
  if (await exists(`${dist}${clean.slice(1)}/index.html`)) return `${dist}${clean.slice(1)}/index.html`;
  return null;
}

const files = await walk(dist);
const htmlFiles = files.filter((file) => file.endsWith(".html"));
const idCache = new Map();
async function idsIn(file) {
  if (!idCache.has(file)) {
    const html = await readFile(file, "utf8");
    idCache.set(file, new Set([...html.matchAll(/\sid="([^"]+)"/gu)].map((match) => match[1])));
  }
  return idCache.get(file);
}

for (const file of htmlFiles) {
  const html = await readFile(file, "utf8");
  const page = `/${file.slice(dist.length)}`;
  const isRedirectStub = /http-equiv="refresh"/u.test(html);
  if (!isRedirectStub) {
    if (!html.includes('name="google-site-verification"')) problems.push(`${page}: missing Search Console verification tag`);
    if (!html.includes("static.cloudflareinsights.com/beacon.min.js")) problems.push(`${page}: missing Cloudflare Web Analytics beacon`);
    const noindex = /<meta name="robots" content="noindex/u.test(html);
    if (!noindex && !/<link rel="canonical" href="https:\/\/[^"]+"/u.test(html)) problems.push(`${page}: missing canonical URL`);
    if (!/<title>[^<]{10,}<\/title>/u.test(html)) problems.push(`${page}: missing or very short <title>`);
    if (!/<meta name="description" content="[^"]{50,}"/u.test(html)) problems.push(`${page}: missing or very short meta description`);
  }
  for (const [, href] of html.matchAll(/\shref="([^"]+)"/gu)) {
    if (!href.startsWith("/") || href.startsWith("//")) continue;
    const url = new URL(href, SITE_ORIGIN);
    const target = await resolvePath(url.pathname);
    if (!target) {
      problems.push(`${page}: broken link to ${href}`);
      continue;
    }
    if (url.hash && target.endsWith(".html") && !(await idsIn(target)).has(url.hash.slice(1))) {
      problems.push(`${page}: link to missing anchor ${href}`);
    }
  }
}

const sitemap = await readFile(`${dist}sitemap.xml`, "utf8");
const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/gu)].map((match) => match[1]);
for (const loc of sitemapUrls) {
  const url = new URL(loc);
  if (url.origin !== SITE_ORIGIN) problems.push(`sitemap: ${loc} is not on ${SITE_ORIGIN}`);
  const target = await resolvePath(url.pathname);
  if (!target) problems.push(`sitemap: ${loc} has no page`);
  else if (/http-equiv="refresh"|content="noindex/u.test(await readFile(target, "utf8"))) problems.push(`sitemap: ${loc} is a redirect or noindex page`);
}

const redirects = await readFile(`${dist}_redirects`, "utf8").catch(() => "");
if (!redirects) problems.push("dist/_redirects is missing");
for (const line of redirects.split("\n")) {
  if (!line.trim() || line.startsWith("#")) continue;
  const [, to, status] = line.trim().split(/\s+/u);
  if (status !== "301") problems.push(`_redirects: "${line}" is not a 301`);
  if (!(await resolvePath(to))) problems.push(`_redirects: "${line}" points to a missing page`);
}

const robots = await readFile(`${dist}robots.txt`, "utf8").catch(() => "");
if (!robots.includes(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`)) problems.push("robots.txt does not point to the sitemap");
if (!(await exists(`${dist}404.html`))) problems.push("dist/404.html is missing");

if (problems.length) {
  console.error(`✗ ${problems.length} problem(s) found in dist/:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(`✓ dist/ looks healthy: ${htmlFiles.length} HTML files, ${sitemapUrls.length} sitemap URLs, redirects and links all resolve.`);
