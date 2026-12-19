// The archipelago: an analytic heightfield (no assets, same islands every
// load), the Kala Bay airfield, Brinehaven town, Pell Light lighthouse and
// Mount Serin's crater. terrainHeight() is the single source of truth for
// both the mesh renderer and the flight physics' ground contact.

import { clamp, lerp, smoothstep, hash2, mixc, shade } from './config.js';

// x east, z north, metres. peak = summit height above the sea.
export const ISLANDS = [
  { name: 'Kala Island', x: 0, z: -120, r: 1520, peak: 96, rough: 0.55 },
  { name: 'Mount Serin', x: 2750, z: 2150, r: 1340, peak: 548, rough: 0.8, volcano: true },
  { name: 'Pell Rock', x: -2150, z: 1050, r: 460, peak: 58, rough: 0.7 },
  { name: 'Tern Fields', x: 1750, z: -1950, r: 1120, peak: 72, rough: 0.3, fields: true },
  { name: 'North Isle', x: -650, z: 2700, r: 840, peak: 168, rough: 0.75 },
  { name: 'Gull Isle', x: 3950, z: -650, r: 720, peak: 124, rough: 0.65 },
  { name: 'South Isle', x: -1700, z: -2500, r: 680, peak: 92, rough: 0.6 },
  { name: 'Widow Rock', x: 900, z: 1500, r: 300, peak: 44, rough: 0.8 },
  { name: 'Crab Cay', x: -1050, z: -1550, r: 340, peak: 30, rough: 0.5 },
  { name: 'Ember Cay', x: 1500, z: 650, r: 260, peak: 36, rough: 0.7 },
];

// Runway 09/27 at Kala Bay: along +x (heading 090), threshold west end.
export const RUNWAY = {
  cx: 0, cz: 0, elev: 12, length: 760, width: 38, heading: Math.PI / 2,
  get x0() { return this.cx - this.length / 2; },
  get x1() { return this.cx + this.length / 2; },
};

export const TOWN = { name: 'Brinehaven', x: -540, z: -740, r: 300, elev: 13 };
export const LIGHTHOUSE = { name: 'Pell Light', x: -2150, z: 1050 };
export const VOLCANO = ISLANDS[1];

// The river that drains Kala Island's hills past Brinehaven to the sea.
const RIVER = [
  [360, 680], [110, 450], [-140, 210], [-320, -60],
  [-420, -380], [-500, -680], [-560, -980], [-590, -1280],
];

function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0, 1);
  const ex = ax + dx * t - px, ez = az + dz * t - pz;
  return Math.hypot(ex, ez);
}
export function riverDistance(x, z) {
  let d = Infinity;
  for (let i = 0; i < RIVER.length - 1; i++) {
    d = Math.min(d, distToSegment(x, z, RIVER[i][0], RIVER[i][1], RIVER[i + 1][0], RIVER[i + 1][1]));
  }
  return d;
}

// Layered sine ridges: cheap, smooth, and identical for mesh + physics.
function ridgeNoise(x, z) {
  return Math.sin(x * 0.0041 + z * 0.0027) * 0.45
    + Math.sin(x * 0.011 - z * 0.0073 + 1.7) * 0.3
    + Math.sin((x + z) * 0.023 + 4.1) * 0.16
    + Math.sin(x * 0.052 - z * 0.041) * 0.09;
}

export function terrainHeight(x, z) {
  let h = -16; // sea floor
  for (const isl of ISLANDS) {
    const dx = x - isl.x, dz = z - isl.z;
    const d = Math.hypot(dx, dz) / isl.r;
    if (d >= 1.25) continue;
    const dome = Math.pow(Math.max(0, Math.cos(Math.min(d, 1) * Math.PI) * 0.5 + 0.5), 1.35);
    let ih = isl.peak * dome;
    ih += ridgeNoise(x, z) * isl.peak * 0.16 * isl.rough * dome;
    if (isl.volcano) {
      // Crater bowl with a raised rim at the summit.
      const cd = Math.hypot(dx, dz);
      ih -= 74 * Math.exp(-(cd * cd) / (150 * 150));
      ih += 20 * Math.exp(-Math.pow(cd - 215, 2) / (70 * 70));
    }
    if (isl.fields) ih *= 0.72; // Tern Fields is farmed flat-ish
    h = Math.max(h, ih - 6);
  }
  // River channel carves down toward the water table.
  const rd = riverDistance(x, z);
  if (rd < 46 && h > 2) h = lerp(Math.min(h, 5), h, smoothstep(13, 46, rd));
  // Airfield plateau: dead flat around the strip, feathered at the edges.
  const ax = Math.abs(x - RUNWAY.cx), az = Math.abs(z - RUNWAY.cz);
  const airfield = smoothstep(780, 450, ax) * smoothstep(430, 150, az);
  h = lerp(h, RUNWAY.elev, airfield);
  // Town pad so Brinehaven's roofs sit on level ground.
  const td = Math.hypot(x - TOWN.x, z - TOWN.z);
  h = lerp(h, TOWN.elev, smoothstep(TOWN.r, TOWN.r * 0.55, td) * 0.92);
  return h;
}

export function onRunway(x, z, margin = 0) {
  return Math.abs(x - RUNWAY.cx) <= RUNWAY.length / 2 + margin
    && Math.abs(z - RUNWAY.cz) <= RUNWAY.width / 2 + margin;
}

// ---- terrain colour -------------------------------------------------------
// Smooth value noise so meadows and forest patches flow instead of
// checkerboarding per mesh quad.
function smoothNoise(x, z, scale) {
  const gx = x / scale, gz = z / scale;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sz);
}

const C = {
  sand: [226, 205, 150], grassA: [92, 158, 78], grassB: [70, 138, 72],
  meadow: [132, 186, 92], forest: [46, 108, 62], rock: [128, 118, 110],
  basalt: [74, 68, 72], snow: [242, 246, 250], lava: [255, 106, 32],
  river: [52, 140, 178], townGround: [168, 156, 132],
  wheat: [214, 178, 92], plough: [128, 92, 62], crop: [96, 168, 80],
  fallow: [168, 150, 96],
};

export function terrainColor(x, z, h, slope, pal) {
  let c;
  const n = smoothNoise(x, z, 210);
  if (h < 2.4) c = mixc(C.sand, [204, 186, 138], n);
  else if (h > 392) c = mixc(C.rock, C.snow, smoothstep(392, 448, h));
  else {
    c = mixc(C.grassA, C.grassB, n);
    c = mixc(c, C.meadow, smoothstep(46, 10, h) * smoothNoise(x, z, 340) * 0.8);
    c = mixc(c, C.forest, smoothstep(0.52, 0.82, smoothNoise(x + 900, z - 400, 300)) * 0.65);
    if (slope > 0.78) c = mixc(c, C.rock, smoothstep(0.78, 1.3, slope));
  }
  // Mowed stripes on the airfield grass either side of the strip.
  if (Math.abs(x) < 500 && Math.abs(z) < 120 && h > 4 && h < 30) {
    const stripe = Math.floor((x + 500) / 52) % 2;
    c = mixc(c, stripe ? [104, 172, 84] : [84, 150, 72], 0.55);
  }
  // Mount Serin: green foothills, warm basalt cone, glowing crater floor.
  const vd = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
  if (vd < 1020 && h > 70) {
    c = mixc(c, [96, 84, 78], smoothstep(1020, 430, vd) * smoothstep(120, 260, h) * 0.8);
  }
  if (vd < 165 && h > 385) c = mixc(c, C.lava, smoothstep(165, 60, vd) * (0.45 + 0.55 * pal.lamp));
  // Tern Fields patchwork parcels.
  const fd = Math.hypot(x - 1750, z + 1950);
  if (fd < 900 && h > 3 && h < 60) {
    const parcel = hash2(Math.floor(x / 150), Math.floor(z / 150));
    const pc = parcel < 0.3 ? C.wheat : parcel < 0.55 ? C.crop : parcel < 0.8 ? C.plough : C.fallow;
    c = mixc(c, pc, smoothstep(900, 620, fd) * 0.9);
  }
  // Brinehaven ground, then the river ribbon on top of everything low.
  const td = Math.hypot(x - TOWN.x, z - TOWN.z);
  if (td < TOWN.r) c = mixc(c, C.townGround, smoothstep(TOWN.r, TOWN.r * 0.6, td) * 0.65);
  if (h < 26 && riverDistance(x, z) < 15 && !onRunway(x, z, 26)) c = C.river;
  return shade(c, pal.ambient);
}

// ---- placed landmarks (deterministic, generated once) ---------------------
function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export const BUILDINGS = [];
{
  const rnd = seeded(20261219);
  // Brinehaven: harbour town of gabled houses, denser near the quay.
  for (let i = 0; i < 150; i++) {
    const a = rnd() * Math.PI * 2, r = Math.pow(rnd(), 0.6) * 255;
    const x = TOWN.x + Math.cos(a) * r, z = TOWN.z + Math.sin(a) * r * 0.82;
    if (riverDistance(x, z) < 26) continue;
    BUILDINGS.push({
      x, z, base: terrainHeight(x, z), w: 13 + rnd() * 15, d: 12 + rnd() * 13,
      h: 9 + rnd() * (r < 90 ? 30 : 15), rot: (rnd() - 0.5) * 0.7,
      tone: rnd(), town: true,
    });
  }
  // Kala Bay hangars, terminal and tower north of the strip.
  for (let i = 0; i < 4; i++) {
    BUILDINGS.push({ x: -190 + i * 105, z: 86, base: 12, w: 54, d: 34, h: 15, rot: 0, tone: 0.15 + i * 0.2, hangar: true });
  }
  BUILDINGS.push({ x: 215, z: 82, base: 12, w: 64, d: 30, h: 13, rot: 0, tone: 0.55, terminal: true });
  BUILDINGS.push({ x: 292, z: 74, base: 12, w: 13, d: 13, h: 34, rot: 0, tone: 0.8, tower: true });
  // Farmsteads scattered over Tern Fields.
  for (let i = 0; i < 22; i++) {
    const x = 1750 + (rnd() - 0.5) * 1300, z = -1950 + (rnd() - 0.5) * 1300;
    const base = terrainHeight(x, z);
    if (base < 4) continue;
    BUILDINGS.push({ x, z, base, w: 16 + rnd() * 10, d: 13 + rnd() * 8, h: 8 + rnd() * 5, rot: rnd() * 3, tone: rnd(), farm: true });
  }
}

export const TREES = [];
{
  const rnd = seeded(777001);
  for (let i = 0; i < 2600; i++) {
    const isl = ISLANDS[Math.floor(rnd() * ISLANDS.length)];
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * isl.r * 0.92;
    const x = isl.x + Math.cos(a) * r, z = isl.z + Math.sin(a) * r;
    const h = terrainHeight(x, z);
    if (h < 5 || h > 210 || onRunway(x, z, 130)) continue;
    if (Math.abs(x) < 560 && Math.abs(z) < 190) continue; // airfield kept clear
    if (Math.hypot(x - TOWN.x, z - TOWN.z) < 280) continue;
    if (riverDistance(x, z) < 22) continue;
    TREES.push({ x, z, h, s: 4.6 + rnd() * 4.6, tone: rnd() });
  }
}

// Cloud puffs drifting over the archipelago (billboards in sky-render).
export const CLOUDS = [];
{
  const rnd = seeded(424242);
  for (let i = 0; i < 74; i++) {
    CLOUDS.push({
      x: (rnd() - 0.5) * 11000, z: (rnd() - 0.5) * 11000,
      y: 540 + rnd() * 340, r: 85 + rnd() * 165, seed: rnd() * 100,
    });
  }
}

// Thermal columns: lift over the crater and the sun-warmed fields.
export const THERMALS = [
  { x: VOLCANO.x, z: VOLCANO.z, r: 330, lift: 7.5 },
  { x: 1750, z: -1950, r: 520, lift: 3.2 },
  { x: 0, z: 500, r: 420, lift: 2.6 },
];
