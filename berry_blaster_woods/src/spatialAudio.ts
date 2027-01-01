import type * as THREE from 'three';
import type { AudioManager } from '@pillowfort/web-kit/audio';
import type { AnimalArchetype, BiomeId } from './types';
import { sampleCreekZ } from './world';

export type AnimalVoiceMood = 'idle' | 'alert' | 'hit' | 'laugh' | 'defeat';

export interface SpatialSfxOptions {
  volume?: number;
  rate?: number;
  jitter?: number;
  refDistance?: number;
  maxDistance?: number;
  rolloff?: number;
}

const SPATIAL_TRACK_URLS: Record<string, string> = {
  shoot: 'assets/audio/shoot.wav',
  splat: 'assets/audio/splat.wav',
  giggle: 'assets/audio/giggle.wav',
  defeat_pop: 'assets/audio/defeat_pop.wav',
  bounce: 'assets/audio/bounce.wav',
  reload: 'assets/audio/reload.wav',
  hurt: 'assets/audio/hurt.wav',
  powerup: 'assets/audio/powerup.wav',
  laugh: 'assets/audio/laugh.wav',
  surprise: 'assets/audio/surprise.wav',
  shield_hit: 'assets/audio/shield_hit.wav',
};

export class SpatialForestAudio {
  private buffers = new Map<string, AudioBuffer>();
  private loadingStarted = false;
  private noiseBuffer: AudioBuffer | null = null;
  private activeVoices = 0;
  private lastSfxTime = new Map<string, number>();
  private currentBiome: BiomeId = 'forest';

  // Ambient 3D biome timers
  private birdTimer = 2.5;
  private rustleTimer = 4.2;
  private creekTimer = 0.8;
  private listenerPos = { x: 0, y: 1.7, z: 42 };

  constructor(private audio: AudioManager) {}

  public setBiome(biome: BiomeId): void {
    this.currentBiome = biome;
  }

  /** Call after first user gesture (audio.unlock()) to decode spatial SFX buffers. */
  public warmUp(): void {
    const ctx = this.audio.context;
    if (!ctx || this.loadingStarted) return;
    this.loadingStarted = true;
    this.ensureNoiseBuffer(ctx);

    for (const [key, url] of Object.entries(SPATIAL_TRACK_URLS)) {
      fetch(url)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then((arr) => (arr ? ctx.decodeAudioData(arr) : null))
        .then((buf) => {
          if (buf) this.buffers.set(key, buf);
        })
        .catch(() => {
          // Non-fatal fallback to non-spatial audio.playSfx
        });
    }
  }

  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 1.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  /** Sync Web Audio 3D AudioListener position and facing orientation from camera each frame. */
  public updateListener(
    camera: THREE.PerspectiveCamera,
    forwardVec: THREE.Vector3,
    upVec: THREE.Vector3
  ): void {
    this.listenerPos.x = camera.position.x;
    this.listenerPos.y = camera.position.y;
    this.listenerPos.z = camera.position.z;

    const ctx = this.audio.context;
    if (!ctx || ctx.state !== 'running') return;
    const listener = ctx.listener;
    const now = ctx.currentTime;

    forwardVec.set(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
    upVec.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();

    if ('positionX' in listener && listener.positionX) {
      listener.positionX.setValueAtTime(camera.position.x, now);
      listener.positionY.setValueAtTime(camera.position.y, now);
      listener.positionZ.setValueAtTime(camera.position.z, now);
      listener.forwardX.setValueAtTime(forwardVec.x, now);
      listener.forwardY.setValueAtTime(forwardVec.y, now);
      listener.forwardZ.setValueAtTime(forwardVec.z, now);
      listener.upX.setValueAtTime(upVec.x, now);
      listener.upY.setValueAtTime(upVec.y, now);
      listener.upZ.setValueAtTime(upVec.z, now);
    } else if (typeof listener.setPosition === 'function') {
      listener.setPosition(camera.position.x, camera.position.y, camera.position.z);
      listener.setOrientation(
        forwardVec.x,
        forwardVec.y,
        forwardVec.z,
        upVec.x,
        upVec.y,
        upVec.z
      );
    }
  }

  private createPanner(
    ctx: AudioContext,
    x: number,
    y: number,
    z: number,
    refDistance = 4.5,
    maxDistance = 68,
    rolloff = 1.25
  ): PannerNode {
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = refDistance;
    panner.maxDistance = maxDistance;
    panner.rolloffFactor = rolloff;
    panner.coneInnerAngle = 360;
    panner.coneOuterAngle = 360;
    panner.coneOuterGain = 1;

    const now = ctx.currentTime;
    if ('positionX' in panner && panner.positionX) {
      panner.positionX.setValueAtTime(x, now);
      panner.positionY.setValueAtTime(y, now);
      panner.positionZ.setValueAtTime(z, now);
    } else if (typeof panner.setPosition === 'function') {
      panner.setPosition(x, y, z);
    }
    return panner;
  }

  /** Play a decoded .wav SFX positioned in 3D forest space. */
  public playSpatialSfx(
    key: string,
    x: number,
    y: number,
    z: number,
    opts: SpatialSfxOptions = {}
  ): void {
    if (this.audio.isMuted()) return;
    const ctx = this.audio.context;
    const dest = this.audio.sfxGain;
    if (!ctx || !dest || ctx.state !== 'running') return;

    const dist = Math.hypot(
      x - this.listenerPos.x,
      y - this.listenerPos.y,
      z - this.listenerPos.z
    );
    const maxDist = opts.maxDistance ?? 68;
    if (dist > maxDist) return;

    const nowMs = performance.now();
    const last = this.lastSfxTime.get(key) ?? 0;
    if (nowMs - last < 38) return;
    this.lastSfxTime.set(key, nowMs);

    const buf = this.buffers.get(key);
    if (!buf) {
      // Fallback with simple distance attenuation until buffer finishes decoding
      const falloff = Math.max(0.08, Math.min(1, 5.0 / Math.max(5.0, dist)));
      this.audio.playSfx(key, {
        volume: (opts.volume ?? 0.85) * falloff,
        rate: opts.rate ?? 1,
        jitter: opts.jitter ?? 0.06,
      });
      return;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    const jitter = opts.jitter ?? 0.06;
    const baseRate = opts.rate ?? 1.0;
    src.playbackRate.value = Math.max(
      0.5,
      baseRate * (1 + (Math.random() - 0.5) * 2 * jitter)
    );

    const gain = ctx.createGain();
    gain.gain.value = opts.volume ?? 0.85;

    const panner = this.createPanner(
      ctx,
      x,
      y,
      z,
      opts.refDistance ?? 4.5,
      maxDist,
      opts.rolloff ?? 1.2
    );

    src.connect(gain);
    gain.connect(panner);
    panner.connect(dest);
    src.start();
  }

  /** Soft 3D spatialized grass/leaf footstep sound. */
  public playFootstep(x: number, y: number, z: number, volume = 0.22, pitch = 1.0): void {
    if (this.audio.isMuted()) return;
    const ctx = this.audio.context;
    const dest = this.audio.sfxGain;
    if (!ctx || !dest || ctx.state !== 'running') return;

    const dist = Math.hypot(
      x - this.listenerPos.x,
      y - this.listenerPos.y,
      z - this.listenerPos.z
    );
    if (dist > 28) return;

    const now = ctx.currentTime;
    const panner = this.createPanner(ctx, x, y, z, 2.5, 28, 1.45);
    panner.connect(dest);

    // Soft earthy thump
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(105 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(48 * pitch, now + 0.065);
    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(volume * 0.55, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(thumpGain);
    thumpGain.connect(panner);
    osc.start(now);
    osc.stop(now + 0.08);

    // Crisp grass/leaf crunch
    const noise = ctx.createBufferSource();
    noise.buffer = this.ensureNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1600 + Math.random() * 600;
    filter.Q.value = 1.4;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(volume * 0.45, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(panner);
    noise.start(now, Math.random() * 0.8, 0.07);
  }

  /** Periodic 3D ambient biome soundscape. */
  public updateForestAmbience(dt: number, playerX: number, playerY: number, playerZ: number): void {
    if (this.audio.isMuted()) return;
    const ctx = this.audio.context;
    const dest = this.audio.sfxGain;
    if (!ctx || !dest || ctx.state !== 'running') return;

    // 1. Spatialized distant wildlife / sonar / hawk / owl cue
    this.birdTimer -= dt;
    if (this.birdTimer <= 0) {
      this.birdTimer = 3.5 + Math.random() * 4.5;
      const angle = Math.random() * Math.PI * 2;
      const dist = 10 + Math.random() * 26;
      const bx = playerX + Math.cos(angle) * dist;
      const bz = playerZ + Math.sin(angle) * dist;
      const by = playerY + 5 + Math.random() * 7;
      if (this.currentBiome === 'forest') {
        this.playAmbientBird(ctx, dest, bx, by, bz);
      } else if (this.currentBiome === 'desert') {
        this.playDesertHawk(ctx, dest, bx, by + 4, bz);
      } else if (this.currentBiome === 'ocean') {
        this.playOceanWhaleHum(ctx, dest, bx, by, bz);
      } else {
        this.playArcticWindChime(ctx, dest, bx, by + 2, bz);
      }
    }

    // 2. Spatialized breeze / canyon wind / current / arctic gust
    this.rustleTimer -= dt;
    if (this.rustleTimer <= 0) {
      this.rustleTimer = 4.8 + Math.random() * 4.8;
      const angle = Math.random() * Math.PI * 2;
      const dist = 8 + Math.random() * 18;
      this.playLeafBreeze(
        ctx,
        dest,
        playerX + Math.cos(angle) * dist,
        playerY + 3.5,
        playerZ + Math.sin(angle) * dist
      );
    }

    // 3. Creek / ocean bubbles / frozen ice creaks
    this.creekTimer -= dt;
    if (this.creekTimer <= 0) {
      this.creekTimer = this.currentBiome === 'ocean' ? 0.55 + Math.random() * 0.6 : 0.8 + Math.random() * 0.7;
      if (this.currentBiome === 'ocean') {
        const angle = Math.random() * Math.PI * 2;
        const dist = 4 + Math.random() * 14;
        this.playCreekBubble(ctx, dest, playerX + Math.cos(angle) * dist, playerY + 0.5, playerZ + Math.sin(angle) * dist);
      } else {
        const cz = sampleCreekZ(playerX);
        const distToCreek = Math.abs(playerZ - cz);
        if (distToCreek < 24) {
          this.playCreekBubble(ctx, dest, playerX + (Math.random() - 0.5) * 6, -0.2, cz);
        }
      }
    }
  }

  private playDesertHawk(ctx: AudioContext, dest: AudioNode, x: number, y: number, z: number): void {
    const now = ctx.currentTime;
    const panner = this.createPanner(ctx, x, y, z, 8, 56, 1.0);
    panner.connect(dest);
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(2400, now);
    osc.frequency.exponentialRampToValueAtTime(1150, now + 0.65);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;
    bp.Q.value = 3.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);
    osc.connect(bp);
    bp.connect(g);
    g.connect(panner);
    osc.start(now);
    osc.stop(now + 0.7);
  }

  private playOceanWhaleHum(ctx: AudioContext, dest: AudioNode, x: number, y: number, z: number): void {
    const now = ctx.currentTime;
    const panner = this.createPanner(ctx, x, y, z, 8, 56, 0.9);
    panner.connect(dest);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(270, now + 0.45);
    osc.frequency.exponentialRampToValueAtTime(150, now + 1.1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);
    osc.connect(g);
    g.connect(panner);
    osc.start(now);
    osc.stop(now + 1.2);
  }

  private playArcticWindChime(ctx: AudioContext, dest: AudioNode, x: number, y: number, z: number): void {
    const now = ctx.currentTime;
    const panner = this.createPanner(ctx, x, y, z, 7, 50, 1.0);
    panner.connect(dest);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620 + Math.random() * 240, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.85);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.075, now + 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
    osc.connect(g);
    g.connect(panner);
    osc.start(now);
    osc.stop(now + 0.92);
  }

  private playAmbientBird(
    ctx: AudioContext,
    dest: AudioNode,
    x: number,
    y: number,
    z: number
  ): void {
    const now = ctx.currentTime;
    const panner = this.createPanner(ctx, x, y, z, 6, 48, 1.0);
    panner.connect(dest);

    const notes = 2 + Math.floor(Math.random() * 3);
    const baseFreq = 2200 + Math.random() * 1400;
    for (let i = 0; i < notes; i++) {
      const t = now + i * (0.11 + Math.random() * 0.04);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const f0 = baseFreq * (0.9 + Math.random() * 0.25);
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f0 * (i % 2 === 0 ? 1.28 : 0.82), t + 0.075);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);

      osc.connect(g);
      g.connect(panner);
      osc.start(t);
      osc.stop(t + 0.095);
    }
  }

  private playLeafBreeze(
    ctx: AudioContext,
    dest: AudioNode,
    x: number,
    y: number,
    z: number
  ): void {
    const now = ctx.currentTime;
    const panner = this.createPanner(ctx, x, y, z, 6, 40, 1.0);
    panner.connect(dest);

    const src = ctx.createBufferSource();
    src.buffer = this.ensureNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(750 + Math.random() * 350, now);
    filter.Q.value = 1.6;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.065, now + 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);

    src.connect(filter);
    filter.connect(g);
    g.connect(panner);
    src.start(now, 0, 1.4);
  }

  private playCreekBubble(
    ctx: AudioContext,
    dest: AudioNode,
    x: number,
    y: number,
    z: number
  ): void {
    const now = ctx.currentTime;
    const panner = this.createPanner(ctx, x, y, z, 3.5, 26, 1.3);
    panner.connect(dest);

    // Gentle water burble
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const f = 420 + Math.random() * 340;
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 1.45, now + 0.08);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.075, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(g);
    g.connect(panner);
    osc.start(now);
    osc.stop(now + 0.095);

    // Soft stream hush
    const n = ctx.createBufferSource();
    n.buffer = this.ensureNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1100;
    bp.Q.value = 0.9;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now);
    ng.gain.linearRampToValueAtTime(0.045, now + 0.2);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
    n.connect(bp);
    bp.connect(ng);
    ng.connect(panner);
    n.start(now, Math.random() * 0.5, 0.75);
  }

  /**
   * Play a distinct, recognizable, 3D-spatialized vocalization for any of the 20 forest animals!
   */
  public playAnimalVoice(
    archetype: AnimalArchetype,
    mood: AnimalVoiceMood,
    x: number,
    y: number,
    z: number
  ): void {
    if (this.audio.isMuted()) return;
    const ctx = this.audio.context;
    const dest = this.audio.sfxGain;
    if (!ctx || !dest || ctx.state !== 'running') return;

    const dist = Math.hypot(
      x - this.listenerPos.x,
      y - this.listenerPos.y,
      z - this.listenerPos.z
    );
    if (dist > 58) return;
    if (this.activeVoices >= 6) return;

    this.activeVoices += 1;
    const now = ctx.currentTime;
    const panner = this.createPanner(ctx, x, y, z, 5.0, 62, 1.15);
    panner.connect(dest);

    const moodPitch =
      mood === 'hit'
        ? 1.18
        : mood === 'alert'
          ? 1.12
          : mood === 'laugh'
            ? 1.08
            : mood === 'defeat'
              ? 0.86
              : 1.0;
    const pRand = moodPitch * (0.94 + Math.random() * 0.12);
    const vol = mood === 'idle' ? 0.34 : mood === 'laugh' ? 0.5 : 0.56;

    const out = ctx.createGain();
    out.gain.value = vol;
    out.connect(panner);

    let durationSec = 0.45;

    const makeTone = (
      type: OscillatorType,
      fStart: number,
      fEnd: number,
      startOffset: number,
      dur: number,
      peak = 0.6,
      filterFreq?: number,
      filterQ = 2.0
    ) => {
      const t0 = now + startOffset;
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(30, fStart * pRand), t0);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, fEnd * pRand), t0 + dur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.03, dur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      if (filterFreq) {
        const flt = ctx.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.value = filterFreq * pRand;
        flt.Q.value = filterQ;
        osc.connect(flt);
        flt.connect(g);
      } else {
        osc.connect(g);
      }
      g.connect(out);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
      durationSec = Math.max(durationSec, startOffset + dur + 0.05);
    };

    const makeNoise = (
      startOffset: number,
      dur: number,
      filterType: BiquadFilterType,
      freq: number,
      q: number,
      peak = 0.5
    ) => {
      const t0 = now + startOffset;
      const src = ctx.createBufferSource();
      src.buffer = this.ensureNoiseBuffer(ctx);
      const flt = ctx.createBiquadFilter();
      flt.type = filterType;
      flt.frequency.value = freq;
      flt.Q.value = q;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.02, dur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      src.connect(flt);
      flt.connect(g);
      g.connect(out);
      src.start(t0, Math.random() * 0.4, dur + 0.02);
      durationSec = Math.max(durationSec, startOffset + dur + 0.05);
    };

    switch (archetype) {
      case 'squirrel': {
        // Rapid staccato "chuk-chuk-chee!" chatter
        makeTone('triangle', 1450, 2100, 0.0, 0.06, 0.55);
        makeTone('triangle', 1550, 2250, 0.075, 0.06, 0.55);
        makeTone('sine', 1800, 2550, 0.15, 0.12, 0.58);
        break;
      }
      case 'rabbit': {
        // Percussive foot thump + cute high nose squeak
        makeTone('sine', 105, 42, 0.0, 0.11, 0.85);
        makeTone('sine', 1650, 2150, 0.08, 0.09, 0.42);
        makeTone('sine', 1800, 1450, 0.18, 0.08, 0.36);
        break;
      }
      case 'fox': {
        // Playful sharp "yip-yap!"
        makeTone('sawtooth', 680, 1420, 0.0, 0.12, 0.5, 1250, 2.2);
        makeTone('sawtooth', 1320, 580, 0.11, 0.11, 0.42, 1100, 2.0);
        makeTone('sawtooth', 740, 1520, 0.24, 0.13, 0.52, 1300, 2.2);
        break;
      }
      case 'deer': {
        // Gentle nasal bleat / mew
        makeTone('sawtooth', 540, 440, 0.0, 0.34, 0.48, 860, 2.6);
        makeTone('triangle', 270, 220, 0.0, 0.34, 0.32);
        break;
      }
      case 'raccoon': {
        // Purring trilled chitter / chirr
        for (let i = 0; i < 5; i++) {
          makeTone('triangle', 680 + i * 70, 880 + i * 50, i * 0.055, 0.05, 0.44);
        }
        break;
      }
      case 'bear': {
        // Deep warm rumbly growl / grumble
        const t0 = now;
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(102 * pRand, t0);
        osc.frequency.exponentialRampToValueAtTime(68 * pRand, t0 + 0.48);
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 26;
        const lfoG = ctx.createGain();
        lfoG.gain.value = 18;
        lfo.connect(lfoG);
        lfoG.connect(osc.frequency);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 310;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.75, t0 + 0.06);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.52);
        osc.connect(lp);
        lp.connect(g);
        g.connect(out);
        osc.start(t0);
        lfo.start(t0);
        osc.stop(t0 + 0.54);
        lfo.stop(t0 + 0.54);
        durationSec = 0.58;
        break;
      }
      case 'owl': {
        // Classic resonant "hoo-hooo!"
        makeTone('sine', 430, 395, 0.0, 0.14, 0.62);
        makeTone('sine', 415, 345, 0.2, 0.34, 0.68);
        makeNoise(0.2, 0.28, 'bandpass', 420, 4.0, 0.14);
        break;
      }
      case 'badger': {
        // Gruff chuffing snarl / hiss-grunt
        makeTone('sawtooth', 148, 102, 0.0, 0.24, 0.62, 340, 1.8);
        makeNoise(0.04, 0.22, 'bandpass', 1100, 1.8, 0.45);
        break;
      }
      case 'hedgehog': {
        // Cute rhythmic snuffle-snuff + tiny squeak
        makeNoise(0.0, 0.07, 'bandpass', 1850, 2.2, 0.42);
        makeNoise(0.09, 0.07, 'bandpass', 2100, 2.2, 0.42);
        makeTone('sine', 1950, 2350, 0.18, 0.08, 0.44);
        break;
      }
      case 'chipmunk': {
        // Super fast high-pitched "chip-chip-chip!"
        makeTone('sine', 2400, 3300, 0.0, 0.055, 0.48);
        makeTone('sine', 2550, 3450, 0.07, 0.055, 0.48);
        makeTone('sine', 2600, 3100, 0.14, 0.07, 0.5);
        break;
      }
      case 'beaver': {
        // Flat tail slap + toothy wood-chatter
        makeNoise(0.0, 0.09, 'lowpass', 720, 1.2, 0.78);
        makeTone('sine', 135, 52, 0.0, 0.1, 0.72);
        makeTone('square', 460, 380, 0.13, 0.04, 0.3, 900, 3.0);
        makeTone('square', 490, 400, 0.19, 0.04, 0.3, 900, 3.0);
        break;
      }
      case 'skunk': {
        // Defensive sharp hiss + tiny stomp
        makeTone('sine', 120, 58, 0.0, 0.07, 0.55);
        makeNoise(0.04, 0.32, 'highpass', 2800, 1.2, 0.55);
        break;
      }
      case 'porcupine': {
        // Crisp woody quill clicks + soft nasal whine
        for (let i = 0; i < 4; i++) {
          makeNoise(i * 0.045, 0.028, 'bandpass', 2600 + i * 250, 4.5, 0.55);
        }
        makeTone('triangle', 640, 780, 0.16, 0.16, 0.36);
        break;
      }
      case 'moose': {
        // Deep resonant foghorn-like bellow
        makeTone('sawtooth', 118, 92, 0.0, 0.55, 0.72, 310, 2.4);
        makeTone('triangle', 236, 184, 0.0, 0.55, 0.36, 480, 2.0);
        break;
      }
      case 'wolf': {
        // Melodic mini howl ("awooo!")
        const t0 = now;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(300 * pRand, t0);
        osc.frequency.exponentialRampToValueAtTime(560 * pRand, t0 + 0.22);
        osc.frequency.exponentialRampToValueAtTime(420 * pRand, t0 + 0.62);
        const osc2 = ctx.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(600 * pRand, t0);
        osc2.frequency.exponentialRampToValueAtTime(1120 * pRand, t0 + 0.22);
        osc2.frequency.exponentialRampToValueAtTime(840 * pRand, t0 + 0.62);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.58, t0 + 0.08);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.64);
        const g2 = ctx.createGain();
        g2.gain.value = 0.22;
        osc.connect(g);
        osc2.connect(g2);
        g2.connect(g);
        g.connect(out);
        osc.start(t0);
        osc2.start(t0);
        osc.stop(t0 + 0.66);
        osc2.stop(t0 + 0.66);
        durationSec = 0.7;
        break;
      }
      case 'lynx': {
        // Feline yowl / screech-meow
        makeTone('sawtooth', 390, 680, 0.0, 0.16, 0.54, 1150, 2.5);
        makeTone('sawtooth', 680, 310, 0.15, 0.24, 0.52, 920, 2.5);
        break;
      }
      case 'boar': {
        // Gruff snorting "oink-grunt!"
        makeTone('sawtooth', 145, 210, 0.0, 0.12, 0.65, 420, 2.2);
        makeNoise(0.02, 0.12, 'bandpass', 650, 2.0, 0.35);
        makeTone('sawtooth', 180, 115, 0.15, 0.14, 0.62, 360, 2.0);
        break;
      }
      case 'turkey': {
        // Unmistakable warbly "gobble-gobble-gobble!"
        const t0 = now;
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(590 * pRand, t0);
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 19;
        const lfoG = ctx.createGain();
        lfoG.gain.value = 165 * pRand;
        lfo.connect(lfoG);
        lfoG.connect(osc.frequency);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 950 * pRand;
        bp.Q.value = 2.4;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.62, t0 + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);
        osc.connect(bp);
        bp.connect(g);
        g.connect(out);
        osc.start(t0);
        lfo.start(t0);
        osc.stop(t0 + 0.44);
        lfo.stop(t0 + 0.44);
        durationSec = 0.48;
        break;
      }
      case 'duck': {
        // Classic comical "quack-quack!"
        for (let i = 0; i < 2; i++) {
          const t0 = now + i * 0.17;
          const osc = ctx.createOscillator();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(280 * pRand, t0);
          osc.frequency.exponentialRampToValueAtTime(220 * pRand, t0 + 0.13);
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(920 * pRand, t0);
          bp.frequency.exponentialRampToValueAtTime(1550 * pRand, t0 + 0.05);
          bp.frequency.exponentialRampToValueAtTime(820 * pRand, t0 + 0.13);
          bp.Q.value = 3.0;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(0.68, t0 + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
          osc.connect(bp);
          bp.connect(g);
          g.connect(out);
          osc.start(t0);
          osc.stop(t0 + 0.15);
        }
        durationSec = 0.38;
        break;
      }
      case 'frog': {
        // Bouncy pond "rib-bit!"
        makeTone('sawtooth', 190, 480, 0.0, 0.09, 0.58, 620, 3.2);
        makeTone('sawtooth', 240, 620, 0.13, 0.11, 0.62, 780, 3.2);
        break;
      }
      // ===== DESERT ANIMALS =====
      case 'coyote': {
        // Yipping desert howl
        makeTone('sawtooth', 520, 980, 0.0, 0.12, 0.5, 1100, 2.2);
        makeTone('triangle', 460, 820, 0.14, 0.34, 0.55);
        break;
      }
      case 'roadrunner': {
        // Classic playful "beep-beep!"
        makeTone('sine', 1650, 1780, 0.0, 0.08, 0.6);
        makeTone('sine', 1650, 1820, 0.11, 0.09, 0.62);
        break;
      }
      case 'rattlesnake': {
        // Crisp dry tail rattle + hiss
        for (let i = 0; i < 6; i++) {
          makeNoise(i * 0.04, 0.025, 'highpass', 4200, 1.6, 0.55);
        }
        makeNoise(0.24, 0.18, 'bandpass', 3200, 2.2, 0.42);
        break;
      }
      case 'armadillo':
      case 'tortoise': {
        // Soft earthy grunt + shell tap
        makeTone('triangle', 220, 145, 0.0, 0.16, 0.52);
        makeNoise(0.08, 0.06, 'bandpass', 950, 3.0, 0.42);
        break;
      }
      case 'jackrabbit':
      case 'arctic_hare': {
        makeTone('sine', 110, 48, 0.0, 0.1, 0.78);
        makeTone('sine', 1750, 2300, 0.09, 0.09, 0.44);
        break;
      }
      case 'scorpion':
      case 'crab': {
        // Snappy pincer clicks!
        makeNoise(0.0, 0.035, 'bandpass', 3000, 4.0, 0.62);
        makeNoise(0.09, 0.035, 'bandpass', 3400, 4.0, 0.62);
        break;
      }
      case 'camel': {
        // Warm groany camel grumble
        makeTone('sawtooth', 160, 118, 0.0, 0.36, 0.62, 420, 2.0);
        makeTone('sawtooth', 130, 95, 0.22, 0.22, 0.52, 340, 2.2);
        break;
      }
      case 'meerkat': {
        // Alert sentry chirp-bark!
        makeTone('triangle', 1200, 1850, 0.0, 0.07, 0.52);
        makeTone('triangle', 1350, 1950, 0.1, 0.07, 0.52);
        break;
      }
      case 'vulture': {
        makeTone('sawtooth', 980, 560, 0.0, 0.28, 0.52, 1300, 2.6);
        break;
      }
      // ===== OCEAN ANIMALS =====
      case 'dolphin': {
        // Joyful dolphin clicks + rising whistle!
        makeNoise(0.0, 0.025, 'highpass', 3600, 2.0, 0.45);
        makeNoise(0.05, 0.025, 'highpass', 3800, 2.0, 0.45);
        makeTone('sine', 1800, 3400, 0.1, 0.24, 0.56);
        break;
      }
      case 'shark': {
        // Deep water whoosh + low jaw snap
        makeTone('sine', 110, 46, 0.0, 0.18, 0.72);
        makeNoise(0.06, 0.16, 'lowpass', 620, 1.4, 0.55);
        break;
      }
      case 'octopus':
      case 'pufferfish':
      case 'clownfish':
      case 'seahorse':
      case 'stingray': {
        // Playful underwater bloop-bloop!
        makeTone('sine', 340, 760, 0.0, 0.09, 0.56);
        makeTone('sine', 420, 920, 0.11, 0.09, 0.56);
        break;
      }
      case 'sea_turtle': {
        makeTone('sine', 260, 420, 0.0, 0.18, 0.48);
        makeTone('sine', 380, 220, 0.16, 0.16, 0.44);
        break;
      }
      case 'seal':
      case 'walrus': {
        // Classic playful "arf-arf!" bark
        makeTone('sawtooth', 240, 360, 0.0, 0.13, 0.62, 680, 2.2);
        makeTone('sawtooth', 230, 340, 0.17, 0.13, 0.62, 640, 2.2);
        break;
      }
      // ===== ARCTIC TUNDRA ANIMALS =====
      case 'polar_bear': {
        makeTone('sawtooth', 95, 62, 0.0, 0.42, 0.68, 280, 2.0);
        break;
      }
      case 'arctic_fox': {
        makeTone('sawtooth', 760, 1540, 0.0, 0.12, 0.5, 1300, 2.2);
        makeTone('sawtooth', 820, 1620, 0.16, 0.12, 0.5, 1350, 2.2);
        break;
      }
      case 'penguin':
      case 'puffin': {
        // Comical nasal penguin honk!
        makeTone('sawtooth', 390, 320, 0.0, 0.14, 0.62, 1100, 3.0);
        makeTone('sawtooth', 420, 350, 0.18, 0.14, 0.62, 1180, 3.0);
        break;
      }
      case 'snowy_owl': {
        makeTone('sine', 490, 440, 0.0, 0.15, 0.6);
        makeTone('sine', 460, 380, 0.2, 0.32, 0.64);
        break;
      }
      case 'caribou':
      case 'musk_ox': {
        makeTone('sawtooth', 140, 105, 0.0, 0.38, 0.65, 360, 2.2);
        break;
      }
      case 'narwhal': {
        // Magical arctic whale chirp-hum
        makeTone('sine', 520, 980, 0.0, 0.24, 0.54);
        makeTone('sine', 980, 640, 0.22, 0.24, 0.48);
        break;
      }
    }

    window.setTimeout(() => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    }, Math.ceil(durationSec * 1000) + 40);
  }
}
