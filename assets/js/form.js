/* Lead forms: contact, custom gift request, workshop interest, "tell me when it is back" and launch updates.
   Every form posts to the same Google Form (or a Worker in front of it), so all leads land in one Sheet and are told
   apart by the Topic column. All settings live in data/forms.json. */
import { h, getJSON } from "./core.js";
import { track } from "./analytics.js";

const MIN_FILL_MS = 3000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NOT_GIVEN = "(not given)"; // sent for an empty optional field, in case the Google Form marks it required

let recaptchaLoading;
function loadRecaptcha(siteKey) {
  if (!recaptchaLoading) {
    recaptchaLoading = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = `https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(siteKey)}`;
      s.async = true;
      s.onload = () => window.grecaptcha.ready(resolve);
      s.onerror = reject;
      document.head.append(s);
    });
  }
  return recaptchaLoading;
}

function validate(field, value) {
  const v = value.trim();
  if (field.type === "checkbox") return field.required && value !== "Yes" ? "Please tick this box to continue." : "";
  if (field.required && !v) return `${field.label} is required.`;
  if (field.type === "email" && v && !EMAIL_RE.test(v)) return "Enter a valid email address, like name@example.com.";
  if (field.maxLength && v.length > field.maxLength) return `${field.label} must be ${field.maxLength} characters or fewer.`;
  return "";
}

/* Build one form.
   cfg    the merged settings (shared settings plus one preset from data/forms.json)
   mailto the fallback link if sending fails
   extra  facts the page knows, such as { Product: "Reed Diffusers" }; added to the message so the Sheet row says what it is about */
export function contactForm(cfg, mailto, extra = {}) {
  const { endpoint, recaptchaSiteKey } = cfg;
  const entries = cfg.entries || {};
  const fields = cfg.fields || [];
  if (!endpoint) return null;

  const uid = String(cfg.id || "form").replace(/[^A-Za-z0-9-]/g, "");
  const log = (...a) => console.info(`[form ${uid}]`, ...a); // a trail in the browser console, so what the form did is never a mystery
  const evt = uid.replace(/-/g, "_") + "_form";
  let started = 0; // when the person first touched the form (not when the page loaded)
  const status = h("p", { class: "gm-form__status", role: "status", "aria-live": "polite" });
  /* mousedown is cancelled so pressing Submit does not blur the field being edited: a blur can clear or add an error message
     above the button, move it, and lose the click. The submit handler checks every field anyway. */
  const submit = h("button", { class: "gm-btn", type: "submit", onmousedown: (e) => e.preventDefault() }, cfg.submitLabel || "Send message");
  const inputs = new Map();
  const visible = fields.filter((f) => f.type !== "fixed");

  const rows = visible.map((f) => {
    const id = `${uid}-${f.name}`;
    const err = h("p", { class: "gm-form__error", id: `${id}-err` });
    const common = { id, name: f.name, class: "gm-input", required: f.required, autocomplete: f.autocomplete || false, "aria-describedby": `${id}-err`, maxlength: f.maxLength || false };
    let control;
    if (f.type === "textarea") control = h("textarea", { ...common, rows: f.rows || 6 });
    else if (f.type === "select") control = h("select", common, h("option", { value: "" }, "Choose one"), f.options.map((o) => h("option", { value: o }, o)));
    else if (f.type === "checkbox") control = h("input", { id, name: f.name, type: "checkbox", required: f.required, "aria-describedby": `${id}-err` });
    else control = h("input", { ...common, type: f.type || "text", min: f.min ?? false, max: f.max ?? false, inputmode: f.type === "number" ? "numeric" : false });
    inputs.set(f, { control, err });
    control.addEventListener("blur", () => show(f));
    if (f.type === "checkbox") {
      return h("div", { class: "gm-form__row gm-form__row--check" },
        h("label", { for: id }, control, " ", f.label, f.required && h("span", { class: "gm-form__req" }, " (required)")), f.hint && h("p", { class: "gm-form__hint" }, f.hint), err);
    }
    return h("div", { class: "gm-form__row" },
      h("label", { for: id }, f.label, f.required ? h("span", { class: "gm-form__req" }, " (required)") : h("span", { class: "gm-form__opt" }, " (optional)")),
      f.hint && h("p", { class: "gm-form__hint" }, f.hint),
      control, err);
  });

  const valueOf = (f) => {
    if (f.type === "fixed") return f.value;
    const { control } = inputs.get(f);
    return f.type === "checkbox" ? (control.checked ? "Yes" : "") : control.value.trim();
  };

  function show(f) {
    const { control, err } = inputs.get(f);
    const msg = validate(f, f.type === "checkbox" ? valueOf(f) : control.value);
    err.textContent = msg;
    control.setAttribute("aria-invalid", msg ? "true" : "false");
    return msg;
  }

  /* Bots fill every field they can find; people never see this one. */
  const trap = h("input", { type: "text", name: "hp_z7", tabindex: "-1", autocomplete: "off", "aria-hidden": "true" }); // an odd name, so browsers and password managers do not fill it
  const trapWrap = h("div", { class: "gm-form__trap", "aria-hidden": "true" }, trap);

  /* data-clarity-mask hides everything typed here from Clarity recordings, whatever the dashboard masking mode is. */
  const form = h("form", { class: "gm-form", novalidate: true, "aria-labelledby": `${uid}-title`, "data-clarity-mask": "true" }, trapWrap, rows,
    h("div", { class: "gm-form__foot" }, submit, status),
    cfg.privacyNote && h("p", { class: "gm-form__legal" }, cfg.privacyNote, " ", h("a", { href: cfg.privacyUrl }, cfg.privacyLabel)),
    recaptchaSiteKey && h("p", { class: "gm-form__legal" }, "Protected by reCAPTCHA. The Google ",
      h("a", { href: "https://policies.google.com/privacy", rel: "noopener" }, "Privacy Policy"), " and ",
      h("a", { href: "https://policies.google.com/terms", rel: "noopener" }, "Terms of Service"), " apply."));

  form.addEventListener("focusin", () => { started ||= Date.now(); });
  form.addEventListener("input", () => { started ||= Date.now(); });
  form.addEventListener("focusin", () => track(`${evt}_start`), { once: true });
  if (recaptchaSiteKey) form.addEventListener("focusin", () => loadRecaptcha(recaptchaSiteKey).catch(() => {}), { once: true });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    log("submit pressed");
    const bad = visible.filter((f) => show(f));
    if (bad.length) {
      status.textContent = `Not sent yet. Please check: ${bad.map((f) => f.shortLabel || f.label).join(", ")}.`;
      log("not sent, needs attention:", bad.map((f) => f.name).join(", "));
      track(`${evt}_invalid`);
      inputs.get(bad[0]).control.focus();
      return;
    }
    /* Honeypot: bots fill every field they can find, so a filled trap means a bot. Pretend success, send nothing. */
    if (trap.value) { console.warn("Form: the hidden spam-check field was filled, so nothing was sent."); return done(); }

    submit.disabled = true;
    status.textContent = "Sending…";
    log("checks passed, sending");
    /* A bot submits instantly. Never drop a real person for being quick (or for autofill): take the time a person
       would have taken, then send. */
    const wait = MIN_FILL_MS - (Date.now() - (started || Date.now()));
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    try {
      const body = new URLSearchParams();
      const bundle = [];
      let message = "";
      for (const f of fields) {
        const value = valueOf(f);
        if (f.name === "message") { message = value; continue; }
        const entry = f.entry || entries[f.name];
        if (entry) for (const id of [].concat(entry)) body.set(id, value || (f.name === "name" ? NOT_GIVEN : "")); // a field can fill more than one Form question
        else if (value) bundle.push(`${f.sheetLabel || f.label || f.name}: ${value}`);
      }
      for (const [k, v] of Object.entries(extra)) bundle.push(`${k}: ${v}`);
      /* Details that have no column of their own travel in the message, so one Sheet row has everything. */
      const messageEntry = entries.message;
      if (messageEntry) body.set(messageEntry, [message, ...bundle].filter(Boolean).join("\n\n") || NOT_GIVEN);
      if (recaptchaSiteKey) {
        await loadRecaptcha(recaptchaSiteKey);
        const token = await window.grecaptcha.execute(recaptchaSiteKey, { action: uid.replace(/-/g, "_") });
        if (cfg.recaptchaTokenEntry) body.set(cfg.recaptchaTokenEntry, token);
        else body.set("g-recaptcha-response", token);
      }
      /* Google Forms sends no CORS headers, so the reply is opaque. A resolved request means it was accepted. */
      await fetch(endpoint, { method: "POST", mode: "no-cors", body });
      log("request sent to Google (the browser hides Google's reply)");
      track(`${evt}_submit`, { form_topic: fields.find((f) => f.name === "topic") ? valueOf(fields.find((f) => f.name === "topic")) : uid });
      done();
    } catch (err) {
      log("sending failed:", err && err.message ? err.message : err);
      track(`${evt}_error`);
      submit.disabled = false;
      status.replaceChildren("We could not send that. Please try again, or ", h("a", { href: mailto }, "email us"), " instead.");
    }
  });

  function done() {
    form.replaceChildren(h("div", { class: "gm-form__done", role: "status", tabindex: "-1" },
      h("h3", { class: "gm-h3" }, cfg.successTitle || "Thank you"),
      h("p", {}, cfg.successText || "Your message is in. We will reply as soon as we can.")));
    form.querySelector(".gm-form__done").focus();
  }

  return h("div", { class: "gm-formwrap", id: cfg.anchor || false },
    h(cfg.headingLevel || "h2", { class: cfg.headingLevel === "h3" ? "gm-h3" : "gm-h2", id: `${uid}-title` }, cfg.title),
    cfg.intro && h("p", { class: "gm-section__intro" }, cfg.intro),
    form);
}

/* A named form from data/forms.json: the shared settings plus that form's own fields and wording. */
export async function loadForm(id, extra = {}, mailto, overrides = {}) {
  const [all, site] = await Promise.all([getJSON("/data/forms.json"), getJSON("/data/site.json")]);
  const preset = all.forms?.[id];
  if (!preset) return null;
  return contactForm({ ...all.shared, ...preset, ...overrides, id }, mailto || `mailto:${site.contact.email}?subject=${encodeURIComponent(preset.title || "Hello")}`, extra);
}
