// Tidal Wings — shared constants and the time-of-day lighting palettes.
// tod runs 0 (bright morning) through 0.55 (golden hour) to 1 (dusk).
// Every renderer asks paletteAt(tod) so sky, sea, terrain fog and the
// instrument glow all stay in one coherent style per scene.

export const WORLD = {
  seaLevel: 0,
  ceiling: 950,          // soft service ceiling, metres
  gravity: 9.81,
  stallSpeed: 27,        // m/s, below this the wing lets go
  maxSpeed: 118,
  cruiseSpeed: 62,
};

export const PLANE = {
  callsign: 'KITE-7',
  name: 'Petrel K-7',
  maxThrottle: 1,
  boostThrust: 1.55,     // shift: afterburner-ish surge, thirsty
  brakeDrag: 2.6,        // x: air-brake multiplier on drag
  fuelCapacity: 100,
  hullMax: 100,
};

// Deterministic hash noise: same seed, same archipelago, every load.
export function hash2(x, z) {
  let n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
// Shortest signed turn from angle a to angle b, in radians.
export function angleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
export function headingDeg(rad) {
  let d = Math.round(rad * 180 / Math.PI) % 360;
  if (d < 0) d += 360;
  return d === 0 ? 360 : d;
}
export function pad3(n) { return String(Math.round(n)).padStart(3, '0'); }

// Colour helpers: colours travel as [r,g,b] 0..255 triples.
export function mixc(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
export function css(c, alpha) {
  const r = Math.round(clamp(c[0], 0, 255));
  const g = Math.round(clamp(c[1], 0, 255));
  const b = Math.round(clamp(c[2], 0, 255));
  return alpha === undefined ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
}
export function shade(c, f) { return [c[0] * f, c[1] * f, c[2] * f]; }

// Three lighting keyframes; paletteAt blends between them.
const KEYS = [
  { // morning
    skyTop: [52, 118, 196], skyMid: [116, 176, 228], horizon: [206, 232, 244],
    sun: [255, 248, 220], sunAz: 1.12, sunEl: 0.58,
    seaDeep: [18, 82, 126], seaShallow: [46, 140, 164], seaGlint: [190, 235, 245],
    fog: [196, 226, 240], cloud: [255, 255, 255], cloudShade: [203, 218, 236],
    ambient: 1.0, lamp: 0.15,
  },
  { // golden hour
    skyTop: [64, 92, 168], skyMid: [226, 148, 96], horizon: [252, 206, 140],
    sun: [255, 196, 110], sunAz: 4.55, sunEl: 0.20,
    seaDeep: [22, 70, 116], seaShallow: [70, 138, 150], seaGlint: [255, 205, 130],
    fog: [240, 196, 150], cloud: [255, 226, 196], cloudShade: [222, 172, 160],
    ambient: 0.92, lamp: 0.55,
  },
  { // dusk
    skyTop: [24, 30, 74], skyMid: [96, 62, 118], horizon: [232, 122, 88],
    sun: [255, 140, 80], sunAz: 4.85, sunEl: 0.045,
    seaDeep: [10, 34, 72], seaShallow: [30, 76, 104], seaGlint: [255, 160, 100],
    fog: [128, 96, 118], cloud: [168, 132, 162], cloudShade: [104, 84, 126],
    ambient: 0.72, lamp: 1.0,
  },
];

export function paletteAt(tod) {
  const t = clamp(tod, 0, 1) * (KEYS.length - 1);
  const i = Math.min(KEYS.length - 2, Math.floor(t));
  const f = t - i;
  const a = KEYS[i], b = KEYS[i + 1];
  const out = {};
  for (const k of Object.keys(a)) {
    out[k] = Array.isArray(a[k]) ? mixc(a[k], b[k], f) : lerp(a[k], b[k], f);
  }
  return out;
}

// Sun direction as a unit vector (x east, y up, z north).
export function sunVector(pal) {
  const ce = Math.cos(pal.sunEl);
  return [Math.sin(pal.sunAz) * ce, Math.sin(pal.sunEl), Math.cos(pal.sunAz) * ce];
}
