/* Checkout Worker. The browser sends its cart; this builds a Square payment link and returns its address.
   Prices are never taken from the browser: each line names a Square catalogue variation, and Square prices it.
   Discount codes are Square discounts: the code a buyer types is the discount's name in the Square Dashboard, and the
   Worker reads it (and which products it covers) from Square. There is no list to maintain here.
   The Square access token is a Worker secret (wrangler secret put SQUARE_ACCESS_TOKEN). It is never in the site code. */

const MAX_BODY = 8 * 1024;
const MAX_LINES = 30;
const MAX_QTY = 20;
const ID = /^[A-Za-z0-9_-]{10,64}$/;

const json = (body, status, headers) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

export default {
  async fetch(req, env) {
    // One path only, so a rate-limit rule on that path covers every way in
    if (new URL(req.url).pathname !== (env.CHECKOUT_PATH || "/api/checkout")) return json({ error: "not_found" }, 404);

    const origin = req.headers.get("origin") || "";
    const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (!allowed.includes(origin)) return json({ error: "forbidden" }, 403);
    const cors = { "access-control-allow-origin": origin, vary: "origin" };

    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { ...cors, "access-control-allow-methods": "POST", "access-control-allow-headers": "content-type", "access-control-max-age": "86400" } });
    }
    if (req.method !== "POST") return json({ error: "method" }, 405, cors);

    const text = await req.text();
    if (text.length > MAX_BODY) return json({ error: "too_large" }, 413, cors);
    let body;
    try { body = JSON.parse(text); } catch (_) { return json({ error: "bad_request" }, 400, cors); }

    const cart = clean(body);
    if (!cart) return json({ error: "bad_request" }, 400, cors);

    const api = env.SQUARE_API_BASE || "https://connect.squareup.com/v2";
    const headers = {
      authorization: `Bearer ${env.SQUARE_ACCESS_TOKEN}`,
      "content-type": "application/json",
      "square-version": env.SQUARE_VERSION || "2024-12-18",
    };

    // Discount code: refused with a reason when it does not exist, has expired, or matches nothing in the cart
    let coupon = null;
    if (cart.code) {
      const found = await findCoupon(cart, api, headers);
      if (found.error) return json({ error: found.error }, found.error === "checkout_unavailable" ? 502 : 400, cors);
      coupon = found;
    }

    const pickup = cart.fulfilment === "pickup";
    const fee = Math.max(0, parseInt(env.SHIPPING_FEE_CENTS ?? "1200", 10) || 0);
    const order = {
      location_id: env.SQUARE_LOCATION_ID,
      reference_id: pickup ? "PICKUP" : "DELIVERY",
      line_items: cart.items.map((i) => ({
        catalog_object_id: i.variationId,
        quantity: String(i.quantity),
        ...(coupon?.variations.includes(i.variationId) ? { applied_discounts: [{ discount_uid: "coupon" }] } : {}),
      })),
      ...(coupon ? { discounts: [{ uid: "coupon", catalog_object_id: coupon.discount, scope: "LINE_ITEM" }] } : {}),
    };

    // Preview: what the code takes off, so the cart can show it before the buyer leaves the site
    if (body.preview) {
      const r = await square(`${api}/orders/calculate`, { order }, headers, true);
      if (!r.ok) return json({ error: "checkout_unavailable" }, 502, cors);
      return json({ discount: r.data.order?.total_discount_money?.amount || 0, label: coupon?.label || cart.code || "" }, 200, cors);
    }

    const r = await square(`${api}/online-checkout/payment-links`, {
      idempotency_key: crypto.randomUUID(),
      order,
      checkout_options: {
        redirect_url: `${origin}/order/thanks.html`,
        ask_for_shipping_address: !pickup,
        // Square's own coupon box is off by default: our cart has the code field
        enable_coupon: env.SQUARE_COUPON_BOX === "true",
        allow_tipping: false,
        // Flat delivery fee, set in wrangler.toml (SHIPPING_FEE_CENTS). Pickup is free.
        ...(!pickup && fee > 0 ? { shipping_fee: { name: env.SHIPPING_FEE_NAME || "Shipping", charge: { amount: fee, currency: "CAD" } } } : {}),
      },
      // Canada by default on the address form
      pre_populated_data: pickup ? undefined : { buyer_address: { country: "CA" } },
      payment_note: [pickup ? "Free pickup in Ottawa" : "Delivery", cart.code && coupon ? `Code ${cart.code}` : ""].filter(Boolean).join(" · "),
    }, headers);
    const url = r.data?.payment_link?.url;
    if (!r.ok || !url) return json({ error: "checkout_unavailable" }, 502, cors);
    return json({ url }, 200, cors);
  },
};

async function squareGet(url, headers) {
  return withRetry(async () => {
    const res = await fetch(url, { headers });
    return { res, data: await res.json().catch(() => ({})) };
  });
}

/* Reads are safe to repeat: one more try when the network fails or Square answers 429 or 5xx. */
async function withRetry(call) {
  for (let attempt = 0; ; attempt++) {
    try {
      const { res, data } = await call();
      if ((res.status === 429 || res.status >= 500) && attempt === 0) { await new Promise((r) => setTimeout(r, 300)); continue; }
      if (!res.ok) console.error("square error", res.status, JSON.stringify(data.errors || data));
      return { ok: res.ok, data };
    } catch (e) {
      if (attempt === 0) { await new Promise((r) => setTimeout(r, 300)); continue; }
      console.error("square unreachable", e);
      return { ok: false, data: {} };
    }
  }
}

/* One call to Square. Square's reason goes to the Worker log only, never to the browser.
   Pass retry for calls that only read (calculate, batch-retrieve); creating a payment link is never repeated. */
async function square(url, payload, headers, retry = false) {
  if (retry) {
    return withRetry(async () => {
      const res = await fetch(url, { method: "POST", headers, body: JSON.stringify(payload) });
      return { res, data: await res.json().catch(() => ({})) };
    });
  }
  try {
    const res = await fetch(url, { method: "POST", headers, body: JSON.stringify(payload) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) console.error("square error", res.status, JSON.stringify(data.errors || data));
    return { ok: res.ok, data };
  } catch (e) {
    console.error("square unreachable", e);
    return { ok: false, data: {} };
  }
}

/* Discounts are read from Square and kept for a minute. A discount is a coupon when its name equals the typed code.
   Which products it covers comes from its pricing rule's product set (no rule, or "all items", means the whole cart).
   A rule's start and end dates are honoured; time-of-day windows are not. */
let discountCache = null;
async function loadDiscounts(api, headers) {
  if (discountCache && Date.now() - discountCache.at < 60000) return discountCache.data;
  const objects = [];
  let cursor = "";
  for (let page = 0; page < 10; page++) {
    const r = await squareGet(`${api}/catalog/list?types=DISCOUNT,PRICING_RULE,PRODUCT_SET${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, headers);
    if (!r.ok) return discountCache?.data || null; // Square is briefly unavailable: use the last good list if there is one
    objects.push(...(r.data.objects || []).filter((o) => !o.is_deleted));
    cursor = r.data.cursor;
    if (!cursor) break;
  }
  const data = {
    discounts: objects.filter((o) => o.type === "DISCOUNT"),
    rules: objects.filter((o) => o.type === "PRICING_RULE"),
    sets: objects.filter((o) => o.type === "PRODUCT_SET"),
  };
  discountCache = { at: Date.now(), data };
  return data;
}

async function findCoupon(cart, api, headers) {
  const data = await loadDiscounts(api, headers);
  if (!data) return { error: "checkout_unavailable" };
  const discount = data.discounts.find((d) => String(d.discount_data?.name || "").trim().toUpperCase() === cart.code);
  const type = discount?.discount_data?.discount_type;
  if (!discount || (type !== "FIXED_PERCENTAGE" && type !== "FIXED_AMOUNT")) return { error: "coupon_invalid" };

  let eligible = cart.items.map((i) => i.variationId);
  const rule = data.rules.find((r) => r.pricing_rule_data?.discount_id === discount.id)?.pricing_rule_data;
  if (rule) {
    const today = new Date().toISOString().slice(0, 10);
    if ((rule.valid_from_date && today < rule.valid_from_date) || (rule.valid_until_date && today > rule.valid_until_date)) return { error: "coupon_expired" };
    const set = data.sets.find((x) => x.id === rule.match_products_id)?.product_set_data;
    if (set && !set.all_products) {
      const ids = set.product_ids_any || [];
      // The set lists items or variations; a cart line is a variation, so look up the item it belongs to
      const r = await square(`${api}/catalog/batch-retrieve`, { object_ids: eligible }, headers, true);
      if (!r.ok) return { error: "checkout_unavailable" };
      const itemOf = Object.fromEntries((r.data.objects || []).map((o) => [o.id, o.item_variation_data?.item_id]));
      eligible = eligible.filter((v) => ids.includes(v) || ids.includes(itemOf[v]));
    }
  }
  if (!eligible.length) return { error: "coupon_not_applicable" };
  return { discount: discount.id, variations: eligible, label: discount.discount_data.name };
}

/* Accept only a short list of known-shaped lines. Same variation twice is merged. */
function clean(body) {
  if (!body || !Array.isArray(body.items) || body.items.length < 1 || body.items.length > MAX_LINES) return null;
  const merged = new Map();
  for (const it of body.items) {
    const q = Number(it?.quantity);
    if (typeof it?.variationId !== "string" || !ID.test(it.variationId) || !Number.isInteger(q) || q < 1 || q > MAX_QTY) return null;
    merged.set(it.variationId, Math.min(MAX_QTY, (merged.get(it.variationId) || 0) + q));
  }
  const fulfilment = body.fulfilment === "delivery" ? "delivery" : body.fulfilment === "pickup" ? "pickup" : null;
  if (!fulfilment) return null;
  const code = typeof body.coupon === "string" ? body.coupon.trim().toUpperCase().slice(0, 32) : "";
  return { fulfilment, code, items: [...merged].map(([variationId, quantity]) => ({ variationId, quantity })) };
}
