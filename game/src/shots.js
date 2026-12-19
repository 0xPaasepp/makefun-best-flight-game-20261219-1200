// Staged scenes for the entry screenshots (?shot=cover|ring|landing|dusk).
// Each one parks the Petrel in a real mission moment — same renderer, same
// HUD, same physics state — so the shots are honest renders of the game,
// composed to read at thumbnail size: aircraft big, terrain recognisable,
// ring or runway obvious, instruments lit.

export const SHOT_NAMES = ['cover', 'ring', 'landing', 'dusk'];

export function shotFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const name = params.get('shot');
  return SHOT_NAMES.includes(name) ? name : null;
}

// Returns { mission, tod, plane: {...overrides}, run: {...overrides} }.
export function stageShot(name) {
  switch (name) {
    case 'cover': // Chase view over Kala Bay: runway below, ring ahead,
      // Mount Serin on the left horizon, morning light.
      return {
        mission: 0, tod: 0.12,
        plane: {
          x: -435, y: 150, z: -172, heading: Math.PI / 2 - 0.01,
          pitch: 0.015, roll: -0.15, speed: 67, throttle: 0.74,
          fuel: 88, hull: 100, vspeed: 1.2, windX: 3.1, windZ: -1.6, gForce: 1.01,
        },
        run: { index: 0, score: 0, time: 17 },
      };
    case 'ring': // Banking toward the crater ring over Mount Serin.
      return {
        mission: 0, tod: 0.34,
        plane: {
          x: 2335, y: 598, z: 1742, heading: Math.PI / 4 + 0.06,
          pitch: 0.03, roll: 0.44, speed: 76, throttle: 0.82,
          fuel: 71, hull: 96, vspeed: 3.8, windX: -2.4, windZ: 2.8, gForce: 1.11,
        },
        run: { index: 3, score: 1960, time: 78 },
      };
    case 'landing': // Golden-hour final: threshold, approach lights, PAPI.
      return {
        mission: 2, tod: 0.55,
        plane: {
          x: -645, y: 74, z: -60, heading: Math.PI / 2 + 0.04,
          pitch: -0.05, roll: 0.07, speed: 44, throttle: 0.3,
          fuel: 64, hull: 100, vspeed: -2.4, windX: 1.8, windZ: 2.6, gForce: 1.0,
        },
        run: { index: 0, score: 0, time: 43 },
      };
    case 'dusk': // Rescue beacon over lamp-lit Brinehaven at dusk.
      return {
        mission: 1, tod: 0.94,
        plane: {
          x: -1022, y: 152, z: -1082, heading: 0.94,
          pitch: -0.02, roll: -0.24, speed: 59, throttle: 0.66,
          fuel: 79, hull: 100, vspeed: -1.1, windX: -3.4, windZ: 1.2, gForce: 1.03,
        },
        run: { index: 0, score: 0, time: 38 },
      };
    default:
      return null;
  }
}
