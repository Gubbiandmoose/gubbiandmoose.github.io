/* Shared helpers: safe DOM builder, JSON loading, catalogue queries.
   All page content is built with textContent/attributes, never innerHTML,
   so JSON edited by hand cannot inject markup. */

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === "class") el.className = v;
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const cache = new Map();
export function getJSON(url) {
  if (!cache.has(url)) {
    cache.set(
      url,
      fetch(url).then((r) => {
        if (!r.ok) throw new Error(`${url}: ${r.status}`);
        return r.json();
      })
    );
  }
  return cache.get(url);
}

export const money = (n, cur = "CAD") =>
  new Intl.NumberFormat("en-CA", { style: "currency", currency: cur, minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }).format(n);

export function priceLabel(p) {
  const { from, to, currency } = p.price;
  return from === to ? money(from, currency) : `From ${money(from, currency)}`;
}

/* ── Catalogue ─────────────────────────────────────────────── */
let catalogPromise;
export function loadCatalog() {
  if (!catalogPromise) {
    catalogPromise = (async () => {
      const [taxonomy, manifest, featured, ingredients, site] = await Promise.all([
        getJSON("/data/taxonomy.json"),
        getJSON("/data/products/index.json"),
        getJSON("/data/featured.json"),
        getJSON("/data/ingredients.json"),
        getJSON("/data/site.json"),
      ]);
      const products = await Promise.all(manifest.products.map((s) => getJSON(`/data/products/${s}.json`)));
      const order = (featured.sections.home?.products || []).map((x) => x.slug);
      products.sort((a, b) => {
        const ia = order.indexOf(a.slug), ib = order.indexOf(b.slug);
        if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
        return a.name.localeCompare(b.name);
      });
      const tagById = Object.fromEntries(taxonomy.tags.map((t) => [t.id, t]));
      const catById = Object.fromEntries(taxonomy.categories.map((c) => [c.id, c]));
      const colById = Object.fromEntries(taxonomy.collections.map((c) => [c.id, c]));
      const ingById = Object.fromEntries(ingredients.ingredients.map((i) => [i.id, i]));
      return { taxonomy, products, featured, ingredients, site, tagById, catById, colById, ingById };
    })();
  }
  return catalogPromise;
}

export const inCategory = (p, id) => p.category === id || (p.also_in || []).includes(id);
export const inCollection = (p, id) => (p.collections || []).includes(id);

/* Products related by shared category, collection and tags. */
export function related(cat, product, n = 4) {
  return cat.products
    .filter((p) => p.slug !== product.slug)
    .map((p) => {
      let s = 0;
      if (p.category === product.category) s += 3;
      s += p.tags.filter((t) => product.tags.includes(t)).length;
      s += (p.collections || []).filter((c) => (product.collections || []).includes(c)).length;
      return [s, p];
    })
    .filter(([s]) => s > 0)
    .sort((a, b) => b[0] - a[0])
    .slice(0, n)
    .map(([, p]) => p);
}

/* ── Product card ──────────────────────────────────────────── */
export function productCard(cat, p, blurb, level = "h3") {
  const img = p.images[0];
  const category = cat.catById[p.category];
  return h(
    "article",
    { class: "gm-card" },
    h(
      "div",
      { class: "gm-card__media" },
      img && h("img", { src: img.thumb || img.src, alt: "", width: 480, height: 600, loading: "lazy", decoding: "async" }),
      p.status !== "available" && h("span", { class: "gm-badge gm-badge--float" }, statusLabel(p.status))
    ),
    h(
      "div",
      { class: "gm-card__body" },
      h("p", { class: "gm-card__meta" }, blurb || category?.label || ""),
      h(level, { class: "gm-card__title" }, h("a", { href: `/products/${p.slug}.html` }, p.name)),
      h("p", { class: "gm-card__price" }, priceLabel(p))
    )
  );
}

export const statusLabel = (s) => ({ "coming-soon": "Coming soon", preorder: "Pre-order", "sold-out": "Sold out", available: "Available" }[s] || s);

export function setMeta({ title, description }) {
  if (title) document.title = title;
  if (description) document.querySelector('meta[name="description"]')?.setAttribute("content", description);
}
