// The simple kit of kit32.py once more in JavaScript, for drawings that anybody can change without installing anything
// (signs.mjs, covers.mjs): shapes painted with materials, an ink line around every part, light from the top left.
const Z = 8;
export const RAMP = { // material: light, main, dark (letters of PALETTE in data.ts)
  skin: 'akh', white: 'WWw', gold: 'FYy', brown: 'xBb', metal: 'VMm', green: 'iGg', purple: 'lPp', dark: 'fDd', stone: 'INn',
  teal: 'uQq', bone: 'HEe', fire: 'FOR', red: 'ORr', ink: 'KKK',
};

/** Shapes and a sheet to paint them on, `W` x `H` pixels. */
export function kit(W, H = W) {
  const each = (f) => Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => f(x, y)));
  // A pixel belongs to a shape if more than half of it does.
  const mask = (inside) => each((x, y) => {
    let n = 0;
    for (let j = 0; j < Z; j++) for (let i = 0; i < Z; i++) if (inside(x + (i + 0.5) / Z, y + (j + 0.5) / Z)) n++;
    return n > (Z * Z) / 2;
  });
  const el = (cx, cy, rx, ry = rx) => mask((x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1);
  const re = (x0, y0, x1, y1) => mask((x, y) => x >= x0 && x < x1 && y >= y0 && y < y1);
  const po = (...p) => mask((x, y) => {
    let on = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) on = !on;
    return on;
  });
  const ln = (w, ...p) => mask((x, y) => p.slice(1).some(([bx, by], i) => {
    const [ax, ay] = p[i];
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
    return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) <= w / 2;
  }));
  const at = (m, x, y) => !!m[y]?.[x];
  const less = (m, ...o) => each((x, y) => m[y][x] && !o.some((q) => q[y][x]));
  const both = (m, ...o) => each((x, y) => m[y][x] && o.every((q) => q[y][x]));

  class Art {
    g = each(() => '.');
    set(on, ch) { this.g = each((x, y) => (on(x, y) ? ch : this.g[y][x])); }
    /** Paint a part: ink line around it, lit from the top left, shaded bottom right. `mat`: a material, or its three letters. */
    p(m, mat, { ink = true, light = 1, dark = 2 } = {}) {
      const [L, M, D] = RAMP[mat] ?? mat;
      if (ink) this.set((x, y) => !m[y][x] && (at(m, x - 1, y) || at(m, x + 1, y) || at(m, x, y - 1) || at(m, x, y + 1)), 'K');
      this.set((x, y) => m[y][x], M);
      if (dark) this.set((x, y) => m[y][x] && !(at(m, x + 1, y + dark) && at(m, x + dark, y)), D);
      if (light) this.set((x, y) => m[y][x] && !at(m, x - light, y - light) && at(m, x + 1, y + 1), L);
    }
    /** The pixels for which this is true. */
    where(test) { return each((x, y) => test(x, y)); }
    /** Flat colour, no ink. */
    f(m, ch) { this.set((x, y) => m[y][x], ch); }
    /** Stamp letters ('.' = leave). */
    t(x, y, ...rows) { rows.forEach((r, j) => [...r].forEach((c, i) => { if (c !== '.' && this.g[y + j]?.[x + i]) this.g[y + j][x + i] = c; })); }
    rows() { return this.g.map((r) => r.join('')); }
  }
  return { each, mask, el, re, po, ln, less, both, Art };
}

/** A drawing as SVG, for the sheets to look at. */
export const svg = (g, size, palette) => `<svg viewBox="0 0 ${g[0].length} ${g.length}" width="${size}" height="${(size * g.length) / g[0].length}" shape-rendering="crispEdges">${g.flatMap((r, y) => [...r].map((c, x) => (c === '.' ? '' : `<path d="M${x} ${y}h1v1h-1z" fill="${palette[c] ?? '#f0f'}"/>`))).join('')}</svg>`;
