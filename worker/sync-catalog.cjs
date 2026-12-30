/* Links data/products/*.json to Square. Reads your Square catalogue and fills in each product's variation id,
   so the cart knows which Square item to charge. Prices are only compared and reported, never copied: Square is
   the price at checkout, the JSON is what the site shows.

   Dry run (changes nothing):  node worker/sync-catalog.cjs
   Write the ids:              node worker/sync-catalog.cjs --write

   The token is read from the SQUARE_ACCESS_TOKEN environment variable, or from _private/square.token (gitignored).
   Set SQUARE_API_BASE=https://connect.squareupsandbox.com/v2 to read the sandbox instead of live. */
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const base = process.env.SQUARE_API_BASE || "https://connect.squareup.com/v2";
const write = process.argv.includes("--write");
const tokenFile = path.join(root, "_private", "square.token");
const token = process.env.SQUARE_ACCESS_TOKEN || (fs.existsSync(tokenFile) ? fs.readFileSync(tokenFile, "utf8").trim() : "");
if (!token) { console.error("No token. Set SQUARE_ACCESS_TOKEN or put it in _private/square.token"); process.exit(1); }

const norm = (s) => String(s || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, " ").trim();

async function listItems() {
  const items = [];
  let cursor;
  do {
    const url = `${base}/catalog/list?types=ITEM${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const res = await fetch(url, { headers: { authorization: `Bearer ${token}`, "square-version": "2024-12-18" } });
    const data = await res.json();
    if (!res.ok) { console.error("Square said:", JSON.stringify(data.errors || data)); process.exit(1); }
    items.push(...(data.objects || []));
    cursor = data.cursor;
  } while (cursor);
  return items.filter((o) => !o.is_deleted && o.item_data);
}

(async () => {
  const items = await listItems();
  const byName = new Map(items.map((o) => [norm(o.item_data.name), o]));
  const dir = path.join(root, "data", "products");
  const slugs = fs.readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "index.json").map((f) => f.slice(0, -5)).sort();
  const report = { linked: 0, review: [] };

  for (const slug of slugs) {
    const file = path.join(dir, `${slug}.json`);
    const p = JSON.parse(fs.readFileSync(file, "utf8"));
    const squareName = p.square?.itemName || p.name;   // set square.itemName in the product file when Square spells it differently
    const item = byName.get(norm(squareName));
    if (!item) {
      report.review.push(`${slug}: no Square item named "${squareName}" (set square.itemName if Square spells it differently)`);
      if (p.options) p.options.choices.forEach((c) => delete c.variationId); else if (p.square) delete p.square.variationId;
      if (write) fs.writeFileSync(file, JSON.stringify(p, null, 2) + "\n");
      continue;
    }
    const vars = (item.item_data.variations || []).filter((v) => !v.is_deleted);
    const cents = (v) => v.item_variation_data.price_money?.amount;
    const fixed = (v) => v.item_variation_data.pricing_type === "FIXED_PRICING" && cents(v) != null;

    if (p.options) {
      for (const c of p.options.choices) {
        const hits = vars.filter((v) => norm(v.item_variation_data.name).includes(norm(c.name)));
        delete c.variationId;
        if (hits.length !== 1) { report.review.push(`${slug}: option "${c.name}" matched ${hits.length} Square variations`); continue; }
        if (!fixed(hits[0])) { report.review.push(`${slug}: "${c.name}" has no fixed price in Square, so it cannot be bought online (set a price in Square)`); continue; }
        if (cents(hits[0]) != null && cents(hits[0]) !== Math.round(c.price * 100)) report.review.push(`${slug}: "${c.name}" is $${c.price} on the site but $${cents(hits[0]) / 100} on Square`);
        c.variationId = hits[0].id;
        report.linked++;
      }
    } else if (vars.length === 1) {
      if (p.square) delete p.square.variationId;
      if (!fixed(vars[0])) { report.review.push(`${slug}: no fixed price in Square, so it cannot be bought online`); if (write) fs.writeFileSync(file, JSON.stringify(p, null, 2) + "\n"); continue; }
      if (cents(vars[0]) != null && cents(vars[0]) !== Math.round(p.price.from * 100)) report.review.push(`${slug}: $${p.price.from} on the site but $${cents(vars[0]) / 100} on Square`);
      p.square = { ...p.square, variationId: vars[0].id };
      report.linked++;
    } else {
      report.review.push(`${slug}: Square has ${vars.length} variations but the site product has no options`);
      if (p.square) delete p.square.variationId;
      if (write) fs.writeFileSync(file, JSON.stringify(p, null, 2) + "\n");
      continue;
    }
    if (write) fs.writeFileSync(file, JSON.stringify(p, null, 2) + "\n");
  }

  console.log(`${write ? "Wrote" : "Would link"} ${report.linked} variation ids.`);
  if (report.review.length) console.log("\nNeeds a look:\n- " + report.review.join("\n- "));
  if (!write) console.log("\nDry run. Add --write to save the ids.");
})();
