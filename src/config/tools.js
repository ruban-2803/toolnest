// The tool registry: one entry per tool.
// The homepage cards, homepage search, "Related tools" links and the 404 page
// all read from this list. To add a tool: add an entry here, then create
// src/pages/tools/<id>.astro. A test checks that both stay in sync.

export const TOOL_CATEGORIES = [
  {
    id: "pdf-tools",
    label: "PDF TOOLS",
    title: "Work with PDFs, right in your browser.",
    description: "Create, combine, organize, compress and convert PDF documents on your device.",
    icon: "file-stack",
    allLabel: "Explore all PDF tools"
  },
  {
    id: "image-tools",
    label: "IMAGE TOOLS",
    title: "Make images fit your workflow.",
    description: "Convert, resize and compress common image formats locally in your browser.",
    icon: "image",
    allLabel: "Explore all image tools"
  },
  {
    id: "data-tools",
    label: "DATA CONVERSION",
    title: "Convert data between formats.",
    description: "Convert between CSV, JSON, YAML and XML with clear, predictable results.",
    icon: "database",
    allLabel: "Explore all data converters"
  },
  {
    id: "text-tools",
    label: "TEXT UTILITIES",
    title: "Useful text tools, without the fuss.",
    description: "Count, clean and validate text with small browser-based utilities.",
    icon: "text",
    allLabel: "Explore all text tools"
  }
];

/**
 * @typedef {object} Tool
 * @property {string} id        URL slug: the page lives at /tools/<id>/
 * @property {string} category  One of TOOL_CATEGORIES[].id
 * @property {string} name      Short display name used on cards and links
 * @property {string} format    Small label shown above the name on cards
 * @property {string} summary   One-line card description
 * @property {string} terms     Extra search keywords (not shown)
 * @property {string[]} related IDs of related tools, in display order
 */

/** @type {Tool[]} */
export const TOOLS = [
  // PDF
  { id: "image-to-pdf", category: "pdf-tools", name: "Images to PDF", format: "IMAGES TO PDF", summary: "Arrange JPG, PNG and WEBP images into a PDF.", terms: "jpg jpeg png webp pictures photos create scan", related: ["merge-pdf", "compress-pdf", "pdf-to-jpg", "compress-image"] },
  { id: "merge-pdf", category: "pdf-tools", name: "Merge PDF", format: "PDF AND PDF", summary: "Combine PDF files in the order you choose.", terms: "join combine append", related: ["split-pdf", "compress-pdf", "rotate-pdf", "image-to-pdf"] },
  { id: "split-pdf", category: "pdf-tools", name: "Split PDF", format: "PDF PAGES", summary: "Extract selected pages or ranges from a PDF.", terms: "extract separate divide pages remove", related: ["merge-pdf", "rotate-pdf", "compress-pdf", "pdf-to-jpg"] },
  { id: "rotate-pdf", category: "pdf-tools", name: "Rotate PDF", format: "PDF ROTATION", summary: "Rotate PDF pages by 90°, 180° or 270°.", terms: "turn orientation clockwise sideways", related: ["split-pdf", "merge-pdf", "compress-pdf", "pdf-to-jpg"] },
  { id: "compress-pdf", category: "pdf-tools", name: "Compress PDF", format: "PDF OPTIMIZATION", summary: "Make a PDF smaller and easier to share.", terms: "reduce size optimize shrink smaller email", related: ["compress-pdf-to-kb", "merge-pdf", "split-pdf", "compress-image"] },
  { id: "compress-pdf-to-kb", category: "pdf-tools", name: "Compress PDF to KB", format: "PDF TARGET SIZE", summary: "Shrink a PDF to 100 KB, 200 KB or any size a form allows.", terms: "kb mb 100kb 200kb 300kb 500kb 1mb reduce size under below limit form application upload certificate marksheet scan document smaller", related: ["compress-pdf", "compress-image-to-kb", "merge-pdf", "split-pdf"] },
  { id: "pdf-to-jpg", category: "pdf-tools", name: "PDF to JPG", format: "PDF TO JPG", summary: "Render PDF pages as downloadable JPG images.", terms: "jpeg image export pages picture", related: ["image-to-pdf", "compress-pdf", "split-pdf", "compress-image"] },

  // Image
  { id: "png-to-jpg", category: "image-tools", name: "PNG to JPG", format: "PNG TO JPG", summary: "Convert PNG images to JPG with a white background.", terms: "jpeg transparency batch", related: ["jpg-to-png", "png-to-webp", "compress-image", "resize-image"] },
  { id: "jpg-to-png", category: "image-tools", name: "JPG to PNG", format: "JPG TO PNG", summary: "Convert JPG and JPEG images to PNG format.", terms: "jpeg batch", related: ["png-to-jpg", "jpg-to-webp", "compress-image", "resize-image"] },
  { id: "png-to-webp", category: "image-tools", name: "PNG to WEBP", format: "PNG TO WEBP", summary: "Convert PNG images to WEBP while keeping transparency.", terms: "batch", related: ["jpg-to-webp", "webp-to-jpg", "png-to-jpg", "compress-image"] },
  { id: "jpg-to-webp", category: "image-tools", name: "JPG to WEBP", format: "JPG TO WEBP", summary: "Create a WEBP image from JPG or JPEG.", terms: "jpeg batch", related: ["png-to-webp", "webp-to-jpg", "jpg-to-png", "compress-image"] },
  { id: "webp-to-jpg", category: "image-tools", name: "WEBP to JPG", format: "WEBP TO JPG", summary: "Convert WEBP images to widely compatible JPG.", terms: "jpeg batch", related: ["jpg-to-webp", "png-to-jpg", "png-to-webp", "compress-image"] },
  { id: "resize-image", category: "image-tools", name: "Resize Image", format: "IMAGE DIMENSIONS", summary: "Set image dimensions while keeping its proportions.", terms: "scale width height pixel dimensions smaller", related: ["compress-image", "compress-image-to-kb", "png-to-jpg", "image-to-pdf"] },
  { id: "compress-image", category: "image-tools", name: "Compress Image", format: "IMAGE OPTIMIZATION", summary: "Reduce image file size with adjustable output quality.", terms: "optimize shrink reduce size jpg jpeg png webp smaller", related: ["compress-image-to-kb", "resize-image", "png-to-webp", "compress-pdf"] },
  { id: "compress-image-to-kb", category: "image-tools", name: "Compress Image to KB", format: "TARGET SIZE", summary: "Shrink a photo to 20 KB, 50 KB or any size a form requires.", terms: "kb 20kb 50kb 100kb 200kb reduce size under below limit form exam application upload photo signature passport jpg jpeg png webp smaller", related: ["exam-photo-resizer", "compress-image", "resize-image", "image-to-pdf"] },
  { id: "exam-photo-resizer", category: "image-tools", name: "Exam Photo & Signature Resizer", format: "EXAM FORMS", summary: "Exact pixels and KB for IBPS, SSC, UPSC and NEET forms.", terms: "ibps ssc upsc neet nta bank government job exam application form photo photograph signature sign thumb impression declaration size dimensions pixels kb resize crop 200x230 140x60 20kb 50kb", related: ["compress-image-to-kb", "resize-image", "compress-image", "image-to-pdf"] },

  // Data
  { id: "csv-to-json", category: "data-tools", name: "CSV to JSON", format: "CSV TO JSON", summary: "Turn CSV rows into JSON objects.", terms: "spreadsheet table excel data", related: ["json-to-csv", "json-to-yaml", "yaml-to-json", "json-formatter"] },
  { id: "json-to-csv", category: "data-tools", name: "JSON to CSV", format: "JSON TO CSV", summary: "Convert JSON objects into an escaped CSV table.", terms: "spreadsheet table excel data", related: ["csv-to-json", "json-to-yaml", "json-to-xml", "json-formatter"] },
  { id: "json-to-yaml", category: "data-tools", name: "JSON to YAML", format: "JSON TO YAML", summary: "Validate JSON and turn it into readable YAML.", terms: "data config configuration yml", related: ["yaml-to-json", "json-to-xml", "json-to-csv", "json-formatter"] },
  { id: "yaml-to-json", category: "data-tools", name: "YAML to JSON", format: "YAML TO JSON", summary: "Parse YAML and format it as JSON.", terms: "data config configuration yml", related: ["json-to-yaml", "xml-to-json", "csv-to-json", "json-formatter"] },
  { id: "json-to-xml", category: "data-tools", name: "JSON to XML", format: "JSON TO XML", summary: "Convert JSON to XML and preserve value types.", terms: "data markup", related: ["xml-to-json", "json-to-yaml", "json-to-csv", "json-formatter"] },
  { id: "xml-to-json", category: "data-tools", name: "XML to JSON", format: "XML TO JSON", summary: "Convert XML attributes, text and elements to JSON.", terms: "data markup", related: ["json-to-xml", "yaml-to-json", "csv-to-json", "json-formatter"] },

  // Text
  { id: "word-counter", category: "text-tools", name: "Word Counter", format: "Aa", summary: "Count words, characters, and sentences.", terms: "text length writing count characters essay", related: ["text-formatter", "json-formatter"] },
  { id: "text-formatter", category: "text-tools", name: "Text Formatter", format: "Tt", summary: "Change case, trim spaces, and clean up lines.", terms: "uppercase lowercase title case clean", related: ["word-counter", "json-formatter"] },
  { id: "json-formatter", category: "text-tools", name: "JSON Formatter", format: "{ }", summary: "Format, minify and validate JSON data.", terms: "developer pretty print validate minify beautify", related: ["json-to-csv", "json-to-yaml", "json-to-xml", "text-formatter"] }
];

/** Tools promoted in the homepage hero, footer and 404 page, in order. */
export const POPULAR_TOOL_IDS = ["merge-pdf", "compress-pdf", "image-to-pdf", "pdf-to-jpg", "compress-image", "compress-image-to-kb", "compress-pdf-to-kb", "exam-photo-resizer", "resize-image", "png-to-jpg", "word-counter"];

const toolsById = new Map(TOOLS.map((tool) => [tool.id, tool]));

export function toolHref(id) {
  return `/tools/${id}/`;
}

/** @returns {Tool | undefined} */
export function getTool(id) {
  return toolsById.get(id);
}

export function getCategory(id) {
  return TOOL_CATEGORIES.find((category) => category.id === id);
}

export function getToolsInCategory(categoryId) {
  return TOOLS.filter((tool) => tool.category === categoryId);
}

/** Related-tool links for a tool page, as { href, label } pairs. */
export function getRelatedLinks(id) {
  const tool = getTool(id);
  if (!tool) return [];
  return tool.related
    .map((relatedId) => getTool(relatedId))
    .filter(Boolean)
    .map((related) => ({ href: toolHref(related.id), label: related.name }));
}

/** Text the homepage search matches against for one tool. */
export function getSearchText(tool) {
  const category = getCategory(tool.category);
  return `${tool.format} ${tool.name} ${tool.summary} ${tool.terms} ${category?.label ?? ""}`;
}

/** Popular tools as full registry entries. */
export function getPopularTools(limit = POPULAR_TOOL_IDS.length) {
  return POPULAR_TOOL_IDS.slice(0, limit).map((id) => toolsById.get(id)).filter(Boolean);
}
