// Site build. Reads data/ and writes the finished site to dist/ (pages, sitemap, robots.txt, copies of assets/ and data/).
// Run from the repo root:  node scripts/build.js        (then serve dist/, see README)
// GitHub Actions runs this on every push and publishes dist/. Nothing in dist/ is committed.
const fs = require("fs");
const path = require("path");
const OUT = process.env.OUT || "dist";
fs.rmSync(OUT, { recursive: true, force: true });
const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const site = read("data/site.json"), tax = read("data/taxonomy.json"), home = read("data/home.json");
// Every data/products/<slug>.json is a product; there is no list to keep in step.
const manifest = fs.readdirSync("data/products").filter((f) => f.endsWith(".json") && f !== "index.json").map((f) => f.slice(0, -5)).sort();
const products = manifest.map((s) => read(`data/products/${s}.json`));
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const written = new Set();
function write(url, html) {
  written.add(url);
  const file = path.join(OUT, url === "/" ? "index.html" : "." + url);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
}

/* Microsoft Clarity tag, async, in every page head. The guard skips it when a visitor opted out on the privacy page
   (localStorage gm-analytics=off) or sends Global Privacy Control. The inner function is Clarity's own snippet. */
const clarityTag = site.analytics?.clarityId
  ? `<script>(function(w,d){try{if(w.localStorage.getItem("gm-analytics")==="off")return}catch(e){}if(w.navigator.globalPrivacyControl)return;(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y)})(w,d,"clarity","script",${JSON.stringify(site.analytics.clarityId)})})(window,document);</script>\n`
  : "";

// Search engines are kept out until data/site.json has "indexing": true. The cart and thank-you pages are never indexed.
const INDEXING = site.indexing === true;
const robotsMeta = (type) => (!INDEXING || type === "cart" || type === "thanks" ? '<!-- PREVIEW: set "indexing": true in data/site.json at launch -->\n<meta name="robots" content="noindex, nofollow">' : "");

/* ── Structured data (schema.org) ──
   Only facts that are on the page: no ratings or reviews, no health or safety claims, no street address. */
const abs = (u) => (u && u.startsWith("/") ? site.baseUrl + u : u);
const ldTag = (list) => (list || []).map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`).join("\n");
const orgLd = {
  "@context": "https://schema.org", "@type": "Organization",
  name: site.name, legalName: site.legalName, url: site.baseUrl,
  logo: site.baseUrl + "/assets/img/brand/icon-512.png", email: site.contact.email, sameAs: [site.contact.instagramUrl],
};
const siteLd = {
  "@context": "https://schema.org", "@type": "WebSite", name: site.name, url: site.baseUrl,
  potentialAction: { "@type": "SearchAction", target: `${site.baseUrl}/search.html?q={search_term_string}`, "query-input": "required name=search_term_string" },
};
const AVAILABILITY = { available: "InStock", "sold-out": "OutOfStock", preorder: "PreOrder" };
function productLd(p) {
  const category = tax.categories.find((c) => c.id === p.category);
  const url = `${site.baseUrl}/products/${p.slug}.html`;
  const currency = p.price.currency || "CAD";
  const prices = p.options?.choices?.length ? p.options.choices.map((c) => c.price) : [p.price.from, p.price.to];
  const low = Math.min(...prices), high = Math.max(...prices);
  const ld = {
    "@context": "https://schema.org", "@type": "Product", name: p.name, description: p.summary, url,
    image: p.images.map((i) => abs(i.src)), brand: { "@type": "Brand", name: site.name }, category: category?.label,
  };
  const availability = AVAILABILITY[p.status];
  if (availability) {
    ld.offers = low === high
      ? { "@type": "Offer", url, priceCurrency: currency, price: low.toFixed(2), availability: `https://schema.org/${availability}`, itemCondition: "https://schema.org/NewCondition" }
      : { "@type": "AggregateOffer", url, priceCurrency: currency, lowPrice: low.toFixed(2), highPrice: high.toFixed(2), offerCount: p.options?.choices?.length || 1, availability: `https://schema.org/${availability}` };
  }
  return ld;
}
function breadcrumbLd(trail) {
  return { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: trail.map(([name, url], i) => ({ "@type": "ListItem", position: i + 1, name, item: abs(url) })) };
}

function page({ url, title, description, body, pageType, bodyAttrs = "", image, ogType = "website", mainClass = "", jsonld = [] }) {
  const canonical = site.baseUrl + url;
  const img = image ? site.baseUrl + image : site.baseUrl + "/assets/img/brand/icon-512.png";
  return `<!doctype html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${canonical}">
${robotsMeta(pageType)}
<meta name="theme-color" content="#132a1f">
<meta property="og:site_name" content="${esc(site.legalName)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="${ogType}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${img}">
<meta name="twitter:card" content="summary_large_image">
${ldTag(jsonld)}
<link rel="icon" href="/assets/img/brand/favicon-32.png" type="image/png" sizes="32x32">
<link rel="apple-touch-icon" href="/assets/img/brand/apple-touch-icon.png">
<link rel="preload" href="/assets/fonts/playfair-display-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/libre-franklin-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/css/brand.css">
<link rel="stylesheet" href="/assets/css/site.css">
<script>try{var t=localStorage.getItem("gm-theme");if(t)document.documentElement.dataset.theme=t}catch(e){}</script>
${clarityTag}<script type="module" src="/assets/js/main.js"></script>
</head>
<body data-page="${pageType}" ${bodyAttrs}>
<a class="gm-skip" href="#main">Skip to content</a>
<div id="gm-banner" class="gm-banner" role="region" aria-label="Announcement"></div>
<header id="gm-header" class="gm-header">
  <noscript><div class="gm-container gm-noscript"><a href="/">Gubbi &amp; Moose</a> · <a href="/shop/all.html">Shop</a> · <a href="/about/ingredients.html">Ingredients</a> · <a href="/about/our-story.html">About</a> · <a href="/help/contact.html">Contact</a></div></noscript>
</header>
<main id="main"${mainClass ? ` class="${mainClass}"` : ""}>
${body}
</main>
<footer id="gm-footer" class="gm-footer"></footer>
</body>
</html>
`;
}

/* ── Home ── */
const h = home;
write("/", page({
  url: "/", pageType: "home", jsonld: [orgLd, siteLd],
  title: "Gubbi & Moose | Handmade candles and gifts from Ottawa",
  description: "Handmade beeswax and soy candles, reed diffusers and small decor pieces, made at home in Ottawa. Checkout by Square.",
  body: `<section class="gm-hero">
  <div class="gm-container gm-hero__grid">
    <div class="gm-hero__copy">
      <p class="gm-eyebrow">${esc(h.hero.kicker)}</p>
      <h1 class="gm-hero__title">${esc(h.hero.title)}</h1>
      <p class="gm-lead">${esc(h.hero.text)}</p>
      <p class="gm-actions"><a class="gm-btn" href="${h.hero.primary.url}">${esc(h.hero.primary.label)}</a> <a class="gm-btn gm-btn--ghost" href="${h.hero.secondary.url}">${esc(h.hero.secondary.label)}</a></p>
    </div>
    <div class="gm-hero__photos" id="hero-photos"></div>
  </div>
</section>
<section class="gm-section" aria-labelledby="cat-title">
  <div class="gm-container">
    <div class="gm-section__head"><h2 id="cat-title" class="gm-h2">${esc(h.categories.title)}</h2><p class="gm-section__intro">${esc(h.categories.text)}</p></div>
    <ul class="gm-tiles" id="home-categories"></ul>
  </div>
</section>
<section class="gm-section gm-section--tight" aria-labelledby="scent-title">
  <div class="gm-container">
    <div class="gm-section__head"><h2 id="scent-title" class="gm-h2">Find your scent</h2><p class="gm-section__intro">Pick a family and see every piece that carries it.</p></div>
    <ul class="gm-bubbles" id="home-scents"></ul>
  </div>
</section>
<section class="gm-section gm-section--tint" aria-labelledby="featured-title">
  <div class="gm-container">
    <div class="gm-section__head"><h2 id="featured-title" class="gm-h2">Featured</h2><p id="featured-intro" class="gm-section__intro"></p></div>
    <ul class="gm-grid gm-grid--3" id="featured-grid"></ul>
    <p class="gm-more"><a href="/shop/all.html">See all products →</a></p>
  </div>
</section>
<section class="gm-section gm-section--tight" aria-labelledby="steps-title">
  <div class="gm-container">
    <h2 id="steps-title" class="gm-h2">${esc(h.steps.title)}</h2>
    <ol class="gm-steps">${h.steps.items.map((s) => `<li><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></li>`).join("")}</ol>
  </div>
</section>
<section class="gm-section gm-story" aria-labelledby="story-title">
  <div class="gm-container gm-story__grid">
    <img class="gm-story__mark" src="/assets/img/brand/mascot.png" alt="" width="240" height="218" loading="lazy">
    <div>
      <p class="gm-eyebrow">${esc(h.story.kicker)}</p>
      <h2 id="story-title" class="gm-h2">${esc(h.story.title)}</h2>
      ${h.story.text.map((t) => `<p>${esc(t)}</p>`).join("\n      ")}
      <p><a class="gm-btn gm-btn--ghost" href="${h.story.link.url}">${esc(h.story.link.label)}</a></p>
    </div>
  </div>
</section>
<section class="gm-section" aria-labelledby="gifts-title">
  <div class="gm-container">
    <div class="gm-section__head"><h2 id="gifts-title" class="gm-h2">Easy to gift</h2><p class="gm-section__intro">Small pieces that wrap well. <a href="/collections/gifts-under-20.html">All gifts under $20</a></p></div>
    <ul class="gm-grid gm-grid--3" id="gifts-grid"></ul>
  </div>
</section>
<section class="gm-section gm-band" aria-labelledby="custom-title">
  <div class="gm-container gm-band__inner">
    <div><h2 id="custom-title" class="gm-h2">${esc(h.custom.title)}</h2><p>${esc(h.custom.text)}</p></div>
    <p class="gm-actions"><a class="gm-btn gm-btn--light" href="${h.custom.link.url}">${esc(h.custom.link.label)}</a> <a class="gm-btn gm-btn--ghost-light" href="${h.custom.secondary.url}">${esc(h.custom.secondary.label)}</a></p>
  </div>
</section>
<section class="gm-section gm-section--tight" aria-labelledby="occasion-title">
  <div class="gm-container">
    <div class="gm-section__head"><h2 id="occasion-title" class="gm-h2">Shopping for an occasion?</h2></div>
    <ul class="gm-bubbles" id="home-occasions"></ul>
  </div>
</section>
<section class="gm-section gm-section--tight" aria-label="Why shop here">
  <div class="gm-container"><ul class="gm-promises" id="promises"></ul></div>
</section>`,
}));

/* ── Catalogue shell (all products + hubs) ── */
function catalogBody({ crumbs, eyebrow, title, lead, extra = "", art = false }) {
  return `<header class="gm-pagehead${art ? " gm-pagehead--split" : ""}">
  <div class="gm-container gm-pagehead__grid">
    <div class="gm-pagehead__copy">
      <nav aria-label="Breadcrumb"><ol class="gm-crumbs">${crumbs.map((c, i) => (i === crumbs.length - 1 ? `<li aria-current="page">${esc(c[0])}</li>` : `<li><a href="${c[1]}">${esc(c[0])}</a></li>`)).join("")}</ol></nav>
      <p class="gm-eyebrow">${esc(eyebrow)}</p>
      <h1 class="gm-h1">${esc(title)}</h1>
      <p class="gm-lead">${esc(lead)}</p>
      <p class="gm-actions"><a class="gm-btn" href="#grid">Browse the pieces</a>${extra || '<a class="gm-btn gm-btn--ghost" href="/search.html">Search</a>'}</p>
      <ul class="gm-pills" id="other-hubs" aria-label="More to browse"></ul>
    </div>
    ${art ? '<div class="gm-pagehead__art" id="hub-art"></div>' : ""}
  </div>
</header>
<div class="gm-container gm-catalog">
  <div class="gm-toolbar">
    <p id="result-status" role="status" aria-live="polite"></p>
    <div class="gm-toolbar__ctl">
      <button type="button" class="gm-filterbtn" id="filters-toggle" aria-expanded="false" aria-controls="filters"><span>Filters</span></button>
      <label class="gm-sort">Sort by <select id="sort"><option value="recommended">Recommended</option><option value="price-asc">Price, low to high</option><option value="price-desc">Price, high to low</option><option value="name">Name</option></select></label>
    </div>
  </div>
  <dialog id="filters-dialog" class="gm-modal" aria-labelledby="filters-title">
    <div class="gm-modal__box">
      <div class="gm-modal__head"><h2 id="filters-title" class="gm-modal__title">Filters</h2><button type="button" class="gm-iconbtn" id="filters-close" aria-label="Close filters"><span aria-hidden="true">×</span></button></div>
      <div id="filters" class="gm-filterpanel"></div>
      <div class="gm-modal__foot"><button type="button" class="gm-link-btn" id="filters-clear" hidden>Clear all</button><button type="button" class="gm-btn" id="filters-done">Show <span id="filters-count">results</span></button></div>
    </div>
  </dialog>
  <ul id="active-filters" class="gm-activefilters" aria-label="Active filters"></ul>
  <ul id="grid" class="gm-grid"></ul>
</div>`;
}

write("/shop/all.html", page({
  url: "/shop/all.html", pageType: "catalog", bodyAttrs: 'data-hub-type="all"',
  title: "All products | Gubbi & Moose",
  description: "Handmade candles, diffusers and decor from Gubbi & Moose in Ottawa. Filter by category, material, scent and occasion.",
  body: catalogBody({ crumbs: [["Home", "/"], ["All products", "/shop/all.html"]], eyebrow: "Shop", title: "All products", lead: "Everything in the studio. Filter by category, material, scent or occasion." }),
}));
for (const c of tax.categories) {
  write(c.url, page({
    url: c.url, pageType: "catalog", bodyAttrs: `data-hub-type="category" data-hub-id="${c.id}"`,
    title: `${c.label} | Gubbi & Moose`, description: `${c.blurb} Handmade in Ottawa by Gubbi & Moose.`,
    body: catalogBody({ crumbs: [["Home", "/"], ["Shop", "/shop/all.html"], [c.label, c.url]], eyebrow: "Category", title: c.label, lead: c.intro, art: true }),
  }));
}
for (const c of tax.collections.filter((x) => x.active)) {
  write(c.url, page({
    url: c.url, pageType: "catalog", bodyAttrs: `data-hub-type="collection" data-hub-id="${c.id}"`,
    title: `${c.label} | Gubbi & Moose`, description: `${c.blurb} Handmade in Ottawa by Gubbi & Moose.`,
    body: catalogBody({ crumbs: [["Home", "/"], ["Shop", "/shop/all.html"], [c.label, c.url]], eyebrow: "Collection", title: c.label, lead: c.intro, art: true, extra: c.id === "custom-favours" ? '<a class="gm-btn gm-btn--ghost" href="/help/contact.html">Ask about a custom order</a>' : "" }),
  }));
}

/* ── Products ── */
const productBody = `<div class="gm-container">
  <nav aria-label="Breadcrumb"><ol class="gm-crumbs" id="crumbs"></ol></nav>
  <div class="gm-product" id="product">
    <div class="gm-gallery">
      <div class="gm-gallery__stage" id="gallery-stage"></div>
      <ul class="gm-gallery__thumbs" id="gallery-thumbs" aria-label="Product photos"></ul>
    </div>
    <div class="gm-buybox">
      <a class="gm-eyebrow" id="p-cat" href="/shop/all.html"></a>
      <h1 class="gm-h1" id="p-name"></h1>
      <p class="gm-badge" id="p-status" hidden></p>
      <p class="gm-price" id="p-price"></p>
      <p class="gm-lead" id="p-summary"></p>
      <div id="p-options"></div>
      <a class="gm-btn gm-btn--block" id="p-buy" rel="noopener" href="#"></a>
      <p class="gm-note" id="p-buy-note"></p>
      <div id="p-notify"></div>
      <p class="gm-note" id="p-custom" hidden>Want it in your colours or with your words? <a href="/help/custom-gifts.html">Ask about a custom order</a> before you buy.</p>
      <ul class="gm-trust"><li>Made by hand in Ottawa</li><li>Free local pickup</li><li>Slight variations from the photos are part of the charm</li></ul>
    </div>
  </div>
  <section class="gm-section gm-section--tight" aria-labelledby="about-title"><h2 class="gm-h2" id="about-title">About this piece</h2><div class="gm-prose" id="p-desc"></div></section>
  <section class="gm-section gm-section--tight" id="p-ingredients" aria-labelledby="mat-title">
    <h2 class="gm-h2" id="mat-title">Materials and documents</h2>
    <p class="gm-callout" id="p-ingredients-note"></p>
    <ul class="gm-mats" id="p-ingredients-list"></ul>
    <p><a href="/about/ingredients.html">All materials and supplier documents →</a></p>
  </section>
  <section class="gm-section gm-section--tight" aria-labelledby="more-title"><h2 class="gm-h-small" id="more-title">Find more like this</h2><ul class="gm-pills" id="p-tags"></ul></section>
  <section class="gm-section" id="related" aria-labelledby="rel-title"><h2 class="gm-h2" id="rel-title">You might also like</h2><ul class="gm-grid" id="related-grid"></ul></section>
</div>`;
for (const p of products) {
  const url = `/products/${p.slug}.html`;
  const cat = tax.categories.find((c) => c.id === p.category);
  const jsonld = [productLd(p), breadcrumbLd([["Home", "/"], [cat.label, cat.url], [p.name, url]])];
  write(url, page({ url, pageType: "product", bodyAttrs: `data-product="${p.slug}"`, title: p.seo.title, description: p.seo.description, image: p.images[0]?.src, ogType: "product", body: productBody, jsonld }));
}

/* ── Ingredients ── */
write("/about/ingredients.html", page({
  url: "/about/ingredients.html", pageType: "ingredients",
  title: "Ingredients and documents | Gubbi & Moose",
  description: "What our candles, diffusers and decor are made from, with links to supplier documents such as safety data sheets.",
  body: `<header class="gm-pagehead"><div class="gm-container">
  <nav aria-label="Breadcrumb"><ol class="gm-crumbs"><li><a href="/">Home</a></li><li aria-current="page">Ingredients</li></ol></nav>
  <p class="gm-eyebrow">Transparency</p><h1 class="gm-h1">Ingredients and documents</h1>
  <p class="gm-lead">What each material is, where it is used, and the supplier documents we hold for it.</p>
  <p class="gm-actions"><a class="gm-btn" href="#ing-list">Browse the materials</a><a class="gm-btn gm-btn--ghost" href="/shop/all.html">Shop the pieces</a></p>
  <p class="gm-callout" id="ing-notice"></p>
</div></header>
<div class="gm-container gm-ingpage">
  <aside class="gm-ingnav" aria-label="Materials"><h2 class="gm-h-small">Jump to</h2><ul class="gm-pills" id="ing-toc"></ul>
    <h2 class="gm-h-small">Our suppliers</h2><ul class="gm-inline" id="ing-suppliers"></ul></aside>
  <ul class="gm-inglist" id="ing-list"></ul>
</div>`,
}));

/* ── Content pages: shell only. Sections come from data/*.json (assets/js/content-pages.js) ── */
const contentPage = ({ url, pageType, title, description, label, heading, lead, actions, split = false }) => write(url, page({
  url, pageType, title, description,
  body: `<header class="gm-pagehead${split ? " gm-pagehead--split" : ""}"><div class="gm-container gm-pagehead__grid"><div class="gm-pagehead__copy">
  <nav aria-label="Breadcrumb"><ol class="gm-crumbs"><li><a href="/">Home</a></li><li aria-current="page">${esc(label)}</li></ol></nav>
  <p class="gm-eyebrow" id="page-kicker"></p>
  <h1 class="gm-h1" id="page-title">${esc(heading)}</h1>
  <p class="gm-lead" id="page-lead">${esc(lead)}</p>
  <p class="gm-actions" id="page-actions">${actions}</p></div>${split ? '<div class="gm-pagehead__art gm-pagehead__art--arches" id="page-art"></div>' : ""}</div></header>
<div id="page-root"></div>`,
}));
const mail = (subject) => `mailto:${site.contact.email}?subject=${subject}`;
contentPage({ url: "/about/our-story.html", pageType: "about", split: true, label: "Our story", title: "Our story | Gubbi & Moose", description: "Gubbi & Moose makes handmade candles and decor at home in Ottawa.", heading: "Made at home, with a lot of heart.", lead: "Hi, I'm Pragna. Each piece here is handcrafted at home in Ottawa, by a little team of two.", actions: '<a class="gm-btn" href="/shop/all.html">Shop the studio</a><a class="gm-btn gm-btn--ghost" href="/about/ingredients.html">What we use</a>' });
contentPage({ url: "/help/faqs.html", pageType: "faqs", label: "FAQs", title: "FAQs | Gubbi & Moose", description: "Ordering, care, cleaning, heat, customising and pickup questions for Gubbi & Moose handmade pieces.", heading: "FAQs", lead: "Quick answers about ordering, care and custom pieces.", actions: '<a class="gm-btn" href="/help/contact.html">Ask us something else</a><a class="gm-btn gm-btn--ghost" href="/help/returns.html">Returns</a>' });
contentPage({ url: "/help/returns.html", pageType: "returns", label: "Returns", title: "Returns | Gubbi & Moose", description: "Return policy for Gubbi & Moose handmade pieces: 14 days, unused, in original packaging.", heading: "Returns", lead: "Thank you for shopping our handmade art. If you are not fully satisfied, we are happy to help.", actions: `<a class="gm-btn" href="${mail("Return%20or%20damaged%20item")}">Email us about a return</a><a class="gm-btn gm-btn--ghost" href="/help/faqs.html">Read the FAQs</a>` });
contentPage({ url: "/help/contact.html", pageType: "contact", label: "Contact", title: "Contact | Gubbi & Moose", description: "Contact Gubbi & Moose about custom orders, party favours and wholesale.", heading: "Contact", lead: "Reach out to me if you have an idea or want to discuss wholesale prices! Psssst, I have tons of party favour ideas!!", actions: `<a class="gm-btn" href="${mail("Custom%20order%20enquiry")}">Email us</a><a class="gm-btn gm-btn--ghost" href="${site.contact.instagramUrl}" rel="noopener">Message on Instagram</a>` });

contentPage({ url: "/help/privacy.html", pageType: "privacy", label: "Privacy", title: "Privacy policy | Gubbi & Moose", description: "How Gubbi & Moose handles your information, including contact forms, orders, analytics and cookies.", heading: "Privacy policy", lead: "What we collect, why, who helps us handle it, and the choices you have.", actions: '<a class="gm-btn" href="#analytics">Analytics and cookies</a><a class="gm-btn gm-btn--ghost" href="/help/contact.html">Ask us a question</a>' });
contentPage({ url: "/help/custom-gifts.html", pageType: "custom-gifts", label: "Custom gifts", title: "Custom gifts and party favours | Gubbi & Moose", description: "Handmade custom gifts and party favours for weddings, showers, birthdays and thank-yous, made in your colours and scents. Send a request.", heading: "Custom gifts and party favours", lead: "Weddings, showers, birthdays and thank-you gifts, handmade in your colours and scents.", actions: '<a class="gm-btn" href="#custom-gift">Start your request</a>' });
contentPage({ url: "/help/terms.html", pageType: "terms", label: "Terms of use", title: "Terms of use | Gubbi & Moose", description: "The terms for using the Gubbi & Moose website: products, prices, checkout on Square, custom orders and returns.", heading: "Terms of use", lead: "The simple ground rules for using this website.", actions: '<a class="gm-btn" href="/help/returns.html">Returns</a><a class="gm-btn gm-btn--ghost" href="/help/privacy.html">Privacy policy</a>' });

/* ── Workshops (data/workshops.json): a listing page and one page per workshop ── */
const wdata = read("data/workshops.json");
const workshops = (wdata.workshops || []).filter((w) => w.active !== false);
const eventLd = (w) => {
  const url = `${site.baseUrl}/workshops/${w.slug}.html`;
  const full = w.status === "full" || w.spotsLeft === 0;
  const ld = {
    "@context": "https://schema.org", "@type": "Event", name: w.title, description: w.summary, url,
    startDate: `${w.date}T${w.start}`, ...(w.end ? { endDate: `${w.date}T${w.end}` } : {}),
    eventStatus: "https://schema.org/EventScheduled", eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: { "@type": "Place", name: w.location, address: w.location },
    organizer: { "@type": "Organization", name: site.name, url: site.baseUrl },
  };
  if (w.image) ld.image = [abs(w.image.src)];
  if (w.price != null) ld.offers = { "@type": "Offer", url: w.registerUrl || url, priceCurrency: w.currency || "CAD", price: Number(w.price).toFixed(2), availability: `https://schema.org/${full ? "SoldOut" : "InStock"}` };
  return ld;
};
write("/workshops/all.html", page({
  url: "/workshops/all.html", pageType: "workshops",
  title: `${wdata.page.title} | Gubbi & Moose`, description: wdata.page.description,
  body: `<header class="gm-pagehead"><div class="gm-container gm-narrow">
  <nav aria-label="Breadcrumb"><ol class="gm-crumbs"><li><a href="/">Home</a></li><li aria-current="page">Workshops</li></ol></nav>
  <p class="gm-eyebrow" id="page-kicker">${esc(wdata.page.kicker || "")}</p>
  <h1 class="gm-h1" id="page-title">${esc(wdata.page.title)}</h1>
  <p class="gm-lead" id="page-lead">${esc(wdata.page.lead || "")}</p>
</div></header>
<div id="workshops-root"></div>`,
}));
for (const w of workshops) {
  const url = `/workshops/${w.slug}.html`;
  write(url, page({
    url, pageType: "workshop", bodyAttrs: `data-workshop="${esc(w.slug)}"`, ogType: "article", image: w.image?.src, jsonld: [eventLd(w)],
    title: `${w.title} | Workshops | Gubbi & Moose`, description: w.summary,
    body: `<header class="gm-pagehead"><div class="gm-container gm-narrow">
  <nav aria-label="Breadcrumb"><ol class="gm-crumbs"><li><a href="/">Home</a></li><li><a href="/workshops/all.html">Workshops</a></li><li aria-current="page" id="w-crumb">${esc(w.title)}</li></ol></nav>
  <h1 class="gm-h1" id="w-title">${esc(w.title)}</h1>
  <p class="gm-lead" id="w-when"></p>
</div></header>
<div id="workshop-root"></div>`,
  }));
}

/* ── Search ── */
write("/search.html", page({
  url: "/search.html", pageType: "search",
  title: "Search | Gubbi & Moose",
  description: "Search Gubbi & Moose candles, diffusers, decor and pages.",
  body: `<header class="gm-pagehead"><div class="gm-container gm-narrow">
  <nav aria-label="Breadcrumb"><ol class="gm-crumbs"><li><a href="/">Home</a></li><li aria-current="page">Search</li></ol></nav>
  <h1 class="gm-h1">Search</h1>
  <form id="search-form" class="gm-searchform" role="search" action="/search.html" method="get">
    <label class="gm-visually-hidden" for="q">Search products and pages</label>
    <input id="q" name="q" type="search" class="gm-input" placeholder="Try beeswax, floral, gift, tray" autocomplete="off" enterkeyhint="search">
    <button class="gm-btn" type="submit">Search</button>
  </form>
  <p id="search-status" role="status" aria-live="polite" class="gm-note"></p>
</div></header>
<div class="gm-container gm-section gm-section--tight" id="search-results"></div>`,
}));

/* ── Cart and order thanks (not in the sitemap; the cart reads data/shop.json) ── */
write("/cart.html", page({
  url: "/cart.html", pageType: "cart",
  title: "Your cart | Gubbi & Moose",
  description: "Review your Gubbi & Moose order before secure checkout.",
  body: `<header class="gm-pagehead"><div class="gm-container gm-narrow">
  <nav aria-label="Breadcrumb"><ol class="gm-crumbs"><li><a href="/">Home</a></li><li aria-current="page">Cart</li></ol></nav>
  <h1 class="gm-h1">Your cart</h1>
</div></header>
<div class="gm-container gm-narrow gm-section gm-section--tight" id="cart"><noscript><p>The cart needs JavaScript. <a href="/shop/all.html">Browse the shop</a>.</p></noscript></div>`,
}));
written.delete("/cart.html");
write("/order/thanks.html", page({
  url: "/order/thanks.html", pageType: "thanks",
  title: "Thank you | Gubbi & Moose",
  description: "Thank you for your order from Gubbi & Moose.",
  body: `<div class="gm-container gm-narrow gm-section"><h1 class="gm-h1">Thank you for your order.</h1><p class="gm-lead">Square will email your receipt. If you chose pickup, we will confirm a time with you by email.</p><p><a class="gm-btn" href="/shop/all.html">Keep shopping</a> <a class="gm-btn gm-btn--ghost" href="/help/contact.html">Contact us</a></p></div>`,
}));
written.delete("/order/thanks.html");

/* ── 404 ── */
fs.writeFileSync(path.join(OUT, "404.html"), page({
  url: "/404.html", pageType: "notfound", title: "Page not found | Gubbi & Moose", description: "This page could not be found.",
  body: `<div class="gm-container gm-narrow gm-section"><h1 class="gm-h1">We could not find that page.</h1><p class="gm-lead">It may have moved. Try the shop or head home.</p><p><a class="gm-btn" href="/shop/all.html">Shop</a> <a class="gm-btn gm-btn--ghost" href="/">Home</a></p></div>`,
}));

fs.writeFileSync(path.join(OUT, "robots.txt"), INDEXING
  ? `User-agent: *\nAllow: /\nDisallow: /cart.html\nDisallow: /order/\n\nSitemap: ${site.baseUrl}/sitemap.xml\n`
  : "# PREVIEW SITE: not for indexing. Set indexing to true in data/site.json at launch.\nUser-agent: *\nDisallow: /\n");
fs.writeFileSync(path.join(OUT, ".nojekyll"), "");
// Sitemap: every indexable page (not the 404, cart or thank-you page).
const sm = [...written].map((u) => `  <url><loc>${site.baseUrl}${u}</loc></url>`).join("\n");
fs.writeFileSync(path.join(OUT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sm}\n</urlset>\n`);

// Static files the pages load, copied as they are. The product list is written from the files found in data/products.
for (const dir of ["assets", "data"]) fs.cpSync(dir, path.join(OUT, dir), { recursive: true });
fs.writeFileSync(path.join(OUT, "data", "products", "index.json"), JSON.stringify({ products: manifest }, null, 2) + "\n");
for (const file of ["CNAME"]) if (fs.existsSync(file)) fs.copyFileSync(file, path.join(OUT, file));
console.log("pages:", 1 + 1 + tax.categories.length + tax.collections.filter((x) => x.active).length + products.length + 1 + 6 + 1);
