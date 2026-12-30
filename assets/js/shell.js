/* Shell: banner, header navigation, footer, theme toggle.
   Everything comes from data/nav.json, data/banner.json, data/taxonomy.json and
   data/site.json. Pages only provide empty mount points. */
import { h, getJSON, loadCatalog, icon, photoFor, countTag } from "./core.js";
import { wireHeaderCart } from "./cart.js";

/* An item with "requires": "workshops" only shows when that list has something in it. */
const shown = (it, cat) => !it.requires || cat[it.requires]?.length > 0;

const bare = (u) => u.replace(/index\.html$/, "").replace(/\.html$/, "");
const here = () => bare(location.pathname);
/* Current page, or a parent section (product pages sit inside Shop). */
const isCurrent = (url) => {
  if (/^https?:/.test(url) || url.includes("#")) return false;
  const u = bare(url.split(/[?#]/)[0]);
  return u === "/" ? here() === "/" : here() === u || (u === "/shop/all" && here().startsWith("/products/"));
};

/* Expand {from: "categories"|"collections"|"tags:<group>"} groups using the catalogue.
   Each item gets a photo and a count where one exists. */
function expand(group, cat) {
  const tax = cat.taxonomy;
  if (group.from === "categories") {
    return tax.categories.map((c) => ({ label: c.label, url: c.url, desc: c.blurb, img: photoFor(cat, "category", c.id), count: cat.products.filter((p) => p.category === c.id || (p.also_in || []).includes(c.id)).length }));
  }
  if (group.from === "collections") {
    return tax.collections.filter((c) => c.active).map((c) => ({ label: c.label, url: c.url, desc: c.blurb, img: photoFor(cat, "collection", c.id), count: cat.products.filter((p) => (p.collections || []).includes(c.id)).length }));
  }
  if (group.from?.startsWith("tags:")) {
    const g = group.from.slice(5);
    const used = new Set();
    return tax.tags.filter((t) => t.group === g).map((t) => ({ label: t.label, url: `/shop/all.html?tags=${t.id}`, img: photoFor(cat, "tag", t.id, used), count: countTag(cat, t.id) }));
  }
  return (group.items || []).filter((it) => shown(it, cat)).map((it) => ({ ...it, img: it.image ? { src: it.image, alt: "" } : null }));
}

const link = (it, cls) =>
  h("a", { href: it.url, class: cls, "aria-current": isCurrent(it.url) ? "page" : false, rel: it.external ? "noopener" : false }, it.label);

const photo = (img, cls, size) => img && h("img", { class: cls, src: img.src, alt: "", width: size, height: size, loading: "lazy", decoding: "async" });

/* One menu entry, drawn as a photo card, a photo chip, or a text link with an optional icon. */
function menuItem(it, layout) {
  const attrs = { href: it.url, "aria-current": isCurrent(it.url) ? "page" : false, rel: it.external ? "noopener" : false };
  if (layout === "cards") {
    return h("a", { ...attrs, class: "gm-navcard" },
      h("span", { class: "gm-navcard__media" }, photo(it.img, "", 240)),
      h("span", { class: "gm-navcard__text" },
        h("span", { class: "gm-navcard__title" }, it.label),
        it.desc && h("span", { class: "gm-navcard__desc" }, it.desc),
        it.count != null && h("span", { class: "gm-navcard__count" }, `${it.count} pieces`)));
  }
  if (layout === "chips") {
    return h("a", { ...attrs, class: "gm-navchip" },
      it.img ? photo(it.img, "gm-navchip__img", 96) : h("span", { class: "gm-navchip__img" }),
      h("span", { class: "gm-navchip__label" }, it.label),
      it.count != null && h("span", { class: "gm-navchip__n" }, it.count));
  }
  return h("a", { ...attrs, class: "gm-nav__sub" },
    it.icon ? h("span", { class: "gm-nav__icon" }, icon(it.icon)) : photo(it.img, "gm-nav__thumb", 96),
    h("span", { class: "gm-nav__subtext" },
      h("span", { class: "gm-nav__sub-label" }, it.label),
      it.desc && h("span", { class: "gm-nav__sub-desc" }, it.desc)));
}

/* ── Banner ────────────────────────────────────────────────── */
async function renderBanner(mount) {
  const { banners } = await getJSON("/data/banner.json");
  const today = new Date().toISOString().slice(0, 10);
  const b = banners.find((x) => x.active && (!x.start || x.start <= today) && (!x.end || x.end >= today));
  if (!b) return mount.remove();
  let dismissed = false;
  try { dismissed = sessionStorage.getItem("gm-banner") === b.id; } catch (_) {}
  if (dismissed) return mount.remove();
  mount.replaceChildren(
    h(
      "div",
      { class: "gm-banner__inner" },
      h("p", { class: "gm-banner__text" }, b.message, b.code && [" ", h("code", { class: "gm-banner__code" }, b.code)], b.link && [" ", h("a", { href: b.link.url }, b.link.label)]),
      h("button", {
        type: "button",
        class: "gm-banner__close",
        "aria-label": "Dismiss announcement",
        onclick: () => {
          try { sessionStorage.setItem("gm-banner", b.id); } catch (_) {}
          mount.remove();
        },
      }, "×")
    )
  );
}

/* ── Header ────────────────────────────────────────────────── */
function logo(brand) {
  // The original logo file is used unmodified. CSS crops the padding around it.
  return h(
    "a",
    { href: brand.url, class: "gm-logo", "aria-label": `${brand.name}, home` },
    h("span", { class: "gm-logo__crop" }, h("img", { src: "/assets/img/brand/gubbi-and-moose-logo.png", alt: "", width: 500, height: 500 }))
  );
}

function renderHeader(mount, nav, cat) {
  const list = h("ul", { class: "gm-nav__list" });
  nav.items.filter((item) => shown(item, cat)).forEach((item) => {
    const li = h("li", { class: `gm-nav__item${item.compact ? " gm-nav__item--compact" : ""}` });
    if (!item.groups) {
      li.append(link(item, "gm-nav__link"));
    } else {
      const id = `gm-panel-${item.id}`;
      const btn = h("button", { type: "button", class: "gm-nav__link gm-nav__trigger", "aria-expanded": "false", "aria-controls": id }, item.label, h("span", { class: "gm-nav__chev", "aria-hidden": "true" }));
      const cols = h("div", { class: "gm-nav__cols", style: item.columns ? `--cols:${item.columns}` : false });
      item.groups.forEach((g) => {
        const layout = g.layout || "list";
        cols.append(
          h("div", { class: `gm-nav__group gm-nav__group--${layout}` },
            h("p", { class: "gm-nav__heading" }, g.heading),
            h("ul", { class: `gm-nav__items gm-nav__items--${layout}${g.single ? " gm-nav__items--single" : ""}` }, expand(g, cat).map((it) => h("li", {}, menuItem(it, layout))))
          )
        );
      });
      const inner = h("div", { class: "gm-container gm-nav__panelinner" }, cols);
      if (item.viewAll) inner.append(h("a", { href: item.viewAll.url, class: "gm-nav__all" }, item.viewAll.label + " →"));
      li.append(btn, h("div", { class: "gm-nav__panel", id }, inner));
    }
    list.append(li);
  });

  const toggle = h("button", { type: "button", class: "gm-iconbtn gm-menu-btn", "aria-expanded": "false", "aria-controls": "gm-nav", "aria-label": "Menu" }, h("span", { class: "gm-burger", "aria-hidden": "true" }));
  const themeBtn = h("button", { type: "button", class: "gm-iconbtn gm-theme-btn", "aria-label": "Switch colour theme", "aria-pressed": "false" }, h("span", { class: "gm-theme-icon", "aria-hidden": "true" }));
  const search = h("a", { href: nav.search.url, class: "gm-iconbtn gm-search-btn", "aria-label": nav.search.label, "aria-current": isCurrent(nav.search.url) ? "page" : false }, h("span", { class: "gm-search-icon", "aria-hidden": "true" }));
  const cart = h("a", { href: nav.cta.url, class: "gm-btn gm-btn--small gm-nav__cart", rel: "noopener" }, nav.cta.label);

  wireHeaderCart(cart).catch((e) => console.warn("cart", e));

  const navEl = h("nav", { class: "gm-nav", id: "gm-nav", "aria-label": "Main" }, list);
  mount.replaceChildren(
    h("div", { class: "gm-header__inner gm-container" }, logo(nav.brand), navEl, h("div", { class: "gm-header__tools" }, search, themeBtn, cart, toggle))
  );

  /* Menus open on hover (desktop with a mouse) and close when the pointer leaves the header.
     Keyboard, touch and the phone drawer use the buttons. */
  const hoverMode = matchMedia("(min-width: 62rem) and (hover: hover)");
  const triggers = [...mount.querySelectorAll(".gm-nav__trigger")];
  const setOpen = (b, on) => b.setAttribute("aria-expanded", String(on));
  const closeAll = (except) => triggers.forEach((b) => b !== except && setOpen(b, false));
  let closeTimer;
  mount.querySelectorAll(".gm-nav__item").forEach((li) => {
    const b = li.querySelector(".gm-nav__trigger");
    li.addEventListener("mouseenter", () => {
      if (!hoverMode.matches) return;
      clearTimeout(closeTimer);
      closeAll(b);
      if (b) setOpen(b, true);
    });
  });
  mount.addEventListener("mouseenter", () => clearTimeout(closeTimer));
  mount.addEventListener("mouseleave", () => {
    if (!hoverMode.matches) return;
    closeTimer = setTimeout(() => closeAll(), 160);
  });
  mount.addEventListener("focusout", (e) => {
    if (hoverMode.matches && !mount.contains(e.relatedTarget)) closeAll();
  });
  triggers.forEach((b) =>
    b.addEventListener("click", () => {
      const open = b.getAttribute("aria-expanded") === "true";
      closeAll(b);
      // With a mouse the menu is already open from hovering, so a click must not close it.
      setOpen(b, hoverMode.matches ? true : !open);
    })
  );
  document.addEventListener("click", (e) => { if (!mount.contains(e.target)) closeAll(); });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const open = mount.querySelector(".gm-nav__trigger[aria-expanded=true]");
    const drawer = toggle.getAttribute("aria-expanded") === "true";
    if (open) closeAll();
    if (drawer) { setMenu(false); toggle.focus(); }
    else if (open) open.focus();
  });
  function setMenu(on) {
    toggle.setAttribute("aria-expanded", String(on));
    toggle.setAttribute("aria-label", on ? "Close menu" : "Menu");
    if (on) document.documentElement.style.setProperty("--gm-nav-top", Math.max(0, mount.getBoundingClientRect().bottom) + "px");
    document.documentElement.classList.toggle("gm-menu-open", on);
  }
  toggle.addEventListener("click", () => setMenu(toggle.getAttribute("aria-expanded") !== "true"));
  navEl.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });

  /* Theme */
  const root = document.documentElement;
  const dark = () => root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  const sync = () => themeBtn.setAttribute("aria-pressed", String(dark()));
  sync();
  themeBtn.addEventListener("click", () => {
    const next = dark() ? "light" : "dark";
    root.dataset.theme = next;
    try { localStorage.setItem("gm-theme", next); } catch (_) {}
    sync();
  });
}

/* ── Footer ────────────────────────────────────────────────── */
function renderFooter(mount, nav, cat) {
  const site = cat.site;
  const cols = nav.footer.columns.map((c) => {
    const items = [...expand(c, cat), ...(c.extra || [])];
    return h("div", { class: "gm-footer__col" }, h("h2", { class: "gm-footer__heading" }, c.heading), h("ul", {}, items.map((it) => h("li", {}, link(it)))));
  });
  mount.replaceChildren(
    h("div", { class: "gm-container gm-footer__inner" },
      h("div", { class: "gm-footer__brand" },
        h("img", { src: "/assets/img/brand/mascot.png", alt: "", width: 96, height: 96, loading: "lazy", class: "gm-footer__mascot" }),
        h("p", { class: "gm-footer__name" }, site.name),
        h("p", { class: "gm-footer__tag" }, site.tagline),
        h("p", { class: "gm-footer__tag" }, h("a", { href: `mailto:${site.contact.email}` }, site.contact.email))
      ),
      h("div", { class: "gm-footer__cols" }, cols)
    ),
    h("div", { class: "gm-container gm-footer__legal" },
      h("p", {}, nav.footer.legal),
      h("p", {}, `© ${new Date().getFullYear()} ${site.legalName}. Checkout is handled securely by Square.`)
    )
  );
}

export async function mountShell() {
  const [nav, cat] = await Promise.all([getJSON("/data/nav.json"), loadCatalog()]);
  const b = document.getElementById("gm-banner");
  const hd = document.getElementById("gm-header");
  const ft = document.getElementById("gm-footer");
  if (b) renderBanner(b).catch(() => b.remove());
  if (hd) renderHeader(hd, nav, cat);
  if (ft) renderFooter(ft, nav, cat);
}
