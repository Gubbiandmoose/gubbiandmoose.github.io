// Checks the content files before a build, so a typo shows a plain message instead of a broken page.
// Run from the repo root:  node scripts/check-data.js     (GitHub runs it on every push)
const fs = require("fs");
const path = require("path");

const problems = [];
const bad = (where, msg) => problems.push(`${where}: ${msg}`);

// 1. Every JSON file must be valid JSON
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith(".json")) files.push(p);
  }
})("data");
const data = {};
for (const f of files) {
  try { data[f.replace(/\\/g, "/")] = JSON.parse(fs.readFileSync(f, "utf8")); }
  catch (e) { bad(f, `not valid JSON (${e.message}). Check for a missing comma, a missing quote or an extra comma at the end of a list.`); }
}
if (problems.length) finish();

// 2. Products
const tax = data["data/taxonomy.json"];
const ids = (list) => new Set((list || []).map((x) => x.id));
const categories = ids(tax.categories), collections = ids(tax.collections), tags = ids(tax.tags);
const ingredients = ids(data["data/ingredients.json"]?.ingredients);
const STATUS = ["available", "coming-soon", "preorder", "sold-out"];
const slugs = new Set();

for (const f of files.map((x) => x.replace(/\\/g, "/")).filter((x) => x.startsWith("data/products/") && !x.endsWith("/index.json"))) {
  const p = data[f];
  const slug = path.basename(f, ".json");
  const at = `products/${slug}.json`;
  slugs.add(slug);
  if (p.slug !== slug) bad(at, `"slug" is "${p.slug}" but the file is called ${slug}.json. They must match.`);
  if (!p.name) bad(at, 'missing "name"');
  if (!categories.has(p.category)) bad(at, `category "${p.category}" is not in taxonomy.json (${[...categories].join(", ")})`);
  for (const c of p.collections || []) if (!collections.has(c)) bad(at, `collection "${c}" is not in taxonomy.json`);
  for (const t of p.tags || []) if (!tags.has(t)) bad(at, `tag "${t}" is not in taxonomy.json`);
  for (const i of p.ingredients || []) if (!ingredients.has(i)) bad(at, `ingredient "${i}" is not in ingredients.json`);
  if (!STATUS.includes(p.status)) bad(at, `status "${p.status}" must be one of: ${STATUS.join(", ")}`);
  if (!p.price || typeof p.price.from !== "number" || typeof p.price.to !== "number") bad(at, 'price needs numbers for "from" and "to"');
  if (!p.summary) bad(at, 'missing "summary"');
  if (!Array.isArray(p.description) || !p.description.length) bad(at, '"description" must be a list of paragraphs');
  if (!p.square?.url) bad(at, 'missing "square.url" (the product link on Square)');
  if (!Array.isArray(p.images) || !p.images.length) bad(at, "needs at least one image");
  for (const im of p.images || []) {
    if (!fs.existsSync(path.join(".", im.src))) bad(at, `image file not found: ${im.src}`);
    if (im.thumb && !fs.existsSync(path.join(".", im.thumb))) bad(at, `image file not found: ${im.thumb}`);
    if (!im.alt) bad(at, `image ${im.src} needs "alt" text describing the photo`);
  }
  const names = (p.options?.choices || []).map((c) => c.name);
  if (new Set(names).size !== names.length) bad(at, "two options have the same name");
}

// 3. Featured and banners point at real things
const featured = data["data/featured.json"];
for (const [section, s] of Object.entries(featured?.sections || {})) {
  for (const x of s.products || []) if (!slugs.has(x.slug)) bad("featured.json", `section "${section}" lists "${x.slug}", which is not a product`);
}

// 4. Workshops
const ws = data["data/workshops.json"];
const wslugs = new Set();
for (const w of ws?.workshops || []) {
  const at = `workshops.json (${w.slug || w.title || "a workshop"})`;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(w.slug || "")) bad(at, '"slug" must be lowercase letters, numbers and dashes, like candle-making-march');
  if (wslugs.has(w.slug)) bad(at, "two workshops have the same slug");
  wslugs.add(w.slug);
  for (const k of ["title", "summary", "location"]) if (!w[k]) bad(at, `missing "${k}"`);
  if (!Array.isArray(w.description) || !w.description.length) bad(at, '"description" must be a list of paragraphs');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(w.date || "") || Number.isNaN(Date.parse(w.date))) bad(at, '"date" must look like 2027-03-14');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(w.start || "")) bad(at, '"start" must be 24 hour time like 14:00');
  if (w.end && !/^([01]\d|2[0-3]):[0-5]\d$/.test(w.end)) bad(at, '"end" must be 24 hour time like 16:00');
  if (w.end && w.start && w.end <= w.start) bad(at, '"end" must be later than "start"');
  if (w.price != null && typeof w.price !== "number") bad(at, '"price" must be a number, like 45');
  if (w.capacity != null && !Number.isInteger(w.capacity)) bad(at, '"capacity" must be a whole number');
  if (w.spotsLeft != null && (!Number.isInteger(w.spotsLeft) || w.spotsLeft < 0 || (w.capacity != null && w.spotsLeft > w.capacity))) bad(at, '"spotsLeft" must be a whole number from 0 up to the capacity');
  if (w.status && !["open", "waitlist", "full"].includes(w.status)) bad(at, '"status" must be open, waitlist or full');
  if (w.image && !fs.existsSync(path.join(".", w.image.src || ""))) bad(at, `image file not found: ${w.image.src}`);
  if (w.image && !w.image.alt) bad(at, 'image needs "alt" text');
}

function finish() {
  if (problems.length) {
    console.error(`\nContent check found ${problems.length} problem${problems.length === 1 ? "" : "s"}:\n`);
    problems.forEach((p) => console.error("  - " + p));
    console.error("");
    process.exit(1);
  }
  console.log(`Content check passed: ${files.length} data files, ${slugs.size} products.`);
}
finish();
