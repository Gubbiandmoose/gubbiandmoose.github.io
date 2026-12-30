/* Page renderers. Each reads its mount points and the data files only. */
import { h, getJSON, loadCatalog, productCard, priceLabel, related, inCategory, inCollection, setMeta, statusLabel, money, icon, photoFor } from "./core.js";
import { track, trackSearch } from "./analytics.js";
import { cartAvailable, buyBox } from "./cart.js";
import { loadForm } from "./form.js";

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
      h("a", { class: `gm-arch gm-arch--${i + 1}`, href: `/products/${slug}.html` },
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
  cat.site.promises.forEach((x) => pr.append(h("li", {}, x.icon && h("span", { class: "gm-iconcard__icon" }, icon(x.icon)), h("h3", {}, x.title), h("p", {}, x.text))));

  // Browse by scent and by occasion: round photos from the products that carry each tag
  const strip = (mountId, group) => {
    const mount = $(mountId);
    if (!mount) return;
    cat.taxonomy.tags.filter((t) => t.group === group).forEach((t) => {
      const ph = photoFor(cat, "tag", t.id);
      mount.append(h("li", {}, h("a", { class: "gm-bubble", href: `/shop/all.html?tags=${t.id}` },
        ph ? h("img", { src: ph.src, alt: "", width: 160, height: 160, loading: "lazy", decoding: "async" }) : h("span", { class: "gm-bubble__img" }),
        h("span", { class: "gm-bubble__label" }, t.label))));
    });
  };
  strip("#home-scents", "scent");
  strip("#home-occasions", "occasion");

  // "Hear about new pieces first": the launch-updates form (data/forms.json)
  const signup = await loadForm("launch-updates");
  if (signup) $("#main").append(h("section", { class: "gm-section gm-section--tint" }, h("div", { class: "gm-container gm-narrow" }, signup)));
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

  const filtersEl = $("#filters");
  const toggleBtn = $("#filters-toggle");
  const activeEl = $("#active-filters");
  // Filters live in a modal: clicking the dimmed area, pressing Escape or Done closes it.
  const dlg = $("#filters-dialog");
  toggleBtn.addEventListener("click", () => { dlg.showModal(); toggleBtn.setAttribute("aria-expanded", "true"); });
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener("close", () => toggleBtn.setAttribute("aria-expanded", "false"));
  $("#filters-close").addEventListener("click", () => dlg.close());
  $("#filters-done").addEventListener("click", () => dlg.close());
  $("#filters-clear").addEventListener("click", () => { state.tags.clear(); state.category = ""; update(); });
  const gridEl = $("#grid");
  const statusEl = $("#result-status");
  const clearBtn = h("button", { type: "button", class: "gm-link-btn", onclick: () => { state.tags.clear(); state.category = ""; update(); } }, "Clear filters");

  const countFor = (pred) => items.filter(pred).length;
  const chip = (key, label, pressed, count, onclick) =>
    h("button", { type: "button", class: "gm-chip", "aria-pressed": String(pressed), dataset: { key }, onclick }, label, h("span", { class: "gm-chip__n" }, count));

  function buildFilters() {
    filtersEl.replaceChildren();
    if (type === "all") {
      filtersEl.append(
        h("fieldset", { class: "gm-filter" }, h("legend", {}, "Category"),
          h("div", { class: "gm-chips" },
            cat.taxonomy.categories.map((c) => chip(`c:${c.id}`, c.label, state.category === c.id, countFor((p) => inCategory(p, c.id)), () => { state.category = state.category === c.id ? "" : c.id; update(); }))))
      );
    }
    groups.forEach((g) => {
      filtersEl.append(
        h("fieldset", { class: "gm-filter" }, h("legend", {}, g.label),
          h("div", { class: "gm-chips" },
            g.tags.map((t) => chip(`t:${t.id}`, t.label, state.tags.has(t.id), countFor((p) => p.tags.includes(t.id)), () => { state.tags.has(t.id) ? state.tags.delete(t.id) : state.tags.add(t.id); update(); }))))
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
    const focusKey = document.activeElement?.dataset?.key;
    buildFilters();
    if (focusKey) filtersEl.querySelector(`[data-key="${focusKey}"]`)?.focus();
    activeEl.replaceChildren(
      ...(state.category ? [h("li", {}, h("button", { type: "button", class: "gm-remove", "aria-label": `Remove filter ${cat.catById[state.category].label}`, onclick: () => { state.category = ""; update(); } }, cat.catById[state.category].label, h("span", { "aria-hidden": "true" }, " ×")))] : []),
      ...[...state.tags].map((t) => h("li", {}, h("button", { type: "button", class: "gm-remove", "aria-label": `Remove filter ${cat.tagById[t].label}`, onclick: () => { state.tags.delete(t); update(); } }, cat.tagById[t].label, h("span", { "aria-hidden": "true" }, " ×"))))
    );
    $("#filters-count").textContent = `${list.length} ${list.length === 1 ? "product" : "products"}`;
    $("#filters-clear").hidden = !(state.tags.size || state.category);
    toggleBtn.firstChild.textContent = state.tags.size + (state.category ? 1 : 0) ? `Filters (${state.tags.size + (state.category ? 1 : 0)})` : "Filters";
    gridEl.replaceChildren(...list.map((p) => h("li", {}, productCard(cat, p, undefined, "h2"))));
    const active = state.tags.size + (state.category ? 1 : 0);
    statusEl.replaceChildren(`${list.length} ${list.length === 1 ? "product" : "products"}`, ...(active ? [" ", clearBtn] : []));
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
  // Cover photo beside the title on category and collection pages
  const art = $("#hub-art");
  if (art) {
    const cover = hub && cat.products.find((p) => p.slug === hub.cover)?.images[0];
    if (cover) art.append(h("img", { src: cover.src, alt: cover.alt, width: 600, height: 750, loading: "eager", decoding: "async" }));
    else art.remove();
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
  track("view_product", { product: p.slug, product_category: p.category });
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
  buy.textContent = p.status === "available" ? "Choose options and check out" : p.status === "preorder" ? "Pre-order on Square" : "View on Square";
  $("#p-buy-note").textContent = p.options
    ? `You will pick your ${p.options.label.toLowerCase()}, then pickup or delivery, on the next page. Square handles the cart and payment.`
    : "You will choose pickup or delivery on the next page. Square handles the cart and payment.";
  $("#p-custom").hidden = !p.tags.includes("customizable");

  // Coming soon or sold out: nothing to buy, so offer to tell people when there is news (the "notify" form in forms.json)
  const unavailable = p.status === "coming-soon" || p.status === "sold-out";
  if (unavailable) {
    buy.hidden = true;
    $("#p-buy-note").textContent = p.status === "coming-soon" ? "Not on sale yet." : "Sold out for now.";
    const form = await loadForm("notify", { Product: p.name, Status: statusLabel(p.status) }, undefined, { title: p.status === "coming-soon" ? "Tell me when it is ready" : "Tell me when it is back", anchor: "notify" });
    if (form) $("#p-notify").append(form);
  } else if (p.status === "preorder") {
    // Pre-order wording comes from the product file (preorder.note, preorder.ships); nothing is promised here
    const when = p.preorder?.ships;
    $("#p-buy-note").textContent = p.preorder?.note || (when ? `Pre-order. Expected ${when}.` : "Pre-order.");
  }

  // On-site cart: when switched on and this product is mapped to Square, adding replaces the Square link
  let watch = buy;
  let stickyBtn = h("a", { class: "gm-btn", href: p.square.url, rel: "noopener" }, p.status === "available" ? "Check out" : "View on Square");
  if (await cartAvailable(p)) {
    const box = await buyBox(p);
    opts.hidden = true;
    buy.hidden = true;
    const cartNote = "Pickup or delivery is chosen in your cart. Square takes the payment securely.";
    $("#p-buy-note").textContent = p.status === "preorder" ? `${$("#p-buy-note").textContent} ${cartNote}` : cartNote;
    buy.before(box.root);
    watch = box.button;
    stickyBtn = h("button", { type: "button", class: "gm-btn", onclick: box.add }, p.status === "preorder" ? "Pre-order" : "Add to cart");
  }
  if (unavailable) { stickyBtn = h("a", { class: "gm-btn", href: "#p-notify" }, "Notify me"); watch = $("#p-notify"); }

  // Mobile: keep the buy button on screen until the real one is visible
  const bar = h("aside", { class: "gm-stickybuy", hidden: true, "aria-label": "Quick buy" },
    h("div", { class: "gm-stickybuy__info" }, h("strong", {}, p.name), h("span", {}, priceLabel(p))),
    stickyBtn
  );
  document.body.append(bar);
  new IntersectionObserver(([e]) => { bar.hidden = e.isIntersecting; }).observe(watch);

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
          h("div", {}, h("h3", { class: "gm-mat__name" }, h("a", { href: `/about/ingredients.html#${i.id}` }, i.name)), h("p", { class: "gm-mat__what" }, i.what)),
          h("ul", { class: "gm-docs" }, i.documents.length ? i.documents.map(docChip) : h("li", { class: "gm-doc gm-doc--none" }, "No document expected for this material"))
        )
      )
    );
    $("#p-ingredients-note").textContent = cat.ingredients.notice;
  } else ing.hidden = true;

  // Tags
  const tagsEl = $("#p-tags");
  p.tags.forEach((t) => { const tag = cat.tagById[t]; if (tag) tagsEl.append(h("li", {}, h("a", { class: "gm-pill", href: `/shop/all.html?tags=${t}` }, tag.label))); });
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
          used.length > 0 && [h("h3", { class: "gm-h-small" }, "Products that use it"), h("ul", { class: "gm-inline" }, used.map((p) => h("li", {}, h("a", { href: `/products/${p.slug}.html` }, p.name))))]
        )
      )
    );
  });
}

/* ── Search ────────────────────────────────────────────────── */
export async function search() {
  const [cat, { pages }] = await Promise.all([loadCatalog(), getJSON("/data/pages.json")]);
  const input = $("#q"), out = $("#search-results"), status = $("#search-status");
  const norm = (t) => String(t).toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const docs = cat.products.map((p) => {
    const tags = p.tags.map((t) => cat.tagById[t]?.label || "").join(" ");
    const cols = (p.collections || []).map((c) => cat.colById[c]?.label || "").join(" ");
    const mats = (p.ingredients || []).map((i) => cat.ingById[i]?.name || "").join(" ");
    return { kind: "product", p, title: norm(p.name), strong: norm(`${tags} ${cat.catById[p.category]?.label} ${cols}`), weak: norm(`${p.summary} ${p.description.join(" ")} ${mats}`) };
  });
  const pageDocs = pages.map((g) => ({ kind: "page", g, title: norm(g.title), strong: "", weak: norm(g.text) }));

  // Pagefind index (built by scripts/search-index.mjs). If it is missing, the built-in matcher below answers instead.
  let pf = null;
  try { pf = await import("/pagefind/pagefind.js"); await pf.init(); } catch (e) { pf = null; }
  const bySlug = Object.fromEntries(cat.products.map((p) => [p.slug, p]));

  // Pagefind returns an excerpt with <mark> around the matches. Build it from text nodes, never innerHTML.
  const plain = (html) => new DOMParser().parseFromString(`<body>${html}`, "text/html").body.textContent;
  function highlighted(excerpt, title = "") {
    const nodes = [];
    let inMark = false;
    // The snippet often starts with the result's own title, which is already shown above it
    let drop = plain(String(excerpt).replace(/<\/?mark>/g, "")).startsWith(title) ? title.length : 0;
    for (const part of String(excerpt).split(/(<\/?mark>)/)) {
      if (part === "<mark>") { inMark = true; continue; }
      if (part === "</mark>") { inMark = false; continue; }
      let t = plain(part);
      if (drop) { const cut = Math.min(drop, t.length); t = t.slice(cut); drop -= cut; }
      if (!nodes.length) t = t.replace(/^[.\s]+/, "");
      if (t) nodes.push(inMark ? h("mark", {}, t) : t);
    }
    return nodes;
  }

  async function viaPagefind(q) {
    const found = await pf.debouncedSearch(q, {}, 120);
    if (!found) return null; // a newer search replaced this one
    const data = await Promise.all(found.results.slice(0, 40).map((r) => r.data()));
    const prods = [], pgs = [];
    for (const d of data) {
      if (d.meta.type === "product" && bySlug[d.meta.slug]) prods.push(bySlug[d.meta.slug]);
      else pgs.push({ title: d.meta.title, url: d.url, blurb: highlighted(d.excerpt, d.meta.title) });
    }
    return { prods, pgs };
  }

  function run(q) {
    const words = norm(q).split(/[^a-z0-9$]+/).filter(Boolean);
    if (!words.length) return [];
    return [...docs, ...pageDocs]
      .map((d) => {
        let score = 0;
        for (const w of words) {
          const s = d.title.includes(w) ? 6 : d.strong.includes(w) ? 3 : d.weak.includes(w) ? 1 : 0;
          if (!s) return [0, d];
          score += s;
        }
        return [score, d];
      })
      .filter(([s]) => s > 0)
      .sort((a, b) => b[0] - a[0])
      .map(([, d]) => d);
  }

  function viaFallback(q) {
    const hits = run(q);
    return {
      prods: hits.filter((d) => d.kind === "product").map((d) => d.p),
      pgs: hits.filter((d) => d.kind === "page").map((d) => ({ title: d.g.title, url: d.g.url, blurb: `${d.g.text.split(". ")[0]}.` })),
    };
  }

  async function render() {
    const q = input.value.trim();
    const url = new URL(location.href);
    q ? url.searchParams.set("q", q) : url.searchParams.delete("q");
    history.replaceState(null, "", url);
    if (!q) { status.textContent = ""; out.replaceChildren(suggest()); return; }
    const found = pf ? await viaPagefind(q) : viaFallback(q);
    if (!found) return;
    const { prods, pgs } = found;
    const total = prods.length + pgs.length;
    trackSearch(total);
    const parts = [prods.length &&`${prods.length} product${prods.length === 1 ? "" : "s"}`, pgs.length && `${pgs.length} ${pgs.length === 1 ? "result" : "results"} in pages and guides`].filter(Boolean);
    status.textContent = total ? `${parts.join(" and ")} for “${q}”` : `Nothing found for “${q}”`;
    if (!total) { out.replaceChildren(h("div", { class: "gm-empty" }, h("p", {}, "Try a simpler word such as candle, beeswax, floral or gift, or browse by category."), suggest())); return; }
    out.replaceChildren(
      prods.length > 0 && h("ul", { class: "gm-grid" }, prods.map((p) => h("li", {}, productCard(cat, p, undefined, "h2")))),
      pgs.length > 0 && h("div", {}, h("h2", { class: "gm-h-small" }, "Pages and guides"), h("ul", { class: "gm-linklist" }, pgs.map((g) => h("li", {}, h("a", { href: g.url }, g.title), h("span", {}, " ", g.blurb)))))
    );
  }

  function suggest() {
    const term = (label, url) => h("li", {}, h("a", { class: "gm-pill", href: url }, label));
    return h("div", { class: "gm-suggest" },
      h("h2", { class: "gm-h-small" }, "Popular searches"),
      h("ul", { class: "gm-pills" }, ["beeswax", "floral", "gift", "diffuser", "tray", "wedding"].map((w) => h("li", {}, h("button", { type: "button", class: "gm-pill", onclick: () => { input.value = w; render(); input.focus(); } }, w)))),
      h("h2", { class: "gm-h-small" }, "Or browse"),
      h("ul", { class: "gm-pills" }, [...cat.taxonomy.categories, ...cat.taxonomy.collections.filter((c) => c.active)].map((c) => term(c.label, c.url)))
    );
  }

  input.value = new URLSearchParams(location.search).get("q") || "";
  input.addEventListener("input", render);
  $("#search-form").addEventListener("submit", (e) => { e.preventDefault(); render(); });
  render();
  if (!input.value) input.focus({ preventScroll: true });
}
