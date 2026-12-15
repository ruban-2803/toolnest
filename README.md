# Zeftora

A lightweight, browser-based online tools platform built with Astro. The current version includes:
- Image converters, resizer, and compressor
- PDF creation, merge, split, rotation, compression, and PDF-to-JPG tools
- CSV, JSON, YAML, and XML converters
- Word counter, text formatter, and JSON formatter
- About, privacy policy, and contact pages

Tools that process files or text run in the visitor's browser; files are not uploaded to an application server. Image processing uses the Canvas API; PDF creation and editing use pdf-lib; PDF rendering uses PDF.js; YAML and XML data conversion use js-yaml and fast-xml-parser.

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

Cloudflare Web Analytics is loaded once from the shared layout. Advertising is not implemented. Update the privacy policy if additional services affect data practices.

## Search engine setup

The canonical site origin is configured as `https://toolnest.rubiksruban.workers.dev` in `astro.config.mjs`. If the site moves to a custom domain later, update the `site` value there. The static build generates `/sitemap.xml` from the public Astro pages, and `/robots.txt` points crawlers to that sitemap.

To prepare Google Search Console:
1. Open [Google Search Console](https://search.google.com/search-console/) and choose **Add property**.
2. Add the current `https://toolnest.rubiksruban.workers.dev` URL-prefix property. Complete one of the verification methods Google offers, such as an HTML file or meta tag. Only publish a verification token after copying it from your own Search Console account.
3. In Search Console, open **Sitemaps**, enter `sitemap.xml`, and submit it.
4. Use **URL Inspection** to check important tool pages, then choose **Request indexing** where appropriate. Search Console may take time to crawl or index pages; submission does not guarantee indexing or rankings.

For privacy-conscious usage measurement, use Cloudflare Web Analytics page-level traffic reports. Do not send filenames, entered text, or file contents as event data.

## Project structure

`src/layouts/SiteLayout.astro` provides shared navigation, theme controls, metadata, analytics, and the footer. Public routes live under `src/pages/`; dedicated tools use `/tools/<tool-name>/`. Reusable interfaces are in `src/components/`, browser-side processing is in `src/scripts/`, and shared design tokens and styles are in `src/styles/`.

The original top-level PDF and data tool URLs remain the canonical pages. Equivalent `/tools/<tool-name>/` paths redirect to them through `astro.config.mjs`.

The public sitemap is generated from Astro pages and helper logic:

```text
src/pages/sitemap.xml.ts
src/scripts/sitemap-paths.js
```
