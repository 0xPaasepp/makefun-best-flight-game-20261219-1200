// Chase camera and the perspective projector every renderer shares.
// The camera trails behind and above the Petrel, lagging the heading a
// touch so turns feel flown, banking only part-way so the horizon stays
// readable, and widening its field of view as speed builds.

import { clamp, lerp, angleDelta } from './config.js';
import { terrainHeight } from './world.js';

export class ChaseCamera {
  constructor() {
    this.x = 0; this.y = 200; this.z = 0;
    this.heading = 0; this.pitch = 0; this.roll = 0;
    this.fov = 1.18; // radians, vertical-ish scale factor
    this.shake = 0;
    this.snapped = false;
  }

  snapTo(plane) {
    this.heading = plane.heading;
    this.pitch = plane.pitch * 0.55 - 0.012;
    this.roll = plane.roll * 0.38;
    this.place(plane, 1);
    this.snapped = true;
  }

  place(plane, blend) {
    const back = 27 + plane.speed * 0.085;     // pull back as speed builds
    const up = 5.4 + Math.max(0, -plane.pitch) * 9;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const tx = plane.x - fx * back;
    const tz = plane.z - fz * back;
    const ty = plane.y + up - Math.sin(this.pitch) * back * 0.35;
    this.x = lerp(this.x, tx, blend);
    this.y = lerp(this.y, ty, blend);
    this.z = lerp(this.z, tz, blend);
    // Never bury the camera in a hillside.
    const floor = terrainHeight(this.x, this.z) + 3.2;
    if (this.y < floor) this.y = floor;
  }

  update(plane, dt, time) {
    if (!this.snapped) this.snapTo(plane);
    const turnLag = 1 - Math.exp(-dt * 3.1);
    this.heading += angleDelta(this.heading, plane.heading) * turnLag;
    const targetPitch = plane.pitch * 0.58 - 0.012 + clamp(plane.vspeed * 0.0016, -0.05, 0.05);
    this.pitch += (targetPitch - this.pitch) * (1 - Math.exp(-dt * 3.6));
    this.roll += (plane.roll * 0.38 - this.roll) * (1 - Math.exp(-dt * 3.2));
    this.place(plane, 1 - Math.exp(-dt * 7.5));
    // Buffet and crash shake, decaying.
    this.shake = Math.max(plane.buffet * 0.5, this.shake - dt * 1.8);
    if (this.shake > 0.01) {
      this.y += Math.sin(time * 47) * this.shake * 0.35;
      this.x += Math.sin(time * 39 + 1) * this.shake * 0.22;
    }
    const targetFov = 1.14 + clamp((plane.speed - 55) / 240, 0, 0.22);
    this.fov += (targetFov - this.fov) * Math.min(1, dt * 2.5);
  }
}

// Projects world points to screen. Basis: right / up / forward, with the
// camera roll applied so the world tilts against the bank.
export class Projector {
  constructor(cam, width, height) {
    this.cam = cam;
    this.w = width; this.h = height;
    this.cx = width / 2; this.cy = height * 0.46;
    this.focal = (height / 2) / Math.tan(cam.fov / 2);
    const sh = Math.sin(cam.heading), ch = Math.cos(cam.heading);
    const sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
    this.fwd = [sh * cp, sp, ch * cp];
    this.right0 = [ch, 0, -sh];
    this.up0 = [-sh * sp, cp, -ch * sp];
    const cr = Math.cos(cam.roll), sr = Math.sin(cam.roll);
    this.right = this.right0.map((v, i) => v * cr + this.up0[i] * sr);
    this.up = this.up0.map((v, i) => v * cr - this.right0[i] * sr);
  }

  // World -> camera space [x right, y up, z depth].
  toCam(x, y, z) {
    const dx = x - this.cam.x, dy = y - this.cam.y, dz = z - this.cam.z;
    return [
      dx * this.right[0] + dy * this.right[1] + dz * this.right[2],
      dx * this.up[0] + dy * this.up[1] + dz * this.up[2],
      dx * this.fwd[0] + dy * this.fwd[1] + dz * this.fwd[2],
    ];
  }

  // Camera space -> screen, or null behind the near plane.
  camToScreen(c) {
    if (c[2] < 2.2) return null;
    const s = this.focal / c[2];
    return { sx: this.cx + c[0] * s, sy: this.cy - c[1] * s, scale: s, depth: c[2] };
  }

  project(x, y, z) { return this.camToScreen(this.toCam(x, y, z)); }

  // Clip a camera-space polygon against the near plane, then project it.
  // Returns screen points [[sx,sy],...] or null when nothing survives.
  clipProject(poly, near = 3) {
    let pts = poly;
    // Fast reject: everything behind.
    if (pts.every((p) => p[2] < near)) return null;
    if (pts.some((p) => p[2] < near)) {
      const out = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if (a[2] >= near) out.push(a);
        if ((a[2] >= near) !== (b[2] >= near)) {
          const t = (near - a[2]) / (b[2] - a[2]);
          out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near]);
        }
      }
      pts = out;
      if (pts.length < 3) return null;
    }
    const screen = [];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of pts) {
      const s = this.focal / p[2];
      const sx = this.cx + p[0] * s, sy = this.cy - p[1] * s;
      screen.push([sx, sy]);
      if (sx < minX) minX = sx; if (sx > maxX) maxX = sx;
      if (sy < minY) minY = sy; if (sy > maxY) maxY = sy;
    }
    if (maxX < -40 || minX > this.w + 40 || maxY < -40 || minY > this.h + 40) return null;
    return screen;
  }
}

export function tracePoly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}
