import { paintBackground } from "./stone.js";
import { Arena } from "./arena.js";
import { Network } from "./network.js";
import { Chart } from "./chart.js";

const $ = (id) => document.getElementById(id);
const mock = new URLSearchParams(location.search).has("mock");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const view = { mode: "story", gen: null, speed: 1, paused: false };
const run = { status: null, target: 30, history: [] };
let hello = {}, best = 0, game = null, socket, retry = 0, card = null;

paintBackground();
const arena = new Arena($("arena"));
const net = new Network($("net"));
const chart = new Chart($("chart"), $("tip"), $("table"), $("legend"), (gen) => send({ cmd: "mode", value: "pin", gen }));

function send(msg) { if (socket?.readyState === 1) socket.send(JSON.stringify(msg)); }

// ---- messages -------------------------------------------------------------
const on = {
  hello(m) { hello = m; arena.grid = m.grid; arena.floor = null; arena.resize(); net.hello(m); showRun(); },
  run(m) { Object.assign(run, { status: m.status, target: m.target, history: m.history }); showRun(); },
  gen({ entry }) {
    const i = run.history.findIndex((h) => h.gen === entry.gen);
    if (i < 0) run.history.push(entry); else run.history[i] = entry;
    showRun();
  },
  game(m) {
    game = m; best = m.best;
    net.setWeights(m.weights); arena.newGame();
    $("h-gen").textContent = m.gen; $("h-best").textContent = best;
    $("h-app").textContent = 0;
    $("cause").hidden = true;
    card = { text: `Generation ${m.gen}`, hold: true, at: performance.now() };
    if (m.view) on.view(m.view);
    chart.set({ gen: m.gen });
  },
  step(m) {
    const now = performance.now();
    if (card?.hold) { card.hold = false; card.at = now; card.ms = Math.max(m.ms, 1100 / Math.sqrt(view.speed)); }
    arena.push(m, now);
    net.setActivations(m.activations);
    best = Math.max(best, m.apples);
    $("h-len").textContent = m.body.length; $("h-app").textContent = m.apples; $("h-best").textContent = best;
    const e = $("energy"), pct = Math.round(m.energy * 100);
    e.firstElementChild.style.transform = `scaleX(${m.energy})`;
    e.classList.toggle("low", m.energy < 0.25); e.setAttribute("aria-valuenow", pct);
  },
  over(m) {
    const c = $("cause");
    c.textContent = `${arena.over(m, performance.now())}, ${m.apples} ${m.apples === 1 ? "apple" : "apples"}`;
    c.classList.toggle("won", m.cause === "won"); c.hidden = false;
  },
  view(m) {
    Object.assign(view, m); delete view.type;
    arena.speed = view.speed;
    $("pill").hidden = view.speed === 1; $("pill").textContent = `Speedup ${view.speed}×`;
    for (const b of document.querySelectorAll("[data-mode]")) b.setAttribute("aria-pressed", b.dataset.mode === view.mode);
    for (const b of document.querySelectorAll("[data-speed]")) b.setAttribute("aria-pressed", +b.dataset.speed === view.speed);
    if (view.gen != null) $("pin-n").textContent = view.gen;
    $("pause").textContent = view.paused ? "Resume" : "Pause"; $("pause").setAttribute("aria-pressed", view.paused);
  },
};

function showRun() {
  const h = run.history, done = h.at(-1)?.gen ?? 0, training = run.status === "training";
  $("t-status").textContent = !run.status ? "Waiting for server"
    : training ? `Training generation ${done + 1} of ${run.target}`
    : run.status === "stopping" ? `Stopping after generation ${done + 1}`
    : run.status === "stopped" ? `Stopped at generation ${done}` : `Finished ${done} generations`;
  const per = h.slice(-5), sec = per.reduce((s, e) => s + (e.seconds || 0), 0) / (per.length || 1);
  $("t-info").textContent = [
    hello.device,
    hello.population && `${hello.population.toLocaleString("en")} snakes × ${hello.games} games`,
    per.length && `${sec.toFixed(sec < 1 ? 2 : 1)} s per generation`,
  ].filter(Boolean).join(" · ");
  $("t-bar").style.transform = `scaleX(${Math.min(1, done / (run.target || 1))})`;
  $("t-more").disabled = training || run.status === "stopping" || !run.status; $("t-stop").disabled = !training; $("t-restart").disabled = !run.status;
  chart.set({ data: h, target: run.target });
}

// ---- connection -----------------------------------------------------------
async function connect() {
  if (mock) { const { MockSocket } = await import("./mock.js"); socket = new MockSocket(); }
  else socket = new WebSocket(new URL("ws", location.href.replace(/^http/, "ws").replace(/[?#].*$/, "")));
  socket.onopen = () => { retry = 0; $("conn").hidden = true; };
  socket.onmessage = (e) => { const m = JSON.parse(e.data); on[m.type]?.(m); };
  socket.onclose = () => {
    $("conn").hidden = false; $("conn").textContent = "Connection lost, reconnecting…";
    setTimeout(connect, Math.min(8000, 500 * 2 ** retry++));
  };
}

// ---- controls -------------------------------------------------------------
document.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => {
  const value = b.dataset.mode;
  send(value === "pin" ? { cmd: "mode", value, gen: game?.gen ?? view.gen ?? 1 } : { cmd: "mode", value });
}));
document.querySelectorAll("[data-speed]").forEach((b) => b.addEventListener("click", () => send({ cmd: "speed", value: +b.dataset.speed })));
const togglePause = () => send({ cmd: view.paused ? "resume" : "pause" });
const toggleRays = () => { arena.showRays = !arena.showRays; $("rays").setAttribute("aria-pressed", arena.showRays); };
$("pause").addEventListener("click", togglePause);
$("rays").addEventListener("click", toggleRays);
$("table-btn").addEventListener("click", (e) => e.currentTarget.setAttribute("aria-pressed", chart.toggleTable()));
$("t-more").addEventListener("click", () => send({ cmd: "train", action: "more" }));
$("t-stop").addEventListener("click", () => send({ cmd: "train", action: "stop" }));
const confirming = (yes) => { $("confirm").hidden = !yes; for (const id of ["t-more", "t-stop", "t-restart"]) $(id).hidden = yes; $(yes ? "c-no" : "t-restart").focus(); };
$("t-restart").addEventListener("click", () => confirming(true));
$("c-no").addEventListener("click", () => confirming(false));
$("c-yes").addEventListener("click", () => { send({ cmd: "train", action: "restart" }); confirming(false); });
addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "Escape" && !$("confirm").hidden) confirming(false);
  if (e.key === " " && !e.target.closest("button")) { e.preventDefault(); togglePause(); }
  if (e.key === "r") toggleRays();
});

// ---- frame loop -----------------------------------------------------------
function frame(now) {
  requestAnimationFrame(frame);               // first, so one bad frame cannot stop the loop
  arena.draw(now, view.paused);
  net.draw();
  let o = 0, text = card?.text;
  if (card) {
    if (card.hold) o = calm.matches ? 1 : Math.min(1, (now - card.at) / 120);
    else { o = 1 - Math.max(0, (now - card.at) / card.ms - 0.45) / 0.55; if (o <= 0) { card = null; o = 0; } }
  } else if (!game && run.status) { text = "Waiting for generation 1"; o = 1; }
  if (text && $("card").textContent !== text) $("card").textContent = text;
  $("card").style.opacity = o; $("shade").style.opacity = o * 0.62;
}
connect();
requestAnimationFrame(frame);
