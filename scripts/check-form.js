// Warns when the Google Form does not offer every topic the site sends.
// Google drops a submission whose topic is not an option in the Form, and says nothing, so this is worth knowing.
// It only warns (it never stops a publish): the Form is read over the internet and may be unreachable.
// Run from the repo root:  node scripts/check-form.js
const fs = require("fs");

const forms = JSON.parse(fs.readFileSync("data/forms.json", "utf8"));
const warn = (msg) => console.log(process.env.GITHUB_ACTIONS ? `::warning title=Google Form::${msg}` : "WARNING: " + msg);

// Every topic the site can send: the options of any topic dropdown, plus fixed topic values
const topics = new Set();
for (const form of Object.values(forms.forms)) {
  for (const f of form.fields || []) {
    if (f.name !== "topic") continue;
    (f.options || []).forEach((o) => topics.add(o));
    if (f.value) topics.add(f.value);
  }
}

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
  // The question and its options sit together in the page's data, with quotes written as &quot;
  const at = html.indexOf("What is it about?");
  if (at < 0) return warn("The Google Form has no question called 'What is it about?'. The site's topic list will not match.");
  const block = html.slice(at);
  const start = block.indexOf("[[");
  const segment = block.slice(start, block.indexOf("]]", start + 2) + 2);
  const offered = new Set([...segment.matchAll(/\[&quot;(.+?)&quot;,null,null,null,(?:false|true)\]/g)].map((m) => m[1]));
  if (!offered.size) return console.log("Form check skipped: could not read the topic options from the Form page.");
  const missing = [...topics].filter((t) => !offered.has(t));
  if (missing.length) warn(`The Google Form's "What is it about?" question is missing: ${missing.join(", ")}. Add them to the Form, or those messages are silently lost.`);
  else console.log(`Form check passed: all ${topics.size} topics are options in the Google Form.`);
})();
