import { ASSET_PATHS } from '../core/constants';
import { clamp01 } from '../platform/storage';

// Only trusted activation events that iOS Safari / WebKit accept for audio unlock.
// pointerdown / touchstart / pointerup are NOT valid activations on iOS: calling resume()
// or recreating the AudioContext there leaves it muted and burns the recreate cooldown.
const UNLOCK_EVENTS: readonly string[] = ['touchend', 'click', 'keydown'];
const DEFERRED_SFX_WINDOW_MS = 250;
const RECREATE_COOLDOWN_MS = 600;
const FOREGROUND_SETTLE_MS = 150;
const CLOCK_WATCHDOG_MS = 260;
const CLOCK_ADVANCE_EPSILON = 0.02;

function configureAudioSession(): void {
  if (typeof navigator === 'undefined' || !('audioSession' in navigator)) return;
  try {
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session && session.type !== 'playback') {
      session.type = 'playback';
    }
  } catch {
    // Ignore on browsers without a writable audioSession API
  }
}

// Shared perceptual volume curve: identical 0% (-Inf), 1% (-60 dB), 50% (-9.03 dB), 100% (0 dB) for BGM and SFX
export function sliderToGain(vol: number): number {
  const v = clamp01(vol);
  return v <= 0 ? 0 : Math.pow(v, 1.5);
}

export interface AudioManagerOptions {
  isResumeRequired?: () => boolean;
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
  unlockFromGesture(): void;
  prepareUnlock(): void;
  clearBackgroundState(): void;
  tryStartBgm(): void;
  pauseBgm(): void;
  suspendForBackground(): void;
  resumeFromBackground(options?: { fromGesture: boolean }): void;
  syncMusicVolume(vol: number): void;
  syncSfxVolume(vol: number): void;
  setBgmRawBytes(buf: ArrayBuffer): void;
  setPlaceSfxRawBytes(buf: ArrayBuffer): void;
  sfx: AudioSfx;
}

export function createAudioManager({ getMusicVolume, getSfxVolume, bgmAudioEl, isResumeRequired }: AudioManagerOptions): AudioManager {
  let audioCtx: AudioContext | null = null;
  let audioCtxStateListener: (() => void) | null = null;
  let bgmRawBytes: ArrayBuffer | null = null;
  let bgmRawPromise: Promise<ArrayBuffer | null> | null = null;
  let bgmBuffer: AudioBuffer | null = null;
  let bgmBufferPromise: Promise<AudioBuffer | null> | null = null;
  let bgmSource: AudioBufferSourceNode | null = null;
  let mixBus: GainNode | null = null;
  let fallbackPlace: HTMLAudioElement | null = null;
  let bgmGain: GainNode | null = null;
  let bgmPlayingWebAudio = false;
  let bgmRequested = false;
  let bgmStartedAt = 0;
  let bgmOffset = 0;
  let audioUnlockArmed = false;
  let isBackgrounded = false;
  let needsHardwareRecovery = false;
  let isPerformingPipelineKick = false;
  let recoveryStartClock = 0;
  let lastRecreateAt = -Infinity;
  let resumeDelayTimer: ReturnType<typeof setTimeout> | null = null;
  let watchdogTimer: ReturnType<typeof setTimeout> | null = null;

  let sfxPreBus: GainNode | null = null;
  let sfxCompressor: DynamicsCompressorNode | null = null;
  let sfxMasterGain: GainNode | null = null;

  let placeSfxRawBytes: ArrayBuffer | null = null;
  let placeSfxBuffer: AudioBuffer | null = null;
  let placeSfxRawPromise: Promise<ArrayBuffer | null> | null = null;
  let placeSfxDecodePromise: Promise<AudioBuffer | null> | null = null;

  function isPlaybackBlocked(): boolean {
    return Boolean(isResumeRequired?.())
      || (typeof document !== 'undefined' && (document.hidden || document.visibilityState === 'hidden'));
  }

  function isPageHidden(): boolean {
    return isBackgrounded || isPlaybackBlocked();
  }

  function isCtxRunning(ctx: AudioContext): boolean {
    return ctx.state === 'running';
  }

  function needsCtxResume(ctx: AudioContext): boolean {
    const state = ctx.state as string;
    return state === 'suspended' || state === 'interrupted';
  }

  function isClockAdvancing(ctx: AudioContext, baseline: number): boolean {
    return typeof ctx.currentTime === 'number' && ctx.currentTime - baseline >= CLOCK_ADVANCE_EPSILON;
  }

  function nowMs(): number {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  }

  function hasAnyAudioEnabled(): boolean {
    return getMusicVolume() > 0 || getSfxVolume() > 0;
  }

  function currentCtxClock(ctx: AudioContext | null): number {
    return ctx && typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
  }

  function clearRecoveryTimers(): void {
    if (resumeDelayTimer !== null) {
      clearTimeout(resumeDelayTimer);
      resumeDelayTimer = null;
    }
    if (watchdogTimer !== null) {
      clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
  }

  function maybeDisarmAudioUnlock(): void {
    if (
      !needsHardwareRecovery
      && (!audioCtx || isCtxRunning(audioCtx))
      && (!bgmRequested || getMusicVolume() <= 0 || bgmPlayingWebAudio || Boolean(bgmAudioEl && !bgmAudioEl.paused))
    ) {
      disarmAudioUnlock();
    }
  }

  function markHardwareHealthy(startBgm = true): void {
    needsHardwareRecovery = false;
    if (startBgm && getMusicVolume() > 0 && !bgmPlayingWebAudio) {
      tryStartBgm();
    }
    maybeDisarmAudioUnlock();
  }

  function startClockWatchdog(ctx: AudioContext): void {
    if (watchdogTimer !== null) {
      clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
    const t0 = currentCtxClock(ctx);
    watchdogTimer = setTimeout(() => {
      watchdogTimer = null;
      if (typeof window === 'undefined' || audioCtx !== ctx || isPageHidden() || !hasAnyAudioEnabled()) return;
      if (isCtxRunning(ctx)) {
        if (isClockAdvancing(ctx, t0)) {
          markHardwareHealthy(true);
          return;
        }
        // Zombie pipeline: browser reports 'running' while the audio hardware clock stays frozen
        needsHardwareRecovery = true;
        armAudioUnlock();
        if (nowMs() - lastRecreateAt >= RECREATE_COOLDOWN_MS) {
          recreateAudioContext(getMusicVolume() > 0);
        }
        return;
      }
      if (needsCtxResume(ctx)) {
        needsHardwareRecovery = true;
        armAudioUnlock();
      }
    }, CLOCK_WATCHDOG_MS);
  }

  function detachStateChange(ctx: AudioContext): void {
    if (!audioCtxStateListener) return;
    if (typeof ctx.removeEventListener === 'function') {
      ctx.removeEventListener('statechange', audioCtxStateListener);
    } else if ((ctx as { onstatechange?: (() => void) | null }).onstatechange === audioCtxStateListener) {
      ctx.onstatechange = null;
    }
    audioCtxStateListener = null;
  }

  function stopWebAudioBgm(): void {
    if (bgmSource) {
      if (audioCtx && bgmBuffer && bgmBuffer.duration > 0 && typeof audioCtx.currentTime === 'number') {
        const elapsed = Math.max(0, audioCtx.currentTime - bgmStartedAt);
        bgmOffset = (bgmOffset + elapsed) % bgmBuffer.duration;
      }
      try { bgmSource.stop(); } catch { /* already stopped */ }
      try { bgmSource.disconnect(); } catch { /* ignore */ }
      bgmSource = null;
    }
    bgmPlayingWebAudio = false;
  }

  function resetAudioContext(closeOld = true): void {
    const prev = audioCtx;
    stopWebAudioBgm();
    audioCtx = null;
    sfxPreBus = null;
    sfxCompressor = null;
    sfxMasterGain = null;
    mixBus = null;
    bgmGain = null;
    bgmBuffer = null;
    bgmBufferPromise = null;
    placeSfxBuffer = null;
    placeSfxDecodePromise = null;
    if (prev) {
      detachStateChange(prev);
      if (closeOld && prev.state !== 'closed' && typeof prev.close === 'function') {
        try { void prev.close().catch(() => {}); } catch { /* ignore */ }
      }
    }
  }

  function primeAudioHardware(ctx: AudioContext): void {
    if (typeof ctx.createBuffer !== 'function' || typeof ctx.createBufferSource !== 'function' || !ctx.destination) {
      return;
    }
    try {
      const buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
    } catch {
      // Safe no-op on restricted or minimal AudioContext implementations
    }
  }

  function attachStateChange(ctx: AudioContext): void {
    const onStateChange = (): void => {
      if (audioCtx !== ctx) return;
      const state = ctx.state as string;
      if (state === 'interrupted' || state === 'suspended') {
        if (isPerformingPipelineKick && state === 'suspended') {
          return;
        }
        if (state === 'interrupted') {
          needsHardwareRecovery = true;
        }
        stopWebAudioBgm();
        if (!isPageHidden() && hasAnyAudioEnabled()) {
          armAudioUnlock();
          if (typeof ctx.resume === 'function') {
            try { void ctx.resume().catch(() => {}); } catch { /* ignore */ }
          }
        }
        return;
      }
      if (state === 'running') {
        if (isPageHidden()) {
          suspendForBackground();
          return;
        }
        if (bgmRequested && getMusicVolume() > 0 && !bgmPlayingWebAudio) {
          void loadBgmBuffer(ctx).then((buf) => {
            if (audioCtx !== ctx || isPageHidden() || getMusicVolume() <= 0 || !isCtxRunning(ctx)) return;
            if (buf) {
              startWebAudioBgm(ctx, buf);
              maybeDisarmAudioUnlock();
            }
          });
        } else {
          maybeDisarmAudioUnlock();
        }
        return;
      }
      if (state === 'closed') {
        resetAudioContext(false);
        if (!isPageHidden() && hasAnyAudioEnabled()) {
          armAudioUnlock();
        }
      }
    };

    audioCtxStateListener = onStateChange;
    if (typeof ctx.addEventListener === 'function') {
      ctx.addEventListener('statechange', onStateChange);
    } else {
      ctx.onstatechange = onStateChange;
    }
  }

  function createOrGetAudioContext(): AudioContext | null {
    configureAudioSession();
    if (audioCtx && audioCtx.state === 'closed') {
      resetAudioContext(false);
    }
    if (!audioCtx) {
      const win = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
      const Ctx = win.AudioContext || win.webkitAudioContext;
      if (!Ctx) return null;
      try {
        audioCtx = new Ctx();
      } catch {
        return null;
      }
      attachStateChange(audioCtx);
    }
    return audioCtx;
  }

  function ensureAudioContext(): AudioContext | null {
    const ctx = createOrGetAudioContext();
    if (!ctx) return null;
    if (!isPageHidden() && needsCtxResume(ctx) && typeof ctx.resume === 'function') {
      armAudioUnlock();
      try { void ctx.resume().catch(() => {}); } catch { /* ignore */ }
    }
    return ctx;
  }

  // Protect the combined output from coincident SFX and music peaks. Scale down
  // before the shaper (its input clamps to ±1), then restore unity below 0.8.
  function getOutput(ctx: AudioContext): AudioNode {
    if (mixBus) return mixBus;
    if (typeof ctx.createWaveShaper !== 'function') return ctx.destination;
    const curve = new Float32Array(4097);
    for (let i = 0; i < curve.length; i++) {
      const sample = 4 * (2 * i / (curve.length - 1) - 1);
      const peak = Math.abs(sample);
      curve[i] = peak <= 0.8 ? sample : Math.sign(sample) * (0.8 + 0.19 * Math.tanh((peak - 0.8) / 0.19));
    }
    const limiter = ctx.createWaveShaper();
    limiter.curve = curve;
    limiter.connect(ctx.destination);
    mixBus = ctx.createGain();
    mixBus.gain.value = 0.25;
    mixBus.connect(limiter);
    return mixBus;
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
      sfxMasterGain.connect(getOutput(ctx));
    }
    return sfxPreBus;
  }

  function loadPlaceSfx(ctx: AudioContext | null): Promise<AudioBuffer | null> {
    if (!ctx) return Promise.resolve(null);
    if (placeSfxBuffer && audioCtx === ctx) return Promise.resolve(placeSfxBuffer);
    if (!placeSfxDecodePromise) {
      const sourcePromise = placeSfxRawBytes
        ? Promise.resolve(placeSfxRawBytes)
        : (placeSfxRawPromise || (placeSfxRawPromise = fetch(ASSET_PATHS.PLACE_SFX)
          .then((res) => (res.ok ? res.arrayBuffer() : null))
          .then((raw) => {
            if (raw) {
              placeSfxRawBytes = raw;
            } else {
              placeSfxRawPromise = null;
            }
            return raw;
          })
          .catch(() => {
            placeSfxRawPromise = null;
            return null;
          })));
      const currentPromise = sourcePromise
        .then((raw) => {
          if (!raw || audioCtx !== ctx) return null;
          return ctx.decodeAudioData(raw.slice(0));
        })
        .then((decoded) => {
          if (audioCtx !== ctx) return null;
          if (!decoded) {
            if (placeSfxDecodePromise === currentPromise) placeSfxDecodePromise = null;
            return null;
          }
          placeSfxBuffer = decoded;
          return decoded;
        })
        .catch(() => {
          if (placeSfxDecodePromise === currentPromise) placeSfxDecodePromise = null;
          return null;
        });
      placeSfxDecodePromise = currentPromise;
    }
    return placeSfxDecodePromise;
  }

  function playPlaceSfxFallback(): void {
    if (isPageHidden()) return;
    const sfxGain = sliderToGain(getSfxVolume());
    if (sfxGain <= 0) return;
    try {
      fallbackPlace ??= new Audio(ASSET_PATHS.PLACE_SFX);
      const a = fallbackPlace;
      a.currentTime = 0;
      a.volume = sfxGain;
      a.play().catch(() => {});
    } catch {
      // Ignore audio errors
    }
  }

  function playPlaceBuffer(ctx: AudioContext, bus: GainNode, buf: AudioBuffer): void {
    const src = ctx.createBufferSource();
    const preGain = ctx.createGain();
    src.buffer = buf;
    preGain.gain.value = 1.48;
    src.connect(preGain);
    preGain.connect(bus);
    src.start(0);
  }

  function playPlaceOnCtx(ctx: AudioContext, bus: GainNode): void {
    if (placeSfxBuffer) {
      playPlaceBuffer(ctx, bus, placeSfxBuffer);
      return;
    }
    void loadPlaceSfx(ctx).then((buf) => {
      if (audioCtx !== ctx || getSfxVolume() <= 0 || isPageHidden()) return;
      if (buf && isCtxRunning(ctx)) {
        const activeBus = ensureSfxBus(ctx);
        if (activeBus) playPlaceBuffer(ctx, activeBus, buf);
      } else {
        playPlaceSfxFallback();
      }
    });
  }

  function ensureAudio(): AudioContext | null {
    if (isPlaybackBlocked()) return null;
    isBackgrounded = false;
    if (!hasAnyAudioEnabled()) return null;
    const ctx = ensureAudioContext();
    if (ctx && getSfxVolume() > 0) {
      ensureSfxBus(ctx);
      void loadPlaceSfx(ctx);
    }
    if (
      bgmRequested
      && getMusicVolume() > 0
      && !bgmPlayingWebAudio
      && (!bgmAudioEl || bgmAudioEl.paused)
      && ctx
      && isCtxRunning(ctx)
    ) {
      tryStartBgm();
    }
    return ctx;
  }

  function scheduleToneOnCtx(
    ctx: AudioContext,
    bus: GainNode,
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    delay: number,
  ): void {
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
    if (isCtxRunning(ctx)) {
      scheduleToneOnCtx(ctx, bus, freqStart, freqEnd, duration, type, gainPeak, delay);
      return;
    }
    if (needsCtxResume(ctx)) {
      const requestedAt = nowMs();
      armAudioUnlock();
      if (typeof ctx.resume === 'function') {
        void ctx.resume()
          .then(() => {
            if (
              audioCtx === ctx
              && !isPageHidden()
              && getSfxVolume() > 0
              && isCtxRunning(ctx)
              && nowMs() - requestedAt < DEFERRED_SFX_WINDOW_MS
            ) {
              const activeBus = ensureSfxBus(ctx);
              if (activeBus) scheduleToneOnCtx(ctx, activeBus, freqStart, freqEnd, duration, type, gainPeak, delay);
            }
          })
          .catch(() => {});
      }
    }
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
    if (bgmBuffer && audioCtx === ctx) return Promise.resolve(bgmBuffer);
    if (!bgmBufferPromise) {
      const sourcePromise = bgmRawBytes
        ? Promise.resolve(bgmRawBytes)
        : (bgmRawPromise || (bgmRawPromise = fetch(ASSET_PATHS.BGM)
          .then((res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.arrayBuffer();
          })
          .then((arr) => {
            bgmRawBytes = arr;
            return arr;
          })
          .catch(() => {
            bgmRawPromise = null;
            return null;
          })));
      const currentPromise = sourcePromise
        .then((arr) => {
          if (!arr || audioCtx !== ctx) return null;
          return ctx.decodeAudioData(arr.slice(0));
        })
        .then((decoded) => {
          if (audioCtx !== ctx) return null;
          if (!decoded) {
            if (bgmBufferPromise === currentPromise) bgmBufferPromise = null;
            return null;
          }
          bgmBuffer = trimSilentEdges(ctx, decoded);
          return bgmBuffer;
        })
        .catch(() => {
          if (bgmBufferPromise === currentPromise) bgmBufferPromise = null;
          return null;
        });
      bgmBufferPromise = currentPromise;
    }
    return bgmBufferPromise;
  }

  function startWebAudioBgm(ctx: AudioContext, buffer: AudioBuffer): void {
    if (isPageHidden() || audioCtx !== ctx || !isCtxRunning(ctx)) return;
    const musicGain = sliderToGain(getMusicVolume());
    if (musicGain <= 0 || bgmPlayingWebAudio) return;
    if (!bgmGain) {
      bgmGain = ctx.createGain();
      bgmGain.gain.value = musicGain;
      bgmGain.connect(getOutput(ctx));
    } else {
      bgmGain.gain.value = musicGain;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = 0;
    source.loopEnd = buffer.duration;
    if (
      bgmAudioEl
      && !bgmAudioEl.paused
      && Number.isFinite(bgmAudioEl.currentTime)
      && bgmAudioEl.currentTime > 0
      && bgmOffset === 0
    ) {
      bgmOffset = bgmAudioEl.currentTime;
    }
    const dur = buffer.duration;
    const offset = dur > 0 ? ((bgmOffset % dur) + dur) % dur : 0;
    source.connect(bgmGain);
    source.start(0, offset);
    bgmStartedAt = currentCtxClock(ctx);
    bgmOffset = offset;
    bgmSource = source;
    bgmPlayingWebAudio = true;
    if (bgmAudioEl && !bgmAudioEl.paused) bgmAudioEl.pause();
  }

  function recreateAudioContext(startBgm: boolean): void {
    clearRecoveryTimers();
    isPerformingPipelineKick = false;
    lastRecreateAt = nowMs();
    resetAudioContext(true);
    const fresh = createOrGetAudioContext();
    if (!fresh) return;
    primeAudioHardware(fresh);
    if (getSfxVolume() > 0) {
      ensureSfxBus(fresh);
      void loadPlaceSfx(fresh);
    }
    if (isCtxRunning(fresh)) {
      if (startBgm && getMusicVolume() > 0) {
        tryStartBgm();
      }
      startClockWatchdog(fresh);
    }
    if (typeof fresh.resume === 'function') {
      void fresh.resume()
        .then(() => {
          if (audioCtx !== fresh) return;
          if (isPageHidden()) {
            suspendForBackground();
            return;
          }
          if (isCtxRunning(fresh)) {
            if (startBgm && getMusicVolume() > 0 && !bgmPlayingWebAudio) {
              tryStartBgm();
            }
            startClockWatchdog(fresh);
          }
        })
        .catch(() => {
          if (!isPlaybackBlocked() && hasAnyAudioEnabled()) armAudioUnlock();
        });
    }
  }

  function onAudioUnlockGesture(e: Event): void {
    if (isPlaybackBlocked()) return;
    isBackgrounded = false;
    configureAudioSession();
    if (!hasAnyAudioEnabled()) {
      disarmAudioUnlock();
      return;
    }
    const target = e.target as HTMLElement | null;
    const isMusicMuteClick = Boolean(target && target.closest && target.closest('#music-mute-btn'));
    handleGestureUnlock(bgmRequested && getMusicVolume() > 0 && !isMusicMuteClick);
  }

  // Explicit start from a trusted activation (e.g. splash «Играть» button click):
  // marks BGM as requested and unlocks + starts audio synchronously inside the gesture.
  function unlockFromGesture(): void {
    if (isPlaybackBlocked()) return;
    isBackgrounded = false;
    configureAudioSession();
    if (!hasAnyAudioEnabled()) return;
    if (getMusicVolume() > 0) bgmRequested = true;
    handleGestureUnlock(bgmRequested && getMusicVolume() > 0);
  }

  function handleGestureUnlock(shouldStartBgm: boolean): void {
    // Unified cross-platform recovery: if audio needs recovery after backgrounding/interruption,
    // clear immediately if the hardware clock is already advancing, or recreate synchronously if interrupted/closed/frozen.
    if (audioCtx && needsHardwareRecovery) {
      if (isCtxRunning(audioCtx) && isClockAdvancing(audioCtx, recoveryStartClock)) {
        markHardwareHealthy(shouldStartBgm);
        return;
      }
      const state = audioCtx.state as string;
      if ((state === 'interrupted' || state === 'closed' || isCtxRunning(audioCtx)) && nowMs() - lastRecreateAt >= RECREATE_COOLDOWN_MS) {
        recreateAudioContext(shouldStartBgm);
        if (!audioCtx || !isCtxRunning(audioCtx)) {
          armAudioUnlock();
        }
        return;
      }
    }

    const ctx = createOrGetAudioContext();
    if (!ctx) {
      if (shouldStartBgm) tryStartBgm();
      return;
    }

    if (getSfxVolume() > 0) {
      ensureSfxBus(ctx);
      void loadPlaceSfx(ctx);
    }

    // Always start a 1-sample source inside the trusted gesture: WebKit lifts its
    // user-gesture audio restriction when a node starts during activation, even if
    // the context already reports 'running' while still muted.
    primeAudioHardware(ctx);

    if (needsCtxResume(ctx)) {
      if (typeof ctx.resume === 'function') {
        void ctx.resume()
          .then(() => {
            if (audioCtx !== ctx) return;
            if (isPageHidden()) {
              suspendForBackground();
              return;
            }
            if (isCtxRunning(ctx)) {
              if (shouldStartBgm) {
                tryStartBgm();
              }
              if (needsHardwareRecovery) {
                startClockWatchdog(ctx);
              } else {
                maybeDisarmAudioUnlock();
              }
            }
          })
          .catch(() => {
            if (isPageHidden()) return;
            recreateAudioContext(shouldStartBgm);
          });
      }
      return;
    }

    if (isCtxRunning(ctx)) {
      if (shouldStartBgm) {
        tryStartBgm();
      }
      if (needsHardwareRecovery) {
        startClockWatchdog(ctx);
      } else {
        maybeDisarmAudioUnlock();
      }
    }
  }

  function disarmAudioUnlock(): void {
    if (!audioUnlockArmed) return;
    audioUnlockArmed = false;
    UNLOCK_EVENTS.forEach((evt) => {
      window.removeEventListener(evt, onAudioUnlockGesture, { capture: true });
    });
  }

  function armAudioUnlock(): void {
    if (audioUnlockArmed || isPlaybackBlocked()) return;
    audioUnlockArmed = true;
    UNLOCK_EVENTS.forEach((evt) => {
      window.addEventListener(evt, onAudioUnlockGesture, { capture: true, passive: true });
    });
  }

  function tryStartBgm(): void {
    const musicGain = sliderToGain(getMusicVolume());
    if (musicGain <= 0) return;
    bgmRequested = true;
    if (isPageHidden()) {
      if (!isPlaybackBlocked() && hasAnyAudioEnabled()) {
        armAudioUnlock();
      }
      return;
    }
    if (bgmAudioEl) bgmAudioEl.volume = musicGain;
    const ctx = ensureAudioContext();
    if (ctx && isCtxRunning(ctx)) {
      void loadBgmBuffer(ctx).then((buf) => {
        if (audioCtx !== ctx || isPageHidden() || getMusicVolume() <= 0 || !isCtxRunning(ctx)) return;
        if (buf) {
          startWebAudioBgm(ctx, buf);
          maybeDisarmAudioUnlock();
          return;
        }
        if (bgmAudioEl && bgmAudioEl.paused) {
          bgmAudioEl.play().then(() => {
            if (isPageHidden()) bgmAudioEl.pause();
            else maybeDisarmAudioUnlock();
          }).catch(armAudioUnlock);
        }
      });
      return;
    }

    armAudioUnlock();
    if (bgmAudioEl && bgmAudioEl.paused) {
      bgmAudioEl.play().then(() => {
        if (isPageHidden()) {
          bgmAudioEl.pause();
          return;
        }
        if (ctx) {
          void loadBgmBuffer(ctx).then((buf) => {
            if (audioCtx === ctx && !isPageHidden() && getMusicVolume() > 0 && buf && isCtxRunning(ctx)) {
              startWebAudioBgm(ctx, buf);
              maybeDisarmAudioUnlock();
            }
          });
        }
        maybeDisarmAudioUnlock();
      }).catch(() => {
        armAudioUnlock();
      });
    }
  }

  function pauseBgm(): void {
    stopWebAudioBgm();
    if (bgmAudioEl) bgmAudioEl.pause();
    if (getMusicVolume() <= 0) bgmRequested = false;
    if (isPlaybackBlocked() || !hasAnyAudioEnabled()) {
      disarmAudioUnlock();
    }
  }

  function prepareUnlock(): void {
    if (!isPlaybackBlocked() && hasAnyAudioEnabled()) {
      armAudioUnlock();
    }
  }

  function clearBackgroundState(): void {
    clearRecoveryTimers();
    isPerformingPipelineKick = false;
    isBackgrounded = false;
    if (!isPlaybackBlocked() && hasAnyAudioEnabled()) {
      armAudioUnlock();
    }
  }

  function suspendForBackground(): void {
    clearRecoveryTimers();
    isPerformingPipelineKick = false;
    recoveryStartClock = currentCtxClock(audioCtx);
    isBackgrounded = true;
    fallbackPlace?.pause();
    needsHardwareRecovery = true;
    pauseBgm();
    if (audioCtx && isCtxRunning(audioCtx) && typeof audioCtx.suspend === 'function') {
      try { void audioCtx.suspend().catch(() => {}); } catch { /* ignore */ }
    }
    if (!isPlaybackBlocked() && hasAnyAudioEnabled()) {
      armAudioUnlock();
    } else {
      disarmAudioUnlock();
    }
  }

  function resumeFromBackground({ fromGesture = false } = {}): void {
    clearRecoveryTimers();
    isPerformingPipelineKick = false;
    isBackgrounded = false;
    if (isPlaybackBlocked() || !hasAnyAudioEnabled()) return;
    if (audioCtx && audioCtx.state === 'closed') {
      resetAudioContext(false);
    }
    recoveryStartClock = currentCtxClock(audioCtx);
    if (needsHardwareRecovery || (audioCtx && !isCtxRunning(audioCtx))) {
      armAudioUnlock();
    }
    if (fromGesture) {
      unlockFromGesture();
    } else if (audioCtx && needsCtxResume(audioCtx) && typeof audioCtx.resume === 'function') {
      const ctx = audioCtx;
      void ctx.resume()
        .then(() => {
          if (audioCtx !== ctx || isPageHidden()) return;
          if (isCtxRunning(ctx)) {
            if (getMusicVolume() > 0) {
              tryStartBgm();
            }
            startClockWatchdog(ctx);
          }
        })
        .catch(() => {
          if (isPageHidden()) return;
          armAudioUnlock();
          if (getMusicVolume() > 0) tryStartBgm();
        });
    } else if (getMusicVolume() > 0) {
      tryStartBgm();
    }

    resumeDelayTimer = setTimeout(() => {
      resumeDelayTimer = null;
      if (typeof window === 'undefined' || isPageHidden() || !hasAnyAudioEnabled() || !audioCtx) return;
      const ctx = audioCtx;
      if (isCtxRunning(ctx) && isClockAdvancing(ctx, recoveryStartClock)) {
        markHardwareHealthy(true);
        return;
      }
      if (needsCtxResume(ctx) && typeof ctx.resume === 'function') {
        void ctx.resume()
          .then(() => {
            if (audioCtx === ctx && !isPageHidden() && isCtxRunning(ctx)) {
              if (getMusicVolume() > 0) tryStartBgm();
              startClockWatchdog(ctx);
            }
          })
          .catch(() => {
            if (!isPageHidden()) armAudioUnlock();
          });
      } else if (isCtxRunning(ctx) && needsHardwareRecovery && typeof ctx.suspend === 'function' && typeof ctx.resume === 'function') {
        // Delayed suspend -> resume cycle unfreezes stalled audio pipelines across mobile/desktop engines
        isPerformingPipelineKick = true;
        stopWebAudioBgm();
        void ctx.suspend()
          .then(() => {
            isPerformingPipelineKick = false;
            if (audioCtx !== ctx || isPageHidden()) return undefined;
            return ctx.resume();
          })
          .then(() => {
            if (audioCtx !== ctx || isPageHidden()) return;
            if (isCtxRunning(ctx)) {
              if (getMusicVolume() > 0) tryStartBgm();
              startClockWatchdog(ctx);
            }
          })
          .catch(() => {
            isPerformingPipelineKick = false;
            if (!isPageHidden()) armAudioUnlock();
          });
      }
    }, FOREGROUND_SETTLE_MS);
  }

  function syncMusicVolume(vol: number): void {
    const gain = sliderToGain(vol);
    if (bgmGain) bgmGain.gain.value = gain;
    if (bgmAudioEl) bgmAudioEl.volume = gain;
  }

  function syncSfxVolume(vol: number): void {
    if (sfxMasterGain) sfxMasterGain.gain.value = sliderToGain(vol);
    if (fallbackPlace) fallbackPlace.volume = sliderToGain(vol);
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
      if (ctx && bus && isCtxRunning(ctx)) {
        playPlaceOnCtx(ctx, bus);
        return;
      }
      if (ctx && bus && needsCtxResume(ctx)) {
        const requestedAt = nowMs();
        armAudioUnlock();
        if (typeof ctx.resume === 'function') {
          void ctx.resume()
            .then(() => {
              if (
                audioCtx !== ctx
                || getSfxVolume() <= 0
                || isPageHidden()
                || nowMs() - requestedAt >= DEFERRED_SFX_WINDOW_MS
              ) {
                return;
              }
              if (isCtxRunning(ctx)) {
                const activeBus = ensureSfxBus(ctx);
                if (activeBus) playPlaceOnCtx(ctx, activeBus);
              } else {
                playPlaceSfxFallback();
              }
            })
            .catch(() => {
              if (getSfxVolume() > 0 && !isPageHidden()) playPlaceSfxFallback();
            });
          return;
        }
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
    unlockFromGesture,
    prepareUnlock,
    clearBackgroundState,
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
