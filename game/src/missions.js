// The sortie board: three missions with different goals plus free flight.
// 1 Serin Slalom   — thread eight glowing rings around the volcano.
// 2 Brinehaven Mercy — low passes over three rescue beacons at dusk, then
//                      drop the cargo crate on the quay target.
// 3 Kala Bay Final — one approach, one landing, judged on the touchdown.
// 4 Free Flight    — the whole archipelago, no orders.

import { clamp, angleDelta } from './config.js';
import { terrainHeight, RUNWAY } from './world.js';
import { touchdownVerdict } from './flight-physics.js';

const ring = (x, y, z, headingDeg, r = 36) => ({ x, y, z, r, heading: headingDeg * Math.PI / 180 });

export const MISSIONS = [
  {
    id: 'slalom', title: 'SERIN SLALOM', tod: 0.12, par: 165,
    brief: 'Thread 8 rings: out over Kala Bay, around Mount Serin, home again.',
    start: { x: -1050, y: 185, z: 0, heading: Math.PI / 2, speed: 64, throttle: 0.72 },
    rings: [
      ring(240, 190, 0, 90), ring(1450, 240, 720, 55), ring(2080, 360, 1520, 40),
      ring(2750, 652, 2150, 90, 44), ring(3450, 420, 1480, 140),
      ring(3620, 270, 260, 185), ring(2550, 215, -720, 235), ring(880, 175, -520, 275),
    ],
  },
  {
    id: 'mercy', title: 'BRINEHAVEN MERCY', tod: 0.94, par: 240,
    brief: 'Dusk rescue: buzz 3 beacons low, then drop cargo on the quay target.',
    start: { x: -1750, y: 320, z: -350, heading: Math.PI / 2.6, speed: 60, throttle: 0.68 },
    beacons: [
      { x: -540, y: 96, z: -740, name: 'BRINEHAVEN QUAY' },
      { x: -2150, y: 128, z: 1050, name: 'PELL LIGHT' },
      { x: -1050, y: 74, z: -1550, name: 'CRAB CAY' },
    ],
    dropZone: { x: -395, z: -905, r: 85 },
  },
  {
    id: 'final', title: 'KALA BAY FINAL', tod: 0.55, par: 95,
    brief: 'Golden-hour arrival: land on runway 09 and stop on the strip.',
    start: { x: -2150, y: 255, z: 130, heading: Math.PI / 2 - 0.06, speed: 56, throttle: 0.42 },
  },
  {
    id: 'free', title: 'FREE FLIGHT', tod: 0.3, par: 0,
    brief: 'No orders. Chase thermals over the crater, buzz the lighthouse.',
    start: { x: -1050, y: 260, z: -500, heading: Math.PI / 2.4, speed: 62, throttle: 0.66 },
  },
];

export class MissionRun {
  constructor(def) {
    this.def = def;
    this.index = 0;          // current ring / beacon
    this.score = 0;
    this.time = 0;
    this.done = false;
    this.failed = false;
    this.verdict = '';
    this.message = '';
    this.messageUntil = 0;
    this.cargo = null;       // {x,y,z,vx,vy,vz,landed}
    this.cargoDropped = false;
    this.landedAt = null;
    this.bestCombo = 0;
  }

  say(text, now, hold = 3.2) { this.message = text; this.messageUntil = now + hold; }

  objective() {
    const d = this.def;
    if (this.done) return this.verdict;
    if (d.id === 'slalom') return `RING ${this.index + 1} OF ${d.rings.length} — THREAD THE GLOW`;
    if (d.id === 'mercy') {
      if (this.index < d.beacons.length) return `RESCUE BEACON: ${d.beacons[this.index].name} — PASS LOW`;
      if (!this.cargoDropped) return 'DROP CARGO ON THE QUAY TARGET — SPACE';
      return 'CARGO AWAY — WATCH IT DOWN';
    }
    if (d.id === 'final') return 'LAND ON RUNWAY 09 — GENTLE, SLOW, CENTRED';
    return 'FREE FLIGHT — EXPLORE THE ARCHIPELAGO';
  }

  // Where the guidance arrow points, or null.
  target() {
    const d = this.def;
    if (this.done) return null;
    if (d.id === 'slalom') return d.rings[this.index] || null;
    if (d.id === 'mercy') {
      if (this.index < d.beacons.length) return d.beacons[this.index];
      if (!this.cargoDropped) return { x: d.dropZone.x, y: 20, z: d.dropZone.z };
      return null;
    }
    if (d.id === 'final') return { x: RUNWAY.x0 + 190, y: RUNWAY.elev + 6, z: 0 };
    return null;
  }

  stars() {
    if (this.failed) return 0;
    const s = this.score;
    if (this.def.id === 'slalom') return s > 5200 ? 3 : s > 3600 ? 2 : 1;
    if (this.def.id === 'mercy') return s > 3400 ? 3 : s > 2300 ? 2 : 1;
    if (this.def.id === 'final') return s > 880 ? 3 : s > 640 ? 2 : 1;
    return 1;
  }

  finish(verdict, failed = false) {
    this.done = true;
    this.failed = failed;
    this.verdict = verdict;
    if (!failed && this.def.par) {
      const timeBonus = Math.max(0, Math.round((this.def.par - this.time) * 6));
      this.score += timeBonus;
    }
  }

  // fx: { ring(x,y,z), beacon(), cargo(), splash(x,y,z), thud(), fanfare() }
  update(plane, dt, now, fx, dropPressed) {
    if (this.done) return;
    this.time += dt;
    const d = this.def;

    if (plane.crashed) {
      this.finish(d.id === 'final' ? 'CRASHED ON ARRIVAL' : 'DOWN — KITE-7 IS SWIMMING', true);
      fx.thud();
      return;
    }
    if (plane.fuel <= 0 && plane.grounded) {
      this.finish('OUT OF FUEL — TOWED HOME', true);
      return;
    }

    if (d.id === 'slalom') {
      const r = d.rings[this.index];
      if (r) {
        const dist = Math.hypot(plane.x - r.x, plane.y - r.y, plane.z - r.z);
        if (dist < r.r) {
          const centre = 1 - dist / r.r;
          const pts = Math.round(320 + centre * 480);
          this.score += pts;
          this.say(centre > 0.72 ? `DEAD CENTRE +${pts}` : `RING ${this.index + 1} +${pts}`, now);
          fx.ring(r.x, r.y, r.z);
          this.index++;
          if (this.index >= d.rings.length) {
            this.score += Math.round(plane.hull * 4 + plane.fuel * 3);
            this.finish('SLALOM COMPLETE — THE VOLCANO SALUTES YOU');
            fx.fanfare();
          }
        }
      }
    }

    if (d.id === 'mercy') {
      const b = d.beacons[this.index];
      if (b) {
        const horiz = Math.hypot(plane.x - b.x, plane.z - b.z);
        if (horiz < 150 && plane.y < b.y + 115) {
          this.score += 650;
          this.say(`${b.name} ANSWERED +650`, now);
          fx.beacon();
          this.index++;
          if (this.index >= d.beacons.length) this.say('ALL BEACONS LIT — CARGO RUN NEXT', now, 4);
        }
      } else if (!this.cargoDropped && dropPressed && !plane.grounded) {
        this.cargoDropped = true;
        this.cargo = {
          x: plane.x, y: plane.y - 3, z: plane.z,
          vx: Math.sin(plane.heading) * plane.speed * 0.92,
          vy: plane.vspeed, vz: Math.cos(plane.heading) * plane.speed * 0.92,
          landed: false,
        };
        this.say('CARGO AWAY!', now);
        fx.cargo();
      }
      if (this.cargo && !this.cargo.landed) {
        const c = this.cargo;
        c.vy -= 9.81 * dt * 0.62; // parachute
        c.vx *= Math.exp(-0.55 * dt); c.vz *= Math.exp(-0.55 * dt);
        c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
        const ground = Math.max(0, terrainHeight(c.x, c.z));
        if (c.y <= ground + 1.5) {
          c.landed = true; c.y = ground + 1.5;
          const miss = Math.hypot(c.x - d.dropZone.x, c.z - d.dropZone.z);
          const pts = miss < 26 ? 1400 : miss < d.dropZone.r
            ? Math.round(1400 - (miss / d.dropZone.r) * 800) : 150;
          this.score += pts + Math.round(plane.hull * 3);
          fx.splash(c.x, c.y, c.z);
          this.finish(miss < 26 ? 'BULLSEYE ON THE QUAY' : miss < d.dropZone.r
            ? 'CARGO DELIVERED TO BRINEHAVEN' : 'CARGO IN THE HARBOUR — FISHERMEN WILL FETCH IT');
          fx.fanfare();
        }
      }
    }

    if (d.id === 'final') {
      if (plane.grounded && plane.touchdown && !this.landedAt) {
        this.landedAt = now;
        const v = touchdownVerdict(plane.touchdown);
        this.score = v.score;
        this.say(`${v.label} — ROLL OUT AND STOP`, now, 4.5);
        fx.thud();
      }
      if (this.landedAt && plane.speed < 1.5) {
        this.score += Math.round(plane.hull * 1.2);
        this.finish(`ARRIVED AT KALA BAY — ${touchdownVerdict(plane.touchdown).label}`);
        fx.fanfare();
      }
      if (!plane.grounded && plane.x > RUNWAY.x1 + 650 && plane.y < 90) {
        this.finish('OVERSHOT INTO THE BAY', true);
      }
    }

    if (d.id === 'free') {
      this.score = Math.round(this.time * 4 + Math.max(0, plane.y - 200) * 0.4);
    }
  }
}

// Bearing helper for the HUD guidance arrow.
export function bearingTo(plane, target) {
  const want = Math.atan2(target.x - plane.x, target.z - plane.z);
  return angleDelta(plane.heading, want);
}
export { clamp };
