/* Workshops: the listing page and one page per workshop. Everything comes from data/workshops.json.
   Registration is either a Square checkout link (registerUrl, for a paid place) or the interest form in forms.json,
   confirmed by email. Spots left are typed into the file by hand. */
import { h, getJSON, money, setMeta } from "./core.js";
import { loadForm } from "./form.js";
import { track } from "./analytics.js";

const $ = (s, r = document) => r.querySelector(s);

const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD
const fmtDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-CA", { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
const fmtTime = (t) => { const [H, M] = t.split(":").map(Number); return `${((H + 11) % 12) + 1}:${String(M).padStart(2, "0")} ${H < 12 ? "am" : "pm"}`; };
const when = (w) => `${fmtDate(w.date)}, ${fmtTime(w.start)}${w.end ? ` to ${fmtTime(w.end)}` : ""}`;

/* past, full, waitlist or open. A past date wins; 0 spots left means full. */
function state(w) {
  if (w.date < today()) return "past";
  if (w.status === "full" || w.spotsLeft === 0) return "full";
  if (w.status === "waitlist") return "waitlist";
  return "open";
}
const LABEL = { open: "Open for registration", full: "Full: join the waitlist", waitlist: "Waitlist open", past: "Finished" };
const spots = (w) => (w.spotsLeft != null ? (w.spotsLeft === 0 ? "No spots left" : `${w.spotsLeft} of ${w.capacity} spots left`) : w.capacity ? `${w.capacity} spots` : "");
const priceText = (w) => (w.price == null ? "" : w.price === 0 ? "Free" : money(w.price, w.currency || "CAD"));
const facts = (w) => [w.location, priceText(w), spots(w)].filter(Boolean);

function card(w) {
  const s = state(w);
  const url = `/workshops/${w.slug}.html`;
  return h("li", { class: "gm-wcard" },
    w.image && h("a", { class: "gm-wcard__img", href: url, tabindex: "-1", "aria-hidden": "true" }, h("img", { src: w.image.src, alt: "", width: 600, height: 400, loading: "lazy", decoding: "async" })),
    h("div", { class: "gm-wcard__body" },
      h("p", { class: "gm-eyebrow" }, when(w)),
      h("h2", { class: "gm-h3" }, h("a", { href: url }, w.title)),
      h("p", {}, w.summary),
      facts(w).length > 0 && h("p", { class: "gm-note" }, facts(w).join(" · ")),
      h("span", { class: `gm-badge${s === "past" ? "" : " gm-badge--accent"}` }, LABEL[s])));
}

async function interestSection(overrides, extra) {
  const form = await loadForm("workshop-interest", extra, undefined, overrides);
  return form ? h("section", { class: "gm-section gm-section--tint", id: "interest" }, h("div", { class: "gm-container gm-narrow" }, form)) : null;
}

/* ── Listing ── */
export async function workshopsPage() {
  const data = await getJSON("/data/workshops.json");
  const list = (data.workshops || []).filter((w) => w.active !== false);
  const up = list.filter((w) => state(w) !== "past").sort((a, b) => a.date.localeCompare(b.date));
  const past = list.filter((w) => state(w) === "past").sort((a, b) => b.date.localeCompare(a.date));
  const p = data.page || {};
  if (p.kicker) $("#page-kicker").textContent = p.kicker;
  if (p.title) $("#page-title").textContent = p.title;
  if (p.lead) $("#page-lead").textContent = p.lead;
  track("view_workshops");

  const root = $("#workshops-root");
  root.append(
    h("section", { class: "gm-section gm-section--tight" }, h("div", { class: "gm-container" },
      up.length
        ? h("ul", { class: "gm-wlist" }, up.map(card))
        : h("div", { class: "gm-empty" }, h("h2", { class: "gm-h3" }, p.emptyTitle || "No workshops are scheduled right now"), h("p", {}, p.emptyText || "Join the interest list and we will email you when the next one opens.")),
      past.length > 0 && h("details", { class: "gm-wpast" }, h("summary", {}, `Past workshops (${past.length})`), h("ul", { class: "gm-wlist" }, past.map(card))))),
    await interestSection({ anchor: false }, {})
  );
}

/* ── One workshop ── */
export async function workshopPage() {
  const data = await getJSON("/data/workshops.json");
  const w = (data.workshops || []).find((x) => x.slug === document.body.dataset.workshop && x.active !== false);
  const root = $("#workshop-root");
  if (!w) { root.append(h("p", { class: "gm-container" }, "That workshop could not be found. ", h("a", { href: "/workshops/all.html" }, "See all workshops"))); return; }
  setMeta({ title: `${w.title} | Workshops | Gubbi & Moose`, description: w.summary });
  track("view_workshop", { workshop: w.slug });
  const s = state(w);

  $("#w-title").textContent = w.title;
  $("#w-when").textContent = when(w);
  $("#w-crumb").textContent = w.title;

  const side = h("aside", { class: "gm-wside", "aria-label": "Workshop details" },
    h("dl", { class: "gm-wfacts" },
      h("dt", {}, "When"), h("dd", {}, when(w)),
      w.location && [h("dt", {}, "Where"), h("dd", {}, w.location)],
      w.price != null && [h("dt", {}, "Price"), h("dd", {}, priceText(w))],
      spots(w) && [h("dt", {}, "Spots"), h("dd", {}, spots(w))]),
    h("p", {}, h("span", { class: `gm-badge${s === "past" ? "" : " gm-badge--accent"}` }, LABEL[s])),
    s === "open" && w.registerUrl && h("a", { class: "gm-btn gm-btn--block", href: w.registerUrl, rel: "noopener", onclick: () => track("workshop_register_click", { workshop: w.slug }) }, "Register and pay"),
    s === "open" && w.registerUrl && h("p", { class: "gm-note" }, "You pay securely on Square. We confirm your place by email."),
    s === "open" && !w.registerUrl && h("a", { class: "gm-btn gm-btn--block", href: "#register" }, "Register your interest"));

  const body = h("div", { class: "gm-wbody gm-prose" },
    ...(w.description || []).map((t) => h("p", {}, t)),
    w.includes?.length > 0 && [h("h2", { class: "gm-h3" }, "What is included"), h("ul", { class: "gm-list" }, w.includes.map((t) => h("li", {}, t)))],
    w.bring?.length > 0 && [h("h2", { class: "gm-h3" }, "What to bring"), h("ul", { class: "gm-list" }, w.bring.map((t) => h("li", {}, t)))]);

  root.append(h("section", { class: "gm-section gm-section--tight" }, h("div", { class: "gm-container gm-wlayout" }, body, side)));

  // Interest or waitlist form, unless the workshop is a paid place booked on Square
  if (!(s === "open" && w.registerUrl)) {
    const text = s === "open"
      ? { title: "Register your interest", intro: "Tell us how many are coming. We confirm your place by email.", submitLabel: "Send my details" }
      : s === "past"
        ? { title: "Hear about the next one", intro: "This workshop has finished. Leave your details and we will email you when the next one is scheduled.", submitLabel: "Add me to the list" }
        : { title: "Join the waitlist", intro: "This workshop is full. Leave your details and we will email you if a spot opens.", submitLabel: "Join the waitlist" };
    const sec = await interestSection({ ...text, anchor: "register" }, { Workshop: w.title, Date: when(w) });
    if (sec) root.append(sec);
  }
}
