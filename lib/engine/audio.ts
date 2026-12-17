// Every sound is synthesised with Web Audio. No audio files ship.
// Browsers only allow sound after a gesture, so nothing plays until the
// visitor finishes the hold-to-open.

export class Sound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  muted = false;

  get ready() {
    return !!this.ctx && !this.muted;
  }

  /** call from inside a user gesture */
  enable() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.out = this.ctx.createGain();
      this.out.gain.value = 0.5;
      this.out.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 0.6);
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    void this.ctx.resume();
  }

  /** filtered noise burst: a click, a tap, a slide */
  private burst(freq: number, q: number, dur: number, gain: number, type: BiquadFilterType = "bandpass") {
    if (!this.ready || !this.ctx || !this.noise || !this.out) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.out);
    src.start(t, Math.random() * 0.3, dur + 0.05);
  }

  /** the crest dial clicking one notch */
  tick() {
    this.burst(3400, 9, 0.045, 0.35);
    this.burst(1200, 4, 0.03, 0.12);
  }

  /** a wooden panel sliding free */
  slide() {
    this.burst(700, 0.8, 0.22, 0.18, "lowpass");
    setTimeout(() => this.burst(2200, 6, 0.05, 0.25), 140);
  }

  /** the box gives up its secret: two soft bell partials */
  chime() {
    if (!this.ready || !this.ctx || !this.out) return;
    const t = this.ctx.currentTime;
    for (const [f, a] of [[659.25, 0.16], [987.77, 0.08], [1318.5, 0.04]] as const) {
      const o = this.ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = f;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(a, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
      o.connect(g).connect(this.out);
      o.start(t);
      o.stop(t + 1.9);
    }
  }

  dispose() {
    void this.ctx?.close();
    this.ctx = null;
  }
}
