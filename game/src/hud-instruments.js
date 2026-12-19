// Cockpit layer: a lit instrument panel (airspeed, attitude, altimeter,
// throttle / fuel / hull bars), big ALT·SPD·HDG readouts, compass tape,
// guidance arrow to the objective, a little chart of the archipelago,
// warnings, and the menu / debrief / help overlays.

import { clamp, lerp, css, headingDeg, pad3 } from './config.js';
import { ISLANDS, RUNWAY, TOWN, terrainHeight } from './world.js';
import { bearingTo } from './missions.js';
import { HELP_LINES } from './input.js';

const INK = 'rgba(10,18,30,0.72)';
const GLASS = 'rgba(13,24,40,0.78)';
const LINE = 'rgba(140,210,235,0.55)';
const TXT = '#eaf6ff';
const DIM = '#9fc4d8';
const ACCENT = '#3ee6b0';
const AMBER = '#ffb054';
const RED = '#ff5a4e';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = GLASS;
  ctx.fill();
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1.2;
  ctx.stroke();
}
function text(ctx, str, x, y, size, colour = TXT, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
}
function mono(ctx, str, x, y, size, colour = TXT, align = 'center') {
  ctx.font = `700 ${size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
}

export function drawHud(ctx, w, h, plane, run, pal, time, muted) {
  const alt = Math.max(0, plane.y - Math.max(0, terrainHeight(plane.x, plane.z)));
  const spdKmh = Math.round(plane.speed * 3.6);
  const hdg = headingDeg(plane.heading);

  // --- objective banner, top-left -----------------------------------------
  panel(ctx, 16, 14, 372, 62);
  text(ctx, run ? run.def.title : 'TIDAL WINGS', 30, 33, 15, ACCENT);
  text(ctx, run ? run.objective() : '', 30, 57, 13.5, TXT);
  // --- score / clock, top-right -------------------------------------------
  panel(ctx, w - 196, 14, 180, 62);
  mono(ctx, run ? String(run.score).padStart(6, '0') : '000000', w - 106, 33, 22, TXT);
  const t = run ? run.time : 0;
  const clock = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  text(ctx, `TIME ${clock}${muted ? '   MUTED' : ''}`, w - 106, 57, 12.5, DIM, 'center');

  drawCompassTape(ctx, w, plane);
  drawChart(ctx, w, plane, run, time);
  drawGuidance(ctx, w, h, plane, run, time);
  drawWarnings(ctx, w, h, plane, time);
  if (run && run.message && time < run.messageUntil) {
    const a = clamp((run.messageUntil - time) / 0.5, 0, 1);
    ctx.globalAlpha = a;
    const label = run.message;
    ctx.font = '800 27px system-ui, sans-serif';
    const tw = ctx.measureText(label).width;
    panel(ctx, w / 2 - tw / 2 - 22, h * 0.185, tw + 44, 46, 23);
    text(ctx, label, w / 2, h * 0.185 + 24, 27, '#ffffff', 'center', 800);
    ctx.globalAlpha = 1;
  }
  drawInstrumentPanel(ctx, w, h, plane, alt, spdKmh, hdg, pal);
}

function drawCompassTape(ctx, w, plane) {
  const cw = 430, x = w / 2 - cw / 2, y = 14;
  panel(ctx, x, y, cw, 46);
  const hdg = plane.heading * 180 / Math.PI;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, cw - 6, 40, 9); ctx.clip();
  const pxPerDeg = 3.4;
  for (let d = -70; d <= 70; d += 5) {
    let deg = Math.round((hdg + d) / 5) * 5;
    const off = (deg - hdg) * pxPerDeg;
    deg = ((deg % 360) + 360) % 360;
    const sx = w / 2 + off;
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? TXT : DIM;
    ctx.lineWidth = major ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(sx, y + 8);
    ctx.lineTo(sx, y + (major ? 20 : 15));
    ctx.stroke();
    if (major) {
      const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W'
        : String(deg / 10).padStart(2, '0');
      text(ctx, label, sx, y + 33, deg % 90 === 0 ? 15 : 12.5,
        deg % 90 === 0 ? AMBER : TXT, 'center', 800);
    }
  }
  ctx.restore();
  // Lubber line + digital heading.
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 7, y + 2); ctx.lineTo(w / 2 + 7, y + 2); ctx.lineTo(w / 2, y + 12);
  ctx.closePath(); ctx.fill();
}

function drawChart(ctx, w, plane, run, time) {
  const size = 148, x = w - size - 16, y = 88;
  panel(ctx, x, y, size, size);
  const scale = size / 9800;
  const px = (wx) => x + size / 2 + wx * scale;
  const pz = (wz) => y + size / 2 - wz * scale;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 2, y + 2, size - 4, size - 4, 10); ctx.clip();
  ctx.fillStyle = 'rgba(16,52,86,0.9)';
  ctx.fillRect(x, y, size, size);
  for (const isl of ISLANDS) {
    ctx.fillStyle = isl.volcano ? '#8a6a58' : '#4d8a58';
    ctx.beginPath();
    const rr = Math.max(2.5, isl.r * scale);
    for (let i = 0; i <= 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      const wob = 1 + 0.16 * Math.sin(a * 3 + isl.x * 0.01) + 0.1 * Math.sin(a * 5 + isl.z * 0.01);
      const bx = px(isl.x) + Math.cos(a) * rr * wob;
      const by = pz(isl.z) + Math.sin(a) * rr * wob;
      if (i === 0) ctx.moveTo(bx, by); else ctx.lineTo(bx, by);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#e8e2cc';
  ctx.fillRect(px(RUNWAY.x0), pz(0) - 1.4, (RUNWAY.x1 - RUNWAY.x0) * scale, 2.8);
  ctx.fillStyle = '#ffd9a0';
  ctx.beginPath(); ctx.arc(px(TOWN.x), pz(TOWN.z), 3, 0, Math.PI * 2); ctx.fill();
  const target = run ? run.target() : null;
  if (target) {
    const pulse = 3.4 + Math.sin(time * 5) * 1.3;
    ctx.strokeStyle = ACCENT; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(px(target.x), pz(target.z), pulse + 2.6, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = ACCENT;
    ctx.beginPath(); ctx.arc(px(target.x), pz(target.z), 2.6, 0, Math.PI * 2); ctx.fill();
  }
  // Own ship: a little arrow on heading.
  ctx.save();
  ctx.translate(px(plane.x), pz(plane.z));
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(10,20,34,0.8)'; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, -7); ctx.lineTo(4.6, 5); ctx.lineTo(0, 2.6); ctx.lineTo(-4.6, 5);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  text(ctx, 'CHART', x + 10, y + 13, 10.5, DIM);
  text(ctx, 'N ↑', x + size - 12, y + 13, 10.5, DIM, 'right');
}

function drawGuidance(ctx, w, h, plane, run, time) {
  const target = run ? run.target() : null;
  if (!target) return;
  const dist = Math.hypot(target.x - plane.x, target.z - plane.z);
  const bearing = bearingTo(plane, target);
  // Arrow on a ring around the reticle, pointing the way to turn.
  const cx = w / 2, cy = h * 0.44, R = Math.min(w, h) * 0.205;
  const a = bearing - Math.PI / 2;
  const ax = cx + Math.cos(a) * R, ay = cy + Math.sin(a) * R * 0.82;
  const onCourse = Math.abs(bearing) < 0.14;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(a + Math.PI / 2);
  ctx.fillStyle = onCourse ? ACCENT : AMBER;
  ctx.strokeStyle = 'rgba(8,16,28,0.75)'; ctx.lineWidth = 1.6;
  const s = 15 + Math.sin(time * 5) * 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -s); ctx.lineTo(s * 0.72, s * 0.75); ctx.lineTo(0, s * 0.32); ctx.lineTo(-s * 0.72, s * 0.75);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  const label = dist > 950 ? `${(dist / 1000).toFixed(1)} KM` : `${Math.round(dist)} M`;
  mono(ctx, label, ax, ay + 30, 14, onCourse ? ACCENT : AMBER);
  // Centre reticle.
  ctx.strokeStyle = 'rgba(234,246,255,0.75)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx - 17, cy); ctx.lineTo(cx - 6, cy);
  ctx.moveTo(cx + 6, cy); ctx.lineTo(cx + 17, cy);
  ctx.moveTo(cx, cy - 13); ctx.lineTo(cx, cy - 5);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(234,246,255,0.9)'; ctx.fill();
}

function drawWarnings(ctx, w, h, plane, time) {
  const blink = Math.sin(time * 9) > -0.2;
  let y = h * 0.30;
  const warn = (label, colour) => {
    if (!blink) { y += 40; return; }
    ctx.font = '800 21px system-ui, sans-serif';
    const tw = ctx.measureText(label).width;
    panel(ctx, w / 2 - tw / 2 - 18, y - 17, tw + 36, 36, 9);
    text(ctx, label, w / 2, y + 1, 21, colour, 'center', 800);
    y += 40;
  };
  if (plane.stall) warn('⚠ STALL — NOSE DOWN, POWER UP', RED);
  if (plane.engineOut && !plane.grounded) warn('ENGINE OUT — GLIDE FOR THE STRIP', RED);
  else if (plane.fuel < 16 && !plane.grounded) warn('LOW FUEL', AMBER);
  if (plane.hull < 34 && !plane.crashed) warn('HULL CRITICAL', RED);
  if (plane.grounded && plane.speed > 4) {
    text(ctx, 'ON THE STRIP — SLOW TO A STOP', w / 2, h * 0.30, 17, ACCENT, 'center', 800);
  }
}

// ---- instrument panel --------------------------------------------------------
function gaugeFace(ctx, x, y, r, label, labelDrop = 1.16) {
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.15, x, y, r);
  g.addColorStop(0, '#22364e');
  g.addColorStop(1, '#0c1624');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(160,215,240,0.75)';
  ctx.lineWidth = 2;
  ctx.stroke();
  if (label) text(ctx, label, x, y + r * labelDrop, 10, DIM, 'center', 700);
}
function needle(ctx, x, y, r, angle, colour = '#ffd9a0') {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(angle);
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(-2.6, r * 0.22); ctx.lineTo(0, -r * 0.82); ctx.lineTo(2.6, r * 0.22);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#dfeaf2';
  ctx.beginPath(); ctx.arc(x, y, 4.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#16222f';
  ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fill();
}

function drawInstrumentPanel(ctx, w, h, plane, altAgl, spdKmh, hdg, pal) {
  const ph = 128, y0 = h - ph;
  const grad = ctx.createLinearGradient(0, y0, 0, h);
  grad.addColorStop(0, 'rgba(10,20,34,0.86)');
  grad.addColorStop(1, 'rgba(6,12,22,0.94)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, y0, w, ph);
  ctx.fillStyle = 'rgba(140,210,235,0.5)';
  ctx.fillRect(0, y0, w, 1.6);
  // Warm backlight wash so the panel reads "lit" at dusk.
  if (pal.lamp > 0.2) {
    const wash = ctx.createRadialGradient(w / 2, y0 + ph * 0.4, 60, w / 2, y0 + ph * 0.4, w * 0.55);
    wash.addColorStop(0, `rgba(255,190,110,${0.10 * pal.lamp})`);
    wash.addColorStop(1, 'rgba(255,190,110,0)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, y0, w, ph);
  }
  const cy = y0 + ph / 2 + 2, r = 47;
  const cx0 = w / 2;

  // Airspeed gauge (km/h).
  const asiX = cx0 - 356;
  gaugeFace(ctx, asiX, cy, r, 'KM/H');
  for (let v = 0; v <= 400; v += 40) {
    const a = (-225 + (v / 400) * 270) * Math.PI / 180;
    const inner = v < 100 ? RED : v > 340 ? AMBER : TXT;
    ctx.strokeStyle = inner; ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(asiX + Math.sin(a) * r * 0.78, cy - Math.cos(a) * r * 0.78);
    ctx.lineTo(asiX + Math.sin(a) * r * 0.92, cy - Math.cos(a) * r * 0.92);
    ctx.stroke();
    if (v % 80 === 0) {
      mono(ctx, String(v / 10), asiX + Math.sin(a) * r * 0.60, cy - Math.cos(a) * r * 0.60, 11, DIM);
    }
  }
  needle(ctx, asiX, cy, r, (-225 + clamp(spdKmh, 0, 400) / 400 * 270) * Math.PI / 180);

  // Attitude indicator: sky/ground ball that rolls and pitches with you.
  const attX = cx0 - 238;
  gaugeFace(ctx, attX, cy, r, '');
  ctx.save();
  ctx.beginPath(); ctx.arc(attX, cy, r - 3, 0, Math.PI * 2); ctx.clip();
  ctx.translate(attX, cy);
  ctx.rotate(-plane.roll);
  const pitchPx = clamp(plane.pitch, -0.7, 0.7) * r * 0.95;
  ctx.fillStyle = '#3d7ab8';
  ctx.fillRect(-r * 1.4, -r * 1.4 + pitchPx, r * 2.8, r * 1.4);
  ctx.fillStyle = '#7a5c38';
  ctx.fillRect(-r * 1.4, pitchPx, r * 2.8, r * 1.4);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-r * 1.4, pitchPx - 1.2, r * 2.8, 2.4);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.6;
  for (const d of [-0.32, 0.32]) {
    const yy = pitchPx + d * r;
    ctx.beginPath(); ctx.moveTo(-r * 0.34, yy); ctx.lineTo(r * 0.34, yy); ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol.
  ctx.strokeStyle = '#ffd054'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(attX - r * 0.62, cy); ctx.lineTo(attX - r * 0.2, cy);
  ctx.lineTo(attX - r * 0.2, cy + 6);
  ctx.moveTo(attX + r * 0.62, cy); ctx.lineTo(attX + r * 0.2, cy);
  ctx.lineTo(attX + r * 0.2, cy + 6);
  ctx.stroke();
  ctx.fillStyle = '#ffd054';
  ctx.beginPath(); ctx.arc(attX, cy, 3, 0, Math.PI * 2); ctx.fill();
  text(ctx, 'ATTITUDE', attX, cy + r * 1.16, 10, DIM, 'center');

  // Big digital readouts in the middle.
  const readouts = [
    ['ALT AGL', `${Math.round(altAgl)} M`, altAgl < 45 && !plane.grounded ? AMBER : TXT],
    ['SPEED', `${spdKmh} KM/H`, plane.stall ? RED : TXT],
    ['HEADING', `${pad3(hdg)}°`, TXT],
    ['V/S', `${plane.vspeed >= 0 ? '+' : ''}${plane.vspeed.toFixed(1)} M/S`,
      plane.vspeed < -6 ? RED : plane.vspeed < -3.4 ? AMBER : TXT],
  ];
  readouts.forEach(([label, value, colour], i) => {
    const x = cx0 - 132 + i * 88;
    panel(ctx, x - 41, cy - 34, 82, 68, 9);
    text(ctx, label, x, cy - 19, 10.5, DIM, 'center');
    mono(ctx, value, x, cy + 8, value.length > 7 ? 15.5 : 18, colour);
  });

  // Altimeter (hundreds of metres, long needle; thousands, short).
  const altX = cx0 + 238;
  gaugeFace(ctx, altX, cy, r, 'ALT ×100M');
  for (let v = 0; v < 10; v++) {
    const a = v / 10 * Math.PI * 2;
    ctx.strokeStyle = TXT; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(altX + Math.sin(a) * r * 0.8, cy - Math.cos(a) * r * 0.8);
    ctx.lineTo(altX + Math.sin(a) * r * 0.92, cy - Math.cos(a) * r * 0.92);
    ctx.stroke();
    mono(ctx, String(v), altX + Math.sin(a) * r * 0.62, cy - Math.cos(a) * r * 0.62, 12.5, TXT);
  }
  needle(ctx, altX, cy, r * 0.62, (plane.y / 1000) * Math.PI * 2, '#9fc4d8');
  needle(ctx, altX, cy, r, ((plane.y % 100) / 100) * Math.PI * 2);

  // Throttle / fuel / hull bars.
  const bars = [
    ['THR', plane.throttle, ACCENT],
    ['FUEL', plane.fuel / 100, plane.fuel < 16 ? RED : AMBER],
    ['HULL', plane.hull / 100, plane.hull < 34 ? RED : '#7fd0ff'],
  ];
  bars.forEach(([label, frac, colour], i) => {
    const x = cx0 + 318, y = cy - 38 + i * 34, bw = 118;
    text(ctx, label, x, y, 11.5, DIM, 'left');
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    ctx.beginPath(); ctx.roundRect(x + 44, y - 7, bw, 14, 7); ctx.fill();
    ctx.fillStyle = colour;
    const fw = Math.max(0, bw * clamp(frac, 0, 1));
    if (fw > 2) {
      ctx.beginPath(); ctx.roundRect(x + 44, y - 7, fw, 14, 7); ctx.fill();
    }
    mono(ctx, `${Math.round(clamp(frac, 0, 1) * 100)}`, x + 44 + bw + 17, y, 12.5, TXT);
  });
  // G meter + wind note, far left.
  text(ctx, `G ${plane.gForce.toFixed(1)}`, 26, cy - 26, 14, plane.gForce > 2.6 ? AMBER : DIM);
  const wind = Math.hypot(plane.windX, plane.windZ);
  text(ctx, `WIND ${wind.toFixed(0)} M/S`, 26, cy + 2, 12.5, DIM);
  text(ctx, plane.lift > 1.2 ? 'THERMAL ↑' : 'KITE-7 · PETREL', 26, cy + 30, 12.5,
    plane.lift > 1.2 ? ACCENT : DIM);
}

// ---- overlays ------------------------------------------------------------------
export function drawMenu(ctx, w, h, missions, selected, time) {
  const pw = Math.min(640, w * 0.86), ph = 468;
  const x = w / 2 - pw / 2, y = h / 2 - ph / 2 - 18;
  ctx.fillStyle = 'rgba(6,14,26,0.30)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, x, y, pw, ph, 20);
  text(ctx, 'TIDAL WINGS', w / 2, y + 52, 46, '#ffffff', 'center', 900);
  text(ctx, 'ARCHIPELAGO COURIER · KALA BAY AIR SERVICE', w / 2, y + 88, 14.5, ACCENT, 'center', 700);
  missions.forEach((m, i) => {
    const ry = y + 126 + i * 66;
    const sel = i === selected;
    if (sel) {
      ctx.fillStyle = 'rgba(62,230,176,0.16)';
      ctx.beginPath(); ctx.roundRect(x + 26, ry - 27, pw - 52, 58, 12); ctx.fill();
      ctx.strokeStyle = ACCENT; ctx.lineWidth = 1.6; ctx.stroke();
    }
    mono(ctx, String(i + 1), x + 58, ry + 2, 22, sel ? ACCENT : DIM);
    text(ctx, m.title, x + 92, ry - 9, 20, sel ? '#ffffff' : TXT, 'left', 800);
    text(ctx, m.brief, x + 92, ry + 15, 13.5, DIM);
  });
  text(ctx, 'ARROWS / A·D FLY   ·   W/S THROTTLE   ·   SHIFT BOOST   ·   X BRAKE   ·   H HELP',
    w / 2, y + ph - 66, 13, DIM, 'center', 700);
  const pulse = 0.72 + 0.28 * Math.sin(time * 4);
  ctx.globalAlpha = pulse;
  text(ctx, 'PRESS 1–4 OR CLICK A SORTIE TO FLY', w / 2, y + ph - 34, 15.5, AMBER, 'center', 800);
  ctx.globalAlpha = 1;
}

export function drawDebrief(ctx, w, h, run, plane) {
  const pw = Math.min(560, w * 0.86), ph = 330;
  const x = w / 2 - pw / 2, y = h / 2 - ph / 2 - 30;
  ctx.fillStyle = 'rgba(6,14,26,0.45)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, x, y, pw, ph, 20);
  text(ctx, run.def.title, w / 2, y + 44, 17, ACCENT, 'center', 800);
  text(ctx, run.verdict, w / 2, y + 86, 25, run.failed ? RED : '#ffffff', 'center', 900);
  const stars = run.stars();
  for (let i = 0; i < 3; i++) {
    drawStar(ctx, w / 2 - 56 + i * 56, y + 140, 24, i < stars ? '#ffd054' : 'rgba(255,255,255,0.18)');
  }
  mono(ctx, `SCORE ${run.score}`, w / 2, y + 196, 26, TXT);
  const t = run.time;
  text(ctx, `TIME ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}   ·   FUEL ${Math.round(plane.fuel)}%   ·   HULL ${Math.round(plane.hull)}%`,
    w / 2, y + 232, 14.5, DIM, 'center');
  text(ctx, 'R — FLY IT AGAIN        ESC — SORTIE BOARD', w / 2, y + ph - 38, 15, AMBER, 'center', 800);
}

function drawStar(ctx, x, y, r, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const rad = i % 2 ? r * 0.46 : r;
    const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill();
}

export function drawHelp(ctx, w, h) {
  const pw = 430, ph = 356;
  const x = w - pw - 18, y = h - ph - 142;
  panel(ctx, x, y, pw, ph, 16);
  text(ctx, 'CONTROLS', x + 24, y + 32, 17, ACCENT, 'left', 800);
  HELP_LINES.forEach(([key, what], i) => {
    const ry = y + 68 + i * 31;
    mono(ctx, key, x + 24, ry, 13.5, AMBER, 'left');
    text(ctx, what, x + 168, ry, 13.5, TXT);
  });
}

export function drawPaused(ctx, w, h) {
  ctx.fillStyle = 'rgba(6,14,26,0.45)';
  ctx.fillRect(0, 0, w, h);
  text(ctx, 'PAUSED', w / 2, h / 2 - 16, 44, '#ffffff', 'center', 900);
  text(ctx, 'P — RESUME', w / 2, h / 2 + 26, 16, AMBER, 'center', 800);
}
export { lerp };
