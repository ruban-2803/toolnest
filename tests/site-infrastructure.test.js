import assert from "node:assert/strict";
import test from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { getFailureCategory, getFileSizeRange, sanitizeAnalyticsProperties } from "../src/scripts/analytics.js";
import { addRecentTool, MAX_RECENT_TOOLS, normalizeRecentTools } from "../src/scripts/recent-tools.js";
import { formatSitemapPath, isSitemapRoute } from "../src/scripts/sitemap-paths.js";
import { buildRedirectsFile, REDIRECTS } from "../src/config/redirects.js";
import { CLOUDFLARE_BEACON_TOKEN, GOOGLE_SITE_VERIFICATION } from "../src/config/site.js";

const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));

async function findFiles(directory, extension) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(entries.map((entry) => {
    const fullPath = `${directory}/${entry.name}`;
    return entry.isDirectory() ? findFiles(fullPath, extension) : entry.name.endsWith(extension) ? [fullPath] : [];
  }));
  return files.flat();
}

test("analytics accepts only allowlisted, non-identifying properties", () => {
  const properties = sanitizeAnalyticsProperties({
    toolId: "png-to-jpg",
    inputFormat: "png",
    outputFormat: "jpg",
    fileSizeRange: "1-10mb",
    fileCount: 2,
    filename: "private-name.png",
    content: "private text",
    exactBytes: 12345,
    email: "private@example.test"
  });

  assert.deepEqual(properties, {
    toolId: "png-to-jpg",
    inputFormat: "png",
    outputFormat: "jpg",
    fileSizeRange: "1-10mb",
    fileCount: 2
  });
});

test("analytics keeps preset IDs but drops free text in their place", () => {
  assert.deepEqual(sanitizeAnalyticsProperties({ preset: "ibps-photo" }), { preset: "ibps-photo" });
  assert.deepEqual(sanitizeAnalyticsProperties({ preset: "My Photo.jpg" }), {});
  assert.deepEqual(sanitizeAnalyticsProperties({ preset: "x".repeat(41) }), {});
});

test("analytics buckets file sizes and classifies common failures", () => {
  assert.equal(getFileSizeRange(1024), "lt1mb");
  assert.equal(getFileSizeRange(2 * 1024 * 1024), "1-10mb");
  assert.equal(getFileSizeRange(12 * 1024 * 1024), "10-50mb");
  assert.equal(getFileSizeRange(51 * 1024 * 1024), "gt50mb");
  assert.equal(getFailureCategory(new Error("Invalid JSON syntax")), "parse_failed");
});

test("recent tool history validates IDs, deduplicates, sorts, and caps entries", () => {
  const source = [
    { id: "png-to-jpg", timestamp: 2 },
    { id: "merge-pdf", timestamp: 3 },
    { id: "../unsafe", timestamp: 4 },
    ...Array.from({ length: MAX_RECENT_TOOLS + 2 }, (_, index) => ({
      id: `tool-${index}`,
      timestamp: index + 10
    })),
    { id: "png-to-jpg", timestamp: 20 }
  ];

  const normalized = normalizeRecentTools(source);
  assert.equal(normalized.length, MAX_RECENT_TOOLS);
  assert.equal(normalized[0].id, "png-to-jpg");
  assert.equal(normalized[0].timestamp, 20);
  assert.ok(normalized.every(({ id, timestamp }) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(id) && timestamp > 0));
});

test("adding a recent tool moves it to the front without storing other data", () => {
  const entries = addRecentTool([{ id: "merge-pdf", timestamp: 10 }], "word-counter", 20);
  assert.deepEqual(entries, [
    { id: "word-counter", timestamp: 20 },
    { id: "merge-pdf", timestamp: 10 }
  ]);
});

test("static internal links resolve to a page, public asset, or configured redirect", async () => {
  const [pageFiles, sourceFiles, publicFiles, config] = await Promise.all([
    findFiles(`${repositoryRoot}/src/pages`, ".astro"),
    findFiles(`${repositoryRoot}/src/pages`, ".astro").then((pages) => findFiles(`${repositoryRoot}/src/components`, ".astro").then((components) => [...pages, ...components])),
    findFiles(`${repositoryRoot}/public`, ""),
    Promise.resolve(REDIRECTS)
  ]);
  const routes = new Set(pageFiles.map((file) => {
    const relative = file.slice(`${repositoryRoot}/src/pages/`.length).replaceAll("\\", "/");
    return formatSitemapPath(`./${relative}`);
  }));
  const assets = new Set(publicFiles.map((file) => `/${file.slice(`${repositoryRoot}/public/`.length).replaceAll("\\", "/")}`));
  const redirects = new Map(Object.entries(config));
  const hrefPattern = /\bhref\s*=\s*["'](\/[^"']*)["']|\bhref\s*:\s*["'](\/[^"']*)["']/gu;
  const brokenLinks = [];

  for (const file of sourceFiles) {
    const source = await readFile(file, "utf8");
    for (const match of source.matchAll(hrefPattern)) {
      const href = match[1] ?? match[2];
      const pathname = new URL(href, "https://zeftora.test").pathname;
      if (!routes.has(pathname) && !assets.has(pathname) && !redirects.has(pathname)) {
        brokenLinks.push(`${file.slice(repositoryRoot.length + 1)} → ${pathname}`);
      }
    }
  }

  assert.deepEqual(brokenLinks, []);
});

test("the 404 page is excluded from the sitemap while public pages are kept", () => {
  assert.equal(isSitemapRoute(formatSitemapPath("./404.astro")), false);
  assert.equal(isSitemapRoute(formatSitemapPath("./tools/merge-pdf.astro")), true);
  assert.equal(isSitemapRoute(formatSitemapPath("./index.astro")), true);
});

test("the shared layout keeps Search Console verification and Cloudflare Web Analytics", async () => {
  const layout = await readFile(`${repositoryRoot}/src/layouts/SiteLayout.astro`, "utf8");
  assert.equal(GOOGLE_SITE_VERIFICATION, "XsSU65fVzmV8Jk7wr0tUxSa3zn18GXfZ5krbzOXUN_k");
  assert.equal(CLOUDFLARE_BEACON_TOKEN, "12c98cde187442e6957f023b26f22bc6");
  assert.match(layout, /name="google-site-verification" content=\{GOOGLE_SITE_VERIFICATION\}/u);
  assert.match(layout, /static\.cloudflareinsights\.com\/beacon\.min\.js/u);
  assert.match(layout, /token: CLOUDFLARE_BEACON_TOKEN/u);
});

test("password errors are categorised before generic read errors", () => {
  assert.equal(getFailureCategory(new Error('"a.pdf" is password-protected. Remove the password in your PDF reader, then try again.')), "password_protected");
  assert.equal(getFailureCategory(new Error('Could not read "a.pdf". Make sure it is a valid, unencrypted PDF file.')), "decode_failed");
});

test("Cloudflare _redirects rules send every old URL to an existing tool page with 301", () => {
  const rules = buildRedirectsFile().split("\n").filter((line) => line && !line.startsWith("#"));
  assert.equal(rules.length, Object.keys(REDIRECTS).length * 2);
  for (const rule of rules) {
    const [from, to, status] = rule.split(" ");
    assert.equal(status, "301");
    assert.match(to, /^\/tools\/[a-z0-9-]+\/$/u);
    assert.ok(from.startsWith("/") && !from.startsWith("/tools/"));
  }
});

test("resize keeps proportions inside the requested box and validates input", async () => {
  const { computeResizeDimensions } = await import("../src/scripts/image-sizing.js");
  assert.deepEqual(computeResizeDimensions(640, 480, 320, 240, true), { width: 320, height: 240 });
  // A portrait photo in a landscape box is fitted, not stretched.
  assert.deepEqual(computeResizeDimensions(480, 640, 320, 240, true), { width: 180, height: 240 });
  assert.deepEqual(computeResizeDimensions(480, 640, 320, 240, false), { width: 320, height: 240 });
  assert.throws(() => computeResizeDimensions(100, 100, 0, 10, true), /whole-number/u);
  assert.throws(() => computeResizeDimensions(100, 100, 10000, 10000, false), /24-megapixel/u);
});

test("ZIP entry names are made unique", async () => {
  const { uniqueFilename } = await import("../src/scripts/zip-download.js");
  const used = new Set();
  assert.equal(uniqueFilename("a.jpg", used), "a.jpg");
  assert.equal(uniqueFilename("a.jpg", used), "a-2.jpg");
  assert.equal(uniqueFilename("a.jpg", used), "a-3.jpg");
});
