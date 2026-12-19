// The Petrel K-7 drawn as a built aircraft, not a triangle: tapered
// fuselage with a teal-and-ember livery, swept wing with aileron lines
// and registration, glass canopy with a sun glint, spinning prop blur,
// tailplane and fin, fixed gear, nav lights and a strobing tail beacon.
// Viewed from the chase camera: nose away, tail toward you, banking
// with the roll and foreshortening with pitch.

import { clamp, css, shade } from './config.js';

export function drawAircraft(ctx, proj, plane, pal, time, boosting) {
  const pr = proj.project(plane.x, plane.y, plane.z);
  if (!pr) return;
  // Exaggerated a touch over true scale so the aircraft reads at a glance.
  const unit = clamp(15.5 * pr.scale * 1.28, 90, 560); // wingspan in px
  const s = unit / 310;                                 // local unit scale
  ctx.save();
  ctx.translate(pr.sx, pr.sy);
  ctx.rotate(plane.roll * 0.92);
  ctx.scale(s, s);
  const squash = 1 - clamp(plane.pitch, -0.6, 0.6) * 0.22; // pitch foreshortening
  ctx.scale(1, squash);

  const cream = shade([246, 240, 226], pal.ambient);
  const creamDark = shade([206, 196, 176], pal.ambient);
  const teal = shade([18, 122, 128], pal.ambient);
  const tealDark = shade([12, 84, 92], pal.ambient);
  const ember = shade([240, 110, 44], pal.ambient);
  const ink = shade([38, 44, 54], pal.ambient);

  // Boost flame first, behind everything.
  if (boosting && !plane.engineOut) {
    const flick = 26 + Math.sin(time * 61) * 9;
    const flame = ctx.createLinearGradient(0, 58, 0, 58 + flick + 44);
    flame.addColorStop(0, 'rgba(255,214,120,0.95)');
    flame.addColorStop(0.4, 'rgba(255,130,50,0.8)');
    flame.addColorStop(1, 'rgba(255,80,40,0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(-11, 56); ctx.lineTo(11, 56); ctx.lineTo(0, 102 + flick);
    ctx.closePath(); ctx.fill();
  }

  // Main wing: swept, tapered, slight dihedral drawn into the shape.
  for (const side of [-1, 1]) {
    const wingGrad = ctx.createLinearGradient(0, -34, side * 155, 6);
    wingGrad.addColorStop(0, css(cream));
    wingGrad.addColorStop(0.72, css(creamDark));
    wingGrad.addColorStop(1, css(teal));
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(side * 14, -30);
    ctx.lineTo(side * 148, -6);            // leading edge to tip
    ctx.quadraticCurveTo(side * 158, 0, side * 150, 8);
    ctx.lineTo(side * 16, 22);             // trailing edge back to root
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = css(ink, 0.35); ctx.lineWidth = 1.6; ctx.stroke();
    // Ember tip band + aileron hinge line.
    ctx.fillStyle = css(ember);
    ctx.beginPath();
    ctx.moveTo(side * 128, -9.5); ctx.lineTo(side * 148, -6);
    ctx.quadraticCurveTo(side * 158, 0, side * 150, 8);
    ctx.lineTo(side * 130, 11.5);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = css(ink, 0.4); ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(side * 62, 16.5); ctx.lineTo(side * 138, 6.5);
    ctx.stroke();
    // Fuel cap + panel rivet dots.
    ctx.fillStyle = css(ink, 0.3);
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(side * (40 + i * 22), -12 + i * 2.4, 1.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Registration across the right wing.
  ctx.save();
  ctx.translate(88, 4); ctx.rotate(0.045);
  ctx.font = '800 17px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = css(tealDark, 0.85);
  ctx.fillText('KITE-7', 0, 0);
  ctx.restore();

  // Tailplane.
  for (const side of [-1, 1]) {
    ctx.fillStyle = css(creamDark);
    ctx.beginPath();
    ctx.moveTo(side * 8, 52);
    ctx.lineTo(side * 62, 62);
    ctx.quadraticCurveTo(side * 68, 66, side * 60, 71);
    ctx.lineTo(side * 9, 70);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = css(ink, 0.35); ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = css(ember);
    ctx.beginPath();
    ctx.moveTo(side * 48, 60); ctx.lineTo(side * 62, 62);
    ctx.quadraticCurveTo(side * 68, 66, side * 60, 71);
    ctx.lineTo(side * 47, 69.5);
    ctx.closePath(); ctx.fill();
  }

  // Fuselage: nose at top (away), tail toward the viewer.
  const bodyGrad = ctx.createLinearGradient(-24, 0, 24, 0);
  bodyGrad.addColorStop(0, css(creamDark));
  bodyGrad.addColorStop(0.38, css(cream));
  bodyGrad.addColorStop(0.62, css(shade([255, 252, 244], pal.ambient)));
  bodyGrad.addColorStop(1, css(creamDark));
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(0, -88);                                   // spinner base
  ctx.quadraticCurveTo(19, -78, 22, -44);               // cowling
  ctx.quadraticCurveTo(24, -8, 19, 26);                 // cabin shoulders
  ctx.quadraticCurveTo(14, 54, 7, 74);                  // taper to tail
  ctx.lineTo(-7, 74);
  ctx.quadraticCurveTo(-14, 54, -19, 26);
  ctx.quadraticCurveTo(-24, -8, -22, -44);
  ctx.quadraticCurveTo(-19, -78, 0, -88);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = css(ink, 0.4); ctx.lineWidth = 1.8; ctx.stroke();

  // Livery cheatlines sweeping back from the cowling.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = css(teal);
    ctx.lineWidth = 5.5; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(side * 20, -52);
    ctx.quadraticCurveTo(side * 23, -6, side * 12, 44);
    ctx.stroke();
    ctx.strokeStyle = css(ember);
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(side * 21.5, -40);
    ctx.quadraticCurveTo(side * 24, 0, side * 13.5, 48);
    ctx.stroke();
  }

  // Canopy glass with frame and a hard sun glint.
  const glass = ctx.createLinearGradient(-14, -58, 14, -6);
  glass.addColorStop(0, css(shade([140, 205, 232], pal.ambient)));
  glass.addColorStop(0.45, css(shade([38, 84, 116], pal.ambient)));
  glass.addColorStop(1, css(shade([20, 44, 70], pal.ambient)));
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(0, -60);
  ctx.quadraticCurveTo(14.5, -52, 15, -30);
  ctx.quadraticCurveTo(15, -10, 8, -2);
  ctx.lineTo(-8, -2);
  ctx.quadraticCurveTo(-15, -10, -15, -30);
  ctx.quadraticCurveTo(-14.5, -52, 0, -60);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = css(ink, 0.65); ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = css(ink, 0.5); ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(-14.6, -32); ctx.quadraticCurveTo(0, -27, 14.6, -32); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.ellipse(-6.5, -44, 4.6, 10.5, 0.35, 0, Math.PI * 2);
  ctx.fill();
  // Pilot helmet hint inside the glass.
  ctx.fillStyle = css(shade([240, 240, 245], pal.ambient), 0.9);
  ctx.beginPath(); ctx.arc(0, -24, 6.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = css(ember, 0.95);
  ctx.beginPath(); ctx.arc(0, -26.5, 6.4, Math.PI, 0); ctx.fill();

  // Vertical fin rising toward the viewer, ember flash + roundel.
  const finGrad = ctx.createLinearGradient(0, 30, 0, 84);
  finGrad.addColorStop(0, css(teal));
  finGrad.addColorStop(1, css(tealDark));
  ctx.fillStyle = finGrad;
  ctx.beginPath();
  ctx.moveTo(-3.4, 34);
  ctx.quadraticCurveTo(-4, 62, -3, 82);
  ctx.lineTo(3, 82);
  ctx.quadraticCurveTo(4, 62, 3.4, 34);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = css(ink, 0.45); ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = css(ember);
  ctx.beginPath(); ctx.arc(0, 66, 5.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath(); ctx.arc(0, 66, 2.6, 0, Math.PI * 2); ctx.fill();

  // Fixed gear: legs, spats and wheels, always down on the Petrel.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = css(ink, 0.8); ctx.lineWidth = 4.4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(side * 17, 12); ctx.lineTo(side * 30, 34);
    ctx.stroke();
    ctx.fillStyle = css(teal);
    ctx.beginPath();
    ctx.ellipse(side * 31, 38, 6.4, 10.5, side * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = css(ink);
    ctx.beginPath();
    ctx.ellipse(side * 31, 45, 4.6, 6.4, side * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = css(ink, 0.8); ctx.lineWidth = 3.6;
  ctx.beginPath(); ctx.moveTo(0, 70); ctx.lineTo(0, 80); ctx.stroke();
  ctx.fillStyle = css(ink);
  ctx.beginPath(); ctx.ellipse(0, 83, 3.4, 5, 0, 0, Math.PI * 2); ctx.fill();

  // Prop blur disc + spinner + two ghost blades.
  const propR = 47;
  const blur = ctx.createRadialGradient(0, -86, 4, 0, -86, propR);
  blur.addColorStop(0, 'rgba(30,34,42,0.08)');
  blur.addColorStop(0.78, 'rgba(30,34,42,0.24)');
  blur.addColorStop(0.97, 'rgba(30,34,42,0.44)');
  blur.addColorStop(1, 'rgba(30,34,42,0)');
  ctx.fillStyle = blur;
  ctx.beginPath();
  ctx.ellipse(0, -86, propR, propR * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(24,28,36,0.5)';
  ctx.lineWidth = 5; ctx.lineCap = 'round';
  for (const a of [plane.propAngle, plane.propAngle + Math.PI]) {
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 7, -86 + Math.sin(a) * 2.4);
    ctx.lineTo(Math.cos(a) * (propR - 3), -86 + Math.sin(a) * (propR - 3) * 0.30);
    ctx.stroke();
  }
  const spinner = ctx.createLinearGradient(-8, -96, 8, -78);
  spinner.addColorStop(0, css(ember));
  spinner.addColorStop(1, css(shade([176, 70, 30], pal.ambient)));
  ctx.fillStyle = spinner;
  ctx.beginPath();
  ctx.moveTo(0, -99);
  ctx.quadraticCurveTo(8.5, -90, 7.5, -80);
  ctx.lineTo(-7.5, -80);
  ctx.quadraticCurveTo(-8.5, -90, 0, -99);
  ctx.closePath(); ctx.fill();

  // Nav lights: port red, starboard green, tail strobe double-flash.
  const strobe = (time % 1.15) < 0.05 || ((time + 0.14) % 1.15) < 0.05;
  navLight(ctx, -152, 2, '255,64,54', pal.lamp);
  navLight(ctx, 152, 2, '64,255,140', pal.lamp);
  navLight(ctx, 0, 84, '255,255,255', strobe ? 1 : 0.12);
  navLight(ctx, 0, 40, '255,70,60', 0.35 + 0.65 * Math.max(0, Math.sin(time * 3.4)));

  ctx.restore();
}

function navLight(ctx, x, y, rgb, strength) {
  const r = 13;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${0.85 * strength})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.fillStyle = `rgba(${rgb},${0.55 + 0.45 * strength})`;
  ctx.beginPath(); ctx.arc(x, y, 3.1, 0, Math.PI * 2); ctx.fill();
}
