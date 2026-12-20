/* Contact form. Posts to a Google Form (or a Worker in front of it). All settings live in data/contact.json. */
import { h } from "./core.js";
import { track } from "./analytics.js";

const MIN_FILL_MS = 3000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
  if (field.required && !v) return `${field.label} is required.`;
  if (field.type === "email" && v && !EMAIL_RE.test(v)) return "Enter a valid email address, like name@example.com.";
  if (field.maxLength && v.length > field.maxLength) return `${field.label} must be ${field.maxLength} characters or fewer.`;
  return "";
}

/* cfg is the "form" object from contact.json; mailto is the fallback link. */
export function contactForm(cfg, mailto) {
  const { endpoint, recaptchaSiteKey, fields } = cfg;
  if (!endpoint) return null;

  const opened = Date.now();
  const status = h("p", { class: "gm-form__status", role: "status", "aria-live": "polite" });
  const submit = h("button", { class: "gm-btn", type: "submit" }, cfg.submitLabel || "Send message");
  const inputs = new Map();

  const rows = fields.map((f) => {
    const id = `cf-${f.name}`;
    const err = h("p", { class: "gm-form__error", id: `${id}-err` });
    const common = { id, name: f.name, class: "gm-input", required: f.required, autocomplete: f.autocomplete || false, "aria-describedby": `${id}-err`, maxlength: f.maxLength || false };
    let control;
    if (f.type === "textarea") control = h("textarea", { ...common, rows: f.rows || 6 });
    else if (f.type === "select") control = h("select", common, h("option", { value: "" }, "Choose one"), f.options.map((o) => h("option", { value: o }, o)));
    else control = h("input", { ...common, type: f.type || "text" });
    inputs.set(f, { control, err });
    control.addEventListener("blur", () => show(f));
    return h("div", { class: "gm-form__row" },
      h("label", { for: id }, f.label, f.required ? h("span", { class: "gm-form__req" }, " (required)") : h("span", { class: "gm-form__opt" }, " (optional)")),
      f.hint && h("p", { class: "gm-form__hint" }, f.hint),
      control, err);
  });

  function show(f) {
    const { control, err } = inputs.get(f);
    const msg = validate(f, control.value);
    err.textContent = msg;
    control.setAttribute("aria-invalid", msg ? "true" : "false");
    return msg;
  }

  /* Bots fill every field they can find; people never see this one. */
  const trap = h("input", { type: "text", name: "website", tabindex: "-1", autocomplete: "off", "aria-hidden": "true" });
  const trapWrap = h("div", { class: "gm-form__trap", "aria-hidden": "true" }, trap);

  /* data-clarity-mask hides everything typed here from Clarity recordings, whatever the dashboard masking mode is. */
  const form = h("form", { class: "gm-form", novalidate: true, "aria-labelledby": "form-title", "data-clarity-mask": "true" }, trapWrap, rows,
    h("div", { class: "gm-form__foot" }, submit, status),
    cfg.privacyNote && h("p", { class: "gm-form__legal" }, cfg.privacyNote, " ", h("a", { href: cfg.privacyUrl }, cfg.privacyLabel)),
    recaptchaSiteKey && h("p", { class: "gm-form__legal" }, "Protected by reCAPTCHA. The Google ",
      h("a", { href: "https://policies.google.com/privacy", rel: "noopener" }, "Privacy Policy"), " and ",
      h("a", { href: "https://policies.google.com/terms", rel: "noopener" }, "Terms of Service"), " apply."));

  form.addEventListener("focusin", () => track("contact_form_start"), { once: true });
  if (recaptchaSiteKey) form.addEventListener("focusin", () => loadRecaptcha(recaptchaSiteKey).catch(() => {}), { once: true });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const bad = fields.filter((f) => show(f));
    if (bad.length) {
      status.textContent = `Please fix ${bad.length === 1 ? "one field" : `${bad.length} fields`} and try again.`;
      track("contact_form_invalid");
      inputs.get(bad[0]).control.focus();
      return;
    }
    /* Honeypot or instant submit: pretend success, send nothing. */
    if (trap.value || Date.now() - opened < MIN_FILL_MS) return done();

    submit.disabled = true;
    status.textContent = "Sending…";
    try {
      const body = new URLSearchParams();
      for (const f of fields) body.set(f.entry, inputs.get(f).control.value.trim());
      if (recaptchaSiteKey) {
        await loadRecaptcha(recaptchaSiteKey);
        const token = await window.grecaptcha.execute(recaptchaSiteKey, { action: "contact" });
        if (cfg.recaptchaTokenEntry) body.set(cfg.recaptchaTokenEntry, token);
        else body.set("g-recaptcha-response", token);
      }
      /* Google Forms sends no CORS headers, so the reply is opaque. A resolved request means it was accepted. */
      await fetch(endpoint, { method: "POST", mode: "no-cors", body });
      track("contact_form_submit", { form_topic: inputs.get(fields.find((f) => f.name === "topic"))?.control.value });
      done();
    } catch {
      track("contact_form_error");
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

  return h("div", { class: "gm-formwrap" },
    h("h2", { class: "gm-h2", id: "form-title" }, cfg.title),
    cfg.intro && h("p", { class: "gm-section__intro" }, cfg.intro),
    form);
}
