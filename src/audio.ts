// All sound is synthesised with WebAudio (VK hosting does not allow audio files).
type Wave = OscillatorType;

export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private noiseBuf: AudioBuffer | null = null;
  private lastShot = 0;
  private lastHit = 0;
  private lastKill = 0;
  private lastBoom = 0;
  sound = true;
  music = true;
  private musicTimer: number | null = null;
  private nextBeat = 0;
  private beat = 0;
  private hidden = false;

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !this.hidden) this.ctx.resume().catch(() => undefined);
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.8;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    this.master.connect(comp).connect(this.ctx.destination);
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = this.sound ? 0.9 : 0;
    this.sfxBus.connect(this.master);
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = this.music ? 0.32 : 0;
    this.musicBus.connect(this.master);
    const len = this.ctx.sampleRate * 1.5;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.startMusic();
  }

  setSound(on: boolean) {
    this.sound = on;
    if (this.ctx) this.sfxBus.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.05);
  }
  setMusic(on: boolean) {
    this.music = on;
    if (this.ctx) this.musicBus.gain.setTargetAtTime(on ? 0.32 : 0, this.ctx.currentTime, 0.1);
  }
  setVisible(v: boolean) {
    this.hidden = !v;
    if (!this.ctx) return;
    if (v) this.ctx.resume().catch(() => undefined);
    else this.ctx.suspend().catch(() => undefined);
  }

  private tone(freq: number, dur: number, type: Wave, vol: number, when = 0, slide = 0, bus?: GainNode) {
    const c = this.ctx;
    if (!c || !this.sound && !bus) return;
    const t = c.currentTime + when;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus ?? this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noise(dur: number, vol: number, filter: BiquadFilterType, f0: number, f1: number, when = 0, q = 1, bus?: GainNode) {
    const c = this.ctx;
    if (!c || !this.noiseBuf) return;
    const t = c.currentTime + when;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter();
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(bus ?? this.sfxBus);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.05);
  }

  shot(weapon: string) {
    if (!this.ctx) return;
    const now = performance.now();
    const gap = weapon === 'mg' || weapon === 'smg' || weapon === 'assault' ? 55 : 85;
    if (now - this.lastShot < gap) return;
    this.lastShot = now;
    if (weapon === 'rpg') {
      this.noise(0.35, 0.22, 'lowpass', 1800, 200, 0, 0.8);
      this.tone(160, 0.25, 'sawtooth', 0.06, 0, 0.4);
    } else if (weapon === 'sniper') {
      this.noise(0.22, 0.3, 'bandpass', 3500, 600, 0, 0.9);
      this.tone(900, 0.12, 'square', 0.04, 0, 0.3);
    } else if (weapon === 'sling' || weapon === 'knife') {
      this.noise(0.06, 0.12, 'highpass', 2500, 4000, 0, 0.7);
    } else {
      this.noise(0.08, 0.16, 'bandpass', 2600 + Math.random() * 800, 700, 0, 1.2);
      this.tone(320 + Math.random() * 60, 0.05, 'square', 0.025, 0, 0.5);
    }
  }
  hit() {
    const now = performance.now();
    if (!this.ctx || now - this.lastHit < 45) return;
    this.lastHit = now;
    this.tone(1400 + Math.random() * 600, 0.04, 'square', 0.02, 0, 0.6);
  }
  kill() {
    const now = performance.now();
    if (!this.ctx || now - this.lastKill < 60) return;
    this.lastKill = now;
    this.noise(0.14, 0.14, 'bandpass', 1800, 400, 0, 2);
    this.tone(220, 0.12, 'triangle', 0.06, 0, 0.5);
  }
  boom(size = 1) {
    const now = performance.now();
    if (!this.ctx || now - this.lastBoom < 70) return;
    this.lastBoom = now;
    this.noise(0.5 + size * 0.2, Math.min(0.5, 0.2 + size * 0.08), 'lowpass', 2200, 80, 0, 0.7);
    this.tone(90, 0.35 + size * 0.1, 'sine', 0.35, 0, 0.35);
  }
  gate(good: boolean) {
    if (!this.ctx) return;
    const notes = good ? [523, 659, 784, 1046] : [392, 311, 233];
    notes.forEach((f, i) => this.tone(f, 0.16, 'triangle', 0.12, i * 0.06));
    if (good) this.tone(1568, 0.25, 'sine', 0.05, 0.24);
  }
  pad() {
    this.tone(1320 + Math.random() * 200, 0.08, 'sine', 0.09);
    this.tone(1980, 0.06, 'sine', 0.04, 0.04);
  }
  crate() {
    this.noise(0.3, 0.3, 'lowpass', 1200, 120, 0, 0.8);
    this.tone(140, 0.2, 'triangle', 0.15, 0, 0.6);
  }
  reward() {
    [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.1, i * 0.05));
  }
  levelUp() {
    [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.3, 'square', 0.06, i * 0.07));
    this.tone(2093, 0.5, 'sine', 0.06, 0.35);
  }
  warn() {
    this.tone(880, 0.12, 'square', 0.07);
    this.tone(880, 0.12, 'square', 0.07, 0.18);
  }
  roar() {
    if (!this.ctx) return;
    this.tone(70, 1.1, 'sawtooth', 0.18, 0, 0.6);
    this.tone(105, 1.0, 'sawtooth', 0.1, 0.05, 0.5);
    this.noise(1.0, 0.15, 'lowpass', 600, 100, 0, 1);
  }
  laser() {
    this.tone(1800, 0.45, 'sawtooth', 0.08, 0, 0.15);
  }
  click() {
    this.tone(660, 0.05, 'square', 0.05);
  }
  coin() {
    this.tone(1046, 0.08, 'square', 0.05);
    this.tone(1568, 0.16, 'square', 0.05, 0.06);
  }
  merge() {
    [440, 660, 990].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.1, i * 0.05));
  }
  win() {
    const seq = [523, 659, 784, 1046, 784, 1046, 1318];
    seq.forEach((f, i) => this.tone(f, 0.22, 'square', 0.07, i * 0.11));
  }
  lose() {
    [392, 349, 311, 262].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.1, i * 0.22));
  }

  // ---------------- music: a tiny lookahead sequencer (A-minor march, 112 bpm)
  private startMusic() {
    if (!this.ctx || this.musicTimer !== null) return;
    this.nextBeat = this.ctx.currentTime + 0.1;
    this.musicTimer = window.setInterval(() => this.schedule(), 50);
  }
  private schedule() {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const spb = 60 / 112 / 2; // eighth notes
    const bass = [110, 110, 131, 110, 98, 98, 87, 98];
    const chords = [[220, 262, 330], [196, 247, 294], [175, 220, 262], [196, 247, 294]];
    while (this.nextBeat < c.currentTime + 0.2) {
      const step = this.beat % 16;
      const bar = Math.floor(this.beat / 16) % 4;
      const when = this.nextBeat - c.currentTime;
      if (step % 4 === 0) this.kick(when);
      if (step % 8 === 4) this.snare(when);
      if (step % 2 === 1) this.hat(when);
      this.tone(bass[(this.beat >> 1) % 8], spb * 0.9, 'triangle', 0.16, when, 0, this.musicBus);
      if (step === 0) for (const f of chords[bar]) this.tone(f * 2, spb * 7, 'sine', 0.035, when, 0, this.musicBus);
      this.nextBeat += spb;
      this.beat++;
    }
  }
  private kick(when: number) {
    this.tone(130, 0.18, 'sine', 0.5, when, 0.3, this.musicBus);
  }
  private snare(when: number) {
    this.noise(0.12, 0.12, 'highpass', 1800, 1200, when, 0.7, this.musicBus);
  }
  private hat(when: number) {
    this.noise(0.03, 0.05, 'highpass', 7000, 6000, when, 0.7, this.musicBus);
  }
}
