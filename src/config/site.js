// Central brand and site settings.
// If the site is renamed or moved to a custom domain, start here: every page,
// metadata tag, structured-data block and footer reads these values.

export const SITE_NAME = "Zeftora";
export const SITE_ORIGIN = "https://toolnest.rubiksruban.workers.dev";
export const SITE_LOGO = "/favicon.svg";
/** Letter shown in the round brand mark in the header and footer. */
export const SITE_MARK = SITE_NAME.charAt(0).toUpperCase();
/**
 * 1200×630 image shown when a page is shared on social media or chat apps.
 * The picture itself contains the brand name: after a rebrand, export a new
 * PNG (the editable source is public/og/zeftora-social.svg) and update this path.
 */
export const SITE_SOCIAL_IMAGE = "/og/zeftora-social.png";
export const SITE_TAGLINE = "Free PDF, image and data tools that run in your browser.";

/**
 * Public contact address shown on the Contact page.
 * Leave empty until a real, monitored mailbox exists; the page then shows a
 * neutral message instead of a mailto link.
 */
export const CONTACT_EMAIL = "";

/** Google Search Console HTML-tag verification token (do not remove). */
export const GOOGLE_SITE_VERIFICATION = "XsSU65fVzmV8Jk7wr0tUxSa3zn18GXfZ5krbzOXUN_k";

/** Cloudflare Web Analytics beacon token (do not remove). */
export const CLOUDFLARE_BEACON_TOKEN = "12c98cde187442e6957f023b26f22bc6";

/**
 * Umami Cloud website ID for tool events (conversion success/failure etc.).
 * Not a secret: it is visible in every page's HTML. Set to "" to turn event analytics off;
 * PUBLIC_UMAMI_WEBSITE_ID at build time overrides it.
 */
export const UMAMI_WEBSITE_ID = "f3e14154-292b-44c3-9f86-bb1294f940a5";
