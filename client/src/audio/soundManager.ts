import { Howl, Howler } from 'howler';

export type SoundEvent =
  | 'move' | 'capture' | 'check' | 'win' | 'loss' | 'draw'
  | 'card' | 'dice' | 'kick' | 'goal' | 'hit' | 'sink'
  | 'foul' | 'strike' | 'swish' | 'dart' | 'bounce';

const MUTE_KEY = 'gamehub_muted';

class SoundManager {
  private muted = false;
  private ctx: AudioContext | null = null;
  private packs = new Map<string, Howl>();

  constructor() {
    this.muted = localStorage.getItem(MUTE_KEY) === '1';
    Howler.mute(this.muted);
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    Howler.mute(this.muted);
    return this.muted;
  }

  /** Optional preload for Kenney.nl CC0 OGG/MP3 files placed under /public/sfx/ */
  loadSfx(name: SoundEvent, src: string): void {
    if (this.packs.has(name)) return;
    this.packs.set(name, new Howl({ src: [src], volume: 0.65, html5: false }));
  }

  play(ev?: SoundEvent): void {
    if (!ev || this.muted) return;
    const howl = this.packs.get(ev);
    if (howl) {
      howl.play();
      return;
    }
    this.playSynth(ev);
  }

  private playSynth(ev: SoundEvent): void {
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === 'suspended') void this.ctx.resume();

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const now = this.ctx.currentTime;
      const presets: Record<SoundEvent, { freq: number; end: number; dur: number; type: OscillatorType }> = {
        move: { freq: 320, end: 240, dur: 0.08, type: 'triangle' },
        capture: { freq: 440, end: 180, dur: 0.14, type: 'square' },
        check: { freq: 620, end: 880, dur: 0.22, type: 'sine' },
        win: { freq: 523, end: 1046, dur: 0.45, type: 'triangle' },
        loss: { freq: 280, end: 140, dur: 0.35, type: 'sawtooth' },
        draw: { freq: 380, end: 380, dur: 0.22, type: 'sine' },
        card: { freq: 720, end: 300, dur: 0.06, type: 'triangle' },
        dice: { freq: 480, end: 200, dur: 0.11, type: 'square' },
        kick: { freq: 180, end: 70, dur: 0.15, type: 'sine' },
        goal: { freq: 587, end: 880, dur: 0.32, type: 'triangle' },
        hit: { freq: 260, end: 120, dur: 0.08, type: 'triangle' },
        sink: { freq: 520, end: 190, dur: 0.18, type: 'sine' },
        foul: { freq: 170, end: 120, dur: 0.24, type: 'sawtooth' },
        strike: { freq: 340, end: 780, dur: 0.28, type: 'square' },
        swish: { freq: 920, end: 420, dur: 0.16, type: 'sine' },
        dart: { freq: 600, end: 160, dur: 0.07, type: 'triangle' },
        bounce: { freq: 220, end: 150, dur: 0.07, type: 'sine' },
      };
      const p = presets[ev] ?? presets.move;
      osc.type = p.type;
      osc.frequency.setValueAtTime(p.freq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, p.end), now + p.dur);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + p.dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + p.dur);
    } catch { /* autoplay blocked */ }
  }
}

export const soundManager = new SoundManager();
