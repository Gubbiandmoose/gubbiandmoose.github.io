/* Content pages (About, FAQs, Contact, Returns). Text lives in data/*.json so it can be edited without code. */
import { h, getJSON, loadCatalog, icon, photoFor, countTag, inCategory } from "./core.js";
import { loadForm } from "./form.js";
import { isOptedOut, setOptOut, gpcOn } from "./analytics.js";

const $ = (s, r = document) => r.querySelector(s);

const btn = (a, cls = "gm-btn") => h("a", { class: cls, href: a.url, rel: a.external ? "noopener" : false }, a.label);
const actions = (primary, secondary) => h("p", { class: "gm-actions" }, primary && btn(primary), secondary && btn(secondary, "gm-btn gm-btn--ghost"));

/* Put the page title, lead and buttons from the JSON into the static header. */
function fillHead(d) {
  if (d.kicker) $("#page-kicker").textContent = d.kicker;
  if (d.title) $("#page-title").textContent = d.title;
  if (d.lead) $("#page-lead").textContent = d.lead;
  const act = $("#page-actions");
  if (act && (d.primary || d.secondary)) act.replaceChildren(...actions(d.primary, d.secondary).children);
}

const section = (cls, ...kids) => h("section", { class: `gm-section ${cls || ""}` }, h("div", { class: "gm-container" }, ...kids));
const head = (title, intro, id) => h("div", { class: "gm-section__head" }, h("h2", { class: "gm-h2", id }, title), intro && h("p", { class: "gm-section__intro" }, intro));

const iconCard = (c, level = "h3") =>
  h("li", { class: "gm-iconcard" },
    h("span", { class: "gm-iconcard__icon" }, icon(c.icon)),
    h(level, {}, c.title),
    c.text && h("p", {}, c.text),
    c.url && h("p", {}, h("a", { href: c.url, rel: c.external ? "noopener" : false }, c.linkLabel || c.url))
  );

/* ── Location, hours and directions (data/visit.json) ──────── */
async function visit() {
  const d = await getJSON("/data/visit.json");
  const q = encodeURIComponent(d.mapQuery);
  return h("section", { class: "gm-section gm-section--tint", id: "visit", "aria-labelledby": "visit-title" },
    h("div", { class: "gm-container gm-visit" },
      h("div", { class: "gm-visit__main" },
        h("h2", { class: "gm-h2", id: "visit-title" }, d.title),
        h("p", { class: "gm-section__intro" }, d.intro),
        h("div", { class: "gm-visit__block" },
          h("span", { class: "gm-iconcard__icon" }, icon("pin")),
          h("address", { class: "gm-visit__address" }, d.address.flatMap((l, i) => (i ? [h("br"), l] : [l])))),
        h("h3", { class: "gm-h-small" }, d.hoursTitle),
        h("dl", { class: "gm-hours" }, d.hours.map((x) => h("div", {}, h("dt", {}, x.day), h("dd", {}, x.time)))),
        d.hoursNote && h("p", { class: "gm-note" }, d.hoursNote)),
      h("div", { class: "gm-visit__card" },
        h("span", { class: "gm-iconcard__icon" }, icon("truck")),
        h("h3", {}, d.directionsTitle),
        h("p", { class: "gm-actions" }, d.directions.map((x, i) => h("a", { class: i ? "gm-btn gm-btn--ghost" : "gm-btn", href: x.url.replaceAll("{query}", q), rel: "noopener" }, x.label))))));
}

/* ── About ─────────────────────────────────────────────────── */
export async function about() {
  const [cat, d] = await Promise.all([loadCatalog(), getJSON("/data/about.json")]);
  fillHead(d.hero);
  const bySlug = Object.fromEntries(cat.products.map((p) => [p.slug, p]));

  const art = $("#page-art");
  if (d.hero.photo) {
    art.classList.remove("gm-pagehead__art--arches");
    art.classList.add("gm-pagehead__art--portrait");
    art.append(h("img", { src: d.hero.photo.src, alt: d.hero.photo.alt, width: 800, height: 1067, loading: "eager", decoding: "async", fetchpriority: "high" }));
  }
  (d.hero.photos || []).forEach((slug, i) => {
    const p = bySlug[slug];
    if (p) art.append(h("a", { class: `gm-arch gm-arch--${i + 1}`, href: `/products/${slug}.html` }, h("img", { src: p.images[0].src, alt: p.images[0].alt, width: 600, height: 900, loading: i ? "lazy" : "eager" }), h("span", { class: "gm-arch__cap" }, p.name)));
  });

  const root = $("#page-root");
  root.append(
    section("",
      head(d.make.title, d.make.intro, "make-title"),
      h("ul", { class: "gm-makegrid" }, d.make.items.map((m) => {
        const c = cat.catById[m.category];
        const n = cat.products.filter((p) => inCategory(p, c.id)).length;
        const ph = photoFor(cat, "category", c.id);
        return h("li", {}, h("a", { class: "gm-tile", href: c.url },
          ph && h("img", { src: ph.src, alt: "", width: 480, height: 600, loading: "lazy" }),
          h("span", { class: "gm-tile__body" }, h("span", { class: "gm-tile__title" }, c.label), h("span", { class: "gm-tile__text" }, m.text), h("span", { class: "gm-tile__count" }, `${n} pieces`))));
      }))),
    section("gm-section--tint gm-story",
      h("div", { class: "gm-story__grid" },
        h("img", { class: "gm-story__mark", src: "/assets/img/brand/mascot.png", alt: "", width: 240, height: 218, loading: "lazy" }),
        h("div", {}, h("p", { class: "gm-eyebrow" }, d.story.kicker), h("h2", { class: "gm-h2" }, d.story.title), d.story.paragraphs.map((t) => h("p", {}, t))))),
    section("",
      head(d.values.title, null, "values-title"),
      h("ul", { class: "gm-iconcards" }, d.values.items.map((c) => iconCard(c)))),
    await visit(),
    section("gm-band",
      h("div", { class: "gm-band__inner" }, h("div", {}, h("h2", { class: "gm-h2" }, d.cta.title), h("p", {}, d.cta.text)), h("p", { class: "gm-actions" }, btn(d.cta.primary, "gm-btn gm-btn--light"), btn(d.cta.secondary, "gm-btn gm-btn--ghost-light"))))
  );
}

/* ── FAQs ──────────────────────────────────────────────────── */
export async function faqs() {
  const d = await getJSON("/data/faqs.json");
  fillHead(d);
  const root = $("#page-root");
  root.append(
    section("gm-section--tight",
      h("div", { class: "gm-faqgroups" }, d.groups.map((g) =>
        h("section", { class: "gm-faqgroup", "aria-label": g.title },
          h("h2", { class: "gm-faqgroup__title" }, h("span", { class: "gm-iconcard__icon" }, icon(g.icon)), g.title),
          h("div", { class: "gm-faq" }, g.items.map((q, i) => h("details", { open: g.open && i === 0 }, h("summary", {}, q.q), h("p", {}, ...linkify(q.a))))))))),
    section("gm-band",
      h("div", { class: "gm-band__inner" }, h("div", {}, h("h2", { class: "gm-h2" }, d.cta.title), h("p", {}, d.cta.text)), h("p", { class: "gm-actions" }, btn(d.cta.primary, "gm-btn gm-btn--light"))))
  );
}

/* Answers may contain [label](/path) links. Everything else is plain text. */
function linkify(text) {
  const out = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    out.push(text.slice(last, m.index), h("a", { href: m[2] }, m[1]));
    last = re.lastIndex;
  }
  out.push(text.slice(last));
  return out;
}

/* ── Contact ───────────────────────────────────────────────── */
export async function contact() {
  const [site, d] = await Promise.all([getJSON("/data/site.json"), getJSON("/data/contact.json")]);
  const sub = (s) => s == null ? s : s.replaceAll("{email}", site.contact.email).replaceAll("{instagram}", `@${site.contact.instagram}`).replaceAll("{instagramUrl}", site.contact.instagramUrl).replaceAll("{location}", site.contact.location);
  fillHead({ ...d, primary: d.primary && { ...d.primary, url: sub(d.primary.url) }, secondary: d.secondary && { ...d.secondary, url: sub(d.secondary.url) } });
  const root = $("#page-root");
  const form = d.form && await loadForm(d.form, {}, sub(d.primary.url));
  root.append(
    section("gm-section--tight",
      h("ul", { class: "gm-iconcards" }, d.cards.map((c) => iconCard({ ...c, text: sub(c.text), url: sub(c.url), linkLabel: sub(c.linkLabel) }, "h2")))),
    form && section("", form),
    section("gm-section--tint",
      h("div", { class: "gm-split" },
        h("div", {}, h("h2", { class: "gm-h2" }, d.checklist.title), h("p", { class: "gm-section__intro" }, d.checklist.intro)),
        h("ul", { class: "gm-checklist" }, d.checklist.items.map((t) => h("li", {}, t))))),
    await visit()
  );
}

/* ── Custom gifts (data/custom-gifts.json + the "custom-gift" form in forms.json) ── */
export async function customGifts() {
  const d = await getJSON("/data/custom-gifts.json");
  fillHead(d);
  const form = await loadForm("custom-gift");
  $("#page-root").append(
    section("gm-section--tight",
      h("h2", { class: "gm-h2" }, d.steps.title),
      h("ul", { class: "gm-iconcards" }, d.steps.items.map((c) => iconCard(c, "h3"))),
      d.note && h("p", { class: "gm-note" }, d.note)),
    form && section("gm-section--tint", h("div", { class: "gm-narrow" }, form))
  );
}

/* ── Returns ───────────────────────────────────────────────── */
export async function returns() {
  const [site, d] = await Promise.all([getJSON("/data/site.json"), getJSON("/data/returns.json")]);
  const sub = (s) => s.replaceAll("{email}", site.contact.email);
  fillHead({ ...d, primary: d.primary && { ...d.primary, url: sub(d.primary.url) } });
  const root = $("#page-root");
  root.append(
    section("gm-section--tight",
      h("ul", { class: "gm-iconcards" }, d.cards.map((c) => iconCard(c, "h2"))),
      h("div", { class: "gm-prose gm-returns__more" }, h("h2", { class: "gm-h2" }, d.more.title), h("ul", {}, d.more.items.map((t) => h("li", {}, ...linkify(sub(t)))))))
  );
}

/* ── Privacy and Terms ─────────────────────────────────────────
   Sections come from data/privacy.json and data/terms.json.
   A section can have paragraphs, items (bullets), a table, or an analytics opt-out control. */
function legalTable(t) {
  return h("div", { class: "gm-tablewrap" }, h("table", { class: "gm-table" },
    h("caption", { class: "gm-visually-hidden" }, t.caption),
    h("thead", {}, h("tr", {}, t.head.map((c) => h("th", { scope: "col" }, c)))),
    h("tbody", {}, t.rows.map((r) => h("tr", {}, r.map((c, i) => (i ? h("td", {}, ...linkify(c)) : h("th", { scope: "row" }, c))))))));
}

function optOutControl(o) {
  const btn = h("button", { type: "button", class: "gm-btn gm-btn--ghost" });
  const note = h("p", { class: "gm-note", role: "status", "aria-live": "polite" });
  const paint = () => {
    const off = isOptedOut();
    btn.textContent = off ? o.onLabel : o.offLabel;
    btn.setAttribute("aria-pressed", String(off));
    note.textContent = off ? o.offNote : gpcOn() ? o.gpcNote : o.onNote;
  };
  btn.addEventListener("click", () => { setOptOut(!isOptedOut()); paint(); });
  paint();
  return h("div", { class: "gm-optout" }, btn, note);
}

const legalPage = (file) => async () => {
  const [site, d] = await Promise.all([getJSON("/data/site.json"), getJSON(file)]);
  const sub = (t) => t.replaceAll("{email}", site.contact.email).replaceAll("{location}", site.contact.location).replaceAll("{name}", site.legalName);
  fillHead({ ...d, primary: null, secondary: null });
  const text = (t) => h("p", {}, ...linkify(sub(t)));
  $("#page-root").append(
    section("gm-section--tight",
      h("div", { class: "gm-legal" },
        h("nav", { class: "gm-legal__toc", "aria-label": "On this page" },
          h("h2", { class: "gm-h-small" }, "On this page"),
          h("ul", { class: "gm-pills" }, d.sections.map((s) => h("li", {}, h("a", { class: "gm-pill", href: `#${s.id}` }, s.title))))),
        h("div", { class: "gm-prose" },
          h("p", { class: "gm-note" }, d.updated),
          d.sections.flatMap((s) => [
            h("h2", { class: "gm-h2", id: s.id }, s.title),
            ...(s.paragraphs || []).map(text),
            s.items && h("ul", {}, s.items.map((t) => h("li", {}, ...linkify(sub(t))))),
            s.table && legalTable(s.table),
            s.optout && optOutControl(s.optout),
            ...(s.after || []).map(text)
          ])))));
};
export const privacy = legalPage("/data/privacy.json");
export const terms = legalPage("/data/terms.json");
