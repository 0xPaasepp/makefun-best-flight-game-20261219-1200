// Flight model for the Petrel K-7: throttle and turn discipline matter.
// Bank makes the turn, pitch trades speed for height, the wing stalls if
// you get greedy, gusts shove you off the centreline and the fuel gauge
// turns every sortie into a decision. Pure state in, state out.

import { WORLD, PLANE, clamp, lerp, angleDelta } from './config.js';
import { terrainHeight, onRunway, RUNWAY, THERMALS } from './world.js';

export function newPlaneState() {
  return {
    x: -1500, y: 260, z: 0, heading: Math.PI / 2, pitch: 0, roll: 0,
    speed: 58, throttle: 0.62, vspeed: 0, fuel: PLANE.fuelCapacity,
    hull: PLANE.hullMax, grounded: false, crashed: false, engineOut: false,
    stall: false, buffet: 0, gForce: 1, windX: 0, windZ: 0, lift: 0,
    touchdown: null, propAngle: 0, gearDown: true,
  };
}

// controls: { pitchIn, rollIn, throttleIn, boost, brake } each -1..1 / bool.
export function stepFlight(p, controls, dt, time) {
  if (p.crashed) { p.speed = Math.max(0, p.speed - 30 * dt); return; }
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);

  // --- throttle, fuel, engine -------------------------------------------
  p.throttle = clamp(p.throttle + controls.throttleIn * 0.55 * dt, 0, 1);
  const burn = (0.22 + p.throttle * 1.15) * (controls.boost ? 3.1 : 1);
  if (!p.grounded || p.throttle > 0.05) p.fuel = Math.max(0, p.fuel - burn * dt * 0.55);
  p.engineOut = p.fuel <= 0;
  const thrust = p.engineOut ? 0
    : p.throttle * 21 * (controls.boost ? PLANE.boostThrust : 1);

  // --- attitude ----------------------------------------------------------
  const authority = clamp(p.speed / 46, 0.25, 1.25); // controls bite with airflow
  const targetRoll = controls.rollIn * 1.12;          // ~64 degrees max bank
  p.roll += (targetRoll - p.roll) * Math.min(1, dt * 3.4);
  if (!p.grounded) {
    p.pitch += controls.pitchIn * 0.62 * authority * dt;
    // Stability: the Petrel gently seeks level flight hands-off.
    p.pitch += (0 - p.pitch) * dt * 0.35;
    p.pitch = clamp(p.pitch, -0.72, 0.62);
  } else {
    p.pitch += (0.015 - p.pitch) * Math.min(1, dt * 5);
    p.roll += (0 - p.roll) * Math.min(1, dt * 5);
  }

  // Stall: below stall speed (worse in a steep bank) the nose drops and
  // the airframe buffets until speed is back.
  const stallAt = WORLD.stallSpeed / Math.sqrt(Math.max(0.35, Math.cos(p.roll)));
  p.stall = !p.grounded && p.speed < stallAt;
  p.buffet = lerp(p.buffet, p.stall ? 1 : 0, Math.min(1, dt * 4));
  if (p.stall) p.pitch -= dt * 0.55;

  // --- speed: thrust vs drag vs gravity along the flight path ------------
  const dragK = 0.0038 * (controls.brake ? PLANE.brakeDrag : 1)
    * (1 + Math.abs(p.roll) * 0.55); // turning costs energy
  const accel = thrust - dragK * p.speed * p.speed
    - WORLD.gravity * Math.sin(p.pitch) * 1.55;
  p.speed = clamp(p.speed + accel * dt, 0, WORLD.maxSpeed);
  if (p.grounded) {
    const rolling = p.throttle * 13 - 0.012 * p.speed * p.speed - 1.6;
    p.speed = clamp(p.speed + rolling * dt, 0, 88);
  }

  // --- turn: bank angle and speed set the rate, like the real thing ------
  if (!p.grounded && p.speed > 8) {
    const turnRate = WORLD.gravity * Math.tan(clamp(p.roll, -1.25, 1.25)) / p.speed;
    p.heading += turnRate * dt;
    p.gForce = 1 / Math.max(0.3, Math.cos(p.roll));
  } else if (p.grounded) {
    p.heading += controls.rollIn * dt * clamp(p.speed / 26, 0, 1) * 0.5; // nosewheel steering
    p.gForce = 1;
  }

  // --- wind gusts and thermals -------------------------------------------
  p.windX = Math.sin(time * 0.13) * 3.4 + Math.sin(time * 0.71 + 2) * 1.7;
  p.windZ = Math.cos(time * 0.09 + 1) * 3.0 + Math.sin(time * 0.53) * 1.4;
  p.lift = 0;
  for (const t of THERMALS) {
    const d = Math.hypot(p.x - t.x, p.z - t.z);
    if (d < t.r && p.y < 820) p.lift += t.lift * (1 - d / t.r);
  }

  // --- integrate position --------------------------------------------------
  const horiz = p.speed * Math.cos(p.pitch);
  p.vspeed = p.grounded ? 0 : p.speed * Math.sin(p.pitch) + p.lift
    - (p.stall ? 7.5 : 0);
  p.x += (fx * horiz + p.windX) * dt;
  p.z += (fz * horiz + p.windZ) * dt;
  p.y += p.vspeed * dt;
  if (p.y > WORLD.ceiling) { p.y = WORLD.ceiling; p.pitch = Math.min(p.pitch, 0); }
  p.propAngle += dt * (6 + p.throttle * 46) * (p.engineOut ? 0.12 : 1);

  // --- ground contact ------------------------------------------------------
  const ground = terrainHeight(p.x, p.z);
  const gearY = ground + 2.1;
  if (p.y <= gearY) {
    const sink = -p.vspeed;
    const onStrip = onRunway(p.x, p.z, 4) && ground > 8;
    const aligned = Math.abs(angleDelta(p.heading, RUNWAY.heading)) < 0.35
      || Math.abs(angleDelta(p.heading, RUNWAY.heading + Math.PI)) < 0.35;
    if (!p.grounded) {
      // First touch: judge it. Gentle + aligned + on the strip = landing.
      p.touchdown = {
        sink, speed: p.speed, onStrip, aligned,
        centreline: Math.abs(p.z - RUNWAY.cz),
        x: p.x, time,
      };
      const gentle = sink < 4.6 && Math.abs(p.roll) < 0.32;
      if (onStrip && aligned && gentle && p.speed < 78) {
        p.grounded = true; p.y = gearY; p.vspeed = 0;
      } else if (sink < 7.5 && p.speed < 60 && Math.abs(p.roll) < 0.5) {
        // Rough arrival: bounce, bend something, stay flyable.
        p.y = gearY + 1.5; p.pitch = Math.max(p.pitch, 0.06);
        p.speed *= 0.82; p.hull -= 12 + sink * 3.2;
        p.touchdown.rough = true;
      } else {
        p.crashed = true; p.y = gearY; p.hull = Math.min(p.hull, 18);
        p.touchdown.crash = true;
      }
    } else {
      p.y = gearY;
      if (!onStrip && p.speed > 24) { // ran off the strip at speed
        p.hull -= dt * 26;
        p.speed = Math.max(0, p.speed - 16 * dt);
        if (p.hull <= 0) { p.crashed = true; }
      }
      if (p.speed < 3 && p.throttle < 0.08) p.speed = 0;
    }
  } else if (p.grounded && p.speed > 34 && p.pitch > 0.05) {
    p.grounded = false; // rotated off the strip
    p.touchdown = null;
  }
  // Terrain scrape in a steep bank at low height.
  if (!p.grounded && !p.crashed && p.y - ground < 7 && Math.abs(p.roll) > 0.85) {
    p.hull -= dt * 30;
    if (p.hull <= 0) p.crashed = true;
  }
  p.hull = clamp(p.hull, 0, PLANE.hullMax);
}

// Human verdict for a touchdown, used by the landing mission and debrief.
export function touchdownVerdict(td) {
  if (!td) return { label: 'NO TOUCHDOWN', score: 0 };
  if (td.crash) return { label: 'CRASHED', score: 0 };
  if (!td.onStrip) return { label: 'OFF THE STRIP', score: 120 };
  let score = 1000;
  score -= Math.max(0, td.sink - 0.8) * 130;          // sink rate
  score -= Math.max(0, td.speed - 38) * 9;            // too hot
  score -= td.centreline * 11;                        // centreline
  score -= Math.max(0, Math.abs(td.x) - 190) * 0.8;  // long / short
  if (td.rough) score -= 260;
  score = Math.max(60, Math.round(score));
  const label = score > 880 ? 'GREASED IT' : score > 680 ? 'SMOOTH ARRIVAL'
    : score > 460 ? 'FIRM BUT FAIR' : 'ROUGH — CHECK THE GEAR';
  return { label, score };
}
