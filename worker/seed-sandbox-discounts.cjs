/* Defines test discounts in the Square SANDBOX catalogue (a discount, the products it covers, and a pricing rule).
   The Worker reads these from Square: a discount's name is the code a buyer types on the cart page.
   Sandbox only: refuses production.   node worker/seed-sandbox-discounts.cjs            shows the plan
                                       node worker/seed-sandbox-discounts.cjs --write    creates them (skips names that exist) */
const fs = require("fs");
const path = require("path");
const base = "https://connect.squareupsandbox.com/v2";
if ((process.env.SQUARE_API_BASE || base) !== base) { console.error("Sandbox only."); process.exit(1); }
const vars = Object.fromEntries(fs.readFileSync(path.join(__dirname, ".dev.vars"), "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => [l.split("=")[0].trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^'(.*)'$/, "$1")]));
const headers = { authorization: `Bearer ${vars.SQUARE_ACCESS_TOKEN}`, "content-type": "application/json", "square-version": "2024-12-18" };
const write = process.argv.includes("--write");

const COUPONS = [
  { code: "TEST10", note: "10% off the two diffusers", percent: "10", items: ["Reed Diffusers", "Refillable Car Diffusers"] },
  { code: "TRAY5", note: "$5 off each tray", amount: 500, items: ["Ginkgo Tray", "Cloud Tray", "Bubble Tray / Coaster"] },
  { code: "GIFT15", note: "15% off the gift box and the bouquet", percent: "15", items: ["Beeswax Gift Box", "Peony Candle Bouquet"] },
  { code: "ALL5", note: "$5 off any order (no product rule)", amount: 500, items: null },
  { code: "OLD5", note: "expired on purpose, to test the expiry message", percent: "5", items: ["Reed Diffusers"], until: "2026-01-01" },
];

async function api(p, opt) {
  const r = await fetch(base + p, { headers, ...opt });
  const j = await r.json();
  if (!r.ok) { console.error("Square said:", JSON.stringify(j.errors || j)); process.exit(1); }
  return j;
}

(async () => {
  const items = {}, have = new Set();
  let cursor;
  do {
    const j = await api(`/catalog/list?types=ITEM,DISCOUNT${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    (j.objects || []).forEach((o) => (o.type === "ITEM" ? (items[o.item_data.name] = o.id) : have.add(o.discount_data.name)));
    cursor = j.cursor;
  } while (cursor);

  const objects = [];
  for (const c of COUPONS) {
    if (have.has(c.code)) { console.log(`skip   ${c.code} (exists)`); continue; }
    const ids = (c.items || []).map((n) => items[n]);
    if (ids.some((i) => !i)) { console.error(`Missing sandbox item for ${c.code}. Run seed-sandbox.cjs first.`); process.exit(1); }
    const discount = { type: "DISCOUNT", id: `#d-${c.code}`, discount_data: { name: c.code, ...(c.percent ? { discount_type: "FIXED_PERCENTAGE", percentage: c.percent } : { discount_type: "FIXED_AMOUNT", amount_money: { amount: c.amount, currency: "CAD" } }) } };
    objects.push(discount);
    if (c.items) {
      objects.push(
        { type: "PRODUCT_SET", id: `#s-${c.code}`, product_set_data: { name: `${c.code} products`, product_ids_any: ids, quantity_min: 1 } },
        { type: "PRICING_RULE", id: `#r-${c.code}`, pricing_rule_data: { name: c.code, discount_id: `#d-${c.code}`, match_products_id: `#s-${c.code}`, ...(c.until ? { valid_until_date: c.until, valid_until_local_time: "23:59:59" } : {}) } }
      );
    }
    console.log(`create ${c.code}: ${c.note}`);
  }
  if (write && objects.length) {
    const j = await api("/catalog/batch-upsert", { method: "POST", body: JSON.stringify({ idempotency_key: require("crypto").randomUUID(), batches: [{ objects }] }) });
    console.log(`Created ${j.objects.length} objects.`);
  }
  if (!write) console.log("Dry run. Add --write to create them.");
})();
