// MyPolicy: sign-in, account recovery and dashboard. All state lives server-side (Supabase edge function
// "mypolicy"); the browser keeps only the session token, in sessionStorage, and never a password.
const API = "https://mmcswqvakxkyrmqvwohn.supabase.co/functions/v1/mypolicy/web";
const state = { recoveryId: "", resetToken: "" };

const $ = (sel, root = document) => root.querySelector(sel);
const show = (name) => {
  document.querySelectorAll("[data-view]").forEach((v) => (v.hidden = v.dataset.view !== name));
  document.querySelectorAll(".mp-msg").forEach((m) => (m.textContent = ""));
  const first = $(`[data-view="${name}"] input`);
  if (first) first.focus();
};
const msg = (form, text, ok = false) => {
  const m = form.closest("[data-view]").querySelector(".mp-msg");
  m.textContent = text;
  m.classList.toggle("mp-ok", ok);
};
async function api(path, body, token) {
  const res = await fetch(`${API}/${path}`, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json().catch(() => ({ status: "error" }));
}
const busy = (form, on) => form.querySelectorAll("button, input").forEach((el) => (el.disabled = on));
const money = (n) => (n == null ? "—" : Number(n).toLocaleString("en-US", { style: "currency", currency: "USD" }));
const date = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

document.querySelectorAll("[data-go]").forEach((a) =>
  a.addEventListener("click", (e) => { e.preventDefault(); show(a.dataset.go); }));

$("#mp-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target; busy(f, true);
  const r = await api("login", { username: f.username.value, password: f.password.value });
  busy(f, false); f.password.value = "";
  if (r.status === "ok") { sessionStorage.setItem("mp_token", r.token); return loadDashboard(); }
  msg(f, r.message || "Something went wrong. Please try again.");
});

$("#mp-recover").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target; busy(f, true);
  const r = await api("recover/start", { contact: f.contact.value.trim(), dob: f.dob.value });
  busy(f, false);
  if (r.status !== "ok") return msg(f, "Something went wrong. Please try again.");
  state.recoveryId = r.recovery_id;
  $("#mp-code-note").textContent = `${r.message} It expires in 10 minutes.`;
  show("code");
});

$("#mp-code").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target; busy(f, true);
  const r = await api("recover/verify", { recovery_id: state.recoveryId, code: f.code.value });
  busy(f, false); f.code.value = "";
  if (r.status === "verified") { state.resetToken = r.reset_token; return openReset(r.username); }
  if (r.status === "retry") return msg(f, `That code didn't work. ${r.attempts_left} attempt(s) left.`);
  msg(f, "We couldn't verify that code. Start over, or call us for help.");
});

function openReset(username) {
  $("#mp-reset-user").textContent = username ? `Your username is ${username}.` : "";
  show("reset");
}

$("#mp-reset").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.password.value !== f.confirm.value) return msg(f, "The two passwords don't match.");
  busy(f, true);
  const r = await api("reset", { token: state.resetToken, password: f.password.value });
  busy(f, false); f.password.value = ""; f.confirm.value = "";
  if (r.status === "ok") { state.resetToken = ""; sessionStorage.removeItem("mp_token"); return show("done"); }
  if (r.status === "weak") return msg(f, r.reason);
  msg(f, "This reset link has expired or was already used. Start a new recovery.");
});

$("#mp-logout").addEventListener("click", async () => {
  await api("logout", {}, sessionStorage.getItem("mp_token"));
  sessionStorage.removeItem("mp_token");
  chatTicket();
  show("login");
});

async function loadDashboard() {
  const token = sessionStorage.getItem("mp_token");
  if (!token) return show("login");
  const r = await api("me", null, token);
  if (r.status !== "ok") { sessionStorage.removeItem("mp_token"); return show("login"); }
  $("#mp-hello").textContent = `Welcome back, ${r.user.first_name}`;
  $("#mp-policies").innerHTML = r.policies.length ? `<ul class="mp-list">${r.policies.map((p) => `
    <li><strong>${esc(p.policy_number)}</strong><span>${esc(p.type)} · ${esc(p.status)}</span>
    <span>${date(p.effective_date)} – ${date(p.expiration_date)} · ${money(p.premium)}/yr</span></li>`).join("")}</ul>` : "<p>No policies.</p>";
  const b = r.billing;
  $("#mp-billing").innerHTML = b ? `<p class="mp-big">${money(b.balance)}</p><p>Due ${date(b.due_date)} · ${esc(b.status)}</p>
    <p>Autopay ${b.autopay ? "on" : "off"} · Paperless ${b.paperless ? "on" : "off"}</p>` : "<p>No billing account.</p>";
  $("#mp-claims").innerHTML = r.claims.length ? `<ul class="mp-list">${r.claims.map((c) => `
    <li><strong>${esc(c.claim_number)}</strong><span>${esc(c.loss_type)} · loss ${date(c.loss_date)}</span>
    <span class="mp-pill">${esc(c.status)}</span></li>`).join("")}</ul>` : "<p>No claims.</p>";
  show("dashboard");
  chatTicket();
}

// Digital Lab 1 · Chat: a signed-in visitor's chat carries a single-use ticket (valid 5 minutes) that the Studio flow
// redeems with the MyPolicy API for the verified context. The session token itself never goes to Talkdesk.
// session_state is only a label for the agent: the flow trusts the ticket, never this flag.
// A ticket is minted at sign-in, refreshed every 4 minutes and again whenever the chat opens; cleared on sign-out.
let chatTimer;
let chatTicketValue = "";
function sendChatContext() {
  if (!window.webchat?.setContextParam) return;
  window.webchat.setContextParam({ chat_ticket: chatTicketValue, session_state: chatTicketValue ? "signed_in" : "anonymous" });
}
async function chatTicket() {
  clearTimeout(chatTimer);
  const token = sessionStorage.getItem("mp_token");
  const r = token ? await api("chat-ticket", {}, token) : {};
  chatTicketValue = r.status === "ok" ? r.ticket : "";
  sendChatContext();
  if (chatTicketValue) chatTimer = setTimeout(chatTicket, 4 * 60 * 1000);
}
// Called by the Talkdesk snippet in mypolicy.html.
window.mpChatOpened = () => chatTicket();          // fresh ticket each time the widget opens
window.mpChatStarted = () => sendChatContext();    // conversation start: send what we have now


// A reset link from the phone flow lands here as mypolicy.html#reset=<token>. Strip it from the address bar at once.
const hash = new URLSearchParams(location.hash.slice(1));
if (hash.get("reset")) {
  state.resetToken = hash.get("reset");
  history.replaceState(null, "", location.pathname);
  openReset("");
} else {
  loadDashboard();
}
