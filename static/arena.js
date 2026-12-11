// Draws one game. The server sends whole board states; motion between them is interpolated here.
import { arenaFloor } from "./stone.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const CAUSE = { wall: "Hit the wall", tail: "Bit its own tail", starved: "Ran out of energy", won: "Filled the whole board" };

// The path is a polyline through cell centres with rounded corners. Rounding shrinks to zero
// near both tips, so the head and tail never jump when a new step extends the path.
function pointAt(path, s, s0, s1) {
  const last = path.length - 1;
  s = clamp(s, 0, last);
  const i = Math.round(s), r = clamp(Math.min(0.5, i - s0, s1 - i), 0, 0.5);
  const P = path[i];
  if (i > 0 && i < last && r > 0.01 && Math.abs(s - i) < r) {
    const A = path[i - 1], B = path[i + 1], t = (s - i + r) / (2 * r), q = 1 - t;
    const ax = P[0] + (A[0] - P[0]) * r, ay = P[1] + (A[1] - P[1]) * r;
    const bx = P[0] + (B[0] - P[0]) * r, by = P[1] + (B[1] - P[1]) * r;
    return [q * q * ax + 2 * q * t * P[0] + t * t * bx, q * q * ay + 2 * q * t * P[1] + t * t * by];
  }
  const j = Math.min(Math.floor(s), last - 1), f = s - j;
  if (last < 1) return [P[0], P[1]];
  return [path[j][0] + (path[j + 1][0] - path[j][0]) * f, path[j][1] + (path[j + 1][1] - path[j][1]) * f];
}

export class Arena {
  constructor(canvas, grid = 14) {
    this.canvas = canvas; this.g = canvas.getContext("2d");
    this.grid = grid; this.showRays = true; this.speed = 1;
    this.calm = matchMedia("(prefers-reduced-motion: reduce)");
    this.sparks = [];
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  resize() {
    const size = Math.round(this.canvas.clientWidth * Math.min(devicePixelRatio || 1, 2));
    if (!size || (size === this.size && this.floor)) return;
    this.size = this.canvas.width = this.canvas.height = size;
    this.floor = arenaFloor(size, this.grid + 2);
    this.c = size / (this.grid + 2);
  }

  newGame() { this.step = this.prev = this.dead = null; this.sparks = []; }

  push(step, now) {
    this.prev = step.t === 0 ? null : this.step;
    const grew = this.prev && step.body.length > this.prev.body.length;
    this.path = step.body.slice();
    if (this.prev && !grew) this.path.push(this.prev.body[this.prev.body.length - 1]);
    const moved = this.prev && (this.prev.body[0][0] !== step.body[0][0] || this.prev.body[0][1] !== step.body[0][1]);
    this.lead = moved ? 1 : 0;               // how far the head still has to travel
    if (!moved) this.path = step.body.slice();
    if (step.ate && this.prev?.apple) this.burst(step.body[0], now);
    if (!this.step?.apple || !step.apple || this.step.apple[0] !== step.apple[0] || this.step.apple[1] !== step.apple[1]) this.appleAt = now;
    this.step = step; this.at = now; this.dead = null;
  }

  over(msg, now) { this.dead = { at: now, cause: msg.cause }; return CAUSE[msg.cause] ?? msg.cause; }

  burst([x, y], now) {
    if (this.calm.matches) return;
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * 6.28 + Math.random() * 0.4, v = 1.2 + Math.random() * 1.8;
      this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, at: now, r: 0.05 + Math.random() * 0.07, leaf: k % 4 === 0 });
    }
  }

  draw(now, frozen) {
    const { g, c, size, step } = this;
    if (!size) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.floor, 0, 0);
    if (!step) return;
    const deadFor = this.dead ? Math.max(0, now - this.dead.at) : 0;
    const lost = this.dead && this.dead.cause !== "won";
    if (lost && !this.calm.matches && deadFor < 380) {
      const k = (1 - deadFor / 380) * c * 0.14;
      g.setTransform(1, 0, 0, 1, Math.sin(deadFor / 17) * k, Math.cos(deadFor / 23) * k);
      g.drawImage(this.floor, 0, 0);
    }
    g.translate(c * 1.5, c * 1.5);            // (0,0) is now the centre of cell 0,0
    g.scale(c, c);                            // one unit = one cell

    const p = frozen || this.dead ? 1 : clamp((now - this.at) / Math.max(step.ms, 1), 0, 1);
    const s0 = this.lead * (1 - p), s1 = Math.max(s0 + 0.01, s0 + step.body.length - 1);
    const end = Math.min(s1, this.path.length - 1);
    if (this.showRays && this.speed <= 2 && !this.dead) this.rays(step, pointAt(this.path, s0, s0, s1));   // from the moving head to the cells it sees
    if (step.apple) this.apple(step.apple, now);
    this.snake(s0, end, now, lost);
    this.drawSparks(now);

    if (lost && deadFor < 420) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = `rgb(190 20 30 / ${0.34 * (1 - deadFor / 420)})`;
      g.fillRect(0, 0, size, size);
    }
  }

  rays(step, head) {
    const g = this.g;
    g.lineCap = "round";
    for (const { to, hit } of step.rays ?? []) {
      g.strokeStyle = "rgb(60 40 0 / .28)"; g.lineWidth = 0.1;
      g.beginPath(); g.moveTo(...head); g.lineTo(...to); g.stroke();
      g.strokeStyle = hit === "body" ? "#ff8a2a" : "#ffe14a"; g.lineWidth = 0.05;
      g.stroke();
      g.fillStyle = g.strokeStyle;
      g.beginPath(); g.arc(to[0], to[1], 0.11, 0, 7); g.fill();
    }
  }

  apple([x, y], now) {
    const g = this.g, age = Math.max(0, now - this.appleAt) / 260;   // rAF time can trail the message
    let k = age >= 1 ? 1 : 1 + 2.2 * (age - 1) ** 3 + 1.2 * (age - 1) ** 2;   // overshoot on entry
    if (this.calm.matches) k = 1; else k *= 1 + Math.sin(now / 420) * 0.025;
    k = Math.max(k, 0.01);
    g.save();
    g.translate(x, y);
    g.fillStyle = "rgb(40 25 5 / .35)";
    g.beginPath(); g.ellipse(0.07, 0.31, 0.36 * k, 0.15 * k, 0, 0, 7); g.fill();
    g.scale(k, k);
    const f = g.createRadialGradient(-0.14, -0.14, 0.03, 0.02, 0.04, 0.48);
    f.addColorStop(0, "#ff8a72"); f.addColorStop(0.3, "#e62a2a"); f.addColorStop(0.75, "#b00f1b"); f.addColorStop(1, "#5d0610");
    g.fillStyle = f;
    g.beginPath();
    g.moveTo(0, -0.25);
    g.bezierCurveTo(0.17, -0.42, 0.45, -0.33, 0.43, 0);
    g.bezierCurveTo(0.42, 0.27, 0.22, 0.46, 0, 0.38);
    g.bezierCurveTo(-0.22, 0.46, -0.42, 0.27, -0.43, 0);
    g.bezierCurveTo(-0.45, -0.33, -0.17, -0.42, 0, -0.25);
    g.fill();
    g.fillStyle = "rgb(60 0 5 / .5)";
    g.beginPath(); g.ellipse(0, -0.25, 0.12, 0.045, 0, 0, 7); g.fill();
    g.strokeStyle = "#4b2d12"; g.lineWidth = 0.065; g.lineCap = "round";
    g.beginPath(); g.moveTo(0, -0.24); g.quadraticCurveTo(0.01, -0.4, 0.08, -0.47); g.stroke();
    g.fillStyle = "#5fae35";
    g.beginPath(); g.moveTo(0.05, -0.36); g.quadraticCurveTo(0.16, -0.56, 0.36, -0.43); g.quadraticCurveTo(0.22, -0.27, 0.05, -0.36); g.fill();
    g.strokeStyle = "#2f6a1c"; g.lineWidth = 0.02;
    g.beginPath(); g.moveTo(0.06, -0.37); g.lineTo(0.28, -0.42); g.stroke();
    g.fillStyle = "rgb(255 255 255 / .62)";
    g.beginPath(); g.ellipse(-0.2, -0.13, 0.055, 0.1, 0.6, 0, 7); g.fill();
    g.restore();
  }

  snake(s0, s1, now, dead) {
    const g = this.g, len = s1 - s0, n = Math.max(6, Math.ceil(len * 9)), pts = [];
    for (let k = 0; k <= n; k++) {
      const u = (k / n) * len, s = s0 + u;
      const P = pointAt(this.path, s, s0, s1);
      const A = pointAt(this.path, Math.max(s - 0.12, s0), s0, s1), B = pointAt(this.path, Math.min(s + 0.12, s1), s0, s1);
      const dx = A[0] - B[0], dy = A[1] - B[1], d = Math.hypot(dx, dy) || 1;
      const tail = len - u;
      const w = 0.335 * Math.min(1, 0.1 + 0.9 * Math.sqrt(clamp(tail / 1.9, 0, 1))) * (0.84 + 0.16 * clamp(u / 1.2, 0, 1));
      pts.push({ x: P[0], y: P[1], tx: dx / d, ty: dy / d, w, u });
    }
    const ribbon = (k, ox = 0, oy = 0) => {
      g.beginPath();
      for (const q of pts) g.lineTo(q.x - q.ty * q.w * k + ox, q.y + q.tx * q.w * k + oy);
      for (let i = pts.length - 1; i >= 0; i--) { const q = pts[i]; g.lineTo(q.x + q.ty * q.w * k + ox, q.y - q.tx * q.w * k + oy); }
      g.closePath();
    };
    g.save();
    g.lineJoin = g.lineCap = "round";
    if (dead) g.filter = "saturate(.45) brightness(.82)";
    g.fillStyle = "rgb(35 28 8 / .34)"; ribbon(1.05, 0.08, 0.13); g.fill();
    // nested ribbons, lit from the upper left
    for (const [k, off, col] of [[1.13, 0, "#0c3319"], [1, 0, "#1b6a31"], [0.82, -0.018, "#29863f"], [0.56, -0.035, "#3c9f4d"], [0.26, -0.05, "#62bb62"]]) {
      g.fillStyle = col; ribbon(k, off, off); g.fill();
    }
    // scales are anchored to the body, measured back from the head
    const at = (u) => pts[clamp(Math.round((u / len) * n), 0, n)];
    g.beginPath();
    let row = 0;
    for (let u = 0.35; u < len - 0.15; u += 0.105, row++) {
      const q = at(u), m = row % 2 ? 0.5 : 0;
      for (let j = -3; j <= 2; j++) {
        const v = (j + m + 0.25) * 0.31;
        if (Math.abs(v) > 0.9) continue;
        const px = q.x - q.ty * q.w * v, py = q.y + q.tx * q.w * v, h = 0.042, e = q.w * 0.15;
        g.moveTo(px - q.ty * e, py + q.tx * e);
        g.lineTo(px - q.tx * h, py - q.ty * h);
        g.lineTo(px + q.ty * e, py - q.tx * e);
      }
    }
    g.strokeStyle = "rgb(6 45 20 / .5)"; g.lineWidth = 0.02; g.stroke();
    // dark saddles along the spine
    g.fillStyle = "rgb(8 58 28 / .62)";
    for (let u = 0.95; u < len - 0.5; u += 0.5) {
      const q = at(u), a = 0.17, b = q.w * 0.52;
      g.beginPath();
      g.moveTo(q.x + q.tx * a, q.y + q.ty * a); g.lineTo(q.x - q.ty * b, q.y + q.tx * b);
      g.lineTo(q.x - q.tx * a, q.y - q.ty * a); g.lineTo(q.x + q.ty * b, q.y - q.tx * b);
      g.fill();
    }
    const h = pts[0], nk = pointAt(this.path, Math.min(s0 + 0.55, s1), s0, s1);
    const [hx, hy] = this.step.heading;
    const ang = Math.hypot(h.x - nk[0], h.y - nk[1]) > 0.05 ? Math.atan2(h.y - nk[1], h.x - nk[0]) : Math.atan2(hy, hx);
    this.head(h.x, h.y, ang, now, dead);
    g.restore();
  }

  head(x, y, ang, now, dead) {
    const g = this.g;
    g.translate(x, y); g.rotate(ang);
    const beat = now % 1500;
    if (!dead && beat < 420 && !this.calm.matches) {          // tongue flick
      const k = Math.sin((beat / 420) * Math.PI) * 0.36;
      g.strokeStyle = "#e0243a"; g.lineWidth = 0.045;
      g.beginPath(); g.moveTo(0.4, 0); g.lineTo(0.47 + k * 0.6, 0);
      g.moveTo(0.47 + k * 0.6, 0); g.lineTo(0.47 + k, -0.08); g.moveTo(0.47 + k * 0.6, 0); g.lineTo(0.47 + k, 0.08);
      g.stroke();
    }
    const skull = (k) => {
      g.beginPath();
      g.moveTo(0.5 * k, 0);
      g.bezierCurveTo(0.49 * k, -0.2 * k, 0.28 * k, -0.25 * k, 0.12 * k, -0.37 * k);
      g.bezierCurveTo(-0.08 * k, -0.47 * k, -0.34 * k, -0.4 * k, -0.48 * k, -0.2 * k);
      g.lineTo(-0.48 * k, 0.2 * k);
      g.bezierCurveTo(-0.34 * k, 0.4 * k, -0.08 * k, 0.47 * k, 0.12 * k, 0.37 * k);
      g.bezierCurveTo(0.28 * k, 0.25 * k, 0.49 * k, 0.2 * k, 0.5 * k, 0);
    };
    g.fillStyle = "#0c3319"; skull(1.09); g.fill();
    const f = g.createRadialGradient(0.02, 0, 0.04, 0, 0, 0.52);
    f.addColorStop(0, "#6fc768"); f.addColorStop(0.5, "#37974a"); f.addColorStop(1, "#175e2c");
    g.fillStyle = f; skull(1); g.fill();
    g.save(); skull(1); g.clip();                             // head plates
    g.strokeStyle = "rgb(6 45 20 / .5)"; g.lineWidth = 0.022;
    g.beginPath();
    g.moveTo(0.34, 0); g.lineTo(0.14, -0.12); g.lineTo(-0.1, 0); g.lineTo(0.14, 0.12); g.closePath();
    g.moveTo(-0.1, 0); g.lineTo(-0.28, -0.16); g.lineTo(-0.5, 0); g.lineTo(-0.28, 0.16); g.closePath();
    g.moveTo(0.14, -0.12); g.lineTo(-0.12, -0.24); g.lineTo(-0.28, -0.16); g.moveTo(0.14, 0.12); g.lineTo(-0.12, 0.24); g.lineTo(-0.28, 0.16);
    g.moveTo(-0.12, -0.24); g.lineTo(-0.2, -0.45); g.moveTo(-0.12, 0.24); g.lineTo(-0.2, 0.45);
    g.stroke(); g.restore();
    for (const s of [-1, 1]) {
      g.fillStyle = "#0a2512"; g.beginPath(); g.ellipse(0.13, s * 0.25, 0.125, 0.1, s * 0.45, 0, 7); g.fill();
      if (dead) {
        g.strokeStyle = "#f4e7b0"; g.lineWidth = 0.035;
        g.beginPath(); g.moveTo(0.07, s * 0.25 - 0.05); g.lineTo(0.19, s * 0.25 + 0.05); g.moveTo(0.19, s * 0.25 - 0.05); g.lineTo(0.07, s * 0.25 + 0.05); g.stroke();
      } else {
        g.fillStyle = "#ffd23c"; g.beginPath(); g.ellipse(0.13, s * 0.25, 0.098, 0.074, s * 0.45, 0, 7); g.fill();
        g.fillStyle = "#120d02"; g.beginPath(); g.ellipse(0.15, s * 0.25, 0.028, 0.068, s * 0.45, 0, 7); g.fill();
        g.fillStyle = "#fff"; g.beginPath(); g.arc(0.105, s * 0.25 - 0.028, 0.02, 0, 7); g.fill();
      }
      g.fillStyle = "#0a2512"; g.beginPath(); g.arc(0.42, s * 0.075, 0.022, 0, 7); g.fill();
    }
  }

  drawSparks(now) {
    const g = this.g;
    this.sparks = this.sparks.filter((s) => now - s.at < 480);
    for (const s of this.sparks) {
      const t = (now - s.at) / 1000;
      g.globalAlpha = 1 - t / 0.48;
      g.fillStyle = s.leaf ? "#7fd14e" : "#ff4b45";
      g.beginPath(); g.arc(s.x + s.vx * t, s.y + s.vy * t + 1.8 * t * t, s.r, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }
}
