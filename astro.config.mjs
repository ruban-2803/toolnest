import { writeFile } from "node:fs/promises";
import { defineConfig } from "astro/config";
import { SITE_ORIGIN } from "./src/config/site.js";
import { buildRedirectsFile, REDIRECTS } from "./src/config/redirects.js";

/** Writes dist/_redirects so Cloudflare answers old URLs with HTTP 301. */
const cloudflareRedirects = {
  name: "cloudflare-redirects",
  hooks: {
    "astro:build:done": async ({ dir }) => {
      await writeFile(new URL("_redirects", dir), buildRedirectsFile());
    }
  }
};

export default defineConfig({
  site: SITE_ORIGIN,
  output: "static",
  redirects: REDIRECTS,
  integrations: [cloudflareRedirects]
});
