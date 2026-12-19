// Sky, sun, stars and drifting cloud puffs — the backdrop layer that
// sells the hour: bright morning, golden arrival, or lamp-lit dusk.

import { clamp, css, mixc, hash2, sunVector } from './config.js';
import { CLOUDS } from './world.js';

export function drawSky(ctx, proj, pal, tod, time) {
  const { w, h } = proj;
  // Where the horizon sits on screen, from the camera pitch.
  const horizonY = proj.cy + Math.tan(proj.cam.pitch) * proj.focal;
  const grad = ctx.createLinearGradient(0, 0, 0, Math.max(h, horizonY + h * 0.25));
  grad.addColorStop(0, css(pal.skyTop));
  grad.addColorStop(clamp((horizonY * 0.72) / h, 0.1, 0.9), css(pal.skyMid));
  grad.addColorStop(clamp((horizonY + 30) / h, 0.2, 1), css(pal.horizon));
  grad.addColorStop(1, css(pal.fog));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Stars fade in as dusk deepens.
  if (tod > 0.72) {
    const alpha = (tod - 0.72) / 0.28;
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 170; i++) {
      const sx = hash2(i, 7) * w;
      const sy = hash2(i, 13) * horizonY * 0.82;
      const tw = 0.45 + 0.55 * Math.sin(time * 2 + i * 1.7);
      ctx.globalAlpha = alpha * tw * (0.35 + hash2(i, 29) * 0.65);
      const r = hash2(i, 41) < 0.12 ? 1.7 : 1;
      ctx.fillRect(sx, sy, r, r);
    }
    ctx.globalAlpha = 1;
  }

  // Sun disc with a fat warm glow, projected from its true direction.
  const sv = sunVector(pal);
  const far = 9000;
  const sp = proj.project(
    proj.cam.x + sv[0] * far, proj.cam.y + sv[1] * far, proj.cam.z + sv[2] * far);
  if (sp) {
    const glowR = h * (0.34 + tod * 0.22);
    const glow = ctx.createRadialGradient(sp.sx, sp.sy, 0, sp.sx, sp.sy, glowR);
    glow.addColorStop(0, css(pal.sun, 0.85));
    glow.addColorStop(0.18, css(pal.sun, 0.38));
    glow.addColorStop(1, css(pal.sun, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(sp.sx - glowR, sp.sy - glowR, glowR * 2, glowR * 2);
    ctx.fillStyle = css(mixc(pal.sun, [255, 255, 255], 0.55));
    ctx.beginPath();
    ctx.arc(sp.sx, sp.sy, h * 0.028, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Puffy billboard clouds: layered ellipses, lit top, shaded belly,
// drifting slowly east and wrapping around the archipelago.
export function drawClouds(ctx, proj, pal, time) {
  const items = [];
  for (const c of CLOUDS) {
    let x = c.x + time * 7;
    x = ((x + 5500) % 11000 + 11000) % 11000 - 5500;
    const pr = proj.project(x, c.y, c.z);
    if (!pr || pr.depth > 8200) continue;
    if (pr.sx < -500 || pr.sx > proj.w + 500 || pr.sy < -320 || pr.sy > proj.h + 200) continue;
    items.push([pr.depth, c, pr]);
  }
  items.sort((a, b) => b[0] - a[0]);
  for (const [depth, c, pr] of items) {
    const R = c.r * pr.scale;
    if (R < 4) continue;
    const fogMix = clamp((depth - 2600) / 5200, 0, 0.75);
    const top = mixc(pal.cloud, pal.fog, fogMix);
    const belly = mixc(pal.cloudShade, pal.fog, fogMix);
    const puffs = 6;
    for (let i = 0; i < puffs; i++) {
      const t = i / (puffs - 1) - 0.5;
      const px = pr.sx + t * R * 1.55;
      const py = pr.sy + Math.sin(c.seed + i * 2.1) * R * 0.13 + Math.abs(t) * R * 0.22;
      const prr = R * (0.52 - Math.abs(t) * 0.34) * (0.85 + hash2(c.seed, i) * 0.4);
      // Belly first, then the lit cap offset upward.
      ctx.fillStyle = css(belly, 0.66);
      ellipse(ctx, px, py + prr * 0.22, prr * 1.25, prr * 0.58);
      ctx.fillStyle = css(top, 0.84);
      ellipse(ctx, px, py, prr * 1.18, prr * 0.62);
    }
  }
}

function ellipse(ctx, x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2);
  ctx.fill();
}
