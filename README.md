# Zeftora

A lightweight, browser-based online tools platform built with Astro. The current version includes:
- Image converters, resizer, and compressor
- PDF creation, merge, split, rotation, compression, and PDF-to-JPG tools
- CSV, JSON, YAML, and XML converters
- Word counter, text formatter, and JSON formatter
- About, privacy policy, and contact pages

Tools that process files or text run in the visitor's browser; files are not uploaded to an application server. Image processing uses the Canvas API; multi-image conversions can be downloaded together as a ZIP; PDF creation and editing use pdf-lib; PDF rendering uses PDF.js; YAML and XML data conversion use js-yaml and fast-xml-parser.

The homepage can show up to eight recently opened tools. It stores only tool IDs and timestamps in this browser's local storage; use **Clear history** to remove them. The five image converters, Resize Image, Compress Image and Compress Image to KB support up to 10 files per batch, 20 MB per image, and 50 MB total input. Results can be downloaded individually or together as a ZIP; PDF to JPG can also download all pages as one ZIP. Compress Image to KB lowers JPG/WEBP quality first and only reduces dimensions when quality alone cannot reach the target (search logic in `src/scripts/target-size.js`); `?kb=20` in its URL preselects a size. The Exam Photo & Signature Resizer crops to exact pixels and a KB range; its exam sizes live in `src/config/exam-presets.js` — re-check them against new notifications and update `EXAM_PRESETS_CHECKED` when you do (`?preset=ibps-signature` in its URL preselects one). Compress PDF to KB tries lossless first, then measures each page and turns pages into JPEGs at the sharpest quality and DPI that fit (planning in `src/scripts/pdf-target.js`; `?kb=200` preselects a size).

The XML converters use the existing `urn:toolnest:json` namespace to preserve JSON value types, arrays, empty objects and null values where possible. The namespace is retained for compatibility with earlier exports. XML attributes become `@` properties, text mixed with attributes or child elements becomes `#text`, and repeated XML elements become arrays. General XML does not carry JSON types, and mixed-content ordering cannot be represented by this mapping.

## Requirements
- Node.js 20.3.0+ (Node 22 LTS recommended)
- npm

## Run locally
```bash
npm install
npm run dev
```
Open the local URL printed by Astro (usually http://localhost:4321).

## Production build
```bash
npm run check     # tests + build + post-build health check
npm run preview   # optional: browse the built site locally
```
The static site is generated in `dist/`.

## Deployment

The production site is hosted on the existing Cloudflare Workers project. The Astro build outputs static files to `dist/`; preserve the existing Cloudflare project and deployment settings when publishing. No deployment is performed by `npm run build`.

## Fonts

Manrope and DM Sans are self-hosted from `public/fonts/` (variable WOFF2 files from Fontsource, SIL Open Font License; licences alongside). `src/styles/fonts.css` declares them. No request goes to Google Fonts.

## Branding and site settings
Brand name, logo, production URL, social image, contact email, the Google Search Console token and the Cloudflare Web Analytics token all live in `src/config/site.js`.

No contact email is currently configured. To add one, set `CONTACT_EMAIL` in `src/config/site.js` to a real, monitored address; the Contact page then shows an email button.

## Not-found page
`src/pages/404.astro` builds `dist/404.html` (marked `noindex` and left out of the sitemap). Cloudflare only serves it for unknown URLs when the Worker's static-assets setting `not_found_handling` is `"404-page"`; otherwise visitors see Cloudflare's plain 404 response.

## Analytics

**Page traffic:** Cloudflare Web Analytics is loaded once from the shared layout, in production builds only (`npm run build`), so `npm run dev` sessions are not counted. Its token lives in `src/config/site.js`.

**Tool events (Umami, enabled):** every tool reports events through `src/scripts/analytics.js`: `tool_opened`, `file_selected`, `conversion_started`, `conversion_success`, `conversion_failed`, `file_downloaded`, `batch_conversion_started`, `batch_conversion_completed`, `feedback_submitted`, plus the monitoring events `client_error`, `asset_load_failed` and `page_performance`. Properties are allowlisted: tool ID, input/output format, file count, a size range (`lt1mb`, `1-10mb`, `10-50mb`, `gt50mb`), duration, failure category and feedback vote. File names, file contents, entered text, exact sizes and personal data are never included, and a failing provider can never interrupt a conversion.

Cloudflare Web Analytics cannot record custom events, so they are sent to [Umami](https://umami.is) (cookieless; Umami Cloud free tier, or self-hosted later, for example on a Raspberry Pi). The Umami website ID is `UMAMI_WEBSITE_ID` in `src/config/site.js`; set it to `""` to turn event analytics off. To point at a different Umami website:

1. Create a website in Umami for `toolnest.rubiksruban.workers.dev` and copy its **Website ID**.
2. Put the ID in `UMAMI_WEBSITE_ID` in `src/config/site.js` (or set `PUBLIC_UMAMI_WEBSITE_ID` at build time, which overrides it). For a self-hosted Umami, also set `PUBLIC_UMAMI_SCRIPT_URL=https://<your-umami>/script.js`.
3. `npm run build` and deploy `dist/` as usual. The Umami script is added only to production builds, only counts the production hostname, respects Do Not Track, and the privacy policy automatically gains a "Tool usage statistics" section.

Events fired before the Umami script finishes loading are queued for up to 10 seconds. `PUBLIC_ANALYTICS_PROVIDER=custom` instead calls `window.zeftoraAnalyticsProvider(name, properties)`. Every event is also dispatched in the page as a `zeftora:analytics` browser event.

To watch events while testing, run `localStorage.setItem("zeftora-analytics-debug", "1")` in the browser console and reload; events are then logged to the console.

## Checks and monitoring

- `npm test`: unit tests (converters, PDF helpers, search, registry, analytics privacy rules, feedback service).
- `npm run check`: runs the tests, builds the site, then `npm run check:dist`, which inspects `dist/` for broken internal links and anchors, sitemap URLs without a page, redirects to missing pages, and pages that lost their canonical URL, title, description, Search Console tag or Cloudflare beacon. **Run this before every deployment.**
- GitHub Actions (`.github/workflows/ci.yml`) runs the same checks on every push to GitHub. It never deploys.
- In the browser, JavaScript errors and failed asset loads are reported as `client_error` / `asset_load_failed` events (at most five per page, without error messages), and every page reports its load time as `page_performance`. These reach a dashboard once event analytics is enabled (see Analytics). Cloudflare Web Analytics separately reports Core Web Vitals.
- Uptime monitoring is not set up. Free options include an external monitor such as UptimeRobot, or a self-hosted Uptime Kuma on the Raspberry Pi later. Monitor `https://toolnest.rubiksruban.workers.dev/` and one tool page.

## Tool feedback

Every tool page has a "Did this tool work for you?" widget (Yes/No plus an optional comment of up to 500 characters). It is **hidden until a storage service is configured**, so visitors never see a form that does not save anything, and it only says "Thanks" after the service confirms the feedback was stored.

To enable it, deploy the small, separate Cloudflare Worker in `services/feedback-worker/` (step-by-step guide in its README), then build the site with `PUBLIC_FEEDBACK_ENDPOINT` set to the Worker's URL. That build also adds a "Tool feedback" section to the privacy policy. Only the tool ID, the vote and the optional comment are sent; no file names, file contents or personal data.

## Search engine setup

The canonical site origin is configured as `SITE_ORIGIN` in `src/config/site.js` and consumed by `astro.config.mjs`. If the site moves to a custom domain later, update that constant. The static build generates `/sitemap.xml` from the public Astro pages, and `/robots.txt` points crawlers to that sitemap.

To prepare Google Search Console:
1. Open [Google Search Console](https://search.google.com/search-console/) and choose **Add property**.
2. Add the current `https://toolnest.rubiksruban.workers.dev` URL-prefix property. Complete one of the verification methods Google offers, such as an HTML file or meta tag. Only publish a verification token after copying it from your own Search Console account.
3. In Search Console, open **Sitemaps**, enter `sitemap.xml`, and submit it.
4. Use **URL Inspection** to check important tool pages, then choose **Request indexing** where appropriate. Search Console may take time to crawl or index pages; submission does not guarantee indexing or rankings.


## Adding or editing a tool

`src/config/tools.js` is the tool registry. Each entry holds the tool's ID (its URL slug), category, card text, search keywords and related tools. The homepage cards, homepage search, every page's "Related tools" list and the 404 page read from it. To add a tool, add a registry entry and create `src/pages/tools/<id>.astro`; `npm test` fails if the two get out of sync.

Page titles on tool pages are written without the brand name; the shared layout appends ` | <SITE_NAME>` automatically.

## Project structure

`src/layouts/SiteLayout.astro` provides shared navigation, theme controls, metadata, analytics, and the footer. Public routes live under `src/pages/`; dedicated tools use `/tools/<tool-name>/`. Reusable interfaces are in `src/components/`, browser-side processing is in `src/scripts/`, and shared design tokens and styles are in `src/styles/`.

Tool pages use canonical `/tools/<tool-name>/` URLs. Previous top-level PDF and data URLs are listed in `src/config/redirects.js`. The build turns that list into (1) a small HTML redirect page at each old URL and (2) `dist/_redirects`, which Cloudflare uses to answer the old URLs with a permanent HTTP 301 redirect. Keep `_redirects` in the uploaded `dist/` folder when deploying.

The public sitemap is generated from Astro pages and helper logic:

```text
src/pages/sitemap.xml.ts
src/scripts/sitemap-paths.js
```
