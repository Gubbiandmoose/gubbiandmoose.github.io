// Builds the Pagefind search index from the content files and writes it to dist/pagefind/.
// The pages fill themselves in with JavaScript, so there is no finished HTML to crawl; instead each product, ingredient,
// question and page is handed to Pagefind as a record. Run after scripts/build.js (npm run build does both).
import * as pagefind from "pagefind";
import fs from "node:fs";

const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const site = read("data/site.json");
const tax = read("data/taxonomy.json");
const label = (list, id) => list.find((x) => x.id === id)?.label || id;

// All the readable text inside a content file. Links, ids, icons and settings are skipped.
const SKIP = new Set(["_help", "id", "url", "icon", "src", "thumb", "image", "cover", "type", "kind", "entry", "endpoint", "slug", "open", "external", "linkLabel", "label"]);
function text(node, out = []) {
  if (typeof node === "string") { if (node.length > 1 && !/^(\/|https?:|mailto:|#)/.test(node)) out.push(node); }
  else if (Array.isArray(node)) node.forEach((n) => text(n, out));
  else if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) if (!SKIP.has(k)) text(v, out);
  return out;
}
// Sentences joined with ". " read cleanly in result snippets: drop any full stop a part already ends with
const tidy = (t) => String(t).trim().replace(/[.\s]+$/, "");
const money = (p) => (p.price.from === p.price.to ? `$${p.price.from}` : `From $${p.price.from}`);

const { index } = await pagefind.createIndex({ forceLanguage: "en" });
let count = 0;
const add = async (record) => { const r = await index.addCustomRecord({ language: "en", ...record }); if (r.errors?.length) throw new Error(r.errors.join("; ")); count++; };

// Products: name, description, details, options, materials, category and tags are all searchable
const ingredients = read("data/ingredients.json");
const ingName = Object.fromEntries(ingredients.ingredients.map((i) => [i.id, i.name]));
const slugs = fs.readdirSync("data/products").filter((f) => f.endsWith(".json") && f !== "index.json").map((f) => f.slice(0, -5));
for (const slug of slugs) {
  const p = read(`data/products/${slug}.json`);
  const tags = (p.tags || []).map((t) => label(tax.tags, t));
  const category = label(tax.categories, p.category);
  await add({
    url: `/products/${slug}.html`,
    content: [p.name, p.summary, ...(p.description || []), ...(p.details || []), ...(p.instructions || []),
      ...(p.options?.choices || []).flatMap((c) => [c.name, c.note || ""]), ...(p.ingredients || []).map((i) => ingName[i] || i),
      category, ...tags, ...(p.collections || []).map((c) => label(tax.collections, c))].filter(Boolean).map(tidy).join(". "),
    meta: { title: p.name, type: "product", slug, price: money(p), image: p.images?.[0]?.thumb || p.images?.[0]?.src || "" },
    filters: { type: ["product"], category: [category], tag: tags },
  });
}

// Ingredients and materials
for (const i of ingredients.ingredients) {
  await add({
    url: `/about/ingredients.html#${i.id}`,
    content: [i.name, i.what, i.usedIn ? text(i.usedIn).join(" ") : "", i.source || "", i.supplier || ""].filter(Boolean).map(tidy).join(". "),
    meta: { title: i.name, type: "ingredient" },
    filters: { type: ["ingredient"] },
  });
}

// Each FAQ is its own result
for (const g of read("data/faqs.json").groups) {
  for (const q of g.items) {
    await add({ url: "/help/faqs.html", content: [q.q, q.a].map(tidy).join(". "), meta: { title: q.q, type: "faq" }, filters: { type: ["faq"] } });
  }
}

// Other pages: the short description in pages.json plus the full text of the page's own content file
const files = {
  "/about/our-story.html": ["data/about.json", "data/visit.json"],
  "/help/returns.html": ["data/returns.json"],
  "/help/contact.html": ["data/contact.json", "data/visit.json"],
};
for (const g of read("data/pages.json").pages) {
  const extra = (files[g.url] || []).flatMap((f) => text(read(f)));
  await add({ url: g.url, content: [g.title, g.text, ...extra].map(tidy).join(". "), meta: { title: g.title, type: "page" }, filters: { type: ["page"] } });
}

// Workshops, when there are any (data/workshops.json)
if (fs.existsSync("data/workshops.json")) {
  const w = read("data/workshops.json");
  for (const x of (w.workshops || []).filter((x) => x.active !== false)) {
    await add({ url: `/workshops/${x.slug}.html`, content: [x.title, x.summary, ...text(x.description || []), x.location || ""].filter(Boolean).map(tidy).join(". "), meta: { title: x.title, type: "workshop", date: x.date || "" }, filters: { type: ["workshop"] } });
  }
}

const { errors } = await index.writeFiles({ outputPath: "dist/pagefind" });
if (errors?.length) throw new Error(errors.join("; "));
await pagefind.close();
console.log(`Search index: ${count} records written to dist/pagefind (site ${site.baseUrl}).`);
