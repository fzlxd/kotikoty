import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAudioManager, sliderToGain } from '../src/engine/audio';

const toDb = (gain: number) => (gain <= 0 ? -Infinity : 20 * Math.log10(gain));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('audio volume curve', () => {
  it('matches min (0%), low (1%), mid (50%), and max (100%) identically', () => {
    expect(sliderToGain(0)).toBe(0);
    expect(toDb(sliderToGain(0))).toBe(-Infinity);

    expect(toDb(sliderToGain(0.01))).toBeCloseTo(-60, 2);
    expect(toDb(sliderToGain(0.5))).toBeCloseTo(-9.03, 2);

    expect(sliderToGain(1)).toBe(1);
    expect(toDb(sliderToGain(1))).toBeCloseTo(0, 5);
  });

  it('clamps out-of-range and non-finite inputs safely', () => {
    expect(sliderToGain(-1)).toBe(0);
    expect(sliderToGain(2)).toBe(1);
    expect(sliderToGain(Number.NaN)).toBe(0);
    expect(sliderToGain(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('background audio lifecycle', () => {
  function setupAudioEnv(initialHidden = false) {
    let state: AudioContextState = 'running';
    const suspend = vi.fn(async () => { state = 'suspended'; });
    const resume = vi.fn(async () => { state = 'running'; });
    const play = vi.fn(async () => { bgmEl.paused = false; });
    const pause = vi.fn(() => { bgmEl.paused = true; });
    const bgmEl = { volume: 0, paused: true, play, pause } as unknown as HTMLAudioElement & { paused: boolean };

    class FakeAudioContext {
      get state() { return state; }
      suspend = suspend;
      resume = resume;
      decodeAudioData = vi.fn(async () => null);
      createGain = vi.fn(() => ({ gain: { value: 0 }, connect: vi.fn() }));
    }

    const doc = { hidden: initialHidden };
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', {
      AudioContext: FakeAudioContext,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));

    return { bgmEl, doc, suspend, resume, play, pause };
  }

  const flush = () => new Promise((r) => setTimeout(r, 0));

  it('pauses BGM, suspends AudioContext, and blocks playback while backgrounded', async () => {
    const { bgmEl, suspend, play, pause } = setupAudioEnv(false);
    const audio = createAudioManager({
      getMusicVolume: () => 0.55,
      getSfxVolume: () => 0.55,
      bgmAudioEl: bgmEl,
    });

    audio.tryStartBgm();
    await flush();
    play.mockClear();

    audio.suspendForBackground();
    expect(pause).toHaveBeenCalled();
    expect(suspend).toHaveBeenCalledTimes(1);

    audio.tryStartBgm();
    await flush();
    expect(play).not.toHaveBeenCalled();
  });

  it('resumes audio only when visible and music volume > 0', async () => {
    const { bgmEl, doc, resume, play } = setupAudioEnv(false);
    let musicVol = 0.55;
    const audio = createAudioManager({
      getMusicVolume: () => musicVol,
      getSfxVolume: () => 0.55,
      bgmAudioEl: bgmEl,
    });

    audio.tryStartBgm();
    await flush();
    audio.suspendForBackground();
    resume.mockClear();
    play.mockClear();

    // Still hidden -> stay silent
    doc.hidden = true;
    audio.resumeFromBackground();
    await flush();
    expect(resume).not.toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();

    // Visible again with music muted -> resume context but do not start BGM
    doc.hidden = false;
    musicVol = 0;
    audio.resumeFromBackground();
    await flush();
    expect(resume).toHaveBeenCalledTimes(1);
    expect(play).not.toHaveBeenCalled();

    // Visible with music enabled -> resume and restart BGM
    musicVol = 0.55;
    audio.resumeFromBackground();
    await flush();
    expect(play).toHaveBeenCalled();
  });
});
