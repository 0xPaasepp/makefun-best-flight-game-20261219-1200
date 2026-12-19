// All sound is synthesised in code: a puttering engine whose pitch follows
// the throttle, wind rush that grows with airspeed, a stall horn, and
// little chimes for rings, beacons and verdicts. No audio files, mutable.

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.started = false;
  }

  // Browsers require a gesture; main calls this on first key / click.
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, plus a sub thump.
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 620;
    this.oscA = ctx.createOscillator(); this.oscA.type = 'sawtooth';
    this.oscB = ctx.createOscillator(); this.oscB.type = 'square';
    const gB = ctx.createGain(); gB.gain.value = 0.35;
    this.oscA.connect(lp); this.oscB.connect(gB); gB.connect(lp);
    lp.connect(this.engineGain); this.engineGain.connect(this.master);
    this.oscA.start(); this.oscB.start();
    this.engineFilter = lp;

    // Wind: looping filtered noise.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { // pinkish
      const white = Math.random() * 2 - 1;
      last = last * 0.94 + white * 0.06;
      data[i] = last * 3.2;
    }
    this.windSrc = ctx.createBufferSource();
    this.windSrc.buffer = buf; this.windSrc.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    this.windSrc.connect(bp); bp.connect(this.windGain); this.windGain.connect(this.master);
    this.windSrc.start();
    this.windFilter = bp;
    this.started = true;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  // Called every frame with the plane state.
  update(plane, flying) {
    if (!this.ctx || !this.started) return;
    const t = this.ctx.currentTime;
    const rpm = plane.engineOut ? 0.06 : 0.25 + plane.throttle * 0.95;
    const freq = 52 + rpm * 118;
    this.oscA.frequency.setTargetAtTime(freq, t, 0.06);
    this.oscB.frequency.setTargetAtTime(freq * 0.5 + 2, t, 0.06);
    this.engineFilter.frequency.setTargetAtTime(340 + rpm * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(flying ? 0.05 + plane.throttle * 0.075 : 0, t, 0.12);
    const wind = Math.min(0.22, Math.max(0, (plane.speed - 24)) * 0.0026);
    this.windGain.gain.setTargetAtTime(flying ? wind : 0, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(420 + plane.speed * 9, t, 0.2);
  }

  blip(freq, dur = 0.16, type = 'sine', gain = 0.16, when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator(); osc.type = type; osc.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.05);
  }

  ringChime() { this.blip(880, 0.22, 'sine', 0.18); this.blip(1318, 0.3, 'sine', 0.14, 0.07); }
  beaconPing() { this.blip(1174, 0.18, 'triangle', 0.16); this.blip(1568, 0.26, 'triangle', 0.12, 0.09); }
  cargoAway() { this.blip(392, 0.2, 'triangle', 0.14); this.blip(587, 0.28, 'triangle', 0.12, 0.12); }
  stallHorn() { this.blip(740, 0.14, 'square', 0.05); }
  thud() { this.blip(64, 0.34, 'sine', 0.34); this.blip(48, 0.42, 'triangle', 0.26, 0.02); }
  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => this.blip(f, 0.34, 'triangle', 0.15, i * 0.13));
  }
  uiClick() { this.blip(660, 0.07, 'triangle', 0.08); }
}
