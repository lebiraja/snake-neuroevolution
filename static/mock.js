// Fake server for ?mock=1. Same messages as docs/protocol.md; the numbers are invented, nothing is trained.
const G = 14, LAYERS = [16, 16, 10, 3];
const DIRS = [["ahead", 0], ["ahead right", 45], ["right", 90], ["behind right", 135], ["behind left", 225], ["left", 270], ["ahead left", 315]];
const rnd = () => Math.random() * 2 - 1;

export class MockSocket {
  readyState = 1;
  constructor() {
    this.view = { mode: "story", gen: 1, speed: 1, paused: false }; this.history = []; this.status = "training"; this.target = 30;
    for (let i = 0; i < 18; i++) this.addGen();
    setTimeout(() => {
      this.onopen?.();
      this.emit({ type: "hello", device: "Mock data", grid: G, layers: LAYERS, population: 2000, games: 8,
        inputs: [...DIRS.map((d) => `clear ${d[0]}`), ...DIRS.map((d) => `body ${d[0]}`), "apple ahead", "apple right"], outputs: ["Left", "Straight", "Right"] });
      this.sendRun(); this.game();
    }, 60);
    setInterval(() => { if (this.status === "training") { this.emit({ type: "gen", entry: this.addGen() }); if (this.history.length >= this.target) { this.status = "done"; this.sendRun(); } } }, 1500);
  }
  emit(m) { this.onmessage?.({ data: JSON.stringify(m) }); }
  sendRun() { this.emit({ type: "run", status: this.status, target: this.target, history: this.history }); }
  addGen() {
    const gen = this.history.length + 1, c = 24 * (1 - Math.exp(-gen / 9)) + rnd() * 1.5 + 1, gb = Math.round(c * 1.5 + 6 + rnd() * 2);
    const e = { gen, best: Math.max(gb, this.history.at(-1)?.best ?? 0), gen_best: gb, mean: c * 0.42, champion: c, seconds: 0.8 + Math.random() * 0.1 };
    this.history.push(e); return e;
  }
  send(s) {
    const m = JSON.parse(s), v = this.view;
    if (m.cmd === "speed") v.speed = m.value;
    if (m.cmd === "pause") v.paused = true;
    if (m.cmd === "resume") v.paused = false;
    if (m.cmd === "mode") { v.mode = m.value; v.gen = m.value === "pin" ? m.gen : m.value === "latest" ? this.history.length : 1; v.speed = 1; this.game(); }
    if (m.cmd === "train") {
      if (m.action === "restart") { this.history = []; this.target = 30; }
      if (m.action === "more") this.target = this.history.length + 30;
      this.status = m.action === "stop" ? "stopped" : "training"; this.sendRun();
    }
    this.emit({ type: "view", ...v });
  }
  game() {
    clearTimeout(this.timer);
    this.weights = LAYERS.slice(1).map((n, l) => Array.from({ length: LAYERS[l] }, () => Array.from({ length: n }, rnd)));
    const long = Math.max(3, Number(new URLSearchParams(location.search).get("len")) || 3);
    this.body = Array.from({ length: long }, (_, i) => { const y = 6 + Math.floor(i / 8), x = i % 8; return [y % 2 ? 11 - x : 4 + x, y]; });
    this.h = [-1, 0]; this.t = 0; this.apples = long - 3; this.energy = 1; this.place();
    this.emit({ type: "game", gen: this.view.gen, best: this.history[this.view.gen - 1]?.best ?? 0, weights: this.weights, view: this.view });
    this.state(false, null); this.timer = setTimeout(() => this.tick(), 900);
  }
  place() { do this.apple = [0, 0].map(() => Math.floor(Math.random() * G)); while (this.hit(this.apple)); }
  hit([x, y]) { return x < 0 || y < 0 || x >= G || y >= G ? "wall" : this.body.some((b) => b[0] === x && b[1] === y) ? "body" : null; }
  rays() {
    const a = Math.atan2(this.h[1], this.h[0]);
    return DIRS.map(([, d]) => {
      const dx = Math.round(Math.cos(a + d * Math.PI / 180)), dy = Math.round(Math.sin(a + d * Math.PI / 180));
      let p = this.body[0], k = 0, hit; do { p = [p[0] + dx, p[1] + dy]; k++; hit = this.hit(p); } while (!hit);
      return { to: p, hit, k };
    });
  }
  state(ate, action) {
    const rays = this.rays(), dx = this.apple[0] - this.body[0][0], dy = this.apple[1] - this.body[0][1];
    const acts = [[...rays.map((r) => 1 / r.k), ...rays.map((r) => (r.hit === "body" ? 1 / r.k : 0)), (dx * this.h[0] + dy * this.h[1]) / G, (-dx * this.h[1] + dy * this.h[0]) / G]];
    this.weights.forEach((m) => { const i = acts.at(-1); acts.push(m[0].map((_, j) => Math.tanh(m.reduce((s, r, k) => s + r[j] * i[k], 0)))); });
    this.emit({ type: "step", t: this.t, ms: 110 / this.view.speed, body: this.body, apple: this.apple, heading: this.h, apples: this.apples, energy: this.energy, ate, action, activations: acts, rays });
  }
  tick() {
    if (this.view.paused) { this.timer = setTimeout(() => this.tick(), 60); return; }
    const [hx, hy] = this.h, head = this.body[0], moves = [[hy, -hx], [hx, hy], [-hy, hx]];
    const score = moves.map(([dx, dy]) => { const p = [head[0] + dx, head[1] + dy]; return (this.hit(p) ? 99 : 0) + Math.abs(p[0] - this.apple[0]) + Math.abs(p[1] - this.apple[1]); });
    const a = score.indexOf(Math.min(...score)), p = [head[0] + moves[a][0], head[1] + moves[a][1]], hit = this.hit(p);
    if (hit) {
      this.emit({ type: "over", cause: hit === "wall" ? "wall" : "tail", apples: this.apples, gen: this.view.gen });
      this.timer = setTimeout(() => { if (this.view.mode === "story") this.view.gen = Math.min(this.history.length, this.view.gen + 1); this.game(); }, 1300); return;
    }
    this.h = moves[a]; this.body.unshift(p); this.t++; this.energy = Math.max(0.02, this.energy - 0.01);
    const ate = p[0] === this.apple[0] && p[1] === this.apple[1];
    if (ate) { this.apples++; this.energy = 1; this.place(); } else this.body.pop();
    this.state(ate, a); this.timer = setTimeout(() => this.tick(), 110 / this.view.speed);
  }
}
