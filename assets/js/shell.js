/* Shell: banner, header navigation, footer, theme toggle.
   Everything comes from data/nav.json, data/banner.json, data/taxonomy.json and
   data/site.json. Pages only provide empty mount points. */
import { h, getJSON } from "./core.js";

const bare = (u) => u.replace(/index\.html$/, "").replace(/\.html$/, "");
const here = () => bare(location.pathname);
/* Current page, or a parent section (a product page sits inside Shop). */
const isCurrent = (url) => {
  if (/^https?:/.test(url)) return false;
  const u = bare(url.split(/[?#]/)[0]);
  return u === "/" ? here() === "/" : here() === u || (u === "/products" && here().startsWith("/products/"));
};

/* Expand {from: "categories"|"collections"} groups using the taxonomy. */
function expand(group, taxonomy) {
  if (group.from === "categories") {
    return taxonomy.categories.map((c) => ({ label: c.label, url: c.url, desc: c.blurb }));
  }
  if (group.from === "collections") {
    return taxonomy.collections.filter((c) => c.active).map((c) => ({ label: c.label, url: c.url, desc: c.blurb }));
  }
  if (group.from?.startsWith("tags:")) {
    const g = group.from.slice(5);
    return taxonomy.tags.filter((t) => t.group === g).map((t) => ({ label: t.label, url: `/products.html?tags=${t.id}` }));
  }
  return group.items || [];
}

const link = (it, cls) =>
  h("a", { href: it.url, class: cls, "aria-current": isCurrent(it.url) ? "page" : false, rel: it.external ? "noopener" : false }, it.label);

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

function renderHeader(mount, nav, taxonomy) {
  const list = h("ul", { class: "gm-nav__list" });
  const panelIds = [];
  nav.items.forEach((item) => {
    const li = h("li", { class: "gm-nav__item" });
    if (!item.groups) {
      li.append(link(item, "gm-nav__link"));
    } else {
      const id = `gm-panel-${item.id}`;
      panelIds.push(id);
      const btn = h("button", { type: "button", class: "gm-nav__link gm-nav__trigger", "aria-expanded": "false", "aria-controls": id }, item.label, h("span", { class: "gm-nav__chev", "aria-hidden": "true" }));
      const panel = h("div", { class: "gm-nav__panel", id });
      const cols = h("div", { class: "gm-nav__cols" });
      item.groups.forEach((g) => {
        cols.append(
          h("div", { class: `gm-nav__group${g.from?.startsWith("tags:") ? " gm-nav__group--tags" : ""}` },
            h("p", { class: "gm-nav__heading" }, g.heading),
            h("ul", {}, expand(g, taxonomy).map((it) => h("li", {}, h("a", { href: it.url, class: "gm-nav__sub", "aria-current": isCurrent(it.url) ? "page" : false, rel: it.external ? "noopener" : false }, h("span", { class: "gm-nav__sub-label" }, it.label), it.desc && h("span", { class: "gm-nav__sub-desc" }, it.desc)))))
          )
        );
      });
      panel.append(cols);
      if (item.viewAll) panel.append(h("a", { href: item.viewAll.url, class: "gm-nav__all" }, item.viewAll.label + " →"));
      li.append(btn, panel);
    }
    list.append(li);
  });

  const toggle = h("button", { type: "button", class: "gm-iconbtn gm-menu-btn", "aria-expanded": "false", "aria-controls": "gm-nav", "aria-label": "Menu" }, h("span", { class: "gm-burger", "aria-hidden": "true" }));
  const themeBtn = h("button", { type: "button", class: "gm-iconbtn gm-theme-btn", "aria-label": "Switch colour theme", "aria-pressed": "false" }, h("span", { class: "gm-theme-icon", "aria-hidden": "true" }));
  const search = h("a", { href: nav.search.url, class: "gm-iconbtn gm-search-btn", "aria-label": nav.search.label, "aria-current": isCurrent(nav.search.url) ? "page" : false }, h("span", { class: "gm-search-icon", "aria-hidden": "true" }));
  const cart = h("a", { href: nav.cta.url, class: "gm-btn gm-btn--small gm-nav__cart", rel: "noopener" }, nav.cta.label);

  const navEl = h("nav", { class: "gm-nav", id: "gm-nav", "aria-label": "Main" }, list);
  mount.replaceChildren(
    h("div", { class: "gm-header__inner gm-container" }, logo(nav.brand), navEl, h("div", { class: "gm-header__tools" }, search, themeBtn, cart, toggle))
  );

  /* Disclosure behaviour */
  const closeAll = (except) => {
    mount.querySelectorAll(".gm-nav__trigger[aria-expanded=true]").forEach((b) => b !== except && b.setAttribute("aria-expanded", "false"));
  };
  mount.querySelectorAll(".gm-nav__trigger").forEach((b) =>
    b.addEventListener("click", () => {
      const open = b.getAttribute("aria-expanded") === "true";
      closeAll(b);
      b.setAttribute("aria-expanded", String(!open));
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
function renderFooter(mount, nav, taxonomy, site) {
  const cols = nav.footer.columns.map((c) => {
    const items = [...expand(c, taxonomy), ...(c.extra || [])];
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
  const [nav, taxonomy, site] = await Promise.all([getJSON("/data/nav.json"), getJSON("/data/taxonomy.json"), getJSON("/data/site.json")]);
  const b = document.getElementById("gm-banner");
  const hd = document.getElementById("gm-header");
  const ft = document.getElementById("gm-footer");
  if (b) renderBanner(b).catch(() => b.remove());
  if (hd) renderHeader(hd, nav, taxonomy);
  if (ft) renderFooter(ft, nav, taxonomy, site);
}
