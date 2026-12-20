/* Microsoft Clarity helpers. The Clarity tag itself is written into every page head by the page generator
   (data/site.json > analytics.clarityId). If a visitor opted out, or sends Global Privacy Control, the tag is not
   loaded, window.clarity does not exist, and every call here quietly does nothing. */

const OFF_KEY = "gm-analytics";

const clarity = (...args) => {
  try { if (typeof window.clarity === "function") window.clarity(...args); } catch (_) { /* analytics must never break the page */ }
};

/* Send a named event, with optional tags set on the same page view. No personal data goes in here. */
export function track(name, tags = {}) {
  for (const [k, v] of Object.entries(tags)) clarity("set", k, String(v));
  clarity("event", name);
}

export function isOptedOut() {
  try { return localStorage.getItem(OFF_KEY) === "off"; } catch (_) { return false; }
}
export const gpcOn = () => !!navigator.globalPrivacyControl;

/* Opt out stops Clarity on later page loads and asks it to clear its cookies now. */
export function setOptOut(off) {
  try { off ? localStorage.setItem(OFF_KEY, "off") : localStorage.removeItem(OFF_KEY); } catch (_) { /* storage blocked */ }
  if (off) clarity("consentv2", { ad_Storage: "denied", analytics_Storage: "denied" });
}

/* Search is typed live, so wait until the visitor pauses. */
let searchTimer;
export function trackSearch(hitCount) {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => track(hitCount ? "search" : "search_no_results", { search_results: hitCount }), 1200);
}

function classifyLink(a) {
  if (a.id === "p-buy") return "buy_click";
  const href = a.getAttribute("href") || "";
  if (href.startsWith("mailto:")) return "email_click";
  if (href.startsWith("tel:")) return "phone_click";
  let u;
  try { u = new URL(a.href, location.href); } catch (_) { return null; }
  if (u.hostname.endsWith("square.site")) return u.pathname.startsWith("/s/cart") ? "cart_click" : "square_link_click";
  if (u.hostname.endsWith("instagram.com")) return "instagram_click";
  if (/(^|\.)maps\.|google\.[a-z.]+$|openstreetmap\.org$/.test(u.hostname) && /map|dir|search/.test(u.pathname)) return "directions_click";
  if (u.pathname.toLowerCase().endsWith(".pdf") || a.closest(".gm-inglist, .gm-mats")) return u.host !== location.host ? "document_click" : null;
  if (u.host !== location.host) return "outbound_click";
  return null;
}

function onClick(e) {
  const a = e.target.closest("a[href]");
  if (a) {
    const name = classifyLink(a);
    if (name) track(name);
    if (a.closest("#gm-banner")) track("banner_click");
    return;
  }
  const b = e.target.closest("button");
  if (!b) return;
  if (b.classList.contains("gm-theme-btn")) track("theme_toggle");
  else if (b.id === "filters-toggle") track("filters_open");
  else if (b.classList.contains("gm-chip")) track("filter_toggle");
  else if (b.closest(".gm-gallery__thumbs")) track("gallery_photo");
}

export function initAnalytics() {
  const d = document.body.dataset;
  clarity("set", "page_type", d.page || "other");
  if (d.product) clarity("set", "product", d.product);
  if (d.hubType) clarity("set", "hub", d.hubId ? `${d.hubType}:${d.hubId}` : d.hubType);
  if (d.page === "notfound") track("page_not_found");

  document.addEventListener("click", onClick, true);
  document.addEventListener("change", (e) => { if (e.target.id === "sort") track("sort_change", { sort: e.target.value }); }, true);
  // <details> toggle events do not bubble, so listen in the capture phase.
  document.addEventListener("toggle", (e) => { if (e.target.matches?.(".gm-faq details") && e.target.open) track("faq_open"); }, true);
}
