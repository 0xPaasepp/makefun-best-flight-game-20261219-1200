// Keyboard + mouse controls. Arrows / A,D bank and pitch, W/S work the
// throttle, Shift boosts, X is the air-brake, Space drops cargo, and
// holding the mouse steers toward the cursor like a stick.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, down: false, seen: false };
    this.pressed = new Set(); // one-shot actions, consumed by main
    canvas.addEventListener('keydown', () => {});
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (!e.repeat) this.pressed.add(k);
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      this.mouse.y = ((e.clientY - r.top) / r.height) * 2 - 1;
      this.mouse.seen = true;
    });
    canvas.addEventListener('pointerdown', (e) => { this.mouse.down = true; this.pressed.add('pointer'); });
    window.addEventListener('pointerup', () => { this.mouse.down = false; });
    canvas.addEventListener('wheel', (e) => {
      this.wheelThrottle = (this.wheelThrottle || 0) - Math.sign(e.deltaY) * 0.06;
      e.preventDefault();
    }, { passive: false });
  }

  wasPressed(k) {
    if (this.pressed.has(k)) { this.pressed.delete(k); return true; }
    return false;
  }
  clearPressed() { this.pressed.clear(); }

  // Translate held keys / mouse into the physics control struct.
  controls() {
    const k = this.keys;
    let pitchIn = 0, rollIn = 0, throttleIn = 0;
    if (k.has('arrowup')) pitchIn -= 1;    // push: nose down
    if (k.has('arrowdown')) pitchIn += 1;  // pull: nose up
    if (k.has('arrowleft') || k.has('a')) rollIn -= 1;
    if (k.has('arrowright') || k.has('d')) rollIn += 1;
    if (k.has('w')) throttleIn += 1;
    if (k.has('s')) throttleIn -= 1;
    if (this.mouse.down && this.mouse.seen) {
      rollIn += this.mouse.x * 1.15;
      pitchIn += -this.mouse.y * 0.9;
    }
    if (this.wheelThrottle) {
      throttleIn += this.wheelThrottle * 8;
      this.wheelThrottle = 0;
    }
    const clamp1 = (v) => Math.max(-1, Math.min(1, v));
    return {
      pitchIn: clamp1(pitchIn),
      rollIn: clamp1(rollIn),
      throttleIn: clamp1(throttleIn),
      boost: k.has('shift'),
      brake: k.has('x') || k.has('control'),
    };
  }
}

export const HELP_LINES = [
  ['↑ ↓', 'pitch (push / pull)'],
  ['← →  or  A D', 'bank — bank is what turns you'],
  ['W / S', 'throttle up / down'],
  ['SHIFT', 'boost (burns fuel fast)'],
  ['X', 'air-brake'],
  ['SPACE', 'drop cargo (rescue mission)'],
  ['MOUSE hold', 'steer toward the cursor'],
  ['P', 'pause        R  restart        M  mute'],
  ['1 2 3 4', 'pick a mission from the menu'],
];
