/* Page renderers. Each reads its mount points and the data files only. */
import { h, getJSON, loadCatalog, productCard, priceLabel, related, inCategory, inCollection, setMeta, statusLabel, money } from "./core.js";

const $ = (s, r = document) => r.querySelector(s);

/* ── Home ──────────────────────────────────────────────────── */
export async function home() {
  const [cat, home] = await Promise.all([loadCatalog(), getJSON("/data/home.json")]);
  const bySlug = Object.fromEntries(cat.products.map((p) => [p.slug, p]));

  // Hero photos in staggered arches
  const photos = $("#hero-photos");
  home.hero.photos.forEach((slug, i) => {
    const p = bySlug[slug];
    if (!p) return;
    photos.append(
      h("a", { class: `gm-arch gm-arch--${i + 1}`, href: `/products/${slug}/` },
        h("img", { src: p.images[0].src, alt: p.images[0].alt, width: 900, height: 900, loading: i === 0 ? "eager" : "lazy", decoding: "async", fetchpriority: i === 0 ? "high" : "auto" }),
        h("span", { class: "gm-arch__cap" }, p.name)
      )
    );
  });

  // Categories
  const cats = $("#home-categories");
  cat.taxonomy.categories.forEach((c) => {
    const cover = bySlug[c.cover]?.images[0];
    const count = cat.products.filter((p) => inCategory(p, c.id)).length;
    cats.append(
      h("li", {}, h("a", { class: "gm-tile", href: c.url },
        cover && h("img", { src: cover.thumb || cover.src, alt: "", width: 480, height: 600, loading: "lazy", decoding: "async" }),
        h("span", { class: "gm-tile__body" }, h("span", { class: "gm-tile__title" }, c.label), h("span", { class: "gm-tile__text" }, c.blurb), h("span", { class: "gm-tile__count" }, `${count} products`))
      ))
    );
  });

  // Featured
  const sec = cat.featured.sections.home;
  $("#featured-title").textContent = sec.title;
  $("#featured-intro").textContent = sec.intro || "";
  const grid = $("#featured-grid");
  sec.products.forEach((f) => { const p = bySlug[f.slug]; if (p) grid.append(h("li", {}, productCard(cat, p, f.blurb))); });

  // Gifts strip
  const gifts = cat.featured.sections.gifts;
  const gg = $("#gifts-grid");
  if (gg) gifts.products.forEach((f) => { const p = bySlug[f.slug]; if (p) gg.append(h("li", {}, productCard(cat, p, f.blurb))); });

  // Promises
  const pr = $("#promises");
  cat.site.promises.forEach((x) => pr.append(h("li", {}, h("h3", {}, x.title), h("p", {}, x.text))));
}

/* ── Catalogue / hubs ──────────────────────────────────────── */
export async function catalog() {
  const cat = await loadCatalog();
  const body = document.body;
  const type = body.dataset.hubType || "all"; // category | collection | all
  const id = body.dataset.hubId || "";
  let items = cat.products;
  if (type === "category") items = items.filter((p) => inCategory(p, id));
  if (type === "collection") items = items.filter((p) => inCollection(p, id));

  const hub = type === "category" ? cat.catById[id] : type === "collection" ? cat.colById[id] : null;

  // Filter groups present in this item set
  const used = new Set(items.flatMap((p) => p.tags));
  const groups = cat.taxonomy.tag_groups
    .map((g) => ({ ...g, tags: cat.taxonomy.tags.filter((t) => t.group === g.id && used.has(t.id)) }))
    .filter((g) => g.tags.length > 0);

  const state = { tags: new Set(), category: "", sort: "recommended" };
  const q = new URLSearchParams(location.search);
  (q.get("tags") || q.get("tag") || "").split(",").filter((t) => cat.tagById[t]).forEach((t) => state.tags.add(t));
  if (type === "all" && cat.catById[q.get("category")]) state.category = q.get("category");
  if (["price-asc", "price-desc", "name"].includes(q.get("sort"))) state.sort = q.get("sort");

  const wrap = $("#filters-wrap");
  const mq = matchMedia("(min-width: 62rem)");
  const syncWrap = () => { wrap.open = mq.matches; };
  syncWrap();
  mq.addEventListener("change", syncWrap);
  const filtersEl = $("#filters");
  const gridEl = $("#grid");
  const statusEl = $("#result-status");
  const clearBtn = h("button", { type: "button", class: "gm-link-btn", onclick: () => { state.tags.clear(); state.category = ""; update(); } }, "Clear filters");

  const countFor = (pred) => items.filter(pred).length;
  const chip = (label, pressed, count, onclick) =>
    h("button", { type: "button", class: "gm-chip", "aria-pressed": String(pressed), onclick }, label, h("span", { class: "gm-chip__n" }, count));

  function buildFilters() {
    filtersEl.replaceChildren();
    if (type === "all") {
      filtersEl.append(
        h("fieldset", { class: "gm-filter" }, h("legend", {}, "Category"),
          h("div", { class: "gm-chips" },
            cat.taxonomy.categories.map((c) => chip(c.label, state.category === c.id, countFor((p) => inCategory(p, c.id)), () => { state.category = state.category === c.id ? "" : c.id; update(); }))))
      );
    }
    groups.forEach((g) => {
      filtersEl.append(
        h("fieldset", { class: "gm-filter" }, h("legend", {}, g.label),
          h("div", { class: "gm-chips" },
            g.tags.map((t) => chip(t.label, state.tags.has(t.id), countFor((p) => p.tags.includes(t.id)), () => { state.tags.has(t.id) ? state.tags.delete(t.id) : state.tags.add(t.id); update(); }))))
      );
    });
  }

  function visible() {
    let list = items.filter((p) => (!state.category || inCategory(p, state.category)) && [...state.tags].every((t) => p.tags.includes(t)));
    if (state.sort === "price-asc") list = [...list].sort((a, b) => a.price.from - b.price.from);
    if (state.sort === "price-desc") list = [...list].sort((a, b) => b.price.from - a.price.from);
    if (state.sort === "name") list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    return list;
  }

  function update(first) {
    const list = visible();
    buildFilters();
    gridEl.replaceChildren(...list.map((p) => h("li", {}, productCard(cat, p, undefined, "h2"))));
    const active = state.tags.size + (state.category ? 1 : 0);
    statusEl.replaceChildren(`${list.length} ${list.length === 1 ? "product" : "products"}`, active ? [" ", clearBtn] : "");
    if (!list.length) gridEl.append(h("li", { class: "gm-empty" }, "Nothing matches those filters. Try removing one."));
    const sp = new URLSearchParams();
    if (state.category) sp.set("category", state.category);
    if (state.tags.size) sp.set("tags", [...state.tags].join(","));
    if (state.sort !== "recommended") sp.set("sort", state.sort);
    const qs = sp.toString();
    if (!first) history.replaceState(null, "", location.pathname + (qs ? `?${qs}` : ""));
  }

  $("#sort").value = state.sort;
  $("#sort").addEventListener("change", (e) => { state.sort = e.target.value; update(); });
  update(true);

  // Sibling hubs
  const sib = $("#other-hubs");
  if (sib) {
    const links = [...cat.taxonomy.categories, ...cat.taxonomy.collections.filter((c) => c.active)].filter((c) => c.id !== id);
    links.forEach((c) => sib.append(h("li", {}, h("a", { href: c.url, class: "gm-pill" }, c.label))));
  }
  if (hub) setMeta({ title: `${hub.label} | Gubbi & Moose` });
}

/* ── Product ───────────────────────────────────────────────── */
export async function product() {
  const cat = await loadCatalog();
  const slug = document.body.dataset.product;
  const p = cat.products.find((x) => x.slug === slug);
  const main = $("#product");
  if (!p) { main.replaceChildren(h("p", { class: "gm-container" }, "Product not found.")); return; }
  setMeta({ title: p.seo?.title || `${p.name} | Gubbi & Moose`, description: p.seo?.description || p.summary });

  const category = cat.catById[p.category];
  $("#crumbs").replaceChildren(
    h("li", {}, h("a", { href: "/" }, "Home")),
    h("li", {}, h("a", { href: category.url }, category.label)),
    h("li", { "aria-current": "page" }, p.name)
  );

  // Gallery
  const stage = $("#gallery-stage");
  const thumbs = $("#gallery-thumbs");
  const show = (i) => {
    const im = p.images[i];
    stage.replaceChildren(h("img", { src: im.src, alt: im.alt, width: 900, height: 900, decoding: "async", fetchpriority: "high" }));
    thumbs.querySelectorAll("button").forEach((b, j) => b.setAttribute("aria-current", String(j === i)));
  };
  p.images.forEach((im, i) =>
    thumbs.append(h("li", {}, h("button", { type: "button", "aria-label": `Show photo ${i + 1} of ${p.images.length}`, "aria-current": "false", onclick: () => show(i) }, h("img", { src: im.thumb || im.src, alt: "", width: 96, height: 96, loading: "lazy" }))))
  );
  if (p.images.length) show(0);
  if (p.images.length < 2) thumbs.hidden = true;

  // Info
  $("#p-cat").textContent = category.label;
  $("#p-cat").href = category.url;
  $("#p-name").textContent = p.name;
  $("#p-price").textContent = priceLabel(p);
  $("#p-summary").textContent = p.summary;
  const st = $("#p-status");
  if (p.status !== "available") { st.textContent = statusLabel(p.status); st.hidden = false; }

  const opts = $("#p-options");
  if (p.options) {
    opts.append(
      h("h2", { class: "gm-h-small" }, `${p.options.label}s`),
      h("ul", { class: "gm-options" }, p.options.choices.map((c) => h("li", {}, h("span", { class: "gm-options__name" }, c.name), c.note && h("span", { class: "gm-options__note" }, c.note), c.price !== p.price.from && h("span", { class: "gm-options__note" }, money(c.price)))))
    );
  } else opts.hidden = true;

  const buy = $("#p-buy");
  buy.href = p.square.url;
  buy.textContent = p.status === "available" ? "Choose options and check out" : "View on Square";
  $("#p-buy-note").textContent = p.options
    ? `You will pick your ${p.options.label.toLowerCase()}, then pickup or delivery, on the next page. Square handles the cart and payment.`
    : "You will choose pickup or delivery on the next page. Square handles the cart and payment.";
  $("#p-custom").hidden = !p.tags.includes("customizable");

  // Description
  const desc = $("#p-desc");
  p.description.forEach((t) => desc.append(h("p", {}, t)));
  if (p.details?.length) desc.append(h("h3", { class: "gm-h-small" }, "Details"), h("ul", { class: "gm-list" }, p.details.map((d) => h("li", {}, d))));
  if (p.instructions?.length) desc.append(h("h3", { class: "gm-h-small" }, "Care and use"), h("ul", { class: "gm-list" }, p.instructions.map((d) => h("li", {}, d))));

  // Ingredients and documents
  const ing = $("#p-ingredients");
  const list = (p.ingredients || []).map((i) => cat.ingById[i]).filter(Boolean);
  if (list.length) {
    $("#p-ingredients-list").append(
      ...list.map((i) =>
        h("li", { class: "gm-mat" },
          h("div", {}, h("h3", { class: "gm-mat__name" }, h("a", { href: `/ingredients/#${i.id}` }, i.name)), h("p", { class: "gm-mat__what" }, i.what)),
          h("ul", { class: "gm-docs" }, i.documents.length ? i.documents.map(docChip) : h("li", { class: "gm-doc gm-doc--none" }, "No document expected for this material"))
        )
      )
    );
    $("#p-ingredients-note").textContent = cat.ingredients.notice;
  } else ing.hidden = true;

  // Tags
  const tagsEl = $("#p-tags");
  p.tags.forEach((t) => { const tag = cat.tagById[t]; if (tag) tagsEl.append(h("li", {}, h("a", { class: "gm-pill", href: `/products/?tags=${t}` }, tag.label))); });
  (p.collections || []).forEach((c) => { const col = cat.colById[c]; if (col?.active) tagsEl.append(h("li", {}, h("a", { class: "gm-pill gm-pill--solid", href: col.url }, col.label))); });

  // Related
  const rel = $("#related-grid");
  const rs = related(cat, p, 4);
  rs.forEach((r) => rel.append(h("li", {}, productCard(cat, r))));
  if (!rs.length) $("#related").hidden = true;
}

function docChip(d) {
  const label = `${d.type}: ${d.title}`;
  if (d.status === "current" && d.url) {
    return h("li", { class: "gm-doc gm-doc--ok" }, h("a", { href: d.url, rel: "noopener" }, label), d.updated && h("span", { class: "gm-doc__meta" }, `Updated ${d.updated}`));
  }
  return h("li", { class: "gm-doc gm-doc--pending" }, h("span", { "aria-disabled": "true" }, label), h("span", { class: "gm-doc__meta" }, "Link to be added"));
}

/* ── Ingredients ───────────────────────────────────────────── */
export async function ingredients() {
  const cat = await loadCatalog();
  const data = cat.ingredients;
  $("#ing-notice").textContent = data.notice;
  const sup = $("#ing-suppliers");
  data.suppliers.forEach((s) => sup.append(h("li", {}, h("a", { href: s.url, rel: "noopener" }, s.name))));

  const toc = $("#ing-toc");
  const list = $("#ing-list");
  data.ingredients.forEach((i) => {
    toc.append(h("li", {}, h("a", { href: `#${i.id}`, class: "gm-pill" }, i.name)));
    const used = cat.products.filter((p) => (p.ingredients || []).includes(i.id));
    list.append(
      h("li", { class: "gm-ing", id: i.id },
        h("div", { class: "gm-ing__head" }, h("p", { class: "gm-eyebrow" }, i.kind), h("h2", { class: "gm-ing__name" }, i.name)),
        h("div", { class: "gm-ing__body" },
          h("p", {}, i.what),
          h("dl", { class: "gm-facts" },
            h("div", {}, h("dt", {}, "Used in"), h("dd", {}, i.usedIn)),
            h("div", {}, h("dt", {}, "Source"), h("dd", {}, i.source)),
            h("div", {}, h("dt", {}, "Supplier"), h("dd", {}, i.supplier || "To be confirmed"))
          ),
          h("h3", { class: "gm-h-small" }, "Supplier documents"),
          h("ul", { class: "gm-docs" }, i.documents.length ? i.documents.map(docChip) : h("li", { class: "gm-doc gm-doc--none" }, "No document expected for this material")),
          used.length > 0 && [h("h3", { class: "gm-h-small" }, "Products that use it"), h("ul", { class: "gm-inline" }, used.map((p) => h("li", {}, h("a", { href: `/products/${p.slug}/` }, p.name))))]
        )
      )
    );
  });
}
