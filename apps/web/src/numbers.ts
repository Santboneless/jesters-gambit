// Numbers as they stand on the screen. On the endless road (D-179) they get long.

/** 12,480, and from a hundred thousand on 236.8K, 3.2M, 1.5B, 4T, so that it fits where a life or a score has its place. */
export function big(n: number): string {
  for (const [least, sign] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e5, 'K']] as const) {
    const unit = sign === 'K' ? 1e3 : least;
    // Never more than there is: 999,999 is 999.9K, not a million.
    if (n >= least) return `${String(Math.floor((10 * n) / unit) / 10).replace(/\d(?=(\d{3})+(\.|$))/g, '$&,')}${sign}`;
  }
  return String(n).replace(/\d(?=(\d{3})+$)/g, '$&,');
}
