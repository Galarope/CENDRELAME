// Procedural sound effects and music using WebAudio — no asset files needed.

type Wave = OscillatorType;

const SCALES: number[][] = [
  [0, 3, 5, 7, 10, 12, 15], // catacombes : mineur pentatonique
  [0, 1, 4, 5, 7, 8, 11], // fournaise : phrygien dominant
  [0, 2, 3, 7, 9, 12, 14], // abysses : dorien, flottant
  [0, 2, 5, 7, 9, 12, 14], // givre : pentatonique suspendue
  [0, 2, 3, 7, 8, 12, 14], // citadelle : mineur harmonique-ish
];
const ROOTS = [45, 40, 43, 47, 50]; // A2, E2, G2, B2, D3 (midi)

const SETTINGS_KEY = 'cendrelame.settings';
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

class Audio {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private noiseBuf!: AudioBuffer;
  private last = new Map<string, number>();
  muted = false;
  musicOn = true;
  /** player volumes, 0..1 (saved) */
  musicVol = 0.8;
  sfxVol = 0.8;

  constructor() {
    try {
      const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as { music?: unknown; sfx?: unknown; muted?: unknown };
      const v = (x: unknown, d: number) => (typeof x === 'number' && isFinite(x) ? Math.max(0, Math.min(1, x)) : d);
      this.musicVol = v(s.music, 0.8);
      this.sfxVol = v(s.sfx, 0.8);
      this.muted = s.muted === true;
    } catch { /* defaults */ }
  }

  private saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ music: this.musicVol, sfx: this.sfxVol, muted: this.muted })); } catch { /* ignore */ }
  }

  /** 80 % is the original mix; 100 % is a bit louder. */
  private busLevels() { return { music: 0.4 * this.musicVol, sfx: 1.125 * this.sfxVol }; }

  setVolumes(music: number, sfx: number) {
    this.musicVol = Math.max(0, Math.min(1, music));
    this.sfxVol = Math.max(0, Math.min(1, sfx));
    this.saveSettings();
    if (!this.ctx) return;
    const l = this.busLevels();
    this.musicBus.gain.setTargetAtTime(l.music, this.ctx.currentTime, 0.03);
    this.sfxBus.gain.setTargetAtTime(l.sfx, this.ctx.currentTime, 0.03);
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.saveSettings();
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.55, this.ctx.currentTime, 0.05);
  }

  get musicPlaying() { return this.seqTimer !== null; }
  private seqTimer: number | null = null;
  private nextNote = 0;
  private step = 0;
  private biome = 0;
  intensity = 0; // 0 calme, 1 combat, 2 boss

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    this.master.connect(comp).connect(this.ctx.destination);
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = this.busLevels().sfx;
    this.sfxBus.connect(this.master);
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = this.busLevels().music;
    this.musicBus.connect(this.master);
    const len = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private tone(freq: number, dur: number, type: Wave, vol: number, slideTo?: number, delay = 0, bus?: GainNode) {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus ?? this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noise(dur: number, vol: number, freq: number, type: BiquadFilterType = 'lowpass', slideTo?: number, delay = 0, bus?: GainNode) {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (slideTo) f.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    f.Q.value = 1.2;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(bus ?? this.sfxBus);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.05);
  }

  play(name: string, vol = 1) {
    if (!this.ctx || this.muted) return;
    const now = performance.now();
    const prev = this.last.get(name) ?? 0;
    if (now - prev < 35) return;
    this.last.set(name, now);
    const v = vol;
    switch (name) {
      case 'swing': this.noise(0.12, 0.25 * v, 1800, 'bandpass', 600); break;
      case 'swingHeavy': this.noise(0.2, 0.35 * v, 1200, 'bandpass', 300); this.tone(140, 0.15, 'sine', 0.15 * v, 60); break;
      case 'hit': this.noise(0.08, 0.4 * v, 2500, 'lowpass', 400); this.tone(180, 0.08, 'square', 0.08 * v, 70); break;
      case 'crit': this.noise(0.1, 0.5 * v, 4000, 'highpass'); this.tone(900, 0.15, 'triangle', 0.15 * v, 1800); break;
      case 'armor': this.tone(1200, 0.12, 'square', 0.08 * v, 800); this.tone(1800, 0.1, 'triangle', 0.08 * v); break;
      case 'dash': this.noise(0.18, 0.25 * v, 600, 'bandpass', 2400); break;
      case 'hurt': this.tone(220, 0.25, 'sawtooth', 0.22 * v, 80); this.noise(0.15, 0.3 * v, 900); break;
      case 'kill': this.tone(300, 0.25, 'triangle', 0.15 * v, 60); this.noise(0.25, 0.25 * v, 1500, 'lowpass', 200); break;
      case 'coin': this.tone(1320, 0.08, 'square', 0.07 * v); this.tone(1980, 0.14, 'square', 0.07 * v, undefined, 0.06); break;
      case 'door': this.tone(110, 0.6, 'sine', 0.25 * v, 220); this.tone(330, 0.6, 'triangle', 0.1 * v, 660, 0.1); break;
      case 'clear': [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.12 * v, undefined, i * 0.08)); break;
      case 'boon': [392, 494, 587, 784, 988].forEach((f, i) => this.tone(f, 0.5, 'sine', 0.12 * v, undefined, i * 0.06)); break;
      case 'explode': this.noise(0.5, 0.6 * v, 1200, 'lowpass', 80); this.tone(90, 0.4, 'sine', 0.35 * v, 30); break;
      case 'shoot': this.tone(700, 0.1, 'square', 0.05 * v, 300); break;
      case 'arrow': this.noise(0.1, 0.25 * v, 3000, 'bandpass', 1200); this.tone(500, 0.06, 'triangle', 0.08 * v, 900); break;
      case 'charge': this.tone(200, 0.45, 'sawtooth', 0.05 * v, 800); break;
      case 'perfect': this.tone(1500, 0.2, 'sine', 0.15 * v, 2200); break;
      case 'spawn': this.tone(80, 0.5, 'sine', 0.15 * v, 160); this.noise(0.4, 0.1 * v, 400, 'bandpass', 1600); break;
      case 'zap': this.noise(0.12, 0.35 * v, 5000, 'highpass'); this.tone(1600, 0.1, 'sawtooth', 0.06 * v, 400); break;
      case 'freeze': this.tone(2400, 0.25, 'sine', 0.08 * v, 1200); this.noise(0.2, 0.15 * v, 6000, 'highpass'); break;
      case 'shatter': this.noise(0.3, 0.35 * v, 7000, 'highpass', 2000); this.tone(3000, 0.2, 'triangle', 0.08 * v, 1500); break;
      case 'burn': this.noise(0.25, 0.18 * v, 800, 'lowpass', 2000); break;
      case 'doom': this.tone(70, 0.6, 'sawtooth', 0.18 * v, 40); this.tone(140, 0.5, 'sine', 0.15 * v, 50); break;
      case 'wind': this.noise(0.35, 0.3 * v, 400, 'bandpass', 3000); break;
      case 'slam': this.noise(0.4, 0.55 * v, 600, 'lowpass', 60); this.tone(60, 0.4, 'sine', 0.4 * v, 30); break;
      case 'heal': [440, 660, 880].forEach((f, i) => this.tone(f, 0.4, 'sine', 0.12 * v, undefined, i * 0.07)); break;
      case 'select': this.tone(660, 0.07, 'triangle', 0.1 * v); break;
      case 'deny': this.tone(150, 0.15, 'square', 0.08 * v, 100); break;
      case 'buy': this.tone(880, 0.1, 'square', 0.07 * v); this.tone(1320, 0.2, 'square', 0.07 * v, undefined, 0.08); break;
      case 'roar': this.noise(1.2, 0.5 * v, 300, 'lowpass', 1200); this.tone(55, 1.2, 'sawtooth', 0.25 * v, 40); break;
      case 'trap': this.tone(900, 0.1, 'square', 0.06 * v); this.noise(0.12, 0.3 * v, 3000, 'highpass'); break;
      case 'pop': this.tone(520, 0.12, 'sine', 0.12 * v, 1100); this.noise(0.08, 0.15 * v, 2200, 'bandpass'); break;
      case 'splash': this.noise(0.35, 0.3 * v, 1400, 'lowpass', 300); this.tone(240, 0.2, 'sine', 0.1 * v, 90); break;
      case 'break': this.noise(0.2, 0.3 * v, 2500, 'bandpass', 800); break;
      case 'revive': [220, 330, 440, 660, 880].forEach((f, i) => this.tone(f, 0.7, 'sine', 0.14 * v, undefined, i * 0.1)); break;
      case 'death': this.tone(200, 1.5, 'sawtooth', 0.2 * v, 40); this.noise(1.2, 0.3 * v, 600, 'lowpass', 60); break;
    }
  }

  // ---------- Music: a small lookahead step sequencer ----------
  startMusic(biome: number) {
    this.ensure();
    if (!this.ctx) return;
    this.biome = biome;
    if (this.seqTimer !== null) return;
    this.nextNote = this.ctx.currentTime + 0.1;
    this.step = 0;
    this.seqTimer = window.setInterval(() => this.schedule(), 50);
  }

  stopMusic() {
    if (this.seqTimer !== null) window.clearInterval(this.seqTimer);
    this.seqTimer = null;
  }

  private schedule() {
    const c = this.ctx;
    if (!c || !this.musicOn) return;
    const bpm = this.intensity >= 2 ? 132 : this.intensity === 1 ? 116 : 92;
    const stepDur = 60 / bpm / 4;
    while (this.nextNote < c.currentTime + 0.15) {
      this.playStep(this.step, this.nextNote - c.currentTime, stepDur);
      this.nextNote += stepDur;
      this.step = (this.step + 1) % 64;
    }
  }

  private playStep(s: number, delay: number, stepDur: number) {
    if (this.muted) return;
    const sc = SCALES[this.biome % SCALES.length];
    const root = ROOTS[this.biome % ROOTS.length];
    const bar = Math.floor(s / 16);
    const prog = [0, 0, 5, 3][bar];
    const b = this.musicBus;
    const delayS = Math.max(0, delay);
    // bass
    if (s % 8 === 0) this.tone(midi(root + prog - 12), stepDur * 7, 'triangle', 0.22, undefined, delayS, b);
    if (this.intensity >= 1 && s % 4 === 2) this.tone(midi(root + prog), stepDur * 1.5, 'sawtooth', 0.05, undefined, delayS, b);
    // arpeggio
    const arpPattern = [0, 2, 4, 2, 5, 4, 2, 1];
    if (s % 2 === 0) {
      const idx = arpPattern[(s / 2) % arpPattern.length];
      const n = root + 12 + prog + sc[idx % sc.length];
      this.tone(midi(n), stepDur * 1.8, 'sine', this.intensity >= 1 ? 0.07 : 0.05, undefined, delayS, b);
    }
    // percussion in combat
    if (this.intensity >= 1) {
      if (s % 8 === 0) this.tone(70, 0.2, 'sine', 0.35, 35, delayS, b);
      if (s % 8 === 4) this.noise(0.12, 0.12, 2500, 'bandpass', undefined, delayS, b);
      if (this.intensity >= 2 && s % 2 === 1) this.noise(0.04, 0.05, 8000, 'highpass', undefined, delayS, b);
    }
    // pad
    if (s % 32 === 0) {
      this.tone(midi(root + prog + sc[2]), stepDur * 30, 'sine', 0.05, undefined, delayS, b);
      this.tone(midi(root + prog + 7), stepDur * 30, 'sine', 0.04, undefined, delayS, b);
    }
  }
}

export const audio = new Audio();
