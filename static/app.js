const $ = id => document.getElementById(id);
let points = [], original = "", selected = null;

const icons = {deliverable: "🎯", pages: "📄", features: "⚙️", content: "🖼️", deadline: "📅", budget: "💰", done: "✅", style: "🎨", responsibility: "🤝"};
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const root = document.documentElement;
const examples = [
  "Build a modern website quickly",
  "We need an online shop with a home page, cart and online payments. Budget is ₹40,000. We will provide the product photos. Keep it simple.",
  "I want a mobile app for booking appointments, with login and notifications, by 20 February. Not sure about the budget yet. Done when a customer can book without calling us."
];
let animatePoints = false, filter = null, version = 0;

function drawScore() {
  const done = points.length - openPoints().length;
  const percent = points.length ? Math.round(100 * done / points.length) : 0;
  $("ring").style.strokeDashoffset = 100 - percent;
  $("ring").style.opacity = percent ? 1 : 0;
  $("percent").textContent = percent + "%";
  $("scoreText").textContent = `${done} of ${points.length} points confirmed`;
  for (const stat of document.querySelectorAll(".stat"))
    stat.querySelector("b").textContent = points.filter(p => p.label === stat.dataset.filter).length;
}

function celebrate() {
  if (reduced || root.dataset.motion === "off") return;
  const colors = ["#4b3fd1", "#ff7a59", "#14a06a", "#e8a100"];
  for (let i = 0; i < 40; i++) {
    const bit = el("i");
    bit.style.background = colors[i % 4];
    bit.style.setProperty("--x", (Math.random() - .5) * 90 + "vw");
    bit.style.setProperty("--y", (Math.random() - .7) * 80 + "vh");
    bit.onanimationend = () => bit.remove();
    $("burst").append(bit);
  }
}

// All client text goes in through textContent or value, never innerHTML.
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

async function post(url, body) {
  let res;
  try {
    res = await fetch(url, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)});
  } catch {
    throw new Error("Cannot reach the server. Check that BriefReady is still running.");
  }
  if (!res.ok) throw new Error("The server could not read that text.");
  return res.json();
}

let toastTimer;
function toast(message) {
  $("toast").textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").textContent = "", 2500);
}

const openPoints = () => points.filter(p => p.label !== "Confirmed");
// Code points, to match the positions Python reports.
const chars = () => Array.from(original);

function drawSource() {
  const text = chars();
  const marks = points.flatMap(p => p.quotes.filter(q => !q.fromReply).map(q => ({...q, id: p.id, label: p.label})));
  const cuts = [...new Set([0, text.length, ...marks.flatMap(m => [m.start, m.end])])].sort((a, b) => a - b);
  $("source").replaceChildren(...cuts.slice(0, -1).map((start, i) => {
    const piece = text.slice(start, cuts[i + 1]).join("");
    const here = marks.filter(m => m.start <= start && m.end >= cuts[i + 1]);
    if (!here.length) return piece;
    const active = here.find(m => m.id === selected);
    return el("mark", {className: active ? "on" : here[0].label, textContent: piece});
  }));
}

function drawPoints() {
  drawScore();
  const shown = points.filter(p => !filter || p.label === filter);
  $("points").replaceChildren(...shown.map((p, n) => {
    const quote = p.quotes.length
      ? (p.quotes[0].fromReply ? "From reply: " : "") + p.quotes.map(q => `“${q.text}”`).join(", ")
      : "Not mentioned in the request";
    const icon = el("span", {className: "icon", textContent: icons[p.id]});
    icon.setAttribute("aria-hidden", "true");
    const button = el("button", {className: "point", type: "button"},
      icon,
      el("span", {className: "tag " + p.label, textContent: p.label}),
      el("strong", {textContent: p.name}),
      el("span", {className: "quote", textContent: quote}));
    button.setAttribute("aria-pressed", p.id === selected);
    button.onclick = () => {
      selected = selected === p.id ? null : p.id;
      drawSource(); drawPoints();
      $("points").querySelectorAll("button")[n].focus({preventScroll: true});
      if (selected && !p.quotes.some(q => !q.fromReply)) toast("These words are not in the original request.");
    };
    const item = el("li", {}, button);
    item.style.animation = animatePoints ? "" : "none";
    item.style.animationDelay = n * 70 + "ms";
    return item;
  }));
  if (!shown.length) $("points").append(el("li", {textContent: `No ${filter} points.`}));
}

function drawQuestions() {
  const open = openPoints();
  $("questions").replaceChildren(...open.map(p => {
    const one = el("button", {type: "button", className: "quiet small", textContent: "Copy"});
    one.onclick = () => copy(p.question);
    return el("li", {}, p.question, el("small", {textContent: "Why it matters: " + p.reason}), one);
  }));
  if (!open.length) $("questions").replaceChildren("No open questions. Your brief is ready.");
  $("copyQuestions").disabled = !open.length;
}

function field(p) {
  const input = el("input", {type: "text", id: "f-" + p.id, value: p.value || "To be confirmed"});
  input.oninput = () => { p.value = input.value; p.edited = true; };
  return el("div", {}, el("label", {htmlFor: input.id, textContent: p.name}), input);
}

function drawProgress() {
  const boxes = [...document.querySelectorAll("#checklist [type=checkbox]")];
  $("progress").textContent = `${boxes.filter(b => b.checked).length} of ${boxes.length} done`;
}

function checklistItem(text) {
  const box = el("input", {type: "checkbox"});
  box.setAttribute("aria-label", "Done");
  const input = el("input", {type: "text", value: text, placeholder: "New deliverable"});
  input.setAttribute("aria-label", "Deliverable");
  const remove = el("button", {type: "button", className: "quiet small", textContent: "✕"});
  remove.setAttribute("aria-label", "Remove");
  const item = el("li", {}, box, input, remove);
  box.onchange = () => { item.classList.toggle("done", box.checked); drawProgress(); };
  remove.onclick = () => { item.remove(); drawProgress(); };
  return item;
}

function addDeliverables(p) {
  if (p.label !== "Confirmed" || !["deliverable", "pages", "features"].includes(p.id)) return;
  const have = [...document.querySelectorAll("#checklist input[type=text]")].map(i => i.value.toLowerCase());
  for (const item of p.quotes.map(q => q.text.trim()))
    if (item && !have.includes(item.toLowerCase())) $("checklist").append(checklistItem(item));
  drawProgress();
}

function setTab(name) {
  for (const tab of document.querySelectorAll("[role=tab]")) {
    const on = tab.dataset.tab === name;
    tab.setAttribute("aria-selected", on);
    $("p-" + tab.dataset.tab).hidden = !on;
  }
}

function setFilter(value) {
  filter = value;
  for (const stat of document.querySelectorAll(".stat"))
    stat.setAttribute("aria-pressed", stat.dataset.filter === filter);
}

function reset() {
  version++;
  $("results").hidden = true; $("updates").replaceChildren(); $("reply").value = ""; $("error").textContent = "";
}

async function review() {
  const text = $("request").value;
  if (!text.trim()) { $("error").textContent = "Paste a request or pick an example first."; return $("request").focus(); }
  reset();
  const mine = version;
  $("review").classList.add("busy");
  $("review").textContent = "Reading…";
  try {
    const data = await post("/api/analyse", {text});
    if (mine !== version) return; // the text changed while we waited
    original = text; points = data.points; selected = null;
    $("vague").textContent = data.vague.length ? "Vague words: " + [...new Set(data.vague.map(v => v.word))].join(", ") : "";
    if (data.ai === "unavailable") toast("AI unavailable. Showing the rules result.");
    setFilter(null); setTab("review");
    $("results").hidden = false;
    animatePoints = true; drawSource(); drawPoints(); drawQuestions(); animatePoints = false;
    $("brief").replaceChildren(...points.map(field));
    $("checklist").replaceChildren(); drawProgress();
    points.forEach(addDeliverables);
    $("ring").style.strokeDashoffset = 100;
    requestAnimationFrame(() => requestAnimationFrame(drawScore));
    $("results").scrollIntoView();
  } catch (e) {
    $("error").textContent = e.message;
  } finally {
    $("review").classList.remove("busy");
    $("review").textContent = "✨ Review";
  }
}

function setRequest(text) {
  reset();
  $("request").value = text;
  $("count").textContent = `${text.length} / 8000`;
}

function goToRequest() {
  $("start").scrollIntoView();
  $("request").focus({preventScroll: true});
}

$("review").onclick = review;
$("request").oninput = () => setRequest($("request").value);
$("request").onkeydown = e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) review(); };
$("clear").onclick = () => { setRequest(""); $("request").focus(); };
$("newBrief").onclick = () => {
  if (!$("results").hidden && !confirm("Start a new brief? The current one will be cleared.")) return;
  setRequest(""); goToRequest();
};
$("startBtn").onclick = goToRequest;
for (const chip of document.querySelectorAll("[data-example]"))
  chip.onclick = () => { setRequest(examples[chip.dataset.example]); review(); };
for (const step of document.querySelectorAll("[data-step]"))
  step.onclick = () => {
    if (step.dataset.step === "request") return goToRequest();
    if ($("results").hidden) { toast("Review a request first."); return goToRequest(); }
    setTab(step.dataset.step); $("results").scrollIntoView();
  };
for (const tab of document.querySelectorAll("[role=tab]")) tab.onclick = () => setTab(tab.dataset.tab);
for (const stat of document.querySelectorAll(".stat"))
  stat.onclick = () => {
    setFilter(filter === stat.dataset.filter ? null : stat.dataset.filter);
    setTab("review"); drawPoints();
  };
$("addItem").onclick = () => {
  const item = checklistItem("");
  $("checklist").append(item); drawProgress(); item.querySelector("[type=text]").focus();
};

// Display settings, remembered in this browser when it allows it.
function save(key, value) { try { localStorage.setItem(key, value); } catch {} }
function load(key) { try { return localStorage.getItem(key); } catch { return null; } }
function setTheme(dark) { root.dataset.theme = dark ? "dark" : "light"; $("theme").setAttribute("aria-checked", dark); }
function setMotion(on) {
  root.dataset.motion = on ? "on" : "off";
  $("motion").setAttribute("aria-checked", on);
  $("heroArt").src = on ? "/static/hero.svg" : "/static/hero-still.svg";
}
$("theme").onclick = () => { const dark = root.dataset.theme !== "dark"; setTheme(dark); save("theme", dark ? "dark" : "light"); };
$("motion").onclick = () => { const on = root.dataset.motion === "off"; setMotion(on); save("motion", on ? "on" : "off"); };
setTheme(load("theme") ? load("theme") === "dark" : matchMedia("(prefers-color-scheme: dark)").matches);
setMotion(load("motion") ? load("motion") === "on" : !reduced);

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast("Copied"); }
  catch { prompt("Copy this text:", text); }
}

function briefText() {
  const items = [...document.querySelectorAll("#checklist li")]
    .map(li => [li.querySelector("[type=checkbox]").checked, li.querySelector("[type=text]").value.trim()])
    .filter(([, v]) => v).map(([done, v]) => `[${done ? "x" : " "}] ${v}`);
  return ["PROJECT BRIEF", ...points.map(p => `${p.name} (${p.edited ? "Edited by you" : p.label}): ${p.value || "To be confirmed"}`),
          "", "DELIVERABLES", ...items].join("\n");
}

$("copyBrief").onclick = () => copy(briefText());
$("download").onclick = () => {
  const link = el("a", {href: URL.createObjectURL(new Blob([briefText()], {type: "text/plain"})), download: "project-brief.txt"});
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  toast("Brief downloaded");
};
$("print").onclick = () => print();

$("copyQuestions").onclick = () => copy(openPoints().map((p, i) => `${i + 1}. ${p.question}`).join("\n"));

$("reply").oninput = () => $("updates").replaceChildren();

$("check").onclick = async () => {
  const reply = $("reply").value;
  if (!reply.trim()) return toast("Paste a reply first.");
  try {
    const {updates} = await post("/api/reply", {reply, open_ids: openPoints().map(p => p.id)});
    if (!updates.length) return $("updates").replaceChildren(el("p", {textContent: "No updates found. Number each answer to match its question."}));
    const rows = updates.map(u => {
      const box = el("input", {type: "checkbox"});
      const old = points.find(p => p.id === u.id);
      return {box, u, node: el("label", {className: "update"}, box,
        el("span", {}, el("strong", {textContent: u.name}), ` ${old.label} → ${u.label}: “${u.quotes.map(q => q.text).join(", ")}”`))};
    });
    const approve = el("button", {type: "button", textContent: "Approve selected"});
    approve.onclick = () => {
      const chosen = rows.filter(r => r.box.checked);
      if (!chosen.length) return toast("Tick at least one update.");
      for (const {u} of chosen) {
        const i = points.findIndex(p => p.id === u.id);
        u.quotes.forEach(q => q.fromReply = true);
        points[i] = u;
        $("f-" + u.id).value = u.value || "To be confirmed";
        addDeliverables(u);
      }
      $("updates").replaceChildren();
      drawSource(); drawPoints(); drawQuestions();
      toast("Brief updated");
      celebrate();
    };
    $("updates").replaceChildren(...rows.map(r => r.node), approve);
  } catch (e) { toast(e.message); }
};

fetch("/api/status").then(r => r.json()).then(s => $("aiNote").hidden = !s.ai);

// Optional accounts. The session lives in an HttpOnly cookie the script cannot read.
let signingUp = false;

function showUser(user) {
  $("who").textContent = user ? "👤 " + user.name : "";
  $("who").title = user ? user.email : "";
  $("who").hidden = $("logoutBtn").hidden = !user;
  $("loginBtn").hidden = $("signupBtn").hidden = !!user;
}

function authMode(create) {
  signingUp = create;
  $("authTitle").textContent = $("authSubmit").textContent = create ? "Create account" : "Log in";
  $("nameField").hidden = !create;
  $("password").autocomplete = create ? "new-password" : "current-password";
  $("password").placeholder = create ? "At least 8 characters" : "";
  $("switchText").textContent = create ? "Already have an account?" : "New here?";
  $("authSwitch").textContent = create ? "Log in" : "Create an account";
  $("authError").textContent = "";
}

function openAuth(create) {
  $("authForm").reset();
  $("password").type = "password";
  authMode(create);
  $("authBox").showModal();
  $(create ? "name" : "email").focus();
}

$("loginBtn").onclick = () => openAuth(false);
$("signupBtn").onclick = () => openAuth(true);
$("authSwitch").onclick = () => authMode(!signingUp);
$("authClose").onclick = () => $("authBox").close();
$("showPassword").onchange = () => $("password").type = $("showPassword").checked ? "text" : "password";

$("authForm").onsubmit = async e => {
  e.preventDefault();
  const body = {email: $("email").value, password: $("password").value};
  if (signingUp) body.name = $("name").value;
  $("authError").textContent = "";
  $("authSubmit").disabled = true;
  try {
    const res = await fetch("/api/auth/" + (signingUp ? "signup" : "login"),
      {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)});
    const data = await res.json();
    if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Check the details and try again.");
    showUser(data);
    $("authBox").close();
    toast(signingUp ? "Account created" : "Logged in");
  } catch (err) {
    $("authError").textContent = err instanceof TypeError ? "Cannot reach the server." : err.message;
  } finally {
    $("authSubmit").disabled = false;
  }
};

$("logoutBtn").onclick = async () => {
  if (!$("results").hidden && !confirm("Log out? The current brief will be cleared.")) return;
  try {
    await post("/api/auth/logout", {});
    showUser(null); setRequest(""); toast("Logged out");
  } catch (e) { toast(e.message); }
};

fetch("/api/auth/me").then(r => r.json()).then(d => showUser(d.user));
