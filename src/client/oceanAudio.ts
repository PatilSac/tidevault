// Royalty-free ambient ocean soundtrack: "Wondrous Waters" via Pixabay Content License
import oceanMusicUrl from './assets/wondrous-waters.mp3';

type WindowWithWebkitAudio = typeof globalThis & {
  webkitAudioContext?: typeof AudioContext;
};

function createFilteredNoiseBuffer(ctx: AudioContext, seconds = 3): AudioBuffer {
  const sampleCount = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < sampleCount; i++) {
    const white = Math.random() * 2 - 1;
    // Brown/pinkish underwater smoothness
    last = (last + 0.04 * white) / 1.04;
    data[i] = Math.max(-1, Math.min(1, last * 3.2));
  }
  return buffer;
}

export class OceanAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private oceanFilter: BiquadFilterNode | null = null;
  private oceanGain: GainNode | null = null;
  private boostFilter: BiquadFilterNode | null = null;
  private boostGain: GainNode | null = null;

  private muted = (() => {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem('tv_muted') === '1';
    } catch {
      return false;
    }
  })();
  private musicMuted = (() => {
    try {
      // Music starts muted by default; only unmuted when the player explicitly turns it on
      return typeof localStorage === 'undefined' || localStorage.getItem('tv_music_muted') !== '0';
    } catch {
      return true;
    }
  })();
  private musicEl: HTMLAudioElement | null = null;
  private hasGestureUnlock = false;
  private pageHidden = false;
  private inlinePaused = false;
  private active = false;
  private nextWhaleAt = 0;
  private nextAmbientBubbleAt = 0;

  isMuted(): boolean {
    return this.muted;
  }

  isMusicMuted(): boolean {
    return this.musicMuted;
  }

  isMusicEffectivelyMuted(): boolean {
    return this.muted || this.musicMuted;
  }

  isUnlocked(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('tv_muted', muted ? '1' : '0');
      }
    } catch {
      // Ignore storage restriction inside strict sandboxes
    }
    this.syncMasterGain();
    this.syncMusicPlayback();
  }

  toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setMusicMuted(musicMuted: boolean): void {
    this.musicMuted = musicMuted;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('tv_music_muted', musicMuted ? '1' : '0');
      }
    } catch {
      // Ignore storage restriction inside strict sandboxes
    }
    this.syncMusicPlayback();
  }

  toggleMusicMuted(): boolean {
    this.setMusicMuted(!this.musicMuted);
    return this.musicMuted;
  }

  setInlinePaused(paused: boolean): void {
    this.inlinePaused = paused;
    this.syncMasterGain();
    this.syncMusicPlayback();
  }

  setPageHidden(hidden: boolean): void {
    this.pageHidden = hidden;
    this.syncMasterGain();
    this.syncMusicPlayback();
  }

  private ensureMusicElement(): HTMLAudioElement | null {
    if (this.musicEl) return this.musicEl;
    if (typeof Audio === 'undefined') return null;
    const el = new Audio(oceanMusicUrl);
    el.loop = true;
    el.preload = 'none';
    el.volume = 0.28;
    // Allow inline playback on iOS Safari WebViews
    el.setAttribute('playsinline', 'true');
    this.musicEl = el;
    return el;
  }

  private syncMusicPlayback(): void {
    const shouldPlay =
      this.hasGestureUnlock &&
      !this.muted &&
      !this.musicMuted &&
      !this.inlinePaused &&
      !this.pageHidden;

    if (!shouldPlay) {
      if (this.musicEl) {
        this.musicEl.muted = true;
        if (!this.musicEl.paused) {
          this.musicEl.pause();
        }
      }
      return;
    }

    const el = this.ensureMusicElement();
    if (!el) return;
    el.muted = false;
    el.volume = 0.28;
    if (el.paused) {
      void el.play().catch(() => {
        // Browser may require another user gesture; next tap retries automatically
      });
    }
  }

  unlockFromGesture(): void {
    this.hasGestureUnlock = true;
    this.ensureInit();
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    this.syncMusicPlayback();
  }

  ensureInit(): void {
    if (this.ctx) return;
    const w = globalThis as WindowWithWebkitAudio;
    const AudioCtx = w.AudioContext ?? w.webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const masterGain = ctx.createGain();
    masterGain.gain.value = this.muted || this.inlinePaused ? 0 : 0.72;
    masterGain.connect(ctx.destination);

    // Continuous deep ocean ambient bed
    const noiseBuf = createFilteredNoiseBuffer(ctx, 3);
    const oceanSrc = ctx.createBufferSource();
    oceanSrc.buffer = noiseBuf;
    oceanSrc.loop = true;

    const oceanFilter = ctx.createBiquadFilter();
    oceanFilter.type = 'lowpass';
    oceanFilter.frequency.value = 260;
    oceanFilter.Q.value = 0.9;

    const oceanGain = ctx.createGain();
    oceanGain.gain.value = 0.0;

    oceanSrc.connect(oceanFilter);
    oceanFilter.connect(oceanGain);
    oceanGain.connect(masterGain);
    oceanSrc.start();

    // Hydro-boost / swim surge channel
    const boostSrc = ctx.createBufferSource();
    boostSrc.buffer = noiseBuf;
    boostSrc.loop = true;

    const boostFilter = ctx.createBiquadFilter();
    boostFilter.type = 'bandpass';
    boostFilter.frequency.value = 420;
    boostFilter.Q.value = 1.4;

    const boostGain = ctx.createGain();
    boostGain.gain.value = 0;

    boostSrc.connect(boostFilter);
    boostFilter.connect(boostGain);
    boostGain.connect(masterGain);
    boostSrc.start();

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.oceanFilter = oceanFilter;
    this.oceanGain = oceanGain;
    this.boostFilter = boostFilter;
    this.boostGain = boostGain;

    const now = ctx.currentTime;
    this.nextWhaleAt = now + 3.5;
    this.nextAmbientBubbleAt = now + 1.2;
  }

  private syncMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted || this.inlinePaused || this.pageHidden ? 0 : 0.72;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  startDiveAmbience(): void {
    this.ensureInit();
    this.active = true;
    if (this.ctx && this.oceanGain) {
      this.oceanGain.gain.setTargetAtTime(0.32, this.ctx.currentTime, 0.4);
    }
    this.syncMusicPlayback();
  }

  stopDiveAmbience(): void {
    this.active = false;
    if (this.ctx && this.oceanGain && this.boostGain) {
      this.oceanGain.gain.setTargetAtTime(0.08, this.ctx.currentTime, 0.35);
      this.boostGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
    }
  }

  update(params: {
    depthMeters: number;
    speed: number;
    boosting: boolean;
  }): void {
    if (!this.ctx || !this.oceanFilter || !this.boostGain || !this.boostFilter) return;
    if (this.ctx.state !== 'running' || this.muted || this.inlinePaused) return;

    const now = this.ctx.currentTime;
    // Deeper water sounds warmer and more muffled
    const depthCutoff = Math.max(125, 360 - params.depthMeters * 5.2);
    this.oceanFilter.frequency.setTargetAtTime(depthCutoff, now, 0.25);

    if (this.active) {
      const speedNorm = Math.min(1, params.speed / 16);
      // Keep fast-swim water rush soft & warm so ambient ocean, whales, bubbles & clicks stay prominent
      const boostTarget = params.boosting ? 0.055 : speedNorm * 0.022;
      this.boostGain.gain.setTargetAtTime(boostTarget, now, 0.14);
      this.boostFilter.frequency.setTargetAtTime(
        params.boosting ? 340 : 210 + speedNorm * 110,
        now,
        0.14
      );

      if (now >= this.nextWhaleAt) {
        this.playWhaleCall();
        this.nextWhaleAt = now + 9 + Math.random() * 8;
      }

      if (now >= this.nextAmbientBubbleAt) {
        this.playBubblePop(0.038);
        this.nextAmbientBubbleAt =
          now + (params.boosting ? 0.42 + Math.random() * 0.25 : 0.75 + Math.random() * 1.4);
      }
    }
  }

  playWhaleCall(): void {
    if (!this.ctx || !this.masterGain || this.muted || this.inlinePaused) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    const baseFreq = 92 + Math.random() * 48;
    osc.type = 'sine';
    sub.type = 'triangle';

    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.38, now + 0.9);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.74, now + 2.6);

    sub.frequency.setValueAtTime(baseFreq * 0.5, now);
    sub.frequency.exponentialRampToValueAtTime(baseFreq * 0.68, now + 1.0);
    sub.frequency.exponentialRampToValueAtTime(baseFreq * 0.42, now + 2.6);

    filter.type = 'lowpass';
    filter.frequency.value = 340;
    filter.Q.value = 2.2;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.55);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.8);

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    sub.start(now);
    osc.stop(now + 2.9);
    sub.stop(now + 2.9);
  }

  playBubblePop(volume = 0.08): void {
    if (!this.ctx || !this.masterGain || this.muted || this.inlinePaused) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const f0 = 320 + Math.random() * 340;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f0 * 2.2, now + 0.07);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  playHidePlaced(): void {
    if (!this.ctx || !this.masterGain || this.muted || this.inlinePaused) return;
    const now = this.ctx.currentTime;
    const freqs = [330, 440, 587.33];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t0 = now + idx * 0.055;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.13, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.45);
    });
  }

  playHydrophoneClick(proximity01: number): void {
    if (!this.ctx || !this.masterGain || this.muted || this.inlinePaused) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const pitch = 780 + Math.max(0, Math.min(1, proximity01)) * 520;
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.65, now + 0.06);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055 + proximity01 * 0.06, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playArtifactFound(): void {
    if (!this.ctx || !this.masterGain || this.muted || this.inlinePaused) return;
    const now = this.ctx.currentTime;
    const chord = [392.0, 493.88, 587.33, 783.99, 987.77];

    chord.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t0 = now + idx * 0.065;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.14, t0 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.95);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 1.0);
    });
  }

  playSonarPing(nearestDistMeters: number | null): void {
    if (!this.ctx || !this.masterGain || this.muted || this.inlinePaused) return;
    const now = this.ctx.currentTime;

    const ping = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(1180, now);
    ping.frequency.exponentialRampToValueAtTime(980, now + 0.45);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
    ping.connect(gain);
    gain.connect(this.masterGain);
    ping.start(now);
    ping.stop(now + 0.75);

    if (nearestDistMeters !== null) {
      const delaySec = Math.min(0.55, Math.max(0.14, nearestDistMeters / 220));
      const echo = this.ctx.createOscillator();
      const echoGain = this.ctx.createGain();
      echo.type = 'sine';
      echo.frequency.setValueAtTime(1480, now + delaySec);
      echoGain.gain.setValueAtTime(0.0001, now + delaySec);
      echoGain.gain.linearRampToValueAtTime(0.1, now + delaySec + 0.02);
      echoGain.gain.exponentialRampToValueAtTime(0.0001, now + delaySec + 0.45);
      echo.connect(echoGain);
      echoGain.connect(this.masterGain);
      echo.start(now + delaySec);
      echo.stop(now + delaySec + 0.48);
    }
  }

  playSurfaceSuccess(): void {
    if (!this.ctx || !this.masterGain || this.muted || this.inlinePaused) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t0 = now + idx * 0.08;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.14, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.65);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.7);
    });
  }
}
