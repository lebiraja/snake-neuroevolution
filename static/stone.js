// Procedural stone: no image files, everything is drawn once to offscreen canvases.

export function rng(seed) {                       // mulberry32, so the stones stay put on resize
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}

function grain(g, w, h, amount, rand) {
  const n = canvas(128, 128), ng = n.getContext("2d"), d = ng.createImageData(128, 128);
  for (let i = 0; i < d.data.length; i += 4) {
    const v = rand() * 255;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    d.data[i + 3] = amount * 255;
  }
  ng.putImageData(d, 0, 0);
  g.save();
  g.globalCompositeOperation = "overlay";
  g.fillStyle = g.createPattern(n, "repeat");
  g.fillRect(0, 0, w, h);
  g.restore();
}

// Irregular paving: greedily fill an n x n unit grid with 1x1, 2x1, 1x2 and 2x2 slabs.
export function paving(g, size, n, pal, seed) {
  const rand = rng(seed), u = size / n, used = new Uint8Array(n * n);
  g.fillStyle = pal.mortar;
  g.fillRect(0, 0, size, size);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (used[y * n + x]) continue;
    let w = rand() < 0.5 ? 2 : 1, h = rand() < 0.42 ? 2 : 1;
    if (x + w > n || used[y * n + x + 1]) w = 1;
    if (y + h > n) h = 1;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) used[(y + j) * n + x + i] = 1;
    const gap = u * 0.055, X = x * u + gap, Y = y * u + gap, W = w * u - 2 * gap, H = h * u - 2 * gap;
    const l = pal.l + (rand() - 0.5) * pal.dl, hue = pal.h + (rand() - 0.5) * pal.dh;
    const hsl = (dl, a = 1) => `hsl(${hue} ${pal.s}% ${l + dl}% / ${a})`;
    const r = u * (0.1 + rand() * 0.1);
    const box = (dx, dy, k) => { g.beginPath(); g.roundRect(X + dx + k, Y + dy + k, W - 2 * k, H - 2 * k, r); g.fill(); };
    g.fillStyle = hsl(-13); box(u * 0.025, u * 0.035, 0);      // shadowed lower edge
    g.fillStyle = hsl(9); box(0, 0, u * 0.01);                 // lit upper edge
    const face = g.createLinearGradient(X, Y, X + W, Y + H);
    face.addColorStop(0, hsl(2.5)); face.addColorStop(1, hsl(-2.5));
    g.fillStyle = face; box(u * 0.02, u * 0.025, u * 0.045);
    for (let k = 0; k < 4; k++) {                              // pits
      g.fillStyle = hsl(rand() < 0.5 ? -7 : 6, 0.35);
      g.beginPath();
      g.ellipse(X + W * (0.15 + rand() * 0.7), Y + H * (0.15 + rand() * 0.7), u * 0.07 * rand() + 1, u * 0.04 * rand() + 0.6, rand() * 3, 0, 7);
      g.fill();
    }
    if (rand() < pal.moss) {                                   // moss in the joints
      for (let k = 0; k < 5; k++) {
        g.fillStyle = `hsl(${82 + rand() * 18} 38% ${24 + rand() * 12}% / .42)`;
        g.beginPath();
        g.arc(X + rand() * W, Y + (rand() < 0.5 ? 0 : H), u * (0.03 + rand() * 0.07), 0, 7);
        g.fill();
      }
    }
  }
  grain(g, size, size, pal.grain, rand);
}

function boulder(g, x, y, c, rand) {
  const p = c * 0.035, s = c - 2 * p, X = x + p, Y = y + p;
  const l = 70 + (rand() - 0.5) * 8, h = 46 + (rand() - 0.5) * 6;
  const radii = [0, 1, 2, 3].map(() => s * (0.22 + rand() * 0.16));
  const shape = (k, dx = 0, dy = 0) => { g.beginPath(); g.roundRect(X + k + dx, Y + k + dy, s - 2 * k, s - 2 * k, radii); };
  g.fillStyle = `hsl(${h} 26% 30%)`; shape(0, 0, c * 0.02); g.fill();
  const f = g.createRadialGradient(x + c * 0.38, y + c * 0.32, c * 0.05, x + c * 0.5, y + c * 0.5, c * 0.62);
  f.addColorStop(0, `hsl(${h} 46% ${l + 13}%)`);
  f.addColorStop(0.55, `hsl(${h} 38% ${l}%)`);
  f.addColorStop(1, `hsl(${h - 4} 30% ${l - 26}%)`);
  g.fillStyle = f; shape(c * 0.02); g.fill();
  g.save(); shape(c * 0.02); g.clip();
  for (let k = 0; k < 7; k++) {
    g.fillStyle = `hsl(${h} 24% ${l - 22}% / ${0.1 + rand() * 0.2})`;
    g.beginPath();
    g.ellipse(x + rand() * c, y + rand() * c, c * rand() * 0.1 + 1, c * rand() * 0.05 + 1, rand() * 3, 0, 7);
    g.fill();
  }
  for (let k = 0; k < 9; k++) {
    const a = rand() * 6.28;
    g.fillStyle = `hsl(${78 + rand() * 16} 40% ${32 + rand() * 12}% / .38)`;
    g.beginPath();
    g.arc(x + c * (0.5 + Math.cos(a) * 0.5), y + c * (0.5 + Math.sin(a) * 0.5), c * (0.03 + rand() * 0.08), 0, 7);
    g.fill();
  }
  g.restore();
}

export function arenaFloor(size, cells) {          // cells includes the wall ring
  const out = canvas(size, size), g = out.getContext("2d"), c = size / cells;
  paving(g, size, cells * 2, { mortar: "#83764f", h: 43, dh: 9, s: 34, l: 66, dl: 10, moss: 0.16, grain: 0.17 }, 7);
  const rand = rng(21);
  // dark bed under the wall, then its shadow on the floor
  g.fillStyle = "#4c4a30";
  g.fillRect(0, 0, size, c); g.fillRect(0, size - c, size, c); g.fillRect(0, 0, c, size); g.fillRect(size - c, 0, c, size);
  const cast = (x0, y0, x1, y1, a, rx, ry, rw, rh) => {
    const s = g.createLinearGradient(x0, y0, x1, y1);
    s.addColorStop(0, `rgb(40 32 12 / ${a})`); s.addColorStop(1, "rgb(40 32 12 / 0)");
    g.fillStyle = s; g.fillRect(rx, ry, rw, rh);
  };
  const i = size - 2 * c;
  cast(0, c, 0, c * 1.55, 0.5, c, c, i, c * 0.55);
  cast(c, 0, c * 1.45, 0, 0.42, c, c, c * 0.45, i);
  cast(0, size - c, 0, size - c * 1.25, 0.25, c, size - c * 1.25, i, c * 0.25);
  cast(size - c, 0, size - c * 1.25, 0, 0.25, size - c * 1.25, c, c * 0.25, i);
  for (let k = 0; k < cells; k++) {
    boulder(g, k * c, 0, c, rand); boulder(g, k * c, size - c, c, rand);
    if (k && k < cells - 1) { boulder(g, 0, k * c, c, rand); boulder(g, size - c, k * c, c, rand); }
  }
  return out;
}

export function paintBackground() {
  const s = 640, c = canvas(s, s);
  paving(c.getContext("2d"), s, 24, { mortar: "#262a1c", h: 62, dh: 16, s: 13, l: 33, dl: 8, moss: 0.4, grain: 0.22 }, 3);
  document.body.style.backgroundImage = `linear-gradient(#1416105c, #14161085), url(${c.toDataURL("image/jpeg", 0.85)})`;
  document.body.style.backgroundSize = "auto, 400px";
  document.body.style.backgroundAttachment = "fixed";
}
