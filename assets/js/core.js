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
      const [taxonomy, manifest, featured, ingredients, site, workshopData] = await Promise.all([
        getJSON("/data/taxonomy.json"),
        getJSON("/data/products/index.json"),
        getJSON("/data/featured.json"),
        getJSON("/data/ingredients.json"),
        getJSON("/data/site.json"),
        getJSON("/data/workshops.json"),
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
      const workshops = (workshopData.workshops || []).filter((w) => w.active !== false);
      return { taxonomy, products, featured, ingredients, site, workshops, tagById, catById, colById, ingById };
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

/* ── Icons: 24x24 line icons, drawn with currentColor ─────── */
const ICONS = {
  heart: ["M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"],
  gift: ["M4 9h16v4H4z", "M5 13h14v7H5z", "M12 9v11", "M12 9C9.5 9 8 8 8 6.7 8 5.3 9.6 4.4 12 9z", "M12 9c2.5 0 4-1 4-2.3 0-1.4-1.6-2.3-4 2.3z"],
  leaf: ["M5 19C5 10 10 5 19 5c0 9-5 14-14 14z", "M5 19c3-5 6-8 10-10"],
  mail: ["M4 6h16v12H4z", "M4 7l8 6 8-6"],
  instagram: ["M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z", "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z", "M17.2 6.8h.01"],
  return: ["M4 12a8 8 0 1 0 2.6-5.9", "M4 4v4h4"],
  question: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "M9.6 9.5a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2 1-1.2 1.8", "M12 17h.01"],
  flame: ["M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z"],
  pin: ["M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z", "M12 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"],
  lock: ["M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z", "M9 12l2 2 4-4"],
  truck: ["M3 6h11v9H3z", "M14 9h4l3 3v3h-7z", "M7 18.2h.01", "M17 18.2h.01"],
  palette: ["M12 3a9 9 0 1 0 0 18c1.2 0 2-.8 2-1.8 0-1.4-1-1.6-1-2.7 0-.9.7-1.5 1.6-1.5H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8z", "M7.5 11h.01", "M10 7.5h.01", "M14.5 7.5h.01"],
  box: ["M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z", "M3 7.5l9 4.5 9-4.5", "M12 12v9"],
  spark: ["M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"],
};
export function icon(name, cls = "gm-icon") {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", cls);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  (ICONS[name] || ICONS.spark).forEach((d) => {
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", d);
    svg.append(p);
  });
  return svg;
}

/* ── Photos for taxonomy entries ──────────────────────────── */
/* A category or collection uses its cover product; a tag uses the first product that carries it. */
export function photoFor(cat, kind, id, used) {
  let p;
  if (kind === "tag") {
    // Prefer a product no earlier tag in the same list has used, so neighbours do not repeat a photo.
    const all = cat.products.filter((x) => x.tags.includes(id));
    p = all.find((x) => !used?.has(x.slug)) || all[0];
    if (p) used?.add(p.slug);
  }
  else {
    const entry = (kind === "category" ? cat.catById : cat.colById)[id];
    p = cat.products.find((x) => x.slug === entry?.cover);
  }
  const im = p?.images[0];
  return im ? { src: im.thumb || im.src, alt: "" } : null;
}
export const countTag = (cat, id) => cat.products.filter((p) => p.tags.includes(id)).length;
