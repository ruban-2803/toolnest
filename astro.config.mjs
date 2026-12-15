import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://toolnest.rubiksruban.workers.dev",
  output: "static",
  redirects: {
    "/tools/image-to-pdf/": "/image-to-pdf/",
    "/tools/merge-pdf/": "/merge-pdf/",
    "/tools/split-pdf/": "/split-pdf/",
    "/tools/rotate-pdf/": "/rotate-pdf/",
    "/tools/json-to-yaml/": "/json-to-yaml/",
    "/tools/yaml-to-json/": "/yaml-to-json/",
    "/tools/json-to-xml/": "/json-to-xml/",
    "/tools/xml-to-json/": "/xml-to-json/"
  }
});
