/* On-site cart. Lines live in this browser (localStorage). At checkout the cart is sent to the checkout Worker,
   which builds a Square payment link from Square's own catalogue prices and returns its address.
   Everything is off until data/shop.json has a checkoutEndpoint, so the site works as before without it. */
import { h, getJSON, loadCatalog, money } from "./core.js";
import { track } from "./analytics.js";

const KEY = "gm-cart";
const listeners = new Set();
let lines = load();
let config;

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(v) ? v.filter((l) => l && typeof l.id === "string" && l.qty > 0) : [];
  } catch (_) { return []; }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(lines)); } catch (_) { /* storage blocked: the cart lasts this page only */ }
  listeners.forEach((f) => f());
}
addEventListener("storage", (e) => { if (e.key === KEY) { lines = load(); listeners.forEach((f) => f()); } });

export const shopConfig = () => (config ||= getJSON("/data/shop.json"));
export const subscribe = (f) => { listeners.add(f); return () => listeners.delete(f); };
export const count = () => lines.reduce((n, l) => n + l.qty, 0);

/* ── What can be bought ── */
const choiceOf = (p, name) => p.options?.choices.find((c) => c.name === name);
export const variationOf = (p, name) => (p.options ? choiceOf(p, name)?.variationId : p.square?.variationId) || "";
export const unitPrice = (p, name) => choiceOf(p, name)?.price ?? p.price.from;
export const canBuy = (p) =>
  (p.status === "available" || p.status === "preorder") && (p.options ? p.options.choices.some((c) => c.variationId) : !!p.square?.variationId);

/* ── Changing the cart ── */
export function add(p, optionName, qty, max) {
  const id = variationOf(p, optionName);
  if (!id) return false;
  const line = lines.find((l) => l.id === id);
  if (line) line.qty = Math.min(max, line.qty + qty);
  else lines.push({ id, slug: p.slug, option: optionName || "", qty: Math.min(max, qty) });
  save();
  track("add_to_cart", { product: p.slug });
  return true;
}
function setQty(id, qty, max) {
  const line = lines.find((l) => l.id === id);
  if (!line) return;
  if (qty < 1) lines = lines.filter((l) => l.id !== id);
  else line.qty = Math.min(max, qty);
  save();
}
const clear = () => { lines = []; save(); };

/* ── Header link ── */
export async function wireHeaderCart(a) {
  const cfg = await shopConfig();
  if (!cfg.checkoutEndpoint) return;
  const label = a.textContent || "Cart";
  a.href = "/cart.html";
  a.removeAttribute("rel");
  const render = () => {
    const n = count();
    a.replaceChildren(...(n ? [label, h("span", { class: "gm-cartcount", "aria-hidden": "true" }, n)] : [label]));
    a.setAttribute("aria-label", n ? `${label}, ${n} ${n === 1 ? "item" : "items"}` : label);
  };
  render();
  subscribe(render);
}

/* ── Product page: choose an option and add ── */
export async function cartAvailable(p) {
  const cfg = await shopConfig();
  return !!cfg.checkoutEndpoint && canBuy(p);
}

export async function buyBox(p) {
  const cfg = await shopConfig();
  const max = cfg.maxPerLine || 20;
  const choices = p.options?.choices || [];
  let picked = choices.find((c) => c.variationId)?.name || "";
  const qty = h("input", { id: "p-qty", class: "gm-input gm-qty__input", type: "number", min: 1, max, value: 1, inputmode: "numeric" });
  const status = h("p", { class: "gm-note", role: "status", "aria-live": "polite" });
  const clamp = () => Math.max(1, Math.min(max, parseInt(qty.value, 10) || 1));

  const fields = p.options
    ? h("fieldset", { class: "gm-choices" },
        h("legend", { class: "gm-h-small" }, p.options.label),
        choices.map((c, i) => {
          const id = `p-opt-${i}`;
          return h("div", { class: "gm-choice" },
            h("input", { type: "radio", name: "p-option", id, value: c.name, checked: c.name === picked, disabled: !c.variationId, onchange: () => { picked = c.name; } }),
            h("label", { for: id },
              h("span", { class: "gm-choice__name" }, c.name),
              c.note && h("span", { class: "gm-options__note" }, c.note),
              h("span", { class: "gm-options__note" }, c.variationId ? money(c.price) : "Not yet available online")
            ));
        }))
    : null;

  const button = h("button", { type: "button", class: "gm-btn gm-btn--block" }, p.status === "preorder" ? "Pre-order" : "Add to cart");
  const addNow = () => {
    status.replaceChildren();
    if (!add(p, picked, clamp(), max)) return;
    status.replaceChildren(cfg.messages?.added || "Added to your cart.", " ", h("a", { href: "/cart.html" }, "View cart"));
  };
  button.addEventListener("click", addNow);

  const root = h("div", { class: "gm-addbox" },
    fields,
    h("div", { class: "gm-qty" }, h("label", { for: "p-qty" }, "Quantity"), qty),
    button, status);
  return { root, button, add: addNow };
}

/* ── Cart page ── */
export async function cartPage() {
  const root = document.getElementById("cart");
  const [cat, cfg] = await Promise.all([loadCatalog(), shopConfig()]);
  const max = cfg.maxPerLine || 20;
  const msg = cfg.messages || {};
  let fulfilment = "pickup";
  let busy = false;
  let error = "";
  let code = "";        // what is typed in the box
  let applied = null;   // { code, discount (dollars), label } once the Worker has accepted it
  let codeMsg = "";

  if (!cfg.checkoutEndpoint) {
    root.replaceChildren(h("p", {}, "The online cart is not switched on yet. ", h("a", { href: "/shop/all.html" }, "Browse the shop"), "."));
    return;
  }

  const resolve = (l) => {
    const p = cat.products.find((x) => x.slug === l.slug);
    const ok = !!p && (p.status === "available" || p.status === "preorder") && variationOf(p, l.option) === l.id;
    return { l, p, ok, price: ok ? unitPrice(p, l.option) : 0 };
  };

  const ask = (rows, extra) => fetch(cfg.checkoutEndpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ items: rows.map((r) => ({ variationId: r.l.id, quantity: r.l.qty })), fulfilment, ...extra }),
  });

  /* Ask the Worker what the code takes off. The same call runs again when the cart changes. */
  async function applyCode() {
    const typed = code.trim();
    const rows = lines.map(resolve).filter((r) => r.ok);
    if (!typed || !rows.length) { applied = null; codeMsg = ""; return render(); }
    codeMsg = "Checking…"; render();
    try {
      const res = await ask(rows, { coupon: typed, preview: true });
      const data = await res.json().catch(() => ({}));
      if (res.ok) { applied = { code: typed.toUpperCase(), discount: (data.discount || 0) / 100, label: data.label || "" }; code = applied.code; codeMsg = ""; }
      else { applied = null; codeMsg = data.error === "coupon_not_applicable" ? msg.couponNotApplicable : data.error === "coupon_expired" ? msg.couponExpired : data.error === "coupon_invalid" ? msg.couponInvalid : msg.checkoutFailed; }
    } catch (e) { console.warn("coupon", e); applied = null; codeMsg = msg.checkoutFailed; }
    render();
  }

  async function checkout(rows) {
    busy = true; error = ""; render();
    track("begin_checkout");
    try {
      const res = await ask(rows, applied ? { coupon: applied.code } : {});
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !/^https:\/\//.test(data.url || "")) throw new Error(data.error || `checkout ${res.status}`);
      location.assign(data.url);
    } catch (e) {
      console.warn("checkout", e);
      error = msg.checkoutFailed || "We could not start checkout.";
      busy = false; render();
    }
  }

  function render() {
    const rows = lines.map(resolve);
    if (!rows.length) {
      root.replaceChildren(h("div", { class: "gm-empty" }, h("p", { class: "gm-lead" }, msg.empty || "Your cart is empty."), h("a", { class: "gm-btn", href: "/shop/all.html" }, "Browse the shop")));
      return;
    }
    const subtotal = rows.reduce((s, r) => s + r.price * r.l.qty, 0);
    const blocked = rows.some((r) => !r.ok);

    const list = h("ul", { class: "gm-cartlines" }, rows.map((r) => {
      const { l, p } = r;
      const name = p ? p.name : "Item no longer available";
      return h("li", { class: "gm-cartline" },
        p?.images?.[0] && h("img", { src: p.images[0].thumb || p.images[0].src, alt: "", width: 96, height: 96, loading: "lazy" }),
        h("div", { class: "gm-cartline__info" },
          h("p", { class: "gm-cartline__name" }, p ? h("a", { href: `/products/${p.slug}.html` }, name) : name),
          l.option && h("p", { class: "gm-note" }, l.option),
          !r.ok && h("p", { class: "gm-form__error" }, "This item can no longer be ordered online. Please remove it.")),
        h("div", { class: "gm-cartline__qty" },
          h("label", { class: "gm-visually-hidden", for: `q-${l.id}` }, `Quantity for ${name}`),
          h("input", { id: `q-${l.id}`, class: "gm-input gm-qty__input", type: "number", min: 1, max, value: l.qty, inputmode: "numeric",
            onchange: (e) => setQty(l.id, parseInt(e.target.value, 10) || 1, max) }),
          h("button", { type: "button", class: "gm-link-btn", onclick: () => setQty(l.id, 0, max), "aria-label": `Remove ${name}` }, "Remove")),
        h("p", { class: "gm-cartline__price" }, r.ok ? money(r.price * l.qty) : ""));
    }));

    const fulfil = h("fieldset", { class: "gm-choices" },
      h("legend", { class: "gm-h-small" }, "How would you like to get it?"),
      ["pickup", "delivery"].map((k) => {
        const f = cfg.fulfilment?.[k] || { label: k, note: "" };
        return h("div", { class: "gm-choice" },
          h("input", { type: "radio", name: "fulfilment", id: `f-${k}`, value: k, checked: fulfilment === k, onchange: () => { fulfilment = k; } }),
          h("label", { for: `f-${k}` }, h("span", { class: "gm-choice__name" }, f.label), h("span", { class: "gm-options__note" }, f.note)));
      }));

    root.replaceChildren(
      list, fulfil,
      h("form", { class: "gm-coupon", onsubmit: (e) => { e.preventDefault(); applyCode(); } },
        h("label", { class: "gm-h-small", for: "c-code" }, msg.couponLabel || "Discount code"),
        h("div", { class: "gm-coupon__row" },
          h("input", { id: "c-code", class: "gm-input", type: "text", value: code, autocomplete: "off", autocapitalize: "characters", spellcheck: "false", maxlength: 32, "aria-describedby": "c-msg",
            oninput: (e) => { code = e.target.value; } }),
          h("button", { type: "submit", class: "gm-btn gm-btn--ghost" }, msg.couponApply || "Apply")),
        h("p", { id: "c-msg", class: codeMsg && !applied && codeMsg !== "Checking…" ? "gm-form__error" : "gm-note", role: "status" },
          applied ? (msg.couponApplied || "Code {code} applied.").replace("{code}", applied.code) : codeMsg)),
      h("div", { class: "gm-carttotal" },
        h("p", {}, h("span", {}, "Subtotal"), h("strong", {}, money(subtotal))),
        applied && applied.discount > 0 && h("p", {}, h("span", {}, `Discount (${applied.code})`), h("strong", {}, `−${money(applied.discount)}`)),
        applied && applied.discount > 0 && h("p", {}, h("span", {}, "Total before delivery and tax"), h("strong", {}, money(Math.max(0, subtotal - applied.discount)))),
        h("p", { class: "gm-note" }, msg.priceNote || "")),
      error && h("p", { class: "gm-form__error", role: "alert" }, error),
      h("button", { type: "button", class: "gm-btn gm-btn--block", disabled: busy || blocked, onclick: () => checkout(rows) }, busy ? "Opening checkout…" : "Check out securely"));
  }

  subscribe(() => { render(); if (applied) applyCode(); });
  render();
}

/* ── Thank-you page: Square sends the buyer here after paying ── */
export function orderThanks() {
  clear();
  track("purchase_return");
}
