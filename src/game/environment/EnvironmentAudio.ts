import { gameAudio } from '../audio/gameAudioManager';
import type { environmentWeather } from '../../shared/world/worldEnvironmentPresentation';

type Conditions = ReturnType<typeof environmentWeather>;

export class EnvironmentAudio {
  private context: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private thunderSource: AudioBufferSourceNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private gain: GainNode | null = null;
  private settings = gameAudio.getSettings();
  private readonly unsubscribe = gameAudio.subscribe((settings) => {
    this.settings = settings;
    if (settings.muted || settings.masterVolume === 0 || settings.sfxVolume === 0) this.silence();
  });
  private paused = false;
  private renderSuspended = false;
  private readonly gesture = () => this.unlock();
  private readonly visibilityChanged = () => { if (document.hidden) this.silence(); };

  constructor() {
    window.addEventListener('pointerdown', this.gesture, { capture: true, passive: true });
    window.addEventListener('keydown', this.gesture, { capture: true });
    document.addEventListener('visibilitychange', this.visibilityChanged);
  }

  private unlock(): void {
    if (this.context?.state === 'running' || this.settings.muted) return;
    const Audio = window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Audio) return;
    try {
      const context = this.context ??= new Audio();
      void context.resume().catch(() => {});
      if (this.source) return;

      const buffer = context.createBuffer(1, context.sampleRate * 3, context.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i += 1) samples[i] = Math.random() * 2 - 1;

      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 0.4;
      const gain = context.createGain();
      gain.gain.value = 0;
      source.connect(filter).connect(gain).connect(context.destination);
      source.start();
      this.source = source;
      this.filter = filter;
      this.gain = gain;
    } catch {
      // The game remains playable if the browser cannot create an audio output.
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) this.silence();
  }

  setRenderSuspended(suspended: boolean): void {
    this.renderSuspended = suspended;
    if (suspended) this.silence();
  }

  update({ rain, wind, storm, snow, fog }: Conditions): void {
    if (!this.context || !this.gain || !this.filter || this.paused || this.renderSuspended || document.hidden) return;
    const { muted, masterVolume, sfxVolume } = this.settings;
    const now = this.context.currentTime;
    const level = Math.max(rain * 0.08, wind * 0.054, storm * 0.10, snow * 0.025, fog * 0.02);
    this.gain.gain.setTargetAtTime(muted ? 0 : level * masterVolume * sfxVolume, now, 0.24);
    const frequency = storm > 0.18 ? 520 : rain > 0.08 ? 1400 + rain * 1900 : snow > 0.15 ? 370 : 790;
    this.filter.frequency.setTargetAtTime(frequency, now, 0.35);
  }

  thunder(): void {
    const context = this.context;
    const noise = this.source?.buffer;
    if (!context || !noise || context.state !== 'running' || this.paused || this.renderSuspended || document.hidden || this.settings.muted) return;
    const level = this.settings.masterVolume * this.settings.sfxVolume * 0.48;
    if (!level) return;
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    const gain = context.createGain();
    source.connect(filter).connect(gain).connect(context.destination);
    const start = context.currentTime + 0.26;
    filter.frequency.setValueAtTime(185, start);
    filter.frequency.exponentialRampToValueAtTime(46, start + 1.5);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + 0.09);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 1.75);
    this.thunderSource = source;
    source.onended = () => {
      if (this.thunderSource === source) this.thunderSource = null;
    };
    source.start(start, Math.random() * 0.7, 1.8);
  }

  silence(): void {
    this.thunderSource?.stop();
    this.thunderSource = null;
    if (this.context) this.gain?.gain.setTargetAtTime(0, this.context.currentTime, 0.055);
  }

  destroy(): void {
    this.unsubscribe();
    window.removeEventListener('pointerdown', this.gesture, true);
    window.removeEventListener('keydown', this.gesture, true);
    document.removeEventListener('visibilitychange', this.visibilityChanged);
    this.source?.stop();
    void this.context?.close().catch(() => {});
  }
}
