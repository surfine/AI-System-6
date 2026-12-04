// Small URL utilities shared across server modules.



/**
 * Extract the display "site" for a URL: the hostname with any
 * leading `www.` stripped. Returns "" for invalid input. Mirrors
 * `siteFromUrl` from root server.js.
 *
 * @param {unknown} value
 * @returns {string}
 */
function siteFromUrl(value: unknown): string {
  try {
    return new URL(value as string).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export { siteFromUrl };
