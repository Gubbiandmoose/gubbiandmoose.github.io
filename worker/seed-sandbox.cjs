/* Creates every product from data/products/*.json in the Square SANDBOX catalogue, so the whole cart and checkout
   can be tested without touching the live store. Refuses to run against production.

   node worker/seed-sandbox.cjs            shows what it would create
   node worker/seed-sandbox.cjs --write    creates the items (items whose name already exists are skipped)

   Reads SQUARE_ACCESS_TOKEN from worker/.dev.vars (gitignored). Then link the ids with:
   node worker/sync-catalog.cjs --write   (with SQUARE_API_BASE set to the sandbox, see worker/README.md) */
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const base = "https://connect.squareupsandbox.com/v2";
if ((process.env.SQUARE_API_BASE || base) !== base) { console.error("This script only runs against the sandbox."); process.exit(1); }

const vars = Object.fromEntries(
  (fs.existsSync(path.join(__dirname, ".dev.vars")) ? fs.readFileSync(path.join(__dirname, ".dev.vars"), "utf8") : "")
    .split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()])
);
const token = process.env.SQUARE_ACCESS_TOKEN || vars.SQUARE_ACCESS_TOKEN;
if (!token) { console.error("No token in worker/.dev.vars"); process.exit(1); }
const write = process.argv.includes("--write");
const headers = { authorization: `Bearer ${token}`, "content-type": "application/json", "square-version": "2024-12-18" };
const norm = (s) => String(s || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, " ").trim();
const cents = (n) => Math.round(n * 100);

(async () => {
  const existing = new Set();
  let cursor;
  do {
    const res = await fetch(`${base}/catalog/list?types=ITEM${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { headers });
    const data = await res.json();
    if (!res.ok) { console.error("Square said:", JSON.stringify(data.errors || data)); process.exit(1); }
    (data.objects || []).forEach((o) => existing.add(norm(o.item_data?.name)));
    cursor = data.cursor;
  } while (cursor);

  const dir = path.join(root, "data", "products");
  const slugs = fs.readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "index.json").map((f) => f.slice(0, -5)).sort();
  const objects = [];
  for (const slug of slugs) {
    const p = JSON.parse(fs.readFileSync(path.join(dir, `${slug}.json`), "utf8"));
    if (existing.has(norm(p.name))) { console.log(`skip   ${p.name} (already there)`); continue; }
    const variations = (p.options ? p.options.choices.map((c) => ({ name: c.name, price: c.price })) : [{ name: "Regular", price: p.price.from }])
      .map((v, i) => ({
        type: "ITEM_VARIATION", id: `#${slug}-${i}`,
        item_variation_data: { item_id: `#${slug}`, name: v.name, pricing_type: "FIXED_PRICING", price_money: { amount: cents(v.price), currency: p.price.currency || "CAD" } },
      }));
    objects.push({ type: "ITEM", id: `#${slug}`, item_data: { name: p.name, description: p.summary, variations } });
    console.log(`create ${p.name} (${variations.length} variation${variations.length === 1 ? "" : "s"})`);
  }
  if (!write) { console.log(`\nDry run: ${objects.length} items. Add --write to create them.`); return; }
  if (!objects.length) { console.log("Nothing to create."); return; }
  const res = await fetch(`${base}/catalog/batch-upsert`, { method: "POST", headers, body: JSON.stringify({ idempotency_key: require("crypto").randomUUID(), batches: [{ objects }] }) });
  const data = await res.json();
  if (!res.ok) { console.error("Square said:", JSON.stringify(data.errors || data)); process.exit(1); }
  console.log(`\nCreated ${data.objects?.length || 0} catalogue objects in the sandbox.`);
})();
