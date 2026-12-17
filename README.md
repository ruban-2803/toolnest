# Zeftora

A lightweight, browser-based online tools platform built with Astro. The current version includes:
- Image converters, resizer, and compressor
- PDF creation, merge, split, rotation, compression, and PDF-to-JPG tools
- CSV, JSON, YAML, and XML converters
- Word counter, text formatter, and JSON formatter
- About, privacy policy, and contact pages

Tools that process files or text run in the visitor's browser; files are not uploaded to an application server. Image processing uses the Canvas API; multi-image conversions can be downloaded together as a ZIP; PDF creation and editing use pdf-lib; PDF rendering uses PDF.js; YAML and XML data conversion use js-yaml and fast-xml-parser.

The homepage can show up to eight recently opened tools. It stores only tool IDs and timestamps in this browser's local storage; use **Clear history** to remove them. Five image converters support up to 10 files per batch, 20 MB per image, and 50 MB total input. Converted files can be downloaded individually or together as a ZIP.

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
npm run build
npm run preview
```
The static site is generated in `dist/`.

## Deployment

The production site is hosted on the existing Cloudflare Workers project. The Astro build outputs static files to `dist/`; preserve the existing Cloudflare project and deployment settings when publishing. No deployment is performed by `npm run build`.

## Contact details
No contact email is currently configured. To add one, set `CONTACT_EMAIL` in `src/pages/contact.astro` to a real, monitored address.

Cloudflare Web Analytics is loaded once from the shared layout. A separate, allowlisted event layer is disabled by default and never includes filenames, input text, file contents, exact file sizes, or personal data. To connect it to an already-loaded event provider, set `PUBLIC_ANALYTICS_PROVIDER` to `umami` or `custom`; the former calls the provider's `umami.track` API, and the latter calls `window.zeftoraAnalyticsProvider(name, properties)`. The default `none` setting only dispatches sanitized `zeftora:analytics` browser events and makes no external event-provider calls. The site does not load an additional analytics provider automatically. Advertising is not implemented. Update the privacy policy if additional services affect data practices.

Tool feedback is deliberately disabled until a secure persistence service is configured. To enable it, load `window.zeftoraFeedbackProvider({ toolId, vote })` before the shared page script; resolve only after the backend confirms storage. The UI accepts `true` or `{ stored: true }` as confirmation and sends only the tool ID and yes/no vote. Do not collect file names, file contents, or entered text.

## Search engine setup

The canonical site origin is configured as `SITE_ORIGIN` in `src/config/site.js` and consumed by `astro.config.mjs`. If the site moves to a custom domain later, update that constant. The static build generates `/sitemap.xml` from the public Astro pages, and `/robots.txt` points crawlers to that sitemap.

To prepare Google Search Console:
1. Open [Google Search Console](https://search.google.com/search-console/) and choose **Add property**.
2. Add the current `https://toolnest.rubiksruban.workers.dev` URL-prefix property. Complete one of the verification methods Google offers, such as an HTML file or meta tag. Only publish a verification token after copying it from your own Search Console account.
3. In Search Console, open **Sitemaps**, enter `sitemap.xml`, and submit it.
4. Use **URL Inspection** to check important tool pages, then choose **Request indexing** where appropriate. Search Console may take time to crawl or index pages; submission does not guarantee indexing or rankings.

For privacy-conscious usage measurement, use Cloudflare Web Analytics page-level traffic reports. Do not send filenames, entered text, or file contents as event data.

## Project structure

`src/layouts/SiteLayout.astro` provides shared navigation, theme controls, metadata, analytics, and the footer. Public routes live under `src/pages/`; dedicated tools use `/tools/<tool-name>/`. Reusable interfaces are in `src/components/`, browser-side processing is in `src/scripts/`, and shared design tokens and styles are in `src/styles/`.

Tool pages use canonical `/tools/<tool-name>/` URLs. Previous top-level PDF and data URLs redirect to their new locations through `astro.config.mjs`.

The public sitemap is generated from Astro pages and helper logic:

```text
src/pages/sitemap.xml.ts
src/scripts/sitemap-paths.js
```
