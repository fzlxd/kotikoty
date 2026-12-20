import { ASSET_PATHS } from '../core/constants';
import { clamp01 } from '../platform/storage';

const UNLOCK_EVENTS: readonly string[] = ['pointerdown', 'keydown', 'touchstart', 'click'];

// Shared perceptual volume curve: identical 0% (-Inf), 1% (-60 dB), 50% (-9.03 dB), 100% (0 dB) for BGM and SFX
export function sliderToGain(vol: number): number {
  const v = clamp01(vol);
  return v <= 0 ? 0 : Math.pow(v, 1.5);
}

export interface AudioManagerOptions {
  getMusicVolume: () => number;
  getSfxVolume: () => number;
  bgmAudioEl: HTMLAudioElement | null;
}

export interface AudioSfx {
  pick(): void;
  select(): void;
  uiClick(): void;
  invalid(): void;
  trayRefill(): void;
  newBest(): void;
  place(): void;
  clear(lines: number, comboLevel: number): void;
  allClear(): void;
  gameOver(): void;
}

export interface AudioManager {
  ensureAudio(): AudioContext | null;
  tryStartBgm(): void;
  pauseBgm(): void;
  suspendForBackground(): void;
  resumeFromBackground(): void;
  syncMusicVolume(vol: number): void;
  syncSfxVolume(vol: number): void;
  setBgmRawBytes(buf: ArrayBuffer): void;
  setPlaceSfxRawBytes(buf: ArrayBuffer): void;
  sfx: AudioSfx;
}

export function createAudioManager({ getMusicVolume, getSfxVolume, bgmAudioEl }: AudioManagerOptions): AudioManager {
  let audioCtx: AudioContext | null = null;
  let bgmRawBytes: ArrayBuffer | null = null;
  let bgmBuffer: AudioBuffer | null = null;
  let bgmBufferPromise: Promise<AudioBuffer | null> | null = null;
  let bgmSource: AudioBufferSourceNode | null = null;
  let bgmGain: GainNode | null = null;
  let bgmPlayingWebAudio = false;
  let bgmUnlockArmed = false;
  let isBackgrounded = false;

  let sfxPreBus: GainNode | null = null;
  let sfxCompressor: DynamicsCompressorNode | null = null;
  let sfxMasterGain: GainNode | null = null;

  let placeSfxRawBytes: ArrayBuffer | null = null;
  let placeSfxBuffer: AudioBuffer | null = null;
  let placeSfxRawPromise: Promise<ArrayBuffer | null> | null = null;
  let placeSfxDecodePromise: Promise<AudioBuffer | null> | null = null;

  function isPageHidden(): boolean {
    return isBackgrounded || (typeof document !== 'undefined' && Boolean(document.hidden));
  }

  function ensureAudioContext(): AudioContext | null {
    if (!audioCtx) {
      const win = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
      const Ctx = win.AudioContext || win.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (!isPageHidden() && audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function ensureSfxBus(ctx: AudioContext | null): GainNode | null {
    if (!ctx) return null;
    if (!sfxPreBus || !sfxCompressor || !sfxMasterGain) {
      sfxPreBus = ctx.createGain();
      sfxPreBus.gain.value = 1.0;

      sfxCompressor = ctx.createDynamicsCompressor();
      sfxCompressor.threshold.value = -6;
      sfxCompressor.knee.value = 4;
      sfxCompressor.ratio.value = 4;
      sfxCompressor.attack.value = 0.002;
      sfxCompressor.release.value = 0.08;

      sfxMasterGain = ctx.createGain();
      sfxMasterGain.gain.value = sliderToGain(getSfxVolume());

      sfxPreBus.connect(sfxCompressor);
      sfxCompressor.connect(sfxMasterGain);
      sfxMasterGain.connect(ctx.destination);
    }
    return sfxPreBus;
  }

  function loadPlaceSfx(ctx: AudioContext | null): Promise<AudioBuffer | null> {
    if (!ctx) return Promise.resolve(null);
    if (placeSfxBuffer) return Promise.resolve(placeSfxBuffer);
    if (!placeSfxDecodePromise) {
      const sourcePromise = placeSfxRawBytes
        ? Promise.resolve(placeSfxRawBytes)
        : (placeSfxRawPromise || (placeSfxRawPromise = fetch(ASSET_PATHS.PLACE_SFX)
          .then((res) => (res.ok ? res.arrayBuffer() : null))
          .catch(() => null)));
      placeSfxDecodePromise = sourcePromise
        .then((raw) => (raw ? ctx.decodeAudioData(raw.slice(0)) : null))
        .then((decoded) => {
          placeSfxBuffer = decoded;
          return decoded;
        })
        .catch(() => null);
    }
    return placeSfxDecodePromise;
  }

  function playPlaceSfxFallback(): void {
    if (isPageHidden()) return;
    const sfxGain = sliderToGain(getSfxVolume());
    if (sfxGain <= 0) return;
    try {
      const a = new Audio(ASSET_PATHS.PLACE_SFX);
      a.volume = sfxGain;
      a.play().catch(() => {});
    } catch {
      // Ignore audio errors
    }
  }

  function ensureAudio(): AudioContext | null {
    if (getSfxVolume() <= 0 || isPageHidden()) return null;
    const ctx = ensureAudioContext();
    if (ctx) {
      ensureSfxBus(ctx);
      void loadPlaceSfx(ctx);
    }
    return ctx;
  }

  function playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.25,
    delay = 0,
  ): void {
    if (getSfxVolume() <= 0 || isPageHidden()) return;
    const ctx = ensureAudio();
    const bus = ensureSfxBus(ctx);
    if (!ctx || !bus) return;
    const peak = Math.max(0.0006, gainPeak);
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0006, peak * 0.72), now + duration * 0.38);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + duration);
    osc.connect(gain);
    gain.connect(bus);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function trimSilentEdges(ctx: AudioContext, buffer: AudioBuffer): AudioBuffer {
    const ch = buffer.getChannelData(0);
    const threshold = 0.002;
    let start = 0;
    let end = ch.length - 1;
    while (start < end && Math.abs(ch[start]) < threshold) start++;
    while (end > start && Math.abs(ch[end]) < threshold) end--;
    const sr = buffer.sampleRate;
    start = Math.max(0, start - Math.floor(sr * 0.018));
    end = Math.min(ch.length - 1, end + Math.floor(sr * 0.024));
    const len = end - start + 1;
    if (len <= sr) return buffer;

    const trimmed = ctx.createBuffer(buffer.numberOfChannels, len, sr);
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const src = buffer.getChannelData(c).subarray(start, end + 1);
      const dst = trimmed.getChannelData(c);
      dst.set(src);
      const ramp = Math.min(Math.floor(sr * 0.02), Math.floor(len / 8));
      for (let i = 0; i < ramp; i++) {
        const w = 0.5 * (1 - Math.cos((Math.PI * i) / ramp));
        dst[i] *= w;
        dst[len - 1 - i] *= w;
      }
    }
    return trimmed;
  }

  function loadBgmBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
    if (bgmBuffer) return Promise.resolve(bgmBuffer);
    if (!bgmBufferPromise) {
      const sourcePromise = bgmRawBytes
        ? Promise.resolve(bgmRawBytes.slice(0))
        : fetch(ASSET_PATHS.BGM)
          .then((res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.arrayBuffer();
          })
          .catch(() => null);
      bgmBufferPromise = sourcePromise
        .then((arr) => (arr ? ctx.decodeAudioData(arr) : null))
        .then((decoded) => {
          if (decoded) bgmBuffer = trimSilentEdges(ctx, decoded);
          return bgmBuffer;
        })
        .catch(() => null);
    }
    return bgmBufferPromise;
  }

  function stopWebAudioBgm(): void {
    if (bgmSource) {
      try { bgmSource.stop(); } catch { /* already stopped */ }
      try { bgmSource.disconnect(); } catch { /* ignore */ }
      bgmSource = null;
    }
    bgmPlayingWebAudio = false;
  }

  function startWebAudioBgm(ctx: AudioContext, buffer: AudioBuffer): void {
    if (isPageHidden()) return;
    const musicGain = sliderToGain(getMusicVolume());
    if (musicGain <= 0 || bgmPlayingWebAudio) return;
    if (!bgmGain) {
      bgmGain = ctx.createGain();
      bgmGain.gain.value = musicGain;
      bgmGain.connect(ctx.destination);
    } else {
      bgmGain.gain.value = musicGain;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = 0;
    source.loopEnd = buffer.duration;
    source.connect(bgmGain);
    source.start(0);
    bgmSource = source;
    bgmPlayingWebAudio = true;
    if (bgmAudioEl && !bgmAudioEl.paused) bgmAudioEl.pause();
  }

  function onBgmUnlockGesture(e: Event): void {
    if (isPageHidden() || getMusicVolume() <= 0) return;
    const target = e.target as HTMLElement | null;
    if (target && target.closest && target.closest('#music-mute-btn')) return;
    tryStartBgm();
  }

  function disarmBgmUnlock(): void {
    if (!bgmUnlockArmed) return;
    bgmUnlockArmed = false;
    UNLOCK_EVENTS.forEach((evt) => {
      window.removeEventListener(evt, onBgmUnlockGesture, { capture: true });
    });
  }

  function armBgmUnlock(): void {
    if (bgmUnlockArmed || isPageHidden()) return;
    bgmUnlockArmed = true;
    UNLOCK_EVENTS.forEach((evt) => {
      window.addEventListener(evt, onBgmUnlockGesture, { capture: true, passive: true });
    });
  }

  function tryStartBgm(): void {
    if (isPageHidden()) return;
    const musicGain = sliderToGain(getMusicVolume());
    if (musicGain <= 0) return;
    if (bgmAudioEl) bgmAudioEl.volume = musicGain;
    const ctx = ensureAudioContext();
    if (ctx && ctx.state === 'running') {
      void loadBgmBuffer(ctx).then((buf) => {
        if (isPageHidden() || getMusicVolume() <= 0) return;
        if (buf) {
          startWebAudioBgm(ctx, buf);
          disarmBgmUnlock();
          return;
        }
        if (bgmAudioEl && bgmAudioEl.paused) {
          bgmAudioEl.play().then(() => {
            if (isPageHidden()) bgmAudioEl.pause();
            else disarmBgmUnlock();
          }).catch(armBgmUnlock);
        }
      });
      return;
    }

    armBgmUnlock();
    if (bgmAudioEl && bgmAudioEl.paused) {
      bgmAudioEl.play().then(() => {
        if (isPageHidden()) {
          bgmAudioEl.pause();
          return;
        }
        if (ctx) {
          void loadBgmBuffer(ctx).then((buf) => {
            if (!isPageHidden() && getMusicVolume() > 0 && buf && ctx.state === 'running') {
              startWebAudioBgm(ctx, buf);
            }
          });
        }
        disarmBgmUnlock();
      }).catch(() => {
        armBgmUnlock();
      });
    }
  }

  function pauseBgm(): void {
    stopWebAudioBgm();
    if (bgmAudioEl) bgmAudioEl.pause();
    disarmBgmUnlock();
  }

  function suspendForBackground(): void {
    isBackgrounded = true;
    pauseBgm();
    if (audioCtx && audioCtx.state === 'running' && typeof audioCtx.suspend === 'function') {
      void audioCtx.suspend().catch(() => {});
    }
  }

  function resumeFromBackground(): void {
    isBackgrounded = false;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (audioCtx && audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
      void audioCtx.resume()
        .then(() => {
          if (!isPageHidden() && getMusicVolume() > 0) tryStartBgm();
        })
        .catch(() => {
          if (!isPageHidden() && getMusicVolume() > 0) tryStartBgm();
        });
      return;
    }
    if (getMusicVolume() > 0) {
      tryStartBgm();
    }
  }

  function syncMusicVolume(vol: number): void {
    const gain = sliderToGain(vol);
    if (bgmGain) bgmGain.gain.value = gain;
    if (bgmAudioEl) bgmAudioEl.volume = gain;
  }

  function syncSfxVolume(vol: number): void {
    if (sfxMasterGain) sfxMasterGain.gain.value = sliderToGain(vol);
  }

  const sfx: AudioSfx = {
    pick() {
      playTone(460, 560, 0.08, 'triangle', 0.56);
    },
    select() {
      playTone(540, 700, 0.09, 'sine', 0.37);
      playTone(720, 860, 0.07, 'triangle', 0.25, 0.035);
    },
    uiClick() {
      playTone(580, 660, 0.06, 'sine', 0.54);
    },
    invalid() {
      playTone(230, 175, 0.11, 'triangle', 0.33);
      playTone(195, 145, 0.11, 'sine', 0.23, 0.055);
    },
    trayRefill() {
      playTone(440, 523.25, 0.09, 'sine', 0.23, 0);
      playTone(523.25, 659.25, 0.1, 'sine', 0.23, 0.05);
      playTone(659.25, 783.99, 0.12, 'triangle', 0.25, 0.1);
    },
    newBest() {
      const fanfare = [587.33, 739.99, 880, 1174.66];
      fanfare.forEach((f, idx) => {
        playTone(f, f * 1.01, 0.24, 'triangle', 0.19, idx * 0.065);
      });
    },
    place() {
      if (getSfxVolume() <= 0 || isPageHidden()) return;
      const ctx = ensureAudio();
      const bus = ensureSfxBus(ctx);
      if (ctx && bus && placeSfxBuffer && ctx.state === 'running') {
        const src = ctx.createBufferSource();
        const preGain = ctx.createGain();
        src.buffer = placeSfxBuffer;
        preGain.gain.value = 1.48;
        src.connect(preGain);
        preGain.connect(bus);
        src.start(0);
        return;
      }
      if (ctx && bus) {
        void loadPlaceSfx(ctx).then((buf) => {
          if (getSfxVolume() <= 0 || isPageHidden()) return;
          if (buf && ctx.state === 'running') {
            const src = ctx.createBufferSource();
            const preGain = ctx.createGain();
            src.buffer = buf;
            preGain.gain.value = 1.48;
            src.connect(preGain);
            preGain.connect(bus);
            src.start(0);
          } else {
            playPlaceSfxFallback();
          }
        });
        return;
      }
      playPlaceSfxFallback();
    },
    clear(lines: number, comboLevel: number) {
      const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
      const baseIndex = Math.min(pentatonic.length - 1, Math.max(0, comboLevel - 1));
      const notes = Math.min(5, lines + 1);
      const voiceScale = Math.pow(notes, -0.35);
      const noteGain = 0.31 * voiceScale;
      for (let i = 0; i < notes; i++) {
        const f = pentatonic[Math.min(pentatonic.length - 1, baseIndex + i)] * (comboLevel > 3 ? 1.1 : 1);
        playTone(f * 0.94, f, 0.22, 'triangle', noteGain, i * 0.052);
      }
      // Bubble-pop harmonics synced with center burst (~205ms)
      playTone(680, 1040, 0.09, 'sine', 0.16 * voiceScale, 0.205);
      playTone(920, 1320, 0.08, 'sine', 0.13 * voiceScale, 0.25);
      if (lines >= 2 || comboLevel >= 2) {
        playTone(740, 1180, 0.14, 'sine', 0.14 * voiceScale, 0.09);
        playTone(1046.5, 783.99, 0.18, 'sine', 0.12 * voiceScale, 0.31);
      }
    },
    allClear() {
      const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      chord.forEach((f, idx) => {
        playTone(f, f * 1.01, 0.42, 'triangle', 0.15, idx * 0.06);
      });
    },
    gameOver() {
      playTone(440, 392, 0.24, 'sine', 0.21, 0);
      playTone(392, 349, 0.26, 'sine', 0.21, 0.18);
      playTone(349, 293.66, 0.42, 'sine', 0.21, 0.36);
    },
  };

  return {
    ensureAudio,
    tryStartBgm,
    pauseBgm,
    suspendForBackground,
    resumeFromBackground,
    syncMusicVolume,
    syncSfxVolume,
    setBgmRawBytes(buf: ArrayBuffer) { bgmRawBytes = buf; },
    setPlaceSfxRawBytes(buf: ArrayBuffer) { placeSfxRawBytes = buf; },
    sfx,
  };
}
