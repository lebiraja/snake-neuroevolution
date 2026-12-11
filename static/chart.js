// Progress chart: apples per generation, one axis, three series.
const NS = "http://www.w3.org/2000/svg";
export const SERIES = [
  ["best", "Best ever", "Best ever, one game", "#c98500"],
  ["champion", "Champion", "Champion, test average", "#2fb37a"],
  ["mean", "Population", "Population average", "#5a8fe6"],
];
const el = (tag, attrs = {}, text) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text != null) e.textContent = text;
  return e;
};
const html = (tag, text) => { const e = document.createElement(tag); if (text != null) e.textContent = text; return e; };
const fmt = (v) => (v == null ? "–" : Number.isInteger(v) ? String(v) : v.toFixed(1));

export class Chart {
  constructor(svg, tip, table, legend, onPick) {
    Object.assign(this, { svg, tip, table, onPick, data: [], target: 30, gen: null, cursor: null });
    for (const [, name, , col] of SERIES) { const s = html("span", name); s.style.setProperty("--c", col); legend.append(s); }
    new ResizeObserver(() => this.render()).observe(svg);
    svg.addEventListener("pointermove", (e) => this.point(e));
    svg.addEventListener("pointerleave", () => this.move(null));
    svg.addEventListener("blur", () => this.move(null));
    svg.addEventListener("click", (e) => { this.point(e); if (this.cursor != null) onPick(this.data[this.cursor].gen); });
    svg.addEventListener("keydown", (e) => {
      const n = this.data.length; if (!n) return;
      const cur = this.cursor ?? this.data.findIndex((d) => d.gen === this.gen);
      const to = { ArrowLeft: cur - 1, ArrowRight: cur + 1, Home: 0, End: n - 1 }[e.key];
      if (to != null) { e.preventDefault(); this.move(Math.max(0, Math.min(n - 1, to))); }
      if (e.key === "Enter" && this.cursor != null) onPick(this.data[this.cursor].gen);
    });
  }

  set({ data = this.data, target = this.target, gen = this.gen }) {
    if (data !== this.data || data.length !== this.count) this.cursor = null;
    Object.assign(this, { data, target, gen, count: data.length });
    this.render();
  }

  point(e) {
    if (!this.data.length) return;
    const x = e.clientX - this.svg.getBoundingClientRect().left;
    let best = 0;
    this.data.forEach((d, i) => { if (Math.abs(this.x(d.gen) - x) < Math.abs(this.x(this.data[best].gen) - x)) best = i; });
    this.move(best);
  }

  move(i) { if (i !== this.cursor) { this.cursor = i; this.drawCursor(); } }

  render() {
    const { svg, data } = this, W = svg.clientWidth, H = svg.clientHeight;
    if (!W || !H) return;
    const m = { l: 26, r: 34, t: 8, b: 20 }, lastGen = data.at(-1)?.gen ?? 1;
    const x1 = Math.max(this.target, lastGen, 2), top = Math.max(5, ...data.map((d) => d.best));
    const step = [1, 2, 5, 10, 20, 25, 50, 100].find((s) => top / s <= 4) ?? 100, y1 = Math.ceil((top * 1.04) / step) * step;
    this.x = (g) => m.l + ((g - 1) / (x1 - 1)) * (W - m.l - m.r);
    this.y = (v) => H - m.b - (v / y1) * (H - m.t - m.b);
    svg.replaceChildren();
    for (let v = 0; v <= y1; v += step) {
      svg.append(el("line", { x1: m.l, x2: W - m.r, y1: this.y(v), y2: this.y(v), stroke: "#2b4a3d", "stroke-width": 1 }));
      svg.append(el("text", { x: m.l - 7, y: this.y(v) + 4, "text-anchor": "end" }, v));
    }
    const gs = [1, 2, 5, 10, 20, 50, 100, 200].find((s) => x1 / s <= 7) ?? 500;
    svg.append(el("text", { x: this.x(1), y: H - 4, "text-anchor": "middle" }, 1));
    for (let v = gs === 1 ? 2 : gs; v <= x1; v += gs) svg.append(el("text", { x: this.x(v), y: H - 4, "text-anchor": "middle" }, v));
    if (!data.length) {
      svg.append(el("text", { x: W / 2, y: H / 2, "text-anchor": "middle" }, "Apples per generation appear here as each one finishes"));
      this.drawCursor(); return;
    }
    const shown = data.find((d) => d.gen === this.gen);
    if (shown) svg.append(el("line", { x1: this.x(shown.gen), x2: this.x(shown.gen), y1: m.t, y2: H - m.b, stroke: "#e4f2ea", "stroke-opacity": 0.4, "stroke-dasharray": "3 3" }));
    const ends = [];
    for (const [key, , , col] of [...SERIES].reverse()) {
      const d = data.map((e, i) => `${i ? "L" : "M"}${this.x(e.gen).toFixed(1)} ${this.y(e[key]).toFixed(1)}`).join("");
      svg.append(el("path", { d, fill: "none", stroke: col, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
      const e = data.at(-1);
      svg.append(el("circle", { cx: this.x(e.gen), cy: this.y(e[key]), r: 4, fill: col, stroke: "#12211c", "stroke-width": 2 }));
      ends.push([this.y(e[key]), fmt(e[key])]);
    }
    if (shown) svg.append(el("circle", { cx: this.x(shown.gen), cy: this.y(shown.champion), r: 5, fill: "#fff", stroke: "#2fb37a", "stroke-width": 2.5 }));
    ends.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < ends.length; i++) ends[i][0] = Math.max(ends[i][0], ends[i - 1][0] + 12);
    const over = ends.at(-1)[0] - (H - m.b); if (over > 0) ends.forEach((e) => (e[0] -= over));
    for (const [y, t] of ends) svg.append(el("text", { class: "lab", x: this.x(lastGen) + 8, y: y + 4 }, t));
    this.cur = el("g"); svg.append(this.cur);
    this.bounds = [m.t, H - m.b, W];
    this.drawCursor();
    if (!this.table.hidden) this.fillTable();
  }

  drawCursor() {
    const d = this.cursor == null ? null : this.data[this.cursor];
    this.cur?.replaceChildren();
    this.tip.hidden = !d;
    if (!d) return;
    const x = this.x(d.gen), [t, b, W] = this.bounds;
    this.cur.append(el("line", { x1: x, x2: x, y1: t, y2: b, stroke: "#e4f2ea", "stroke-width": 1 }));
    for (const [k, , , col] of SERIES) this.cur.append(el("circle", { cx: x, cy: this.y(d[k]), r: 4, fill: col, stroke: "#12211c", "stroke-width": 2 }));
    this.tip.replaceChildren(html("strong", `Generation ${d.gen}`));
    for (const [k, , long, col] of SERIES) {
      const p = html("p"); p.style.setProperty("--c", col); p.append(html("b", fmt(d[k])), html("span", long)); this.tip.append(p);
    }
    const w = this.tip.offsetWidth;
    this.tip.style.left = `${x + 12 + w > W ? x - 12 - w : x + 12}px`;
  }

  fillTable() {
    const t = html("table"), head = html("tr");
    for (const h of ["Gen", "Best ever", "Gen best", "Champion", "Population", "Seconds"]) head.append(html("th", h));
    t.append(head);
    for (const d of [...this.data].reverse()) {
      const r = html("tr");
      for (const v of [d.gen, d.best, d.gen_best, d.champion, d.mean, d.seconds]) r.append(html("td", fmt(v)));
      t.append(r);
    }
    this.table.replaceChildren(t);
  }

  toggleTable() { this.table.hidden = !this.table.hidden; if (!this.table.hidden) this.fillTable(); return !this.table.hidden; }
}
