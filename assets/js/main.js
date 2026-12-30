import { mountShell } from "./shell.js";
import { home, catalog, product, ingredients, search } from "./pages.js";
import { about, faqs, contact, returns, privacy, terms, customGifts } from "./content-pages.js";
import { cartPage, orderThanks } from "./cart.js";
import { workshopsPage, workshopPage } from "./workshops.js";
import { initAnalytics } from "./analytics.js";

const pages = { home, catalog, product, ingredients, search, about, faqs, contact, returns, privacy, terms, "custom-gifts": customGifts, workshops: workshopsPage, workshop: workshopPage, cart: cartPage, thanks: async () => orderThanks() };

try { initAnalytics(); } catch (e) { console.warn("analytics", e); } // analytics must never stop the site
mountShell().catch((e) => console.error("shell", e));
const run = pages[document.body.dataset.page];
if (run) run().catch((e) => {
  console.error(e);
  const m = document.getElementById("main");
  if (m) m.append(Object.assign(document.createElement("p"), { className: "gm-container gm-error", textContent: "Sorry, this page could not load. Please refresh." }));
});
