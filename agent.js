// Crestline Agent Console: shown in Talkdesk Workspace (Workspace Designer > Render Iframe card) as
// agent.html?i=<interaction id>. Reads what the IVR / Autopilot learned about the call from the agent-console
// edge function. Account data appears only when the core says the caller is verified.
// agent.html?demo=1 (or demo=unverified) shows a made-up caller, without calling the API.
"use strict";

const API = "https://mmcswqvakxkyrmqvwohn.supabase.co/functions/v1/agent-console";
const qs = new URLSearchParams(location.search);
const ID = (qs.get("i") || qs.get("interaction_id") || qs.get("interactionId") || "").trim();
const DEMO = qs.get("demo");
const POLL_MS = 12000;

const $ = (s, root = document) => root.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") n.className = v; else n.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k instanceof Node ? k : String(k));
  return n;
};
const fmtMoney = (n) => n == null || n === "" ? "—" : Number(n).toLocaleString("en-US", { style: "currency", currency: "USD" });
const fmtDate = (d) => {
  if (!d) return "—";
  const t = new Date(String(d).length === 10 ? d + "T12:00:00" : d);
  return isNaN(t) ? String(d) : t.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};
const fmtTime = (d) => new Date(d).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const fmtPhone = (p) => {
  const m = String(p || "").match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : (p || "—");
};
const cap = (s) => String(s || "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const kv = (pairs) => el("dl", { class: "kv" }, pairs.filter(([, v]) => v != null && v !== "").flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, v)]));
const badge = (text, cls = "") => el("span", { class: `badge ${cls}` }, text);

let state = null;
let timer = null;

// ------------------------------------------------------------------ API
async function api(path, body) {
  if (DEMO) return demoApi(path, body);
  const r = await fetch(`${API}/${path}`, body
    ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ i: ID, ...body }) }
    : { cache: "no-store" });
  return r.json().catch(() => ({ status: "error" }));
}

async function load(manual = false) {
  const btn = $("#refresh");
  if (manual) btn.classList.add("spin");
  try {
    if (!ID && !DEMO) return showEmpty("Open this page from the Crestline card in Talkdesk Workspace (it adds the interaction id).", true);
    const data = await api(`call?i=${encodeURIComponent(ID)}`);
    if (data.status !== "ok") return showEmpty("When a Crestline call reaches you, what the caller told the IVR appears here.");
    state = data;
    render(data);
  } catch {
    showEmpty("Can't reach Crestline right now. It will retry on its own.");
  } finally {
    btn.classList.remove("spin");
  }
}
function schedule() {
  clearInterval(timer);
  timer = setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
}

// ------------------------------------------------------------------ views
function showEmpty(text, idle = false) {
  const app = $("#app");
  if (app.querySelector(".hero")) return; // keep the last good view on a blip
  app.replaceChildren(el("section", { class: `empty${idle ? " idle" : ""}`, id: "empty" },
    el("div", { class: "empty-mark", "aria-hidden": "true" }), el("h1", {}, "No call details yet"), el("p", {}, text)));
  $("#callLine").textContent = idle ? "No interaction" : "Waiting for a call…";
}

function render(d) {
  const app = $("#app");
  const keepNote = app.querySelector('[data-f="note"]')?.value ?? "";
  const keepCode = app.querySelector('[data-f="code"]')?.value ?? "";
  const vf = app.querySelector('[data-f="verifyForm"]');
  const verifyOpen = vf ? !vf.hidden : false;
  const frag = $("#tpl").content.cloneNode(true);
  const f = (name) => frag.querySelector(`[data-f="${name}"]`);
  const { call, verification: v, customer: c } = d;
  const facts = call.facts || {};
  const spanish = String(call.language || "").startsWith("es");

  // header line + hero
  $("#callLine").textContent = [call.scenario, fmtPhone(call.caller_phone), `since ${fmtTime(call.started_at)}`].filter(Boolean).join(" · ");
  const hintName = v.caller_id_hint?.first_name;
  const name = c?.name || (hintName ? `${hintName}?` : "Unknown caller");
  f("name").textContent = name;
  f("initials").textContent = (c?.name || hintName || "?").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  f("sub").textContent = c
    ? `${fmtPhone(c.phone)} · customer since ${new Date(c.customer_since).getFullYear()}`
    : v.caller_id_hint?.match_count > 1 ? `Caller ID matches ${v.caller_id_hint.match_count} policyholders`
    : v.caller_id_hint?.match_count === 1 ? "Caller ID matches one policyholder — not verified"
    : `${fmtPhone(call.caller_phone)} · no policyholder on this number`;
  const badges = f("badges");
  badges.append(v.verified
    ? badge(v.verified_by === "agent_sms_code" ? "Verified by agent" : "Verified in IVR", "ok")
    : badge("Not verified", "warn"));
  if (v.verified && v.identified_via) badges.append(badge(`via ${cap(v.identified_via)}`, "plain"));
  if (spanish) badges.append(badge("Español", "plain"));
  if (d.mypolicy?.locked) badges.append(badge("MyPolicy locked", "bad"));
  if (d.mypolicy?.fraud_hold) badges.append(badge("Fraud hold", "bad"));
  const openClaims = (d.claims || []).filter((x) => x.status !== "closed").length;
  if (openClaims) badges.append(badge(`${openClaims} open claim${openClaims > 1 ? "s" : ""}`, ""));

  // verify (unverified only)
  if (!v.verified) {
    const card = f("verifyCard");
    card.hidden = false;
    if (v.can_send_code) {
      f("verifyText").textContent = `The caller ID matches ${hintName || "one policyholder"}. Account details stay hidden until the caller is verified. Ask them to read back the code we email to the address on file.`;
      f("verifyForm").hidden = !verifyOpen;
      f("code").value = keepCode;
    } else {
      f("verifyText").textContent = v.caller_id_hint?.match_count > 1
        ? "Several policyholders share this number, so a code can't be sent from here. Verify with your standard questions."
        : "This number isn't on a policy. Verify with your standard questions, or treat as a new customer.";
      f("verifyStart").hidden = true;
    }
  }

  // why they called
  const why = f("why");
  if (facts.nav_message) why.append(el("p", { class: "quote" }, `“${facts.nav_message}”`));
  why.append(kv([
    ["Reason", facts.reason ? cap(facts.reason) : facts.nav_topic],
    ["Topic", facts.reason && facts.nav_topic ? facts.nav_topic : ""],
    ["Request", facts.request_type ? cap(facts.request_type) : ""],
    ["Routed to", facts.team ? cap(facts.team) : ""],
    ["Language", spanish ? "Spanish" : "English"],
  ]));
  const attrs = [
    ["Policy type", facts.claim_policy_type], ["Incident date", facts.claim_incident_date],
    ["Location", facts.claim_incident_location], ["Claim #", facts.claim_number], ["Damage", facts.claim_damage],
    ["Product", facts.sales_product], ["State", facts.sales_state], ["Current insurer", facts.sales_current_insurer],
  ].filter(([, val]) => val);
  if (attrs.length) why.append(el("div", { class: "chips" }, attrs.map(([k, val]) => el("span", { class: "chip" }, el("i", {}, `${k}: `), val))));
  if (facts.escalation_brief) why.append(briefView(facts.escalation_brief));
  if (!why.children.length) why.append(el("p", { class: "muted" }, "The caller went straight to an agent."));

  if (v.verified) {
    // billing
    const b = d.billing;
    if (b) {
      f("billingCard").hidden = false;
      const overdue = b.due_date && new Date(b.due_date + "T23:59:59") < new Date() && Number(b.balance) > 0;
      f("billing").append(
        el("div", { class: "money" }, el("span", { class: "amount" }, fmtMoney(b.balance)),
          el("span", { class: "due" }, `due ${fmtDate(b.due_date)}`),
          badge(overdue ? "Past due" : cap(b.status || "current"), overdue ? "bad" : "ok")),
        kv([["Autopay", b.autopay ? "On" : "Off"], ["Paperless", b.paperless ? "On" : "Off"],
            ["Pays", cap(b.frequency)],
            ["Card", b.payment_method ? `${b.payment_method.brand || cap(b.payment_method.type)} ••${b.payment_method.last4}` : ""]]),
        b.recent_payments?.length ? el("ul", { class: "mini" }, b.recent_payments.map((p) =>
          el("li", {}, el("span", {}, `${fmtMoney(p.amount)} · ${cap(p.status)}`), el("span", {}, fmtDate(p.date))))) : "");
    }
    // claims
    if (d.claims?.length) {
      f("claimsCard").hidden = false;
      f("claimCount").textContent = openClaims ? `${openClaims} open` : `${d.claims.length}`;
      f("claims").append(...d.claims.slice(0, 4).map(claimView));
      if (d.claims.length > 4) f("claims").append(el("p", { class: "hint" }, `+${d.claims.length - 4} more in the claims system`));
    }
    // policies
    if (d.policies?.length) {
      f("policiesCard").hidden = false;
      f("policyCount").textContent = String(d.policies.length);
      f("policies").append(...d.policies.map(policyView));
    }
    // actions
    f("actionsCard").hidden = false;
    f("emailOnFile").textContent = c?.email ? c.email.replace(/^(.).*(@.*)$/, "$1•••$2") : "none on file";
    const autos = (d.policies || []).some((p) => /auto/i.test(p.type) && p.status === "active");
    frag.querySelector('[data-a="id_card_email"]').disabled = !autos || !c?.email;
    frag.querySelector('[data-a="pay_link"]').disabled = !c?.email;
    frag.querySelector('[data-a="mypolicy_link"]').disabled = !c?.email;
    for (const e of d.events || []) {
      const btn = frag.querySelector(`[data-a="${e.kind}"]`);
      if (btn) { btn.classList.add("done"); btn.title = `Sent ${fmtTime(e.at)}`; }
    }
  }

  // timeline
  const tl = f("events");
  const label = { note: "Note", pay_link: "Emailed payment link", mypolicy_link: "Emailed MyPolicy link",
    id_card_email: "Emailed ID cards", verify_sent: "Code emailed", verify_ok: "Caller verified", verify_failed: "Code check" };
  const events = [...(d.events || []), { at: call.started_at, kind: "_start", detail: call.scenario || "" }];
  for (const e of events) {
    tl.append(el("li", {}, el("time", {}, fmtTime(e.at)),
      el("span", { class: "k" }, e.kind === "_start" ? "Call reached the console" : (label[e.kind] || cap(e.kind))),
      e.detail && e.kind !== "_start" ? ` — ${e.kind === "verify_failed" ? cap(e.detail) : e.detail}` : ""));
  }
  f("note").value = keepNote;

  app.replaceChildren(frag);
  wire();
}

function briefView(text) {
  const parts = String(text).split(/\s*\|\s*|\n+/).map((s) => s.match(/^([A-Z][A-Z ]{2,20}):\s*(.+)$/)).filter(Boolean);
  const box = el("div", { class: "brief" });
  if (!parts.length) { box.append(el("div", { class: "brief-row" }, el("b", {}, "BRIEF"), el("span", {}, text))); return box; }
  for (const [, k, val] of parts) box.append(el("div", { class: `brief-row${/NEXT/.test(k) ? " next" : ""}` }, el("b", {}, k.trim()), el("span", {}, val)));
  return box;
}
const CLAIM_STEPS = ["reported", "review", "approved", "closed"];
function claimStep(s) {
  s = String(s || "").toLowerCase();
  if (/closed|denied|withdrawn/.test(s)) return 3;
  if (/approved|settle|paid|repair|payment/.test(s)) return 2;
  if (/review|assigned|investigat|inspect|adjust|progress/.test(s)) return 1;
  return 0;
}
function claimView(x) {
  const step = claimStep(x.status);
  return el("div", { class: "item" },
    el("div", { class: "item-head" }, el("strong", {}, x.claim_number), badge(cap(x.status), x.status === "closed" ? "plain" : "")),
    el("p", {}, [cap(x.loss_type), fmtDate(x.loss_date), x.loss_location].filter(Boolean).join(" · ")),
    el("div", { class: "steps", "aria-label": `Stage ${step + 1} of 4` }, CLAIM_STEPS.map((_, i) => el("span", { class: i <= step ? "on" : "" }))),
    el("div", { class: "steps-label" }, CLAIM_STEPS.map((s) => el("span", {}, s))),
    x.adjuster ? el("p", {}, `Adjuster: ${x.adjuster}${x.adjuster_phone ? ` · ${fmtPhone(x.adjuster_phone)}` : ""}`) : el("p", {}, "No adjuster assigned yet"),
    x.description ? el("details", {}, el("summary", {}, "What happened"), el("p", {}, x.description)) : "");
}
function policyView(p) {
  const addr = p.address && typeof p.address === "object" ? [p.address.street || p.address.line1, p.address.city, p.address.state].filter(Boolean).join(", ") : "";
  return el("div", { class: "item" },
    el("div", { class: "item-head" }, el("strong", {}, `${cap(p.type)} · ${p.policy_number}`),
      badge(cap(p.status), p.status === "active" ? "ok" : "warn")),
    el("p", {}, `${fmtMoney(p.premium)} premium · ${fmtDate(p.effective_date)} – ${fmtDate(p.expiration_date)}`),
    (p.vehicles || []).map((v) => el("div", { class: "vehicle" }, `${v.year} ${v.make} ${v.model}${v.trim ? " " + v.trim : ""} ${v.vin_last6 ? ` · VIN …${v.vin_last6}` : ""}${v.lienholder ? ` · lien: ${v.lienholder}` : ""}`)),
    addr ? el("div", { class: "vehicle home" }, addr) : "",
    p.drivers?.length ? el("p", {}, `Drivers: ${p.drivers.join(", ")}`) : "");
}

// ------------------------------------------------------------------ actions
function wire() {
  const app = $("#app");
  const msg = (name, text, cls = "") => { const n = app.querySelector(`[data-f="${name}"]`); if (n) { n.textContent = text; n.className = `hint ${cls}`; } };

  for (const btn of app.querySelectorAll(".actions [data-a]")) {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      msg("actionMsg", "Sending…");
      const r = await api("action", { kind: btn.dataset.a });
      if (r.ok && r.sent) { msg("actionMsg", "Sent to the email on file.", "ok"); await load(); }
      else { btn.disabled = false; msg("actionMsg", r.error === "limit" ? "Already sent 3 times on this call." : "Couldn't send. Try again.", "bad"); }
    });
  }
  app.querySelector('[data-a="verify-start"]')?.addEventListener("click", async (e) => {
    e.currentTarget.disabled = true;
    msg("verifyMsg", "Sending code…");
    const r = await api("verify/start", {});
    if (r.ok) {
      app.querySelector('[data-f="verifyForm"]').hidden = false;
      app.querySelector('[data-f="code"]').focus();
      msg("verifyMsg", `Code emailed to ${r.sent_to}. Ask the caller to read it back.`, "ok");
    } else {
      e.currentTarget.disabled = false;
      msg("verifyMsg", { locked: "Too many codes or attempts on this call: verify with your standard questions.",
        no_single_match: "The caller ID no longer matches one policyholder.", email_failed: "No email on file, or it couldn't be sent." }[r.error]
        || "Couldn't send a code.", "bad");
    }
  });
  app.querySelector('[data-f="verifyForm"]')?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = app.querySelector('[data-f="code"]').value.replace(/\D/g, "");
    if (code.length !== 6) return msg("verifyMsg", "Enter the 6 digits.", "bad");
    const r = await api("verify/check", { code });
    if (r.ok) { app.querySelector('[data-f="code"]').value = ""; await load(); }
    else msg("verifyMsg", { invalid_code: `Wrong code. ${r.attempts_left ?? ""} attempt(s) left.`, expired: "Code expired: send a new one.",
      locked: "Locked after too many wrong codes: verify with your standard questions." }[r.status] || "Couldn't check the code.", "bad");
  });
  app.querySelector('[data-f="noteForm"]')?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const ta = app.querySelector('[data-f="note"]');
    const text = ta.value.trim();
    if (!text) return;
    const r = await api("action", { kind: "note", detail: text });
    if (r.ok) { ta.value = ""; await load(); }
  });
}

// ------------------------------------------------------------------ demo (made-up caller, no API)
let demoVerified = DEMO !== "unverified";
function demoApi(path, body) {
  const now = Date.now();
  if (!window.__demo) {
    const verified = demoVerified;
    window.__demo = {
      status: "ok",
      call: { interaction_id: "demo", scenario: "S4 Autopilot", language: "en-US", caller_phone: "+15555550142",
        started_at: new Date(now - 4 * 60000).toISOString(),
        facts: { nav_topic: "Claims", nav_message: "A hailstorm cracked my windshield and dented the hood yesterday",
          claim_policy_type: "auto", claim_incident_date: "Dec 16", claim_damage: "windshield, hood", team: "claims", reason: "escalated by Autopilot",
          escalation_brief: "CUSTOMER: Jordan Avery (verified) | ISSUE: hail damage to 2022 Subaru Outback, wants a rental | TEAM: Claims | NEXT ACTION: open claim, book glass repair, confirm rental coverage" } },
      verification: verified
        ? { verified: true, verified_at: new Date(now - 3 * 60000).toISOString(), verified_by: "ivr_sms_code", identified_via: "phone", caller_id_hint: null, can_send_code: false }
        : { verified: false, caller_id_hint: { match_count: 1, first_name: "Jordan" }, can_send_code: true },
      customer: { name: "Jordan Avery", first_name: "Jordan", phone: "+15555550142", email: "jordan.avery@example.com", customer_since: "2019-03-01" },
      policies: [
        { policy_number: "AUTO-4410-2207", type: "auto", status: "active", effective_date: "2026-06-01", expiration_date: "2027-06-01", premium: 1284,
          vehicles: [{ year: 2022, make: "Subaru", model: "Outback", trim: "Premium", vin_last6: "418823" }], drivers: ["Jordan Avery", "Sam Avery"] },
        { policy_number: "HOME-4410-1188", type: "home", status: "active", effective_date: "2026-02-15", expiration_date: "2027-02-15", premium: 1890,
          address: { street: "88 Alder Way", city: "Mansfield", state: "TX" }, vehicles: [], drivers: [] }],
      claims: [{ claim_number: "CLM-550142", status: "under_review", loss_type: "glass", loss_date: "2026-11-02", loss_location: "Arlington, TX",
        description: "Rock chip spread across the windshield on I-20.", adjuster: "Dana Ruiz", adjuster_phone: "+15555550188" }],
      billing: { balance: 214.5, due_date: "2026-12-28", status: "current", frequency: "monthly", autopay: false, paperless: true,
        payment_method: { brand: "Visa", last4: "0142", type: "card" },
        recent_payments: [{ date: "2026-11-28", amount: 214.5, status: "completed" }, { date: "2026-10-28", amount: 214.5, status: "completed" }] },
      mypolicy: { has_account: true, locked: false, fraud_hold: false },
      events: [],
    };
    if (!verified) { delete window.__demo.call.facts.escalation_brief; window.__demo.call.facts.reason = "asked for an agent"; window.__demo.policies = []; window.__demo.claims = []; window.__demo.billing = null; window.__demo.customer = null; }
  }
  const d = window.__demo;
  const log = (kind, detail) => d.events.unshift({ at: new Date().toISOString(), kind, detail });
  if (path.startsWith("call")) return Promise.resolve(structuredClone(d));
  if (path === "action") { log(body.kind, body.kind === "note" ? body.detail : "to j•••@example.com"); return Promise.resolve({ ok: true, sent: true }); }
  if (path === "verify/start") { log("verify_sent", "code_sent (email on file)"); return Promise.resolve({ ok: true, sent_to: "j•••@example.com" }); }
  if (path === "verify/check") {
    if (body.code !== "123456") { log("verify_failed", "invalid_code"); return Promise.resolve({ ok: false, status: "invalid_code", attempts_left: 2 }); }
    demoVerified = true; window.__demo = null;
    demoApi("call");
    window.__demo.verification.verified_by = "agent_sms_code";
    window.__demo.events = [{ at: new Date().toISOString(), kind: "verify_ok", detail: "verified" }, ...d.events];
    return Promise.resolve({ ok: true, status: "verified" });
  }
  return Promise.resolve({ status: "not_found" });
}

// ------------------------------------------------------------------ start
$("#refresh").addEventListener("click", () => load(true));
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
if (DEMO) document.body.append(el("span", { class: "demo-flag" }, DEMO === "unverified" ? "DEMO · code 123456" : "DEMO"));
load();
schedule();
