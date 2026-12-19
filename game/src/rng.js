// Small deterministic helpers. The whole archipelago is grown from one seed so
// every visit (and every screenshot) shows the same islands, villages and rings.

export function makeRng(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
export const lerp = (a, b, t) => a + (b - a) * t;
export const TAU = Math.PI * 2;

// Shortest signed difference between two headings, in radians.
export function angleDelta(from, to) {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

export const headingDegrees = (rad) => ((Math.round((rad * 180) / Math.PI) % 360) + 360) % 360;
export const metresToFeet = (m) => Math.round(m * 3.28084);
export const msToKnots = (ms) => Math.round(ms * 1.94384);

// Smooth value noise from a hash of integer lattice points; used for salt pans,
// forest patches and water sparkle so the terrain never looks tiled.
export function latticeNoise(x, y, seed = 7) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const hash = (i, j) => {
    let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
  return lerp(
    lerp(hash(xi, yi), hash(xi + 1, yi), sx),
    lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), sx),
    sy,
  );
}
