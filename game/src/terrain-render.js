// The world renderer: two flat-shaded terrain meshes (far archipelago +
// near detail) with sun shading and distance fog, then everything built
// on it — Kala Bay runway with markings and lights, Brinehaven's roofs
// and lit windows, hangars, trees, Pell Light's rotating beam, and the
// glowing mission furniture (rings, beacons, drop zone, cargo crate).
// Painter's algorithm throughout: far things first.

import { clamp, lerp, smoothstep, hash2, mixc, shade, css, sunVector } from './config.js';
import {
  terrainHeight, terrainColor, RUNWAY, TOWN, LIGHTHOUSE, BUILDINGS, TREES,
} from './world.js';
import { tracePoly } from './camera.js';
import { MISSIONS } from './missions.js';

export function drawScene(ctx, proj, pal, tod, time, plane, run) {
  const sun = sunVector(pal);
  drawTerrainGrid(ctx, proj, pal, sun, 9800, 52);   // far archipelago
  drawTerrainGrid(ctx, proj, pal, sun, 2050, 52);   // near detail

  const items = [];   // {d, pts, fill} painter quads
  const glows = [];   // {d, sx, sy, r, colour, alpha}
  buildRunway(items, glows, proj, pal, time, plane);
  buildBuildings(items, glows, proj, pal);
  buildTrees(items, proj, pal);
  buildLighthouse(items, glows, proj, pal, time);
  buildWindsock(items, proj, time, plane);
  items.sort((a, b) => b.d - a.d);
  for (const it of items) {
    ctx.fillStyle = it.fill;
    tracePoly(ctx, it.pts);
    ctx.fill();
    if (it.stroke) { ctx.strokeStyle = it.stroke; ctx.lineWidth = 1; ctx.stroke(); }
  }
  drawRunwayNumbers(ctx, proj, pal);
  glows.sort((a, b) => b.d - a.d);
  for (const g of glows) {
    if (g.r < 7) { // small lights: a plain dot, no gradient (town windows)
      ctx.fillStyle = css(g.colour, Math.min(1, g.alpha + 0.2));
      ctx.beginPath();
      ctx.arc(g.sx, g.sy, Math.max(1.1, g.r * 0.42), 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    const grad = ctx.createRadialGradient(g.sx, g.sy, 0, g.sx, g.sy, g.r);
    grad.addColorStop(0, css(g.colour, g.alpha));
    grad.addColorStop(1, css(g.colour, 0));
    ctx.fillStyle = grad;
    ctx.fillRect(g.sx - g.r, g.sy - g.r, g.r * 2, g.r * 2);
    ctx.fillStyle = css(mixc(g.colour, [255, 255, 255], 0.6), Math.min(1, g.alpha + 0.25));
    ctx.beginPath();
    ctx.arc(g.sx, g.sy, Math.max(1, g.r * 0.22), 0, Math.PI * 2);
    ctx.fill();
  }
  drawMissionFurniture(ctx, proj, pal, time, plane, run);
}

// ---- terrain mesh ---------------------------------------------------------
function drawTerrainGrid(ctx, proj, pal, sun, extent, cells) {
  const cell = extent / cells;
  const snap = extent > 4000 ? 200 : 25;
  const cx = Math.round(proj.cam.x / snap) * snap;
  const cz = Math.round(proj.cam.z / snap) * snap;
  const x0 = cx - extent / 2, z0 = cz - extent / 2;
  const n = cells + 1;
  const heights = new Float32Array(n * n);
  const camPts = new Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = x0 + i * cell, z = z0 + j * cell;
      const h = terrainHeight(x, z);
      heights[j * n + i] = h;
      camPts[j * n + i] = proj.toCam(x, Math.max(h, -2), z);
    }
  }
  const quads = [];
  const sunHoriz = Math.hypot(sun[0], sun[2]) || 1;
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      const depth = (camPts[a][2] + camPts[d][2]) / 2;
      if (depth < -cell) continue;
      const wx = x0 + (i + 0.5) * cell, wz = z0 + (j + 0.5) * cell;
      const hc = (heights[a] + heights[b] + heights[c] + heights[d]) / 4;
      // Near grid owns the middle; far grid skips it to avoid z-fighting.
      if (extent > 4000 && Math.abs(wx - proj.cam.x) < 880 && Math.abs(wz - proj.cam.z) < 880) continue;
      const gx = (heights[b] + heights[d] - heights[a] - heights[c]) / (2 * cell);
      const gz = (heights[c] + heights[d] - heights[a] - heights[b]) / (2 * cell);
      const slope = Math.hypot(gx, gz);
      let colour;
      if (hc < 0.6) {
        // Sea: shallows over the island shelves, deep blue beyond, with
        // sun-glitter facets along the sun's azimuth.
        colour = mixc(pal.seaShallow, pal.seaDeep, smoothstep(0.6, -13, hc));
        const facet = hash2(Math.floor(wx / cell), Math.floor(wz / cell));
        colour = shade(colour, 0.985 + facet * 0.03);
        const vx = wx - proj.cam.x, vz = wz - proj.cam.z;
        const vl = Math.hypot(vx, vz) || 1;
        const align = (vx / vl) * (sun[0] / sunHoriz) + (vz / vl) * (sun[2] / sunHoriz);
        if (align > 0.9 && facet > 0.86) {
          colour = mixc(colour, pal.seaGlint, (align - 0.9) * 6 * (facet - 0.86) * 4);
        }
      } else {
        colour = terrainColor(wx, wz, hc, slope, pal);
        const inv = 1 / Math.hypot(gx, 1, gz);
        const dot = (-gx * sun[0] + sun[1] - gz * sun[2]) * inv;
        colour = shade(colour, 0.82 + 0.27 * Math.max(0, dot));
      }
      const fogF = smoothstep(720, 6800, depth);
      if (fogF > 0) colour = mixc(colour, pal.fog, fogF * 0.92);
      quads.push({ d: depth, pts: [camPts[a], camPts[b], camPts[d], camPts[c]], fill: css(colour) });
    }
  }
  quads.sort((p, q) => q.d - p.d);
  for (const q of quads) {
    const screen = proj.clipProject(q.pts);
    if (!screen) continue;
    ctx.fillStyle = q.fill;
    tracePoly(ctx, screen);
    ctx.fill();
  }
}

// ---- helpers ---------------------------------------------------------------
function quad(items, proj, corners, fill, depthBias = 0) {
  const cam = corners.map((c) => proj.toCam(c[0], c[1], c[2]));
  const depth = cam.reduce((s, c) => s + c[2], 0) / cam.length + depthBias;
  if (depth < 2) return;
  const screen = proj.clipProject(cam);
  if (screen) items.push({ d: depth, pts: screen, fill });
}
function glow(glows, proj, x, y, z, r, colour, alpha) {
  const pr = proj.project(x, y, z);
  if (!pr || pr.depth > 5200) return;
  glows.push({
    d: pr.depth, sx: pr.sx, sy: pr.sy,
    r: clamp(r * pr.scale, 2.5, 46), colour, alpha,
  });
}
const flat = (x, z, w, d, y) => [
  [x - w / 2, y, z - d / 2], [x + w / 2, y, z - d / 2],
  [x + w / 2, y, z + d / 2], [x - w / 2, y, z + d / 2],
];

// ---- runway ----------------------------------------------------------------
function buildRunway(items, glows, proj, pal, time, plane) {
  const y = RUNWAY.elev + 0.22;
  const asphalt = css(shade([58, 62, 72], pal.ambient));
  const concrete = css(shade([116, 118, 122], pal.ambient));
  const paint = css(shade([238, 240, 242], Math.min(1, pal.ambient + 0.15)));
  const yellow = css(shade([240, 190, 60], pal.ambient));
  quad(items, proj, flat(40, 74, 620, 66, y - 0.04), concrete, 6);        // apron
  quad(items, proj, flat(120, 42, 26, 60, y - 0.02), asphalt, 5);         // taxiway
  quad(items, proj, flat(RUNWAY.cx, 0, RUNWAY.length, RUNWAY.width, y), asphalt, 4);
  // Edge lines and centreline dashes.
  quad(items, proj, flat(0, -17.4, RUNWAY.length - 8, 0.9, y + 0.03), paint, 2);
  quad(items, proj, flat(0, 17.4, RUNWAY.length - 8, 0.9, y + 0.03), paint, 2);
  for (let x = -330; x <= 330; x += 46) {
    if (Math.abs(x) < 300) quad(items, proj, flat(x, 0, 24, 1.1, y + 0.03), paint, 2);
  }
  // Threshold piano keys + touchdown-zone bars, both ends.
  for (const end of [-1, 1]) {
    const tx = end * (RUNWAY.length / 2 - 16);
    for (let i = 0; i < 8; i++) {
      quad(items, proj, flat(tx, -14 + i * 4, 26, 2.1, y + 0.03), paint, 2);
    }
    for (const dz of [-9, 9]) {
      quad(items, proj, flat(end * (RUNWAY.length / 2 - 105), dz, 34, 3.4, y + 0.03), paint, 2);
      quad(items, proj, flat(end * (RUNWAY.length / 2 - 160), dz, 22, 3.4, y + 0.03), paint, 2);
    }
  }
  quad(items, proj, flat(120, 42, 2, 58, y + 0.02), yellow, 3); // taxiway centreline
  // Edge lights, threshold greens, far-end reds.
  const lampA = 0.35 + pal.lamp * 0.65;
  for (let x = -RUNWAY.length / 2; x <= RUNWAY.length / 2; x += 54) {
    glow(glows, proj, x, y + 1, -20.5, 3.4, [255, 226, 160], lampA);
    glow(glows, proj, x, y + 1, 20.5, 3.4, [255, 226, 160], lampA);
  }
  for (let i = 0; i < 6; i++) {
    glow(glows, proj, RUNWAY.x0, y + 1, -16 + i * 6.4, 3.6, [80, 255, 150], lampA);
    glow(glows, proj, RUNWAY.x1, y + 1, -16 + i * 6.4, 3.6, [255, 84, 70], lampA);
  }
  // Approach light bars marching west, sequenced flash toward the strip.
  for (let i = 1; i <= 7; i++) {
    const x = RUNWAY.x0 - i * 58;
    const gy = Math.max(1, terrainHeight(x, 0)) + 2.5;
    const flash = 0.45 + 0.55 * Math.max(0, Math.sin(time * 5.2 - i * 0.9));
    glow(glows, proj, x, gy, 0, 4.6, [255, 244, 210], lampA * flash);
    glow(glows, proj, x, gy, -7, 3, [255, 244, 210], lampA * 0.7);
    glow(glows, proj, x, gy, 7, 3, [255, 244, 210], lampA * 0.7);
  }
  // PAPI: four boxes left of the 09 threshold, red/white by glidepath.
  if (plane) {
    const dist = Math.max(1, RUNWAY.x0 + 190 - plane.x);
    const glide = Math.atan2(plane.y - RUNWAY.elev, dist) * 180 / Math.PI;
    const whites = glide > 3.6 ? 4 : glide > 3.1 ? 3 : glide > 2.7 ? 2 : glide > 2.2 ? 1 : 0;
    for (let i = 0; i < 4; i++) {
      glow(glows, proj, RUNWAY.x0 + 150, y + 1.6, -30 - i * 7, 3.8,
        i < whites ? [255, 250, 235] : [255, 70, 55], 0.95);
    }
  }
}

function drawRunwayNumbers(ctx, proj, pal) {
  for (const [x, label, flip] of [[RUNWAY.x0 + 58, '09', 0], [RUNWAY.x1 - 58, '27', Math.PI]]) {
    const a = proj.project(x, RUNWAY.elev + 0.4, 0);
    const b = proj.project(x + Math.cos(flip) * 30, RUNWAY.elev + 0.4, Math.sin(flip) * 30);
    if (!a || !b || a.depth > 2400) continue;
    const size = clamp(21 * a.scale, 4, 130);
    ctx.save();
    ctx.translate(a.sx, a.sy);
    ctx.rotate(Math.atan2(b.sy - a.sy, b.sx - a.sx) + Math.PI / 2);
    ctx.font = `800 ${size}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = css(shade([240, 242, 244], Math.min(1, pal.ambient + 0.2)), 0.92);
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }
}

// ---- buildings, trees, lighthouse ------------------------------------------
const WALLS = [[240, 230, 210], [232, 205, 180], [205, 220, 228], [238, 214, 196], [216, 228, 205]];
const ROOFS = [[176, 84, 62], [96, 110, 128], [64, 128, 124], [150, 70, 70], [110, 88, 70]];

function buildBuildings(items, glows, proj, pal) {
  for (const b of BUILDINGS) {
    const dx = b.x - proj.cam.x, dz = b.z - proj.cam.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 3400) continue;
    const base = b.base;
    const cos = Math.cos(b.rot), sin = Math.sin(b.rot);
    const corner = (lx, lz, y) => [b.x + lx * cos - lz * sin, y, b.z + lx * sin + lz * cos];
    const hw = b.w / 2, hd = b.d / 2, top = base + b.h;
    const wallC = b.hangar ? [150, 162, 170] : b.terminal ? [206, 214, 220]
      : WALLS[Math.floor(b.tone * WALLS.length) % WALLS.length];
    const roofC = b.hangar ? [92, 110, 122] : ROOFS[Math.floor(b.tone * ROOFS.length) % ROOFS.length];
    const fogF = smoothstep(1100, 7800, dist) * 0.92;
    const wall = css(mixc(shade(wallC, pal.ambient * 0.92), pal.fog, fogF));
    const wallDark = css(mixc(shade(wallC, pal.ambient * 0.68), pal.fog, fogF));
    const roof = css(mixc(shade(roofC, pal.ambient), pal.fog, fogF));
    // Four walls + a shallow gable roof (two slabs meeting at a ridge).
    quad(items, proj, [corner(-hw, -hd, base), corner(hw, -hd, base), corner(hw, -hd, top), corner(-hw, -hd, top)], wallDark);
    quad(items, proj, [corner(hw, hd, base), corner(-hw, hd, base), corner(-hw, hd, top), corner(hw, hd, top)], wall);
    quad(items, proj, [corner(-hw, hd, base), corner(-hw, -hd, base), corner(-hw, -hd, top), corner(-hw, hd, top)], wallDark);
    quad(items, proj, [corner(hw, -hd, base), corner(hw, hd, base), corner(hw, hd, top), corner(hw, -hd, top)], wall);
    const ridge = top + Math.min(6, b.d * 0.24);
    quad(items, proj, [corner(-hw - 1, -hd - 1, top), corner(hw + 1, -hd - 1, top), corner(hw + 1, 0, ridge), corner(-hw - 1, 0, ridge)], roof);
    quad(items, proj, [corner(hw + 1, hd + 1, top), corner(-hw - 1, hd + 1, top), corner(-hw - 1, 0, ridge), corner(hw + 1, 0, ridge)], shadeCss(roofC, pal, fogF, 0.82));
    if (b.hangar) { // big sliding door facing the apron
      quad(items, proj, [corner(-hw * 0.72, -hd - 0.2, base), corner(hw * 0.72, -hd - 0.2, base),
        corner(hw * 0.72, -hd - 0.2, top - 2), corner(-hw * 0.72, -hd - 0.2, top - 2)],
        css(mixc(shade([70, 86, 100], pal.ambient), pal.fog, fogF)), -1);
    }
    if (b.tower) { // glass cab + red beacon
      quad(items, proj, flat(b.x, b.z, b.w + 5, b.d + 5, top + 4.6),
        css(mixc([40, 60, 80], pal.fog, fogF)), -1);
      glow(glows, proj, b.x, top + 8, b.z, 4.5, [255, 70, 60], 0.4 + pal.lamp * 0.6);
    }
    // Lit windows after dark: deterministic dots on the town's walls.
    if (pal.lamp > 0.3 && dist < 1900 && (b.town || b.terminal)) {
      const floors = Math.max(1, Math.floor(b.h / 7));
      const cols = Math.max(2, Math.floor(b.w / 6));
      for (let f = 0; f < floors; f++) {
        for (let cIdx = 0; cIdx < cols; cIdx++) {
          if (hash2(b.x * 3 + cIdx * 17, b.z * 3 + f * 29) < 0.42) continue;
          const lx = -hw + (cIdx + 0.5) * (b.w / cols);
          const wy = base + 3.4 + f * 7;
          const p = corner(lx, -hd - 0.3, wy);
          glow(glows, proj, p[0], p[1], p[2], 1.7, [255, 196, 110], pal.lamp * 0.85);
        }
      }
    }
  }
}
function shadeCss(colour, pal, fogF, f) {
  return css(mixc(shade(colour, pal.ambient * f), pal.fog, fogF));
}

function buildTrees(items, proj, pal) {
  for (const t of TREES) {
    const dx = t.x - proj.cam.x, dz = t.z - proj.cam.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 1750) continue;
    const apex = proj.project(t.x, t.h + t.s * 1.55, t.z);
    if (!apex) continue;
    // Billboard cone facing the camera.
    const rx = dz / (dist || 1), rz = -dx / (dist || 1);
    const wdt = t.s * 0.62;
    const green = mixc([36, 96, 52], [86, 150, 70], t.tone);
    const fogF = smoothstep(1100, 7800, dist) * 0.92;
    quad(items, proj, [
      [t.x - rx * wdt, t.h, t.z - rz * wdt],
      [t.x + rx * wdt, t.h, t.z + rz * wdt],
      [t.x, t.h + t.s * 1.55, t.z],
    ], css(mixc(shade(green, pal.ambient), pal.fog, fogF)));
  }
}

function buildLighthouse(items, glows, proj, pal, time) {
  const base = terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z);
  const dist = Math.hypot(LIGHTHOUSE.x - proj.cam.x, LIGHTHOUSE.z - proj.cam.z);
  if (dist > 6000) return;
  const dx = LIGHTHOUSE.x - proj.cam.x, dz = LIGHTHOUSE.z - proj.cam.z;
  const dl = Math.hypot(dx, dz) || 1;
  const rx = dz / dl, rz = -dx / dl; // billboard right
  const fogF = smoothstep(1100, 7800, dist) * 0.92;
  const bands = 5, towerH = 36;
  for (let i = 0; i < bands; i++) {
    const y0 = base + (towerH / bands) * i, y1 = base + (towerH / bands) * (i + 1);
    const r0 = lerp(5.2, 3.4, i / bands), r1 = lerp(5.2, 3.4, (i + 1) / bands);
    const colour = i % 2 ? [196, 52, 48] : [242, 240, 236];
    quad(items, proj, [
      [LIGHTHOUSE.x - rx * r0, y0, LIGHTHOUSE.z - rz * r0],
      [LIGHTHOUSE.x + rx * r0, y0, LIGHTHOUSE.z + rz * r0],
      [LIGHTHOUSE.x + rx * r1, y1, LIGHTHOUSE.z + rz * r1],
      [LIGHTHOUSE.x - rx * r1, y1, LIGHTHOUSE.z - rz * r1],
    ], css(mixc(shade(colour, pal.ambient), pal.fog, fogF)), -2);
  }
  const lampY = base + towerH + 4;
  quad(items, proj, [
    [LIGHTHOUSE.x - rx * 4.4, base + towerH, LIGHTHOUSE.z - rz * 4.4],
    [LIGHTHOUSE.x + rx * 4.4, base + towerH, LIGHTHOUSE.z + rz * 4.4],
    [LIGHTHOUSE.x, lampY + 5.5, LIGHTHOUSE.z],
  ], css(mixc(shade([44, 48, 58], pal.ambient), pal.fog, fogF)), -2);
  // Rotating beam, stronger as the light fails.
  const beamA = time * 0.55;
  const bx = Math.sin(beamA), bz = Math.cos(beamA);
  const beamLen = 1500;
  quad(items, proj, [
    [LIGHTHOUSE.x, lampY, LIGHTHOUSE.z],
    [LIGHTHOUSE.x + bx * beamLen - bz * 90, lampY - 60, LIGHTHOUSE.z + bz * beamLen + bx * 90],
    [LIGHTHOUSE.x + bx * beamLen + bz * 90, lampY - 60, LIGHTHOUSE.z + bz * beamLen - bx * 90],
  ], css([255, 240, 190], 0.05 + pal.lamp * 0.16), -30);
  glow(glows, proj, LIGHTHOUSE.x, lampY, LIGHTHOUSE.z, 9, [255, 244, 200], 0.35 + pal.lamp * 0.65);
}

function buildWindsock(items, proj, time, plane) {
  const x = 84, z = -56, base = RUNWAY.elev;
  const dist = Math.hypot(x - proj.cam.x, z - proj.cam.z);
  if (dist > 1600) return;
  quad(items, proj, [[x - 0.3, base, z], [x + 0.3, base, z], [x + 0.3, base + 11, z], [x - 0.3, base + 11, z]],
    'rgb(220,224,228)', -1);
  // Sock streams downwind, flapping.
  const wx = plane ? plane.windX : 3, wz = plane ? plane.windZ : 1;
  const wl = Math.hypot(wx, wz) || 1;
  let px = x, py = base + 10.6, pz = z;
  for (let i = 0; i < 4; i++) {
    const seg = 3.4;
    const droop = 0.55 - Math.min(0.5, wl * 0.07);
    const nx = px + (wx / wl) * seg, nz = pz + (wz / wl) * seg;
    const ny = py - droop + Math.sin(time * 6 + i * 1.4) * 0.35;
    const r = 1.15 - i * 0.24;
    quad(items, proj, [[px, py - r, pz], [px, py + r, pz], [nx, ny + r * 0.8, nz], [nx, ny - r * 0.8, nz]],
      i % 2 ? 'rgb(245,245,245)' : 'rgb(240,110,40)', -1.5);
    px = nx; py = ny; pz = nz;
  }
}

// ---- mission furniture -------------------------------------------------------
function drawMissionFurniture(ctx, proj, pal, time, plane, run) {
  const def = run ? run.def : MISSIONS[0];
  if (def.rings) {
    def.rings.forEach((r, i) => {
      if (run && i < run.index) return; // threaded already
      const active = !run || i === run.index;
      drawRing(ctx, proj, r, active, time);
    });
  }
  if (def.beacons) {
    def.beacons.forEach((b, i) => {
      if (run && i < run.index) return;
      drawBeacon(ctx, proj, b, !run || i === run.index, time, pal);
    });
    if (run && run.index >= def.beacons.length && !run.done) {
      drawDropZone(ctx, proj, def.dropZone, time);
    }
    if (run && run.cargo) drawCargo(ctx, proj, run.cargo);
  }
}

function drawRing(ctx, proj, r, active, time) {
  const centre = proj.project(r.x, r.y, r.z);
  if (!centre || centre.depth > 6500) return;
  // Ring plane faces its course heading; sample the circle in 3D.
  const rx = Math.cos(r.heading), rz = -Math.sin(r.heading);
  const pts = [];
  for (let i = 0; i <= 44; i++) {
    const a = (i / 44) * Math.PI * 2;
    const px = r.x + rx * Math.cos(a) * r.r;
    const pz = r.z + rz * Math.cos(a) * r.r;
    const py = r.y + Math.sin(a) * r.r;
    const pr = proj.project(px, py, pz);
    if (!pr) return;
    pts.push([pr.sx, pr.sy]);
  }
  const pulse = active ? 0.82 + 0.18 * Math.sin(time * 4.4) : 0.5;
  const width = clamp(r.r * 0.16 * centre.scale, 2, 26);
  ctx.lineJoin = 'round';
  // Outer glow, main band, white-hot core.
  const passes = [
    [width * 2.6, active ? `rgba(64,255,196,${0.20 * pulse})` : 'rgba(90,160,255,0.10)'],
    [width, active ? `rgba(46,232,178,${0.92 * pulse})` : 'rgba(96,168,255,0.55)'],
    [Math.max(1.2, width * 0.34), active ? 'rgba(240,255,250,0.95)' : 'rgba(200,228,255,0.6)'],
  ];
  for (const [wdt, style] of passes) {
    ctx.strokeStyle = style;
    ctx.lineWidth = wdt;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (const p of pts) ctx.lineTo(p[0], p[1]);
    ctx.stroke();
  }
  if (active) {
    // Rotating chevron dashes ride the band to show the way through.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(1.4, width * 0.5);
    ctx.setLineDash([width * 1.6, width * 2.6]);
    ctx.lineDashOffset = -time * width * 7;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (const p of pts) ctx.lineTo(p[0], p[1]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawBeacon(ctx, proj, b, active, time, pal) {
  const ground = Math.max(0, terrainHeight(b.x, b.z));
  const base = proj.project(b.x, ground, b.z);
  const top = proj.project(b.x, ground + 300, b.z);
  if (!base || !top || base.depth > 6500) return;
  const wdt = clamp(44 * base.scale, 4, 120);
  const grad = ctx.createLinearGradient(0, top.sy, 0, base.sy);
  const col = active ? '255,176,66' : '150,170,200';
  grad.addColorStop(0, `rgba(${col},0)`);
  grad.addColorStop(1, `rgba(${col},${active ? 0.46 + pal.lamp * 0.22 : 0.14})`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(base.sx - wdt, base.sy);
  ctx.lineTo(base.sx + wdt, base.sy);
  ctx.lineTo(top.sx + wdt * 0.24, top.sy);
  ctx.lineTo(top.sx - wdt * 0.24, top.sy);
  ctx.closePath();
  ctx.fill();
  // Pulsing ground rings + bobbing diamond marker.
  for (let i = 0; i < 2; i++) {
    const phase = (time * 0.55 + i * 0.5) % 1;
    const rr = (26 + phase * 120) * base.scale;
    ctx.strokeStyle = `rgba(${col},${(1 - phase) * (active ? 0.75 : 0.3)})`;
    ctx.lineWidth = Math.max(1.4, 3.4 * base.scale);
    ctx.beginPath();
    ctx.ellipse(base.sx, base.sy, rr, rr * 0.34, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  const bob = Math.sin(time * 2.6) * 6;
  const my = top.sy + (base.sy - top.sy) * 0.42 + bob;
  const s = clamp(13 * base.scale, 6, 30);
  ctx.fillStyle = active ? 'rgba(255,196,84,0.96)' : 'rgba(170,190,215,0.8)';
  ctx.beginPath();
  ctx.moveTo(base.sx, my - s); ctx.lineTo(base.sx + s * 0.62, my);
  ctx.lineTo(base.sx, my + s); ctx.lineTo(base.sx - s * 0.62, my);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 1.6; ctx.stroke();
}

function drawDropZone(ctx, proj, zone, time) {
  const ground = Math.max(0, terrainHeight(zone.x, zone.z)) + 0.5;
  const centre = proj.project(zone.x, ground, zone.z);
  if (!centre || centre.depth > 6500) return;
  for (const [rad, col, wdt] of [[zone.r, '255,140,60', 5], [zone.r * 0.55, '255,240,220', 4], [16, '255,90,60', 4]]) {
    ctx.strokeStyle = `rgba(${col},0.9)`;
    ctx.lineWidth = clamp(wdt * centre.scale, 1.6, 12);
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const pr = proj.project(zone.x + Math.cos(a) * rad, ground, zone.z + Math.sin(a) * rad);
      if (!pr) continue;
      if (i === 0) ctx.moveTo(pr.sx, pr.sy); else ctx.lineTo(pr.sx, pr.sy);
    }
    ctx.stroke();
  }
  // Orange smoke column so the target reads from altitude.
  for (let i = 0; i < 9; i++) {
    const t = (time * 0.16 + i / 9) % 1;
    const pr = proj.project(zone.x + Math.sin(i * 7 + time) * 6 * t, ground + t * 95, zone.z);
    if (!pr) continue;
    ctx.fillStyle = `rgba(255,132,52,${0.34 * (1 - t)})`;
    ctx.beginPath();
    ctx.arc(pr.sx, pr.sy, clamp((5 + t * 17) * pr.scale, 2, 44), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCargo(ctx, proj, cargo) {
  const pr = proj.project(cargo.x, cargo.y, cargo.z);
  if (!pr) return;
  const s = clamp(4.6 * pr.scale, 3, 54);
  if (!cargo.landed) {
    // Parachute canopy + shroud lines.
    ctx.fillStyle = 'rgba(240,110,52,0.96)';
    ctx.beginPath();
    ctx.arc(pr.sx, pr.sy - s * 1.9, s * 1.35, Math.PI, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,240,220,0.95)';
    ctx.beginPath();
    ctx.arc(pr.sx, pr.sy - s * 1.9, s * 0.62, Math.PI, 0);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(30,30,36,0.75)';
    ctx.lineWidth = Math.max(1, s * 0.06);
    for (const side of [-1.25, -0.45, 0.45, 1.25]) {
      ctx.beginPath();
      ctx.moveTo(pr.sx + side * s, pr.sy - s * 1.9);
      ctx.lineTo(pr.sx, pr.sy - s * 0.4);
      ctx.stroke();
    }
  }
  ctx.fillStyle = 'rgb(146,104,58)';
  ctx.fillRect(pr.sx - s * 0.55, pr.sy - s * 0.45, s * 1.1, s * 0.95);
  ctx.strokeStyle = 'rgb(92,62,32)';
  ctx.lineWidth = Math.max(1, s * 0.09);
  ctx.strokeRect(pr.sx - s * 0.55, pr.sy - s * 0.45, s * 1.1, s * 0.95);
  ctx.beginPath();
  ctx.moveTo(pr.sx - s * 0.55, pr.sy - s * 0.45);
  ctx.lineTo(pr.sx + s * 0.55, pr.sy + s * 0.5);
  ctx.moveTo(pr.sx + s * 0.55, pr.sy - s * 0.45);
  ctx.lineTo(pr.sx - s * 0.55, pr.sy + s * 0.5);
  ctx.stroke();
}

// Soft blob shadow on the ground under the plane: the landing cue.
export function drawPlaneShadow(ctx, proj, plane) {
  const ground = Math.max(0, terrainHeight(plane.x, plane.z));
  const alt = plane.y - ground;
  if (alt > 420) return;
  const pr = proj.project(plane.x, ground + 0.4, plane.z);
  if (!pr) return;
  const r = clamp(13 * pr.scale * (1 + alt * 0.004), 2, 90);
  const alpha = clamp(0.42 - alt * 0.0009, 0.05, 0.42);
  ctx.fillStyle = `rgba(8,18,28,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(pr.sx, pr.sy, r, r * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();
}
