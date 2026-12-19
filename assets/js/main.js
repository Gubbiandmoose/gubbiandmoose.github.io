import { mountShell } from "./shell.js";
import { home, catalog, product, ingredients, search } from "./pages.js";

const pages = { home, catalog, product, ingredients, search };

mountShell().catch((e) => console.error("shell", e));
const run = pages[document.body.dataset.page];
if (run) run().catch((e) => {
  console.error(e);
  const m = document.getElementById("main");
  if (m) m.append(Object.assign(document.createElement("p"), { className: "gm-container gm-error", textContent: "Sorry, this page could not load. Please refresh." }));
});
