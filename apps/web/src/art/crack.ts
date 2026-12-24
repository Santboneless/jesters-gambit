// The crack in the plate of a player whose bid is broken (D-105): thin lines from the tricks to the edges, in big pixels.
// The C# version takes the picture over (native/tools/bake.mjs).
/** Brown, not black: names and points have to stay readable in front of it. */
export const CRACK = { w: 106, h: 32, line: '#80613d', edge: '#fff9e8' } as const;
type Point = readonly [number, number];
const FROM: Point = [58, 23];
const LINES: readonly (readonly Point[])[] = [
  [FROM, [66, 18], [73, 19], [82, 11], [90, 12], [105, 3]],
  [FROM, [68, 25], [79, 23], [90, 28], [105, 25]],
  [FROM, [53, 16], [55, 9], [48, 4], [47, 0]],
  [FROM, [48, 26], [37, 24], [26, 29], [12, 27], [0, 30]],
  [FROM, [61, 28], [58, 31]],
  [[82, 11], [80, 5], [84, 0]],
  [[90, 28], [94, 31]],
  [[37, 24], [31, 18], [33, 13]],
];
/** Rows of pixels: K the line, L the bright edge below it, . nothing. */
export function crackRows(): string[] {
  const g = Array.from({ length: CRACK.h }, () => Array<string>(CRACK.w).fill('.'));
  const dot = (x: number, y: number, c: string) => { if (x >= 0 && y >= 0 && x < CRACK.w && y < CRACK.h && g[y]![x] !== 'K') g[y]![x] = c; };
  for (const line of LINES) for (let i = 1; i < line.length; i++) {
    const [[x0, y0], [x1, y1]] = [line[i - 1]!, line[i]!];
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let k = 0; k <= n; k++) {
      const x = Math.round(x0 + ((x1 - x0) * k) / n);
      const y = Math.round(y0 + ((y1 - y0) * k) / n);
      dot(x, y, 'K');
      if (Math.hypot(x - FROM[0], y - FROM[1]) < 11) dot(x, y - 1, 'K'); // wider where it began
      dot(x, y + 1, 'L');
    }
  }
  return g.map((r) => r.join(''));
}
let url = '';
export function crackURL(): string {
  if (url) return url;
  const c = Object.assign(document.createElement('canvas'), { width: CRACK.w, height: CRACK.h });
  const g = c.getContext('2d')!;
  crackRows().forEach((r, y) => [...r].forEach((ch, x) => {
    if (ch === '.') return;
    g.fillStyle = ch === 'K' ? CRACK.line : CRACK.edge;
    g.fillRect(x, y, 1, 1);
  }));
  return (url = c.toDataURL());
}
