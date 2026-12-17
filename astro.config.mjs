import { defineConfig } from "astro/config";
import { SITE_ORIGIN } from "./src/config/site.js";

export default defineConfig({
  site: SITE_ORIGIN,
  output: "static",
  redirects: {
    "/image-to-pdf/": "/tools/image-to-pdf/",
    "/merge-pdf/": "/tools/merge-pdf/",
    "/split-pdf/": "/tools/split-pdf/",
    "/rotate-pdf/": "/tools/rotate-pdf/",
    "/json-to-yaml/": "/tools/json-to-yaml/",
    "/yaml-to-json/": "/tools/yaml-to-json/",
    "/json-to-xml/": "/tools/json-to-xml/",
    "/xml-to-json/": "/tools/xml-to-json/"
  }
});
