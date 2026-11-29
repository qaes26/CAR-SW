import type { GameSettings, VehicleTelemetry } from '../types/game';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  // Engine nodes
  private oscPrimary: OscillatorNode | null = null;
  private oscHarmonic: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  // Skid & NOS & Ocean ambiance nodes
  private skidFilter: BiquadFilterNode | null = null;
  private skidGain: GainNode | null = null;
  private nosFilter: BiquadFilterNode | null = null;
  private nosGain: GainNode | null = null;
  private oceanFilter: BiquadFilterNode | null = null;
  private oceanGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicMode: 'menu' | 'drive' | 'ocean' | 'finale' = 'menu';
  private started = false;
  private lastGear = 1;

  private settings = {
    masterVolume: 0.8,
    musicVolume: 0.65,
    sfxVolume: 0.85,
    muted: false,
  };

  public unlockAndStart(): void {
    if (this.started && this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.01;
      compressor.release.value = 0.2;

      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(compressor);
      compressor.connect(this.ctx.destination);

      this.setupEngineSynth();
      this.setupAmbientAndEffects();
      this.applyVolumes();
      this.startMusicSequencer();
      this.started = true;
    } catch {
      // Audio unsupported
    }
  }

  public applySettings(settings: GameSettings): void {
    this.settings.masterVolume = settings.masterVolume;
    this.settings.musicVolume = settings.musicVolume;
    this.settings.sfxVolume = settings.sfxVolume;
    this.settings.muted = settings.muted;
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const master = this.settings.muted ? 0 : this.settings.masterVolume;
    this.masterGain.gain.setTargetAtTime(master, now, 0.05);
    this.musicGain.gain.setTargetAtTime(this.settings.musicVolume * 0.45, now, 0.08);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxVolume * 0.65, now, 0.05);
  }

  public setMusicMode(mode: 'menu' | 'drive' | 'ocean' | 'finale'): void {
    if (this.musicMode !== mode) {
      this.musicMode = mode;
    }
  }

  private createNoiseBuffer(seconds = 2): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = white * 0.55 + last * 1.4;
    }
    return buffer;
  }

  private setupEngineSynth(): void {
    if (!this.ctx || !this.sfxGain) return;

    this.oscPrimary = this.ctx.createOscillator();
    this.oscHarmonic = this.ctx.createOscillator();
    this.oscSub = this.ctx.createOscillator();

    this.oscPrimary.type = 'sawtooth';
    this.oscHarmonic.type = 'triangle';
    this.oscSub.type = 'sine';

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 240;
    this.engineFilter.Q.value = 2.5;

    // Gentle saturation waveshaper for supercar growl
    const shaper = this.ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i * 2) / 256 - 1;
      curve[i] = Math.tanh(x * 2.2);
    }
    shaper.curve = curve;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;

    const g1 = this.ctx.createGain();
    g1.gain.value = 0.4;
    const g2 = this.ctx.createGain();
    g2.gain.value = 0.35;
    const g3 = this.ctx.createGain();
    g3.gain.value = 0.55;

    this.oscPrimary.connect(g1);
    this.oscHarmonic.connect(g2);
    this.oscSub.connect(g3);

    g1.connect(shaper);
    g2.connect(shaper);
    g3.connect(this.engineFilter);
    shaper.connect(this.engineFilter);

    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.sfxGain);

    this.oscPrimary.start();
    this.oscHarmonic.start();
    this.oscSub.start();
  }

  private setupAmbientAndEffects(): void {
    if (!this.ctx || !this.sfxGain) return;
    const noiseBuffer = this.createNoiseBuffer(3);

    // Tire skid
    const skidSrc = this.ctx.createBufferSource();
    skidSrc.buffer = noiseBuffer;
    skidSrc.loop = true;
    this.skidFilter = this.ctx.createBiquadFilter();
    this.skidFilter.type = 'bandpass';
    this.skidFilter.frequency.value = 1150;
    this.skidFilter.Q.value = 4.5;
    this.skidGain = this.ctx.createGain();
    this.skidGain.gain.value = 0;
    skidSrc.connect(this.skidFilter);
    this.skidFilter.connect(this.skidGain);
    this.skidGain.connect(this.sfxGain);
    skidSrc.start();

    // NOS Jet
    const nosSrc = this.ctx.createBufferSource();
    nosSrc.buffer = noiseBuffer;
    nosSrc.loop = true;
    this.nosFilter = this.ctx.createBiquadFilter();
    this.nosFilter.type = 'bandpass';
    this.nosFilter.frequency.value = 600;
    this.nosFilter.Q.value = 1.6;
    this.nosGain = this.ctx.createGain();
    this.nosGain.gain.value = 0;
    nosSrc.connect(this.nosFilter);
    this.nosFilter.connect(this.nosGain);
    this.nosGain.connect(this.sfxGain);
    nosSrc.start();

    // Ocean Waves
    const oceanSrc = this.ctx.createBufferSource();
    oceanSrc.buffer = noiseBuffer;
    oceanSrc.loop = true;
    this.oceanFilter = this.ctx.createBiquadFilter();
    this.oceanFilter.type = 'lowpass';
    this.oceanFilter.frequency.value = 380;
    this.oceanGain = this.ctx.createGain();
    this.oceanGain.gain.value = 0;
    oceanSrc.connect(this.oceanFilter);
    this.oceanFilter.connect(this.oceanGain);
    this.oceanGain.connect(this.sfxGain);
    oceanSrc.start();

    // Wind rush
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = noiseBuffer;
    windSrc.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 320;
    this.windFilter.Q.value = 0.7;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.sfxGain);
    windSrc.start();
  }

  public updateTelemetry(telemetry: VehicleTelemetry | null, isDriving: boolean): void {
    if (!this.ctx || !this.started) return;
    const now = this.ctx.currentTime;

    if (!isDriving || !telemetry) {
      this.engineGain?.gain.setTargetAtTime(0, now, 0.15);
      this.skidGain?.gain.setTargetAtTime(0, now, 0.08);
      this.nosGain?.gain.setTargetAtTime(0, now, 0.1);
      this.windGain?.gain.setTargetAtTime(0, now, 0.15);
      this.oceanGain?.gain.setTargetAtTime(0.03, now, 0.3);
      return;
    }

    const rpm = telemetry.rpmNormalized;
    const baseFreq = 46 + rpm * 128 + (telemetry.nosActive ? 26 : 0);

    this.oscPrimary?.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.oscHarmonic?.frequency.setTargetAtTime(baseFreq * 1.5, now, 0.04);
    this.oscSub?.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.04);

    const filterFreq = 190 + rpm * 1150 + (telemetry.nosActive ? 700 : 0);
    this.engineFilter?.frequency.setTargetAtTime(filterFreq, now, 0.05);

    const engLevel = 0.08 + rpm * 0.14 + (telemetry.nosActive ? 0.05 : 0);
    this.engineGain?.gain.setTargetAtTime(engLevel, now, 0.05);

    if (telemetry.gear > this.lastGear && telemetry.speedKmh > 35) {
      this.playShiftPop();
    }
    this.lastGear = telemetry.gear;

    // Tire screech
    const skidLvl = telemetry.drifting ? Math.min(0.18, 0.05 + telemetry.speedKmh / 650) : 0;
    this.skidGain?.gain.setTargetAtTime(skidLvl, now, 0.04);

    // NOS jet
    const nosLvl = telemetry.nosActive ? 0.22 : 0;
    this.nosGain?.gain.setTargetAtTime(nosLvl, now, 0.06);
    this.nosFilter?.frequency.setTargetAtTime(telemetry.nosActive ? 950 : 400, now, 0.1);

    // Wind based on speed
    const windLvl = Math.max(0, (telemetry.speedKmh - 45) / 260) * 0.11;
    this.windGain?.gain.setTargetAtTime(windLvl, now, 0.15);
    this.windFilter?.frequency.setTargetAtTime(240 + telemetry.speedKmh * 2.4, now, 0.15);

    // Ocean wave swell modulated by proximity to sea
    const coastFactor = Math.max(0, 1 - telemetry.distanceToCoast / 280);
    const wavePulse = 0.55 + 0.45 * Math.sin(now * 0.75);
    const oceanLvl = (0.02 + coastFactor * 0.14) * wavePulse;
    this.oceanGain?.gain.setTargetAtTime(oceanLvl, now, 0.2);
    this.oceanFilter?.frequency.setTargetAtTime(260 + wavePulse * 240, now, 0.2);
  }

  private startMusicSequencer(): void {
    if (this.musicTimer !== null) return;

    // Romantic chord progressions (Hz)
    // Progression: Fmaj7 -> Dm9 -> Bbmaj7 -> Csus4/C
    const chords = [
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [146.83, 220.0, 261.63, 329.63], // Dm9
      [116.54, 174.61, 220.0, 293.66], // Bbmaj7
      [130.81, 196.0, 261.63, 329.63], // Cmaj/sus
    ];
    const arpNotes = [523.25, 659.25, 587.33, 698.46, 523.25, 440.0, 587.33, 659.25];
    const finaleMelody = [659.25, 698.46, 783.99, 880.0, 783.99, 698.46, 659.25, 587.33];

    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
      const step = this.musicStep++;
      const chordIdx = Math.floor(step / 8) % chords.length;

      // Play lush pad chord every 8 steps (~3.6s)
      if (step % 8 === 0) {
        const chord = chords[chordIdx];
        const duration = this.musicMode === 'finale' ? 4.2 : 3.7;
        const padLevel = this.musicMode === 'finale' ? 0.13 : this.musicMode === 'ocean' ? 0.1 : 0.08;
        chord.forEach((freq) => {
          this.playSynthTone(freq, 'sine', duration, padLevel, 0.7, 1.4, this.musicGain!);
        });
      }

      // Gentle romantic piano/bell arpeggio
      const arpFreq =
        this.musicMode === 'finale'
          ? finaleMelody[step % finaleMelody.length]
          : arpNotes[step % arpNotes.length];

      if (this.musicMode === 'finale' || step % 2 === 0) {
        const bellLevel = this.musicMode === 'finale' ? 0.085 : this.musicMode === 'ocean' ? 0.05 : 0.042;
        this.playSynthTone(arpFreq, 'triangle', 1.35, bellLevel, 0.03, 0.9, this.musicGain);
      }

      // Soft warm bass pulse in drive mode
      if (this.musicMode === 'drive' && step % 4 === 0) {
        this.playSynthTone(chords[chordIdx][0] * 0.5, 'sine', 1.1, 0.1, 0.04, 0.5, this.musicGain);
      }
    }, 460);
  }

  private playSynthTone(
    freq: number,
    type: OscillatorType,
    duration: number,
    peakGain: number,
    attack: number,
    release: number,
    dest: AudioNode
  ): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1800, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(attack + 0.1, duration - release + release));

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  private playShiftPop(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.08);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playUiClick(): void {
    if (!this.ctx || !this.sfxGain) return;
    this.playSynthTone(680, 'sine', 0.11, 0.12, 0.005, 0.08, this.sfxGain);
  }

  public playHeartCollect(combo = 0): void {
    if (!this.ctx || !this.sfxGain) return;
    const base = 523.25 * Math.pow(1.06, Math.min(10, combo));
    this.playSynthTone(base, 'sine', 0.45, 0.18, 0.01, 0.3, this.sfxGain);
    setTimeout(() => {
      if (this.ctx && this.sfxGain) {
        this.playSynthTone(base * 1.25, 'triangle', 0.55, 0.15, 0.01, 0.35, this.sfxGain);
      }
    }, 75);
    setTimeout(() => {
      if (this.ctx && this.sfxGain) {
        this.playSynthTone(base * 1.5, 'sine', 0.7, 0.14, 0.01, 0.45, this.sfxGain);
      }
    }, 150);
  }

  public playCheckpoint(): void {
    if (!this.ctx || !this.sfxGain) return;
    this.playSynthTone(440, 'triangle', 0.35, 0.15, 0.01, 0.25, this.sfxGain);
    setTimeout(() => {
      if (this.ctx && this.sfxGain) {
        this.playSynthTone(659.25, 'sine', 0.55, 0.18, 0.01, 0.38, this.sfxGain);
      }
    }, 90);
  }

  public playStageComplete(): void {
    if (!this.ctx || !this.sfxGain) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      setTimeout(() => {
        if (this.ctx && this.sfxGain) {
          this.playSynthTone(f, 'triangle', 1.1, 0.18, 0.02, 0.8, this.sfxGain);
        }
      }, idx * 120);
    });
  }

  public dispose(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
