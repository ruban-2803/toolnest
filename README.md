# ToolNest

A lightweight, professional global utility website built with Astro. The first version includes:
- Word & character counter
- Text formatter
- JSON formatter / validator
- PNG, JPG, and WEBP image converters
- CSV to JSON and JSON to CSV converters
- JSON to YAML, YAML to JSON, JSON to XML and XML to JSON converters
- Images to PDF, Merge PDF, Split PDF and Rotate PDF tools
- About, privacy policy, and contact pages

All tools run in the visitor's browser. The implementation does not upload tool input or files to a server. Image conversions use the Canvas API; PDF creation and editing use pdf-lib; YAML and XML data conversion use js-yaml and fast-xml-parser.

The XML converters use a documented ToolNest namespace to preserve JSON value types, arrays, empty objects and null values where possible. XML attributes become `@` properties, text mixed with attributes or child elements becomes `#text`, and repeated XML elements become arrays. General XML does not carry JSON types, and mixed-content ordering cannot be represented by this mapping.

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

## Deploy to Cloudflare Pages
1. Push this project to a GitHub repository.
2. In Cloudflare Pages, create a project and connect the repository.
3. Build command: `npm run build`
4. Build output directory: `dist`
5. Deploy.

## Contact details
No contact email is currently configured. To add one, set `CONTACT_EMAIL` in `src/pages/contact.astro` to a real, monitored address.

Analytics and advertising are not implemented. Update the privacy policy if services that affect data practices are introduced.

## Project structure
```text
toolnest/
├── public/
│   └── favicon.svg
├── src/
│   ├── layouts/
│   │   └── SiteLayout.astro
│   ├── components/
│   │   ├── FileConverter.astro
│   │   ├── DataConverter.astro
│   │   └── PdfTool.astro
│   ├── pages/
│   │   ├── index.astro
│   │   ├── json-to-yaml.astro
│   │   ├── yaml-to-json.astro
│   │   ├── json-to-xml.astro
│   │   ├── xml-to-json.astro
│   │   ├── image-to-pdf.astro
│   │   ├── merge-pdf.astro
│   │   ├── split-pdf.astro
│   │   ├── rotate-pdf.astro
│   │   ├── about.astro
│   │   ├── contact.astro
│   │   ├── privacy.astro
│   │   └── tools/
│   │       ├── png-to-jpg.astro
│   │       ├── jpg-to-png.astro
│   │       ├── png-to-webp.astro
│   │       ├── jpg-to-webp.astro
│   │       ├── webp-to-jpg.astro
│   │       ├── csv-to-json.astro
│   │       └── json-to-csv.astro
│   ├── scripts/
│   │   ├── file-converters.js
│   │   ├── data-converter-ui.js
│   │   ├── data-converters.js
│   │   └── pdf-tools.js
│   └── styles/
│       └── global.css
├── tests/
│   └── file-converters.test.js
├── astro.config.mjs
├── package.json
└── tsconfig.json
```
