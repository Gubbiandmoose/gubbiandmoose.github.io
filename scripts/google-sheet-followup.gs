/* Gubbi & Moose: follow-up helpers for the Google Sheet that collects the form answers.

   HOW TO INSTALL: in the Sheet choose Extensions, Apps Script. Delete the sample code, paste this whole file in,
   press Save, then reload the Sheet. A "Gubbi & Moose" menu appears. The first time you use it Google asks you to
   allow access; that is expected.

   WHAT IT DOES: sets up the Status / Last contact / Notes columns, and writes Gmail DRAFTS from templates. It never
   sends an email: you read the draft in Gmail, fill in the [square brackets] and send it yourself.

   NOT TESTED against your Sheet. Try it on a copy first. Full notes: _private/docs/follow-up.md */

const STATUSES = ["New", "Draft ready", "Replied", "Quote sent", "Waiting on customer", "Won", "Closed", "Unsubscribed"];
const EXTRA_COLUMNS = ["Status", "Last contact", "Notes"];
const SIGNOFF = "Warmly,\n[Your name]\nGubbi & Moose";

/* One template per kind of lead. {first} is the person's first name. Anything in [square brackets] is for you to fill in. */
const TEMPLATES = {
  custom: {
    subject: "Your custom gift idea | Gubbi & Moose",
    body: "Hi {first},\n\nThank you for telling me about your idea. I would love to make this for you.\n\nA few quick questions so I can plan it properly:\n- [Colours and scents: confirm what they asked for, or ask]\n- [Anything printed or written on the packaging?]\n- [Pickup in Ottawa or delivery?]\n\nThe usual lead time is [lead time]. [Price guidance, or: I will send you a price once I have your answers.] [Deposit or payment arrangement, if you take one.]\n\nOnce you are happy with the plan I will confirm everything in writing.\n\n" + SIGNOFF,
  },
  wholesale: {
    subject: "Wholesale enquiry | Gubbi & Moose",
    body: "Hi {first},\n\nThanks for getting in touch about wholesale. To send you the right information, could you tell me:\n- [Which pieces you are interested in]\n- [Roughly how many, and how often]\n- [Your shop or business name and where you are based]\n\n[Wholesale prices or minimums: attach a price list or say you will send one.]\n\n" + SIGNOFF,
  },
  order: {
    subject: "About your order | Gubbi & Moose",
    body: "Hi {first},\n\nThanks for reaching out. Could you send me the name on the order and the date you placed it? I will check it straight away.\n\n[If pickup: it is ready at [address]; pick a time and I will confirm.]\n[If delivery: it was sent on [date] with [carrier]; tracking number [number].]\n\n" + SIGNOFF,
  },
  workshop: {
    subject: "Workshops | Gubbi & Moose",
    body: "Hi {first},\n\nThank you for your interest in a workshop. [If they asked to register: I have a place for [number] on [date and time]. [Price and how to pay.] [Address and what to bring.] Please reply to confirm you are coming.]\n[If no date is set: I have noted you down and will email you as soon as a date is set.]\n\n" + SIGNOFF,
  },
  available: {
    subject: "[Product name] is [back / ready] | Gubbi & Moose",
    body: "Hi {first},\n\nYou asked me to let you know about [product name]. It is [back in stock / ready] now: [link to the product page].\n\n[Pre-order or quantity note, if any.]\n\n" + SIGNOFF,
  },
  launch: {
    subject: "You are on the list | Gubbi & Moose",
    body: "Hi {first},\n\nThank you for signing up. I will email you when something new launches. If you ever want to stop, just reply with the word stop.\n\n" + SIGNOFF,
  },
  other: {
    subject: "Re: your message | Gubbi & Moose",
    body: "Hi {first},\n\nThank you for writing. [Answer, or ask one clear question.]\n\n" + SIGNOFF,
  },
};

function onOpen() {
  SpreadsheetApp.getUi().createMenu("Gubbi & Moose")
    .addItem("Set up follow-up columns", "setupColumns")
    .addItem("Draft reply for selected row", "draftReply")
    .addItem("Mark selected row as replied", "markReplied")
    .addToUi();
}

/* ── Sheet helpers ── */
function headers_(sheet) {
  return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
}
function column_(headers, pattern) {            // 1-based column number, or 0 if no header matches
  const i = headers.findIndex((h) => pattern.test(h));
  return i < 0 ? 0 : i + 1;
}
function today_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
}
function tell_(message) {
  SpreadsheetApp.getUi().alert(message);
}

/* Adds the three columns, a Status dropdown, a colour for New rows, and makes new form answers start as New. */
function setupColumns() {
  const sheet = SpreadsheetApp.getActiveSheet();
  let headers = headers_(sheet);
  EXTRA_COLUMNS.forEach((name) => {
    if (!headers.includes(name)) {
      sheet.getRange(1, sheet.getLastColumn() + 1).setValue(name);
      headers = headers_(sheet);
    }
  });
  const statusCol = headers.indexOf("Status") + 1;
  const rows = Math.max(sheet.getMaxRows() - 1, 1);
  const statusRange = sheet.getRange(2, statusCol, rows, 1);
  statusRange.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).setAllowInvalid(false).build());

  // Rows that already have an answer but no status become New
  const emailCol = column_(headers, /e-?mail/i);
  const last = sheet.getLastRow();
  if (emailCol && last > 1) {
    const emails = sheet.getRange(2, emailCol, last - 1, 1).getValues();
    const statuses = sheet.getRange(2, statusCol, last - 1, 1).getValues();
    emails.forEach((e, i) => { if (e[0] && !statuses[i][0]) statuses[i][0] = "New"; });
    sheet.getRange(2, statusCol, last - 1, 1).setValues(statuses);
  }

  // Colour for New
  const rules = sheet.getConditionalFormatRules();
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo("New").setBackground("#fff2cc").setRanges([statusRange]).build());
  sheet.setConditionalFormatRules(rules);

  // New form answers start as New (a one-time trigger)
  const hasTrigger = ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === "onFormSubmit_");
  if (!hasTrigger) ScriptApp.newTrigger("onFormSubmit_").forSpreadsheet(SpreadsheetApp.getActive()).onFormSubmit().create();
  tell_("Done. The Status, Last contact and Notes columns are ready.");
}

function onFormSubmit_(e) {
  const sheet = e.range.getSheet();
  const col = headers_(sheet).indexOf("Status") + 1;
  if (col) sheet.getRange(e.range.getRow(), col).setValue("New");
}

/* ── Drafts ── */
function kindOf_(topic) {
  const t = topic.toLowerCase();
  if (/custom|favour|favor/.test(t)) return "custom";
  if (/wholesale/.test(t)) return "wholesale";
  if (/order/.test(t)) return "order";
  if (/workshop/.test(t)) return "workshop";
  if (/availab/.test(t)) return "available";
  if (/launch/.test(t)) return "launch";
  return "other";
}

function draftReply() {
  const sheet = SpreadsheetApp.getActiveSheet();
  const row = sheet.getActiveRange().getRow();
  if (row < 2) return tell_("Click on one row of answers first, not the header.");
  const headers = headers_(sheet);
  const read = (pattern) => { const c = column_(headers, pattern); return c ? String(sheet.getRange(row, c).getValue()).trim() : ""; };

  const email = read(/e-?mail/i);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return tell_("This row has no valid email address.");
  const name = read(/name/i);
  const first = (name && name !== "(not given)" ? name.split(/\s+/)[0] : "") || "there";
  const topic = read(/about|topic/i);
  const message = read(/message/i);

  const tpl = TEMPLATES[kindOf_(topic)];
  const body = tpl.body.replace("{first}", first) + (message ? "\n\n---\nTheir message:\n" + message : "");
  GmailApp.createDraft(email, tpl.subject, body);

  const statusCol = column_(headers, /^Status$/);
  if (statusCol) sheet.getRange(row, statusCol).setValue("Draft ready");
  tell_("A draft is waiting in Gmail. Fill in the [square brackets] and send it yourself.");
}

function markReplied() {
  const sheet = SpreadsheetApp.getActiveSheet();
  const row = sheet.getActiveRange().getRow();
  if (row < 2) return tell_("Click on one row of answers first, not the header.");
  const headers = headers_(sheet);
  const statusCol = column_(headers, /^Status$/);
  const lastCol = column_(headers, /^Last contact$/);
  if (!statusCol || !lastCol) return tell_("Run 'Set up follow-up columns' first.");
  sheet.getRange(row, statusCol).setValue("Replied");
  sheet.getRange(row, lastCol).setValue(today_());
}
