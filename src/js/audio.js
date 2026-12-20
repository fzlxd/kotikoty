import { ASSET_PATHS } from './constants.js';

const UNLOCK_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'click'];

export function createAudioManager({ getMusicVolume, getSfxVolume, bgmAudioEl }) {
  let audioCtx = null;
  let bgmRawBytes = null;
  let bgmBuffer = null;
  let bgmBufferPromise = null;
  let bgmSource = null;
  let bgmGain = null;
  let bgmPlayingWebAudio = false;
  let bgmUnlockArmed = false;

  let placeSfxRawBytes = null;
  let placeSfxBuffer = null;
  let placeSfxRawPromise = null;
  let placeSfxDecodePromise = null;

  function ensureAudioContext() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function loadPlaceSfx(ctx) {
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

  function playPlaceSfxFallback() {
    const sfxVolume = getSfxVolume();
    if (sfxVolume <= 0) return;
    try {
      const a = new Audio(ASSET_PATHS.PLACE_SFX);
      a.volume = sfxVolume;
      a.play().catch(() => {});
    } catch {
      // Ignore audio errors
    }
  }

  function ensureAudio() {
    if (getSfxVolume() <= 0) return null;
    const ctx = ensureAudioContext();
    if (ctx) loadPlaceSfx(ctx);
    return ctx;
  }

  function playTone(freqStart, freqEnd, duration, type = 'sine', gainPeak = 0.08, delay = 0) {
    const sfxVolume = getSfxVolume();
    if (sfxVolume <= 0) return;
    const ctx = ensureAudio();
    if (!ctx) return;
    const scaledPeak = Math.max(0.0002, gainPeak * sfxVolume);
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(scaledPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function trimSilentEdges(ctx, buffer) {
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

  function loadBgmBuffer(ctx) {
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

  function stopWebAudioBgm() {
    if (bgmSource) {
      try { bgmSource.stop(); } catch { /* already stopped */ }
      try { bgmSource.disconnect(); } catch { /* ignore */ }
      bgmSource = null;
    }
    bgmPlayingWebAudio = false;
  }

  function startWebAudioBgm(ctx, buffer) {
    const musicVolume = getMusicVolume();
    if (musicVolume <= 0 || bgmPlayingWebAudio) return;
    if (!bgmGain) {
      bgmGain = ctx.createGain();
      bgmGain.gain.value = musicVolume;
      bgmGain.connect(ctx.destination);
    } else {
      bgmGain.gain.value = musicVolume;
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

  function onBgmUnlockGesture(e) {
    if (getMusicVolume() <= 0) return;
    if (e && e.target && e.target.closest && e.target.closest('#music-mute-btn')) return;
    tryStartBgm();
  }

  function disarmBgmUnlock() {
    if (!bgmUnlockArmed) return;
    bgmUnlockArmed = false;
    UNLOCK_EVENTS.forEach((evt) => {
      window.removeEventListener(evt, onBgmUnlockGesture, { capture: true });
    });
  }

  function armBgmUnlock() {
    if (bgmUnlockArmed) return;
    bgmUnlockArmed = true;
    UNLOCK_EVENTS.forEach((evt) => {
      window.addEventListener(evt, onBgmUnlockGesture, { capture: true, passive: true });
    });
  }

  function tryStartBgm() {
    const musicVolume = getMusicVolume();
    if (musicVolume <= 0) return;
    if (bgmAudioEl) bgmAudioEl.volume = musicVolume;
    const ctx = ensureAudioContext();
    if (ctx && ctx.state === 'running') {
      loadBgmBuffer(ctx).then((buf) => {
        if (getMusicVolume() <= 0) return;
        if (buf) {
          startWebAudioBgm(ctx, buf);
          disarmBgmUnlock();
          return;
        }
        if (bgmAudioEl && bgmAudioEl.paused) {
          bgmAudioEl.play().then(disarmBgmUnlock).catch(armBgmUnlock);
        }
      });
      return;
    }

    armBgmUnlock();
    if (bgmAudioEl && bgmAudioEl.paused) {
      bgmAudioEl.play().then(() => {
        if (ctx) {
          loadBgmBuffer(ctx).then((buf) => {
            if (getMusicVolume() > 0 && buf && ctx.state === 'running') {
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

  function pauseBgm() {
    stopWebAudioBgm();
    if (bgmAudioEl) bgmAudioEl.pause();
    disarmBgmUnlock();
  }

  function syncMusicVolume(vol) {
    if (bgmGain) bgmGain.gain.value = vol;
    if (bgmAudioEl) bgmAudioEl.volume = vol;
  }

  const sfx = {
    pick() {
      playTone(460, 560, 0.08, 'triangle', 0.045);
    },
    select() {
      playTone(540, 700, 0.09, 'sine', 0.045);
      playTone(720, 860, 0.07, 'triangle', 0.025, 0.035);
    },
    uiClick() {
      playTone(580, 660, 0.06, 'sine', 0.035);
    },
    invalid() {
      playTone(230, 175, 0.11, 'triangle', 0.045);
      playTone(195, 145, 0.11, 'sine', 0.03, 0.055);
    },
    trayRefill() {
      playTone(440, 523.25, 0.09, 'sine', 0.028, 0);
      playTone(523.25, 659.25, 0.1, 'sine', 0.028, 0.05);
      playTone(659.25, 783.99, 0.12, 'triangle', 0.03, 0.1);
    },
    newBest() {
      const fanfare = [587.33, 739.99, 880, 1174.66];
      fanfare.forEach((f, idx) => {
        playTone(f, f * 1.01, 0.24, 'triangle', 0.055, idx * 0.065);
      });
    },
    place() {
      const sfxVolume = getSfxVolume();
      if (sfxVolume <= 0) return;
      const ctx = ensureAudio();
      if (ctx && placeSfxBuffer && ctx.state === 'running') {
        const src = ctx.createBufferSource();
        const gain = ctx.createGain();
        src.buffer = placeSfxBuffer;
        gain.gain.value = sfxVolume;
        src.connect(gain);
        gain.connect(ctx.destination);
        src.start(0);
        return;
      }
      if (ctx) {
        loadPlaceSfx(ctx).then((buf) => {
          if (getSfxVolume() <= 0) return;
          if (buf && ctx.state === 'running') {
            const src = ctx.createBufferSource();
            const gain = ctx.createGain();
            src.buffer = buf;
            gain.gain.value = getSfxVolume();
            src.connect(gain);
            gain.connect(ctx.destination);
            src.start(0);
          } else {
            playPlaceSfxFallback();
          }
        });
        return;
      }
      playPlaceSfxFallback();
    },
    clear(lines, comboLevel) {
      const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
      const baseIndex = Math.min(pentatonic.length - 1, Math.max(0, comboLevel - 1));
      const notes = Math.min(5, lines + 1);
      for (let i = 0; i < notes; i++) {
        const f = pentatonic[Math.min(pentatonic.length - 1, baseIndex + i)] * (comboLevel > 3 ? 1.1 : 1);
        playTone(f * 0.94, f, 0.22, 'triangle', 0.062, i * 0.052);
      }
      // Bubble-pop harmonics synced with center burst (~205ms)
      playTone(680, 1040, 0.09, 'sine', 0.036, 0.205);
      playTone(920, 1320, 0.08, 'sine', 0.028, 0.25);
      if (lines >= 2 || comboLevel >= 2) {
        playTone(740, 1180, 0.14, 'sine', 0.035, 0.09);
        playTone(1046.5, 783.99, 0.18, 'sine', 0.026, 0.31);
      }
    },
    allClear() {
      const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      chord.forEach((f, idx) => {
        playTone(f, f * 1.01, 0.42, 'triangle', 0.06, idx * 0.06);
      });
    },
    gameOver() {
      playTone(440, 392, 0.24, 'sine', 0.055, 0);
      playTone(392, 349, 0.26, 'sine', 0.055, 0.18);
      playTone(349, 293.66, 0.42, 'sine', 0.055, 0.36);
    },
  };

  return {
    ensureAudio,
    tryStartBgm,
    pauseBgm,
    syncMusicVolume,
    setBgmRawBytes(buf) { bgmRawBytes = buf; },
    setPlaceSfxRawBytes(buf) { placeSfxRawBytes = buf; },
    sfx,
  };
}
