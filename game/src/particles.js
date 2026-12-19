// World-space particles: wingtip contrails, touchdown dust, spray off the
// sea, cargo-drop streamers and the crash burst. One pool, drawn as soft
// projected discs sorted with the rest of the scene by main.

export class Particles {
  constructor() { this.list = []; }

  spawn(x, y, z, vx, vy, vz, life, size, colour, drag = 0.6, rise = 0, alphaMul = 1) {
    if (this.list.length > 900) this.list.splice(0, this.list.length - 900);
    this.list.push({ x, y, z, vx, vy, vz, life, age: 0, size, colour, drag, rise, alphaMul });
  }

  // Twin contrails streaming off the wingtips at speed / in hard turns.
  contrail(plane, dt) {
    if (plane.speed < 44 || plane.grounded) return;
    const rx = Math.cos(plane.heading), rz = -Math.sin(plane.heading);
    const rate = plane.speed > 78 || Math.abs(plane.roll) > 0.55 ? 3 : 1;
    for (let i = 0; i < rate; i++) {
      for (const side of [-1, 1]) {
        this.spawn(
          plane.x + rx * side * 7.4, plane.y - 0.2, plane.z + rz * side * 7.4,
          -Math.sin(plane.heading) * 2, -0.4, -Math.cos(plane.heading) * 2,
          1.5 + Math.random() * 0.8, 0.62, [255, 255, 255], 0.4, 0.5, 0.38,
        );
      }
    }
  }

  dust(x, y, z, strength) {
    const n = Math.round(14 + strength * 26);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = 4 + Math.random() * 13 * strength;
      this.spawn(x, y + 0.6, z, Math.cos(a) * r, 2 + Math.random() * 6 * strength,
        Math.sin(a) * r, 0.9 + Math.random() * 1.1, 2.2 + Math.random() * 2.6,
        [214, 196, 158], 1.6, 1.2);
    }
  }

  crashBurst(x, y, z) {
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2, r = 6 + Math.random() * 26;
      const fire = Math.random() < 0.45;
      this.spawn(x, y + 1, z, Math.cos(a) * r, 4 + Math.random() * 15,
        Math.sin(a) * r, 1 + Math.random() * 1.8, 2.4 + Math.random() * 3.4,
        fire ? [255, 140, 48] : [70, 66, 70], 1.1, 2.4);
    }
  }

  sparkle(x, y, z) { // ring-clear celebration
    for (let i = 0; i < 34; i++) {
      const a = Math.random() * Math.PI * 2, r = 8 + Math.random() * 20;
      this.spawn(x, y, z, Math.cos(a) * r, Math.sin(a) * r * 0.6, (Math.random() - 0.5) * 14,
        0.8 + Math.random() * 0.7, 1.5, [120, 255, 210], 1.8, 0);
    }
  }

  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.age += dt;
      if (p.age >= p.life) { this.list.splice(i, 1); continue; }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vz *= d; p.vy = p.vy * d + p.rise * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
  }

  // Draw with the camera projector main provides: project(x,y,z) ->
  // {sx, sy, scale, depth} or null when behind.
  draw(ctx, project) {
    const items = [];
    for (const p of this.list) {
      const pr = project(p.x, p.y, p.z);
      if (pr && pr.depth < 2600) items.push([pr.depth, p, pr]);
    }
    items.sort((a, b) => b[0] - a[0]);
    for (const [, p, pr] of items) {
      const t = p.age / p.life;
      const r = Math.max(0.7, p.size * pr.scale * (0.6 + t * 1.5));
      const alpha = 0.42 * (p.alphaMul || 1) * (1 - t) * Math.min(1, p.age * 6);
      ctx.fillStyle = `rgba(${p.colour[0]},${p.colour[1]},${p.colour[2]},${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(pr.sx, pr.sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
