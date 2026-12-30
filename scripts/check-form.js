// Warns when the site and the Google Form do not match. It reads the Form's public page and checks that
//   1. every REQUIRED question in the Form is one the site sends (otherwise Google rejects every submission), and
//   2. every topic the site sends is an option of the topic dropdown (otherwise Google rejects that submission).
// Google answers "recorded" to the browser either way and never says when it refuses, so this is the only early warning.
// It only warns (it never stops a publish): the Form is read over the internet and may be unreachable.
// Run from the repo root:  node scripts/check-form.js
const fs = require("fs");

const forms = JSON.parse(fs.readFileSync("data/forms.json", "utf8"));
const warn = (msg) => console.log(process.env.GITHUB_ACTIONS ? `::warning title=Google Form::${msg}` : "WARNING: " + msg);

// What the site sends: the Form question ids it fills, and every topic value it can send
const sent = new Set();
const topics = new Set();
for (const e of Object.values(forms.shared.entries || {})) [].concat(e).forEach((id) => sent.add(id));
for (const form of Object.values(forms.forms)) {
  for (const f of form.fields || []) {
    if (f.entry) [].concat(f.entry).forEach((id) => sent.add(id));
    if (f.name !== "topic") continue;
    (f.options || []).forEach((o) => topics.add(o));
    if (f.value) topics.add(f.value);
  }
}
const topicEntries = new Set([].concat(forms.shared.entries?.topic || []));

(async () => {
  const endpoint = forms.shared.endpoint;
  if (!endpoint) return console.log("Form check skipped: no Google Form address in data/forms.json.");
  let html;
  try {
    const res = await fetch(endpoint.replace(/\/formResponse$/, "/viewform"), { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) return console.log(`Form check skipped: Google answered ${res.status}.`);
    html = await res.text();
  } catch (e) {
    return console.log(`Form check skipped: could not reach Google (${e.message}).`);
  }

  // The Form's questions are in a data block on the page: [itemId, title, help, type, [[entryId, options, required, ...]]]
  let questions = [];
  try {
    const data = JSON.parse(html.match(/FB_PUBLIC_LOAD_DATA_\s*=\s*(\[.*?\]);\s*<\/script>/s)[1]);
    for (const it of data[1][1] || []) for (const e of it[4] || []) questions.push({ title: it[1], entry: `entry.${e[0]}`, required: e[2] === 1, options: (e[1] || []).map((o) => o[0]) });
  } catch (e) {
    return console.log("Form check skipped: could not read the questions from the Form page.");
  }

  let problems = 0;
  for (const q of questions.filter((q) => q.required && !sent.has(q.entry))) {
    problems++;
    warn(`The Google Form has a required question "${q.title}" (${q.entry}) that the site never sends, so Google rejects EVERY submission. Make it optional or delete it in the Form, or ask for it to be added to data/forms.json.`);
  }
  for (const id of sent) {
    if (!questions.some((q) => q.entry === id)) { problems++; warn(`data/forms.json sends ${id}, but the Google Form has no question with that id. It may have been deleted and re-created.`); }
  }
  const dropdown = questions.find((q) => topicEntries.has(q.entry) && q.options.length);
  if (dropdown) {
    const missing = [...topics].filter((t) => !dropdown.options.includes(t));
    if (missing.length) { problems++; warn(`The Google Form question "${dropdown.title}" is missing these topics: ${missing.join(", ")}. Those messages are rejected until they are added.`); }
  }
  if (!problems) console.log(`Form check passed: all ${questions.filter((q) => q.required).length} required questions are sent, and all ${topics.size} topics are options in the Form.`);
})();
