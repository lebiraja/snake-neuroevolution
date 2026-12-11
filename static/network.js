// The live brain. Every weight is drawn faintly; the signals that matter right now
// (weight x activation) are drawn bright on top. Hover a neuron to isolate its wires.
import { canvas } from "./stone.js";

const POS = "79 227 160", NEG = "255 95 109";

export class Network {
  constructor(el) {
    this.el = el; this.g = el.getContext("2d");
    this.hover = null; this.dirty = true;
    new ResizeObserver(() => this.layout()).observe(el);
    el.addEventListener("pointermove", (e) => this.pick(e));
    el.addEventListener("pointerleave", () => { this.hover = null; this.dirty = true; });
  }

  hello({ layers, inputs, outputs }) { this.layers = layers; this.inputs = inputs; this.outputs = outputs; this.layout(); }

  setWeights(w) {
    this.weights = w; this.act = null;
    this.max = w.map((m) => Math.max(1e-6, ...m.map((r) => Math.max(...r.map(Math.abs)))));
    this.base = null; this.dirty = true;
  }

  setActivations(a) { this.act = a; this.dirty = true; }

  layout() {
    const dpr = Math.min(devicePixelRatio || 1, 2), w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h || !this.layers) return;
    this.w = w; this.h = h; this.dpr = dpr;
    this.el.width = w * dpr; this.el.height = h * dpr;
    const g = this.g, gap = (h - 18) / (Math.max(...this.layers) - 1);
    this.font = Math.max(9.5, Math.min(12.5, gap * 0.82));
    g.font = `500 ${this.font}px "Noto Sans", "Segoe UI", system-ui, sans-serif`;
    const left = Math.max(...this.inputs.map((t) => g.measureText(t).width)) + 16;
    g.font = `700 13px "Noto Sans", "Segoe UI", system-ui, sans-serif`;
    const right = Math.max(...this.outputs.map((t) => g.measureText(t).width)) + 22;
    this.r = Math.max(4, Math.min(7.5, gap * 0.34));
    this.pos = this.layers.map((n, l) => Array.from({ length: n }, (_, i) => {
      const room = h - 18, use = n === Math.max(...this.layers) ? room : room * (n > 5 ? 0.9 : 0.62);
      return [left + ((w - left - right) * l) / (this.layers.length - 1), 9 + (room - use) / 2 + (n > 1 ? (use * i) / (n - 1) : use / 2)];
    }));
    this.base = null; this.dirty = true;
  }

  pick(e) {
    if (!this.pos) return;
    const b = this.el.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    let best = null, d = 16;
    this.pos.forEach((L, l) => L.forEach((p, i) => { const k = Math.hypot(p[0] - x, p[1] - y); if (k < d) { d = k; best = [l, i]; } }));
    if (String(best) !== String(this.hover)) { this.hover = best; this.dirty = true; }
  }

  wires(g, style) {
    this.weights.forEach((m, l) => m.forEach((row, i) => row.forEach((w, j) => {
      const s = style(w, l, i, j);
      if (!s) return;
      g.strokeStyle = `rgb(${w >= 0 ? POS : NEG} / ${s[0].toFixed(3)})`; g.lineWidth = s[1];
      g.beginPath(); g.moveTo(...this.pos[l][i]); g.lineTo(...this.pos[l + 1][j]); g.stroke();
    })));
  }

  draw() {
    if (!this.dirty || !this.pos) return;
    this.dirty = false;
    const { g, act, hover } = this;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.el.width, this.el.height);
    if (this.weights) {
      if (!this.base) {
        this.base = canvas(this.el.width, this.el.height);
        const b = this.base.getContext("2d"); b.scale(this.dpr, this.dpr);
        this.wires(b, (w, l) => { const k = Math.abs(w) / this.max[l]; return [0.07 + 0.36 * k * k, 0.5 + 0.8 * k]; });
      }
      g.globalAlpha = hover ? 0.25 : 1;
      g.drawImage(this.base, 0, 0);
      g.globalAlpha = 1;
      g.scale(this.dpr, this.dpr);
      const touches = (l, i, j) => hover && ((hover[0] === l && hover[1] === i) || (hover[0] === l + 1 && hover[1] === j));
      if (hover) this.wires(g, (w, l, i, j) => touches(l, i, j) && [0.35 + 0.65 * Math.abs(w) / this.max[l], 0.8 + 2 * Math.abs(w) / this.max[l]]);
      else if (act) {
        const peak = this.weights.map((m, l) => Math.max(1e-6, ...m.map((r, i) => Math.max(...r.map((w) => Math.abs(w * act[l][i]))))));
        this.wires(g, (w, l, i) => { const k = Math.abs(w * act[l][i]) / peak[l]; return k > 0.3 && [k * k, 0.6 + 1.7 * k]; });
      }
    } else g.scale(this.dpr, this.dpr);
    this.nodes();
  }

  nodes() {
    const { g, act, hover } = this, last = this.layers.length - 1;
    const chosen = act ? act[last].indexOf(Math.max(...act[last])) : -1;
    g.textBaseline = "middle";
    this.pos.forEach((L, l) => {
      const scale = act ? Math.max(1, ...act[l].map(Math.abs)) : 1;
      L.forEach(([x, y], i) => {
        const a = act ? act[l][i] : 0, k = Math.min(1, Math.abs(a) / scale), pick = l === last && i === chosen;
        g.beginPath(); g.arc(x, y, this.r + (l === last ? 2 : 0), 0, 7);
        g.fillStyle = "#17302a"; g.fill();
        g.fillStyle = `rgb(${a >= 0 ? POS : NEG} / ${0.12 + 0.88 * k})`; g.fill();
        g.strokeStyle = pick ? "#fff" : "rgb(205 228 215 / .75)"; g.lineWidth = pick ? 2.5 : 1; g.stroke();
        const on = hover && hover[0] === l && hover[1] === i;
        if (l === 0) {
          g.font = `${k > 0.5 || on ? 650 : 500} ${this.font}px "Noto Sans", "Segoe UI", system-ui, sans-serif`;
          g.textAlign = "right"; g.fillStyle = k > 0.5 || on ? "#f1fbf5" : "#a3c2b1";
          g.fillText(this.inputs[i], x - this.r - 6, y + 0.5);
        } else if (l === last) {
          g.font = `${pick ? 800 : 500} 13px "Noto Sans", "Segoe UI", system-ui, sans-serif`;
          g.textAlign = "left"; g.fillStyle = pick ? "#fff" : "#a3c2b1";
          g.fillText(this.outputs[i], x + this.r + 9, y + 0.5);
        }
      });
    });
    if (hover && act) {
      const [l, i] = hover, [x, y] = this.pos[l][i], t = act[l][i].toFixed(2);
      g.font = `700 12px "Noto Sans", "Segoe UI", system-ui, sans-serif`;
      const w = g.measureText(t).width + 12, below = y < 34;
      g.fillStyle = "#0b1612"; g.strokeStyle = "#4f9a74"; g.lineWidth = 1;
      g.beginPath(); g.roundRect(x - w / 2, below ? y + 12 : y - 32, w, 20, 5); g.fill(); g.stroke();
      g.fillStyle = "#fff"; g.textAlign = "center"; g.fillText(t, x, (below ? y + 12 : y - 32) + 10.5);
    }
  }
}
