// Crestline app. Sign-in uses the MyPolicy API; everything else the "mypolicy-app" API, which takes the customer from the
// session. The browser keeps only the session token (sessionStorage). Live updates poll while a claim is on screen.
(() => {
  const BASE = "https://mmcswqvakxkyrmqvwohn.supabase.co/functions/v1", TOUCHPOINT = "e4192d5f840843e3900b9644893699d1";
  const $ = (s, r = document) => r.querySelector(s), view = $("#view"), sheet = $("#sheet"), tabs = $("#tabs");
  const S = { tab: "home", home: null, claim: null, filter: "all", draft: null, book: null, events: null };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const ic = (n) => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const day = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—");
  const stamp = (t) => { const d = new Date(t), same = d.toDateString() === new Date().toDateString(); return `${same ? "Today" : d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) })}, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`; };
  const money = (n) => Number(n ?? 0).toLocaleString("en-US", { style: "currency", currency: "USD" });
  const LOSS = { collision: "Collision", glass: "Glass", weather: "Weather", theft: "Theft", vandalism: "Vandalism", water_damage: "Water damage", other: "Something else", comprehensive: "Comprehensive" };
  const STATUS = { reported: "Received", assigned: "Adjuster assigned", under_investigation: "In review", estimate_pending: "Estimate in progress", approved: "Approved", closed: "Closed" };
  const lossName = (x) => LOSS[x] ?? String(x).replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

  const token = () => sessionStorage.getItem("mp_token");
  class ApiError extends Error {}
  async function call(url, method, body) {
    let r;
    try { r = await fetch(url, { method, headers: { "Content-Type": "application/json", ...(token() ? { Authorization: `Bearer ${token()}` } : {}) }, body: body && JSON.stringify(body) }); }
    catch { throw new ApiError("No connection. Check your internet and try again."); }
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && token() && url.includes("mypolicy-app")) { signOut(true); throw new ApiError(j.message || "Please sign in again."); }
    if (!r.ok) throw new ApiError(j.message || "Something went wrong. Please try again.");
    return j;
  }
  const api = (m, p, b) => call(`${BASE}/mypolicy-app/${p}`, m, b), auth = (p, b) => call(`${BASE}/mypolicy/web/${p}`, "POST", b);

  // ---------------------------------------------------------------- banner
  let bannerTimer;
  function banner(icon, title, text = "") {
    $("#banner").innerHTML = `${ic(icon)}<div><b>${esc(title)}</b>${text ? `<small>${esc(text)}</small>` : ""}</div>`;
    $("#banner").classList.add("show"); clearTimeout(bannerTimer); bannerTimer = setTimeout(() => $("#banner").classList.remove("show"), 5500);
  }

  // ---------------------------------------------------------------- screens
  const ridge = '<svg class="ridge" viewBox="0 0 230 90" aria-hidden="true"><path d="M4 76l58-52 52 38 48-22 60 40"/></svg>';
  const claimIcon = (c) => (c.policy_type === "home" ? "house" : "car");
  const claimCard = (c) => `<button class="card" data-act="claim" data-n="${esc(c.number)}"><div class="row"><span class="ico">${ic(claimIcon(c))}</span><div><b>${esc(lossName(c.loss_type))} · ${esc(c.vehicle || (c.policy_type === "home" ? "Your home" : c.policy_number))}</b><small>${esc(c.number)} · ${day(c.loss_date)}</small></div>
    <span class="pill ${c.active ? "live" : c.appointment ? "ok" : ""}">${c.active ? "In progress" : c.appointment ? "Inspection set" : esc(STATUS[c.status] ?? c.status)}</span></div></button>`;

  function login(message = "") {
    tabs.hidden = true;
    view.innerHTML = `<div class="login"><div class="hero"><div class="brand"><span>CRESTLINE</span></div><h1>Your coverage, in your pocket</h1><p>Sign in with your MyPolicy account.</p>${ridge}</div>
      <form id="login"><label class="f">Username or email<input name="u" autocomplete="username" autocapitalize="none" required></label><label class="f">Password<input name="p" type="password" autocomplete="current-password" required></label>
      <p class="err" role="alert">${esc(message)}</p><button class="btn main">Sign in</button><p class="links"><a href="./mypolicy.html">Forgot login information?</a></p></form></div>`;
  }
  function renderHome() {
    const h = S.home, u = h.user, open = h.claims.filter((c) => c.status !== "closed"), top = open.find((c) => c.active) ?? open.filter((c) => c.appointment).sort((a, b) => (a.appointment.starts_at < b.appointment.starts_at ? -1 : 1))[0] ?? open[0], hr = new Date().getHours();
    view.innerHTML = `<div class="hero"><div class="brand"><span>CRESTLINE</span><button data-act="signout">Sign out</button></div><h1>Good ${hr < 12 ? "morning" : hr < 18 ? "afternoon" : "evening"}, ${esc(u.first_name)}</h1><p>${h.policies.length} active ${h.policies.length === 1 ? "policy" : "policies"}, ${open.length} open ${open.length === 1 ? "claim" : "claims"}</p>${ridge}</div>
      <div class="pad"><div class="lift">${top?.appointment ? `<button class="card" data-act="claim" data-n="${esc(top.number)}"><div class="row"><span class="ico pine">${ic(top.appointment.kind === "video" ? "video" : "booking")}</span><div><small>Your next inspection</small><b>${esc(top.appointment.when)}</b><small>${esc(top.appointment.place)}</small></div>${ic("next")}</div></button>` : top ? claimCard(top) : `<button class="card" data-act="file"><div class="row"><span class="ico">${ic("plus")}</span><div><b>Had an accident or damage?</b><small>File a claim in about two minutes</small></div>${ic("next")}</div></button>`}</div>
      <div class="quick"><button data-act="file"><span class="ico">${ic("plus")}</span>File a claim</button><button data-act="chat"><span class="ico">${ic("chat")}</span>Chat with us</button><button data-act="tab" data-tab="activity"><span class="ico">${ic("activity")}</span>Activity</button></div>
      <div class="sec"><h2>Your policies</h2></div><div class="pol" tabindex="0" aria-label="Policy cards">${h.policies.map((p) => { const cars = h.vehicles.filter((v) => v.policy_id === p.id);
        return `<article class="idcard ${esc(p.type)}"><div class="row"><div><h3>${esc(p.type)}</h3><small style="color:inherit;opacity:.85">${esc(cars.map((v) => v.name).join(" · ") || p.address || "Extra liability cover")}</small></div>${ic(p.type === "home" ? "house" : p.type === "umbrella" ? "umbrella" : "car")}</div><dl><div><dt>Policy number</dt><dd>${esc(p.policy_number)}</dd></div><div><dt>Good through</dt><dd>${day(p.expiration_date)}</dd></div></dl></article>`; }).join("")}</div>
      ${h.billing ? `<div class="card"><div class="row"><div><small>Balance due ${day(h.billing.due_date)}</small><b style="font:600 26px var(--serif);color:var(--pine)">${money(h.billing.balance)}</b></div><span class="pill ${h.billing.autopay ? "ok" : ""}">Autopay ${h.billing.autopay ? "on" : "off"}</span></div></div>` : ""}
      <p class="muted" style="margin-top:24px;text-align:center">Crestline is a fictional insurer. All data is for demonstration.</p></div>`;
  }
  const renderClaims = () => { view.innerHTML = `<div class="top"><h1>Claims</h1></div><div class="pad">${S.home.claims.map(claimCard).join("") || '<p class="empty">No claims yet.</p>'}<div style="margin-top:18px"><button class="btn main" data-act="file">File a claim</button></div></div>`; };
  const line = (e, link) => `<li class="${esc(e.state)}"><span class="dot">${ic(["app", "text", "phone", "chat", "booking"].includes(e.channel) ? e.channel : "app")}</span><div><b>${esc(e.title)}</b>${e.detail ? `<p>${esc(e.detail)}</p>` : ""}<time datetime="${esc(e.at)}">${stamp(e.at)}</time>${link && e.claim ? ` · <button class="link" style="padding:4px 0;font-size:13px" data-act="claim" data-n="${esc(e.claim)}">${esc(e.claim)}</button>` : ""}</div></li>`;
  const CH = { all: "All", app: "App", text: "Texts", phone: "Calls", chat: "Chat", booking: "Bookings" };
  function renderActivity() {
    const list = (S.events ?? []).filter((e) => S.filter === "all" || e.channel === S.filter);
    view.innerHTML = `<div class="top"><h1 style="flex:1">Activity</h1><button class="link" data-act="fresh">Start fresh</button></div><div class="pad"><div class="filters" role="group" aria-label="Show">${Object.entries(CH).map(([k, v]) => `<button class="chip" data-act="filter" data-k="${k}" aria-pressed="${S.filter === k}">${v}</button>`).join("")}</div>
      ${!S.events ? '<div class="skel"></div><div class="skel"></div>' : list.length ? `<ul class="tl">${list.map((e) => line(e, true)).join("")}</ul>` : '<p class="empty">Nothing here yet. New texts, calls, chats and bookings will show up here.</p>'}</div>`;
  }
  const STEPS = ["Filed", "In touch", "Booked", "Reminder", "Inspected"];
  function renderClaim() {
    const v = S.claim, c = v.claim, a = v.appointment, open = $(".behind", view)?.open, y = view.scrollTop;
    const cur = v.active || v.can_book ? v.stage + 1 : a ? 4 : -1; // no reminder step to wait for unless a journey is running
    view.innerHTML = `<div class="top"><button class="round" data-act="tab" data-tab="claims" aria-label="Back to claims">${ic("back")}</button><div style="flex:1"><h1 style="font-size:23px">${esc(lossName(c.loss_type))}</h1><small>${esc(c.vehicle || (c.policy_type === "home" ? "Your home" : ""))} · <span class="nb">${esc(c.number)}</span></small></div>${v.active ? '<span class="pill live">Live</span>' : `<span class="pill">${esc(STATUS[c.status] ?? c.status)}</span>`}</div>
      <div class="pad"><section class="card"><p class="next">${esc(v.next)}</p><ol class="track" aria-label="Progress">${STEPS.map((s, i) => `<li class="${i <= v.stage ? "on" : i === cur ? "now" : ""}"${i === cur ? ' aria-current="step"' : ""}><i>${ic("check")}</i>${s}</li>`).join("")}</ol>
        ${v.can_book ? `<button class="btn main" style="margin-top:16px" data-act="book">Book my inspection</button>${v.active ? '<p class="muted" style="margin-top:10px;text-align:center">Book here before we call and we won\'t need to.</p>' : ""}` : ""}</section>
      ${a ? `<section class="card"><div class="row"><span class="ico pine">${ic(a.kind === "video" ? "video" : a.kind === "field" ? "house" : "pin")}</span><div><b>${esc(a.when)}</b><small>${esc(a.place)}${a.address ? `, ${esc(a.address)}` : ""}</small></div></div>${a.directions || a.prep ? `<p class="muted" style="margin-top:12px">${esc([a.directions, a.prep].filter(Boolean).join(" "))}</p>` : ""}<p class="muted" style="margin-top:8px">Confirmation ${esc(a.code)}</p></section>` : ""}
      <div class="sec"><h2>Your journey</h2></div><ul class="tl">${v.events.slice().reverse().map((e) => line(e)).join("")}</ul>
      ${v.active ? '<button class="btn line" data-act="follow" data-on="0">Stop texts and calls</button>' : v.can_follow ? '<button class="btn soft" data-act="follow" data-on="1">Text and call me to book</button>' : ""}
      <button class="btn line" data-act="chat">${ic("chat")}Chat about this claim</button>
      <div class="sec"><h2>Details</h2></div><section class="card"><dl class="sum"><div><dt>Date of loss</dt><dd>${day(c.loss_date)}</dd></div>${c.location ? `<div><dt>Where</dt><dd>${esc(c.location)}</dd></div>` : ""}<div><dt>Policy</dt><dd>${esc(c.policy_number)}</dd></div>${c.adjuster ? `<div><dt>Adjuster</dt><dd>${esc(c.adjuster)}</dd></div>` : ""}<div><dt>What happened</dt><dd>${esc(c.description)}</dd></div></dl></section>
      ${v.voyager ? `<details class="behind"${open ? " open" : ""}><summary>Behind the scenes: Talkdesk Voyager</summary><p>Filing the claim started this journey. These are its real steps. Status: ${esc(v.voyager.status.toLowerCase())}.</p><ol>${v.voyager.steps.map((s) => `<li>${esc(s.label)}<span>${esc((s.outcome ?? s.status).replace(/^custom_.*/, "matched"))}</span><span>${new Date(s.at).toLocaleTimeString("en-US")}</span>${s.error ? `<em>${esc(s.error)}</em>` : ""}</li>`).join("")}</ol></details>` : ""}${c.can_delete ? '<button class="btn danger" data-act="ask-delete">Delete this claim</button>' : ""}</div>`;
    view.scrollTop = y;
  }
  function renderTabs() {
    tabs.hidden = false;
    tabs.innerHTML = [["home", "home", "Home"], ["claims", "claims", "Claims"], ["file", "plus", "File"], ["activity", "activity", "Activity"], ["chat", "chat", "Chat"]].map(([k, i, l]) =>
      `<button ${k === "file" || k === "chat" ? `data-act="${k}"` : `data-act="tab" data-tab="${k}"`} class="${k === "file" ? "add" : ""}" ${S.tab === k ? 'aria-current="page"' : ""}>${ic(i)}${l}</button>`).join("");
  }
  async function go(tab) {
    S.tab = tab; S.claim = null; stopPoll(); renderTabs();
    try {
      if (tab === "activity") { renderActivity(); view.scrollTop = 0; S.events = (await api("GET", "activity")).events; if (S.tab === "activity" && !S.claim) renderActivity(); return; }
      if (!S.home) view.innerHTML = '<div class="hero"><div class="brand"><span>CRESTLINE</span></div><h1>One moment…</h1></div><div class="pad"><div class="lift"><div class="skel"></div></div><div class="skel"></div></div>';
      else tab === "home" ? renderHome() : renderClaims();
      view.scrollTop = 0; S.home = await api("GET", "home");
      if (S.tab === tab && !S.claim && token()) tab === "home" ? renderHome() : renderClaims();
    } catch (e) { fail(e); }
  }
  function fail(e) {
    if (!token()) return;
    if (S.home) return banner("other", e.message);
    view.innerHTML = `<p class="empty">${esc(e.message)}</p><div class="pad"><button class="btn main" data-act="tab" data-tab="home">Try again</button></div>`;
  }

  // ---------------------------------------------------------------- live claim
  let poll, openN = "";
  const stopPoll = () => { clearTimeout(poll); openN = ""; };
  async function openClaim(n) {
    stopPoll(); openN = n; S.tab = "claims"; renderTabs();
    view.innerHTML = '<div class="top"><h1>Claim</h1></div><div class="pad"><div class="skel" style="height:190px"></div><div class="skel"></div></div>'; view.scrollTop = 0;
    try { const v = await api("GET", `claim?n=${encodeURIComponent(n)}`); if (openN === n) { S.claim = v; renderClaim(); schedule(); } } catch (e) { banner("other", e.message); go("claims"); }
  }
  const keyOf = (e) => `${e.title}|${e.at}|${e.state}`;
  function apply(v) {
    const seen = new Set((S.claim?.events ?? []).map(keyOf)), fresh = v.events.filter((e) => !seen.has(keyOf(e))), same = JSON.stringify(v) === JSON.stringify(S.claim);
    S.claim = v; if (!same) renderClaim();
    const e = fresh.at(-1); if (e && (v.active || e.state !== "done")) banner(e.channel, e.title, e.detail);
  }
  function schedule() {
    clearTimeout(poll); const n = openN;
    poll = setTimeout(async () => {
      if (!document.hidden && openN === n) { try { const v = await api("GET", `claim?n=${encodeURIComponent(n)}`); if (openN === n) apply(v); } catch { /* next poll retries */ } }
      if (openN === n && n) schedule();
    }, S.claim?.active ? 5000 : 20000);
  }

  // ---------------------------------------------------------------- sheets
  let lastFocus;
  function openSheet() { if (sheet.hidden) lastFocus = document.activeElement; sheet.hidden = false; view.inert = tabs.inert = true; }
  function closeSheet() { sheet.hidden = true; sheet.innerHTML = ""; view.inert = tabs.inert = false; S.draft = S.book = null; if (lastFocus?.isConnected) lastFocus.focus(); }
  function frame({ pct, back, title, text = "", body, foot }) {
    openSheet();
    sheet.innerHTML = `<header><button class="round" data-act="${back ? "back" : "sheet-close"}" aria-label="${back ? "Back" : "Close"}">${ic(back ? "back" : "close")}</button>${pct ? `<div class="bar" role="progressbar" aria-label="Progress" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div><button class="link" data-act="sheet-close">Cancel</button>` : ""}</header>
      <div class="body">${title ? `<h2 id="sheet-title" tabindex="-1">${esc(title)}</h2>` : ""}${text ? `<p>${esc(text)}</p>` : ""}${body}</div><footer><p class="err" role="alert"></p>${foot}</footer>`;
    $("#sheet-title").focus({ preventScroll: true });
  }
  const err = (m) => { const e = $(".err", sheet); if (e) e.textContent = m; };

  // file a claim
  const pick = (on, act, val, inner) => `<button class="pick" role="radio" aria-checked="${on}" data-act="${act}" data-v="${esc(val)}">${inner}</button>`;
  const AREAS = { home: ["Roof", "Siding", "Windows", "Garage", "Kitchen", "Bathroom", "Living area", "Fence or yard"] };
  const CAR = [["Front bumper", "M58 22 Q100 4 142 22 L138 36 Q100 24 62 36Z"], ["Hood", "M62 40 Q100 28 138 40 L136 88 Q100 78 64 88Z"], ["Windshield", "M64 92 Q100 82 136 92 L128 120 L72 120Z"], ["Left side", "M46 60 L58 60 L60 236 L46 236Z"], ["Roof", "M72 124 L128 124 L128 188 L72 188Z"], ["Right side", "M142 60 L154 60 L154 236 L140 236Z"], ["Rear window", "M72 192 L128 192 L136 218 L64 218Z"], ["Trunk", "M64 222 L136 222 L138 260 L62 260Z"], ["Rear bumper", "M62 264 L138 264 L134 280 Q100 288 66 280Z"]];
  function fileStart() { S.draft = { step: 1, request_id: crypto.randomUUID(), loss_date: new Date().toLocaleDateString("en-CA"), areas: [], drivable: "", injuries: null, contact_ok: false, description: "", location: "" }; fileStep(); }
  function keep() { const f = $("#facts", sheet); if (f) { S.draft.loss_date = f.d.value; S.draft.location = f.l.value; S.draft.description = f.t.value; } const c = $("#ok", sheet); if (c) S.draft.contact_ok = c.checked; }
  function fileStep() {
    const d = S.draft, h = S.home, next = '<button class="btn main" data-act="next">Continue</button>', autoP = h.policies.find((p) => p.type === "auto" && p.status === "active"), homes = h.policies.filter((p) => p.type === "home" && p.status === "active"), y = $(".body", sheet)?.scrollTop ?? 0, was = sheet.dataset.step;
    if (d.step === 1) frame({ pct: 20, title: "What was damaged?", body: `<div role="radiogroup" aria-label="What was damaged">${autoP ? h.vehicles.map((v) => pick(d.vehicle_id === v.id, "what", v.id, `<span class="ico">${ic("car")}</span><span><b>${esc(v.name)}</b><small>${esc(autoP.policy_number)}</small></span>`)).join("") : ""}${homes.map((p) => pick(d.policy_number === p.policy_number, "what", p.policy_number, `<span class="ico">${ic("house")}</span><span><b>Your home</b><small>${esc(p.address || p.policy_number)}</small></span>`)).join("")}</div>`, foot: next });
    if (d.step === 2) frame({ pct: 40, back: 1, title: "What happened?", body: `<div class="tiles" role="radiogroup" aria-label="What happened">${(d.kind === "home" ? ["weather", "water_damage", "theft", "vandalism", "other"] : ["collision", "glass", "weather", "theft", "vandalism", "other"]).map((k) => pick(d.loss_type === k, "loss", k, `<span class="ico">${ic(k)}</span><b>${LOSS[k]}</b>`)).join("")}</div>`, foot: next });
    if (d.step === 3) frame({ pct: 60, back: 1, title: "Tell us about it", body: `<form id="facts"><label class="f">When did it happen?<input name="d" type="date" max="${new Date().toLocaleDateString("en-CA")}" value="${esc(d.loss_date)}"></label><label class="f">Where? (optional)<input name="l" maxlength="160" placeholder="Street or city" value="${esc(d.location)}"></label><label class="f">What happened?<textarea name="t" maxlength="1000" placeholder="For example: I scraped a post while parking">${esc(d.description)}</textarea></label></form>`, foot: next });
    if (d.step === 4) frame({ pct: 80, back: 1, title: "Where's the damage?", text: "Choose every area that applies.", body: `${d.kind === "home" ? `<div class="chips" role="group" aria-label="Damaged areas">${AREAS.home.map((a) => `<button class="chip" role="checkbox" aria-checked="${d.areas.includes(a)}" data-act="area" data-v="${a}">${a}</button>`).join("")}</div>`
      : `<svg class="carmap" viewBox="0 0 200 296" role="group" aria-label="Car seen from above"><text x="100" y="294" text-anchor="middle"></text>${CAR.map(([a, p]) => `<path d="${p}" data-area data-act="area" data-v="${a}" role="checkbox" tabindex="0" aria-checked="${d.areas.includes(a)}" aria-label="${a}"><title>${a}</title></path>`).join("")}</svg><p style="text-align:center;min-height:1.5em;color:var(--accent-deep);font-weight:600">${esc(d.areas.join(", ") || "Tap the car")}</p>
      <fieldset><legend>Can you still drive it?</legend><div class="chips" role="radiogroup" aria-label="Can you still drive it">${[["yes", "Yes"], ["no", "No"]].map(([k, l]) => `<button class="chip" role="radio" aria-checked="${d.drivable === k}" data-act="drive" data-v="${k}">${l}</button>`).join("")}</div></fieldset>`}
      <fieldset><legend>Was anyone hurt?</legend><div class="chips" role="radiogroup" aria-label="Was anyone hurt">${[["no", "No"], ["yes", "Yes"]].map(([k, l]) => `<button class="chip" role="radio" aria-checked="${d.injuries === (k === "yes")}" data-act="hurt" data-v="${k}">${l}</button>`).join("")}</div></fieldset>${d.injuries ? '<p class="note"><b>If anyone needs help now, call <a href="tel:911">911</a>.</b> We\'ll have a person handle this claim, not automated messages.</p>' : ""}`, foot: next });
    if (d.step === 5) { const what = d.kind === "home" ? "Your home" : h.vehicles.find((v) => v.id === d.vehicle_id)?.name;
      frame({ pct: 100, back: 1, title: "Check and file", body: `<section class="card"><dl class="sum"><div><dt>What</dt><dd>${esc(what)}</dd></div><div><dt>Cause</dt><dd>${esc(LOSS[d.loss_type])}</dd></div><div><dt>Date</dt><dd>${day(d.loss_date)}</dd></div>${d.areas.length ? `<div><dt>Damage</dt><dd>${esc(d.areas.join(", "))}</dd></div>` : ""}<div><dt>Details</dt><dd>${esc(d.description)}</dd></div></dl></section>
        ${d.kind === "auto" && !d.injuries ? `<label class="switch"><input type="checkbox" id="ok" ${d.contact_ok ? "checked" : ""}><span><b>Text and call me to book the inspection</b><small>Automated texts and calls to your number ending ${esc(h.user.phone_last4)} about this claim. Optional. Message rates may apply. Reply STOP or turn it off here anytime.</small></span></label>` : ""}`, foot: '<button class="btn main" data-act="submit">File my claim</button>' }); }
    if (was === String(d.step)) $(".body", sheet).scrollTop = y; sheet.dataset.step = d.step;
  }
  function fileNext() {
    keep(); const d = S.draft;
    if (d.step === 1 && !d.policy_number) return err("Choose what was damaged.");
    if (d.step === 2 && !d.loss_type) return err("Choose what happened.");
    if (d.step === 3) { if (!d.loss_date || d.loss_date > new Date().toLocaleDateString("en-CA")) return err("Enter the date it happened."); if (d.description.trim().length < 5) return err("Tell us briefly what happened."); }
    if (d.step === 4 && d.injuries === null) return err("Tell us if anyone was hurt.");
    d.step++; fileStep();
  }
  async function fileSubmit(btn) {
    keep(); const d = S.draft; btn.disabled = true; btn.textContent = "Filing…"; err("");
    try {
      const r = await api("POST", "claims", { request_id: d.request_id, policy_number: d.policy_number, vehicle_id: d.vehicle_id, loss_type: d.loss_type, loss_date: d.loss_date, description: d.description, location: d.location, areas: d.areas, drivable: d.drivable, injuries: !!d.injuries, contact_ok: d.contact_ok });
      const on = r.journey === "started", say = on ? "We're texting you now. If your inspection isn't booked in a few minutes, we'll call." : r.journey === "person" ? "A person on our Claims team will handle this. Start a chat if you want to talk now." : r.journey === "failed" ? "Your claim is filed, but we couldn't start the texts and calls. You can book your inspection here." : "Next, book your damage inspection.";
      frame({ title: "", body: `<div class="filed"><div class="seal">${ic("check")}</div><h2 id="sheet-title" tabindex="-1">Your claim is filed</h2><p class="muted" style="margin:8px 0 22px">${esc(say)}</p><section class="card"><small>Claim number</small><b style="display:block;font:600 24px var(--serif);color:var(--pine)">${esc(r.number)}</b></section></div>`,
        foot: `<button class="btn main" data-act="filed" data-n="${esc(r.number)}">${on ? "Watch it happen" : "See my claim"}</button>` });
      S.home = null; api("GET", "home").then((h) => (S.home = h)).catch(() => {});
    } catch (e) { btn.disabled = false; btn.textContent = "File my claim"; err(e.message); }
  }

  // demo clean-up
  const mineToDelete = () => (S.home?.claims ?? []).filter((c) => c.can_delete);
  function askDelete() {
    const v = S.claim, extra = [v.appointment ? "cancels its inspection" : "", v.active ? "stops the texts and calls" : ""].filter(Boolean).join(" and ");
    frame({ title: "Delete this claim?", text: `${v.claim.number} and its history will be gone for good.${extra ? ` This also ${extra}.` : ""}`, body: "", foot: '<button class="btn danger solid" data-act="delete">Delete claim</button><button class="btn line" data-act="sheet-close">Keep it</button>' });
  }
  async function deleteOne(b) {
    const n = S.claim.claim.number; b.disabled = true; b.textContent = "Deleting…"; stopPoll();
    try { await api("POST", "delete", { n }); S.home = null; S.events = null; closeSheet(); go("claims"); banner("check", "Claim deleted", n); }
    catch (e) { b.disabled = false; b.textContent = "Delete claim"; err(e.message); openN = n; schedule(); }
  }
  async function askFresh() {
    try { S.home = await api("GET", "home"); } catch (e) { return banner("other", e.message); }
    const list = mineToDelete(), n = list.length;
    frame({ title: "Start fresh?", text: "Your activity list and claim timelines start again from now.", body: n ? `<p>You can also delete ${n === 1 ? "the claim" : `the ${n} claims`} you filed in the app, with any inspections booked for ${n === 1 ? "it" : "them"}:</p><section class="card"><dl class="sum">${list.map((c) => `<div><dt>${esc(c.number)}</dt><dd>${esc(lossName(c.loss_type))}, ${esc(c.vehicle || "your home")}</dd></div>`).join("")}</dl></section>` : "",
      foot: `${n ? `<button class="btn danger solid" data-act="fresh-go" data-all="1">Clear activity and delete ${n === 1 ? "this claim" : `${n} claims`}</button>` : ""}<button class="btn ${n ? "line" : "main"}" data-act="fresh-go">Clear activity${n ? " only" : ""}</button>` });
  }
  async function freshGo(b) {
    const all = b.dataset.all, was = b.textContent, buttons = [...sheet.querySelectorAll("footer button")]; buttons.forEach((x) => (x.disabled = true)); b.textContent = "Clearing…";
    try { if (all) for (const c of mineToDelete()) await api("POST", "delete", { n: c.number }); await api("POST", "reset", {}); S.home = null; S.events = null; S.filter = "all"; closeSheet(); go("activity"); banner("check", "All fresh", all ? "Activity cleared and app claims deleted" : "Activity cleared"); }
    catch (e) { S.home = await api("GET", "home").catch(() => S.home); buttons.forEach((x) => (x.disabled = false)); b.textContent = was; err(e.message); }
  }

  // book an inspection
  async function bookStart(how) {
    const c = S.claim.claim, home = c.policy_type === "home"; S.book = { n: c.number, how: how ?? (home ? "home" : "video"), day: 0, slot: null, data: null };
    bookDraw(); await bookLoad();
  }
  async function bookLoad() { const b = S.book; b.data = null; b.slot = null; b.day = 0; bookDraw(); try { const r = await api("GET", `slots?n=${encodeURIComponent(b.n)}&how=${b.how}`); if (S.book === b) { b.data = r.days; bookDraw(); } } catch (e) { err(e.message); } }
  function bookDraw() {
    const b = S.book, d = b.data?.[b.day];
    frame({ title: "Book your inspection", body: `${b.how === "home" ? "<p>An adjuster comes to your home.</p>" : `<div class="tiles" role="radiogroup" aria-label="How" style="margin:10px 0 20px">${pick(b.how === "video", "how", "video", `<span class="ico pine">${ic("video")}</span><span><b>By video</b><small>20 minutes, from anywhere</small></span>`)}${pick(b.how === "drive_in", "how", "drive_in", `<span class="ico pine">${ic("pin")}</span><span><b>Drive in</b><small>30 minutes at a center</small></span>`)}</div>`}
      ${!b.data ? '<div class="skel"></div>' : !b.data.length ? '<p class="empty">No open times in the next 10 days. Chat with us and we\'ll help.</p>' : `<div class="filters" role="group" aria-label="Day">${b.data.map((x, i) => `<button class="chip" data-act="day" data-v="${i}" aria-pressed="${i === b.day}">${esc(x.day)}</button>`).join("")}</div><div class="times" role="radiogroup" aria-label="Time">${d.slots.map((s) => `<button role="radio" aria-checked="${b.slot === s.id}" data-act="slot" data-v="${s.id}"><b>${esc(s.time)}</b><small>${esc(s.place)} · ${esc(s.staff)}</small></button>`).join("")}</div>`}`,
      foot: `<button class="btn main" data-act="hold" ${b.slot ? "" : "disabled"}>Continue</button>` });
  }
  async function bookHold(btn) {
    btn.disabled = true; btn.textContent = "Checking…";
    try { const b = S.book, r = await api("POST", "hold", { n: b.n, slot_id: b.slot, how: b.how }); if (S.book !== b) return;
      frame({ back: 1, title: "Is this right?", body: `<section class="card"><p class="next">${esc(r.confirm_text.replace(/^./, (c) => c.toUpperCase()))}</p></section>`, foot: '<button class="btn main" data-act="confirm">Yes, book it</button>' }); }
    catch (e) { await bookLoad(); err(e.message); }
  }
  async function bookConfirm(btn) {
    btn.disabled = true; btn.textContent = "Booking…"; const b = S.book;
    try { const v = await api("POST", "book", { n: b.n, slot_id: b.slot, how: b.how }); closeSheet(); if (openN === b.n) { S.claim = v; renderClaim(); view.scrollTop = 0; schedule(); } banner("booking", "Inspection booked", v.appointment?.when); }
    catch (e) { await bookLoad(); err(e.message); }
  }

  // ---------------------------------------------------------------- chat: the ticket proves who this is; the session token never goes to Talkdesk
  let ticket = "", ticketTimer, chatN = null, sdk;
  const sendCtx = () => window.webchat?.setContextParam?.({ chat_ticket: ticket, session_state: ticket ? "signed_in" : "anonymous" });
  async function mint() { clearTimeout(ticketTimer); try { ticket = token() ? (await auth("chat-ticket", {})).ticket ?? "" : ""; } catch { ticket = ""; } sendCtx(); if (ticket && $("#chat").classList.contains("open")) ticketTimer = setTimeout(mint, 240000); }
  function loadSdk() {
    return (sdk ??= new Promise((ok, no) => {
      const box = document.createElement("div"); box.id = "tdWebchat"; $("#chat-body").append(box);
      const s = document.createElement("script"); s.id = "tdwebchatscript"; s.src = "https://talkdeskchatsdk.talkdeskapp.com/v2/talkdeskchatsdk.js"; s.onerror = no;
      s.onload = async () => { try { window.webchat = window.TalkdeskChatSDK("tdWebchat", { touchpointId: TOUCHPOINT, accountId: "", region: "td-us-1" });
        window.webchat.onConversationStart = () => { sendCtx(); api("POST", "touch", { n: chatN, event: "chat_started" }).catch(() => {}); }; window.webchat.onOpenWebchat = sendCtx;
        window.webchat.onCloseWebchat = () => { if ($("#chat").classList.contains("open")) chatClose(); };
        await window.webchat.init({ enableValidation: false, enableEmoji: true, enableUserInput: true, enableAttachments: true }); ok(); } catch (e) { no(e); } };
      document.head.append(s); }));
  }
  async function chatOpen() {
    chatN = S.claim?.claim.number ?? null; const c = $("#chat"); c.classList.add("open"); c.inert = false; view.inert = tabs.inert = true; $(".round", c).focus();
    try { await mint(); await loadSdk(); let n = 0; const t = () => { const w = window.webchat; if (w?.openWebchat) w.openWebchat(); else if (w?.open) w.open(); else if (n++ < 40) setTimeout(t, 150); }; t(); }
    catch { sdk = null; $("#tdWebchat")?.remove(); $(".chat-wait").textContent = "Chat isn't available right now. Please try again in a moment."; }
  }
  function chatClose() { const c = $("#chat"); c.classList.remove("open"); c.inert = true; view.inert = tabs.inert = false; clearTimeout(ticketTimer); try { window.webchat?.closeWebchat?.(); } catch { /* already closed */ } if (S.claim) schedule(); }

  // ---------------------------------------------------------------- sign in and out
  function signOut(expired) { const t = token(); if (t && !expired) auth("logout", {}).catch(() => {}); sessionStorage.removeItem("mp_token"); ticket = ""; sendCtx(); stopPoll(); if (!sheet.hidden) closeSheet(); if ($("#chat").classList.contains("open")) chatClose(); Object.assign(S, { home: null, claim: null, events: null, tab: "home" }); login(expired ? "Your session ended. Please sign in again." : ""); }
  document.addEventListener("submit", async (e) => {
    e.preventDefault(); if (e.target.id !== "login") return;
    const f = e.target, b = $("button", f); b.disabled = true; b.textContent = "Signing in…"; $(".err", f).textContent = "";
    try { const r = await auth("login", { username: f.u.value.trim(), password: f.p.value }); sessionStorage.setItem("mp_token", r.token); go("home"); }
    catch (x) { f.p.value = ""; b.disabled = false; b.textContent = "Sign in"; $(".err", f).textContent = x.message; }
  });
  const ACT = {
    tab: (b) => go(b.dataset.tab), claim: (b) => openClaim(b.dataset.n), signout: () => signOut(false), filter: (b) => { S.filter = b.dataset.k; renderActivity(); },
    file: () => (S.home ? fileStart() : 0), chat: chatOpen, "chat-close": chatClose, "sheet-close": closeSheet, next: fileNext, submit: fileSubmit,
    back: () => { if (S.book) return bookDraw(); keep(); S.draft.step--; fileStep(); }, filed: (b) => { const n = b.dataset.n; closeSheet(); openClaim(n); },
    what: (b) => { const d = S.draft, car = S.home.vehicles.find((v) => v.id === b.dataset.v), k = car ? "auto" : "home"; if (d.kind !== k) Object.assign(d, { loss_type: "", areas: [], drivable: "" }); d.kind = k; d.vehicle_id = car?.id ?? null; d.policy_number = car ? S.home.policies.find((p) => p.id === car.policy_id).policy_number : b.dataset.v; fileStep(); },
    loss: (b) => { S.draft.loss_type = b.dataset.v; fileStep(); }, drive: (b) => { S.draft.drivable = b.dataset.v; fileStep(); }, hurt: (b) => { S.draft.injuries = b.dataset.v === "yes"; fileStep(); },
    area: (b) => { const a = S.draft.areas, v = b.dataset.v, i = a.indexOf(v); i < 0 ? a.push(v) : a.splice(i, 1); fileStep(); },
    book: () => bookStart(), how: (b) => { S.book.how = b.dataset.v; bookLoad(); }, day: (b) => { S.book.day = +b.dataset.v; S.book.slot = null; bookDraw(); }, slot: (b) => { S.book.slot = b.dataset.v; bookDraw(); }, hold: bookHold, confirm: bookConfirm,
    "ask-delete": askDelete, delete: deleteOne, fresh: askFresh, "fresh-go": freshGo,
    follow: async (b) => { const n = openN; b.disabled = true; try { const v = await api("POST", "journey", { n, on: b.dataset.on === "1" }); if (openN === n) { S.claim = v; renderClaim(); schedule(); } banner(b.dataset.on === "1" ? "text" : "check", b.dataset.on === "1" ? "We're texting you now" : "Texts and calls are off"); } catch (e) { b.disabled = false; banner("other", e.message); } },
  };
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]"); if (!b || b.disabled) return;
    const { act, v } = b.dataset, inSheet = sheet.contains(b); ACT[act]?.(b);
    if (inSheet && v !== undefined) [...sheet.querySelectorAll(`[data-act="${act}"]`)].find((x) => x.dataset.v === v)?.focus({ preventScroll: true });
  });
  document.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("path[data-act]")) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent("click", { bubbles: true })); }
    if (e.key === "Escape") { if ($("#chat").classList.contains("open")) chatClose(); else if (!sheet.hidden) closeSheet(); }
  });
  token() ? go("home") : login();
})();
