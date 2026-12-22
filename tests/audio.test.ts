import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import { createAudioManager, sliderToGain } from '../src/engine/audio';

const toDb = (gain: number) => (gain <= 0 ? -Infinity : 20 * Math.log10(gain));

afterEach(() => {
  vi.useRealTimers();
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
  interface FakeCtxHandle {
    id: number;
    state: string;
    currentTime: number;
    sampleRate: number;
    destination: object;
    suspend: Mock<() => Promise<void>>;
    resume: Mock<() => Promise<void>>;
    close: Mock<() => Promise<void>>;
    decodeAudioData: Mock<(buf: ArrayBuffer) => Promise<unknown>>;
    emitState: (next: string) => void;
    bufferSources: Array<{ start: Mock<(...args: unknown[]) => void>; stop: Mock<() => void>; disconnect: Mock<() => void>; loop: boolean }>;
  }

  function setupAudioEnv(initialHidden = false, opts: {
    initialState?: string;
    decodeImpl?: (buf: ArrayBuffer, ctxId: number) => Promise<unknown>;
    resumeImpl?: (ctx: FakeCtxHandle) => Promise<void>;
  } = {}) {
    const contexts: FakeCtxHandle[] = [];
    const windowListeners = new Map<string, Set<(e: Event) => void>>();
    const play = vi.fn(async () => { bgmEl.paused = false; });
    const pause = vi.fn(() => { bgmEl.paused = true; });
    const bgmEl = { volume: 0, paused: true, currentTime: 0, play, pause } as unknown as HTMLAudioElement & { paused: boolean; currentTime: number };

    class FakeAudioContext {
      handle: FakeCtxHandle;
      private stateListeners = new Set<() => void>();
      onstatechange: (() => void) | null = null;
      destination = {};
      sampleRate = 44100;

      constructor() {
        const id = contexts.length + 1;
        const handle: FakeCtxHandle = {
          id,
          state: opts.initialState ?? 'running',
          currentTime: 0,
          sampleRate: 44100,
          destination: this.destination,
          bufferSources: [],
          suspend: vi.fn(async () => {
            handle.state = 'suspended';
            handle.emitState('suspended');
          }),
          resume: vi.fn(async () => {
            if (opts.resumeImpl) {
              await opts.resumeImpl(handle);
              return;
            }
            handle.state = 'running';
            handle.emitState('running');
          }),
          close: vi.fn(async () => {
            handle.state = 'closed';
          }),
          decodeAudioData: vi.fn(async (buf: ArrayBuffer) => {
            if (opts.decodeImpl) return opts.decodeImpl(buf, id);
            return null;
          }),
          emitState: (next: string) => {
            handle.state = next;
            for (const fn of [...this.stateListeners]) fn();
            if (this.onstatechange) this.onstatechange();
          },
        };
        this.handle = handle;
        contexts.push(handle);
      }

      get state() { return this.handle.state; }
      get currentTime() { return this.handle.currentTime; }
      suspend() { return this.handle.suspend(); }
      resume() { return this.handle.resume(); }
      close() { return this.handle.close(); }
      decodeAudioData(buf: ArrayBuffer) { return this.handle.decodeAudioData(buf); }
      addEventListener(evt: string, cb: () => void) {
        if (evt === 'statechange') this.stateListeners.add(cb);
      }
      removeEventListener(evt: string, cb: () => void) {
        if (evt === 'statechange') this.stateListeners.delete(cb);
      }
      createGain() {
        return { gain: { value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() };
      }
      createDynamicsCompressor() {
        return {
          threshold: { value: 0 },
          knee: { value: 0 },
          ratio: { value: 0 },
          attack: { value: 0 },
          release: { value: 0 },
          connect: vi.fn(),
        };
      }
      createOscillator() {
        return {
          type: 'sine',
          frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
        };
      }
      createBuffer(channels: number, length: number, sampleRate: number) {
        const data = Array.from({ length: channels }, () => new Float32Array(length));
        return {
          numberOfChannels: channels,
          length,
          sampleRate,
          duration: length / sampleRate,
          getChannelData: (c: number) => data[c],
        };
      }
      createBufferSource() {
        const src = {
          buffer: null,
          loop: false,
          loopStart: 0,
          loopEnd: 0,
          connect: vi.fn(),
          disconnect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
        };
        this.handle.bufferSources.push(src);
        return src;
      }
    }

    const doc = {
      hidden: initialHidden,
      get visibilityState() { return this.hidden ? 'hidden' : 'visible'; },
    };

    const addEventListener = vi.fn((evt: string, cb: (e: Event) => void) => {
      let set = windowListeners.get(evt);
      if (!set) {
        set = new Set();
        windowListeners.set(evt, set);
      }
      set.add(cb);
    });
    const removeEventListener = vi.fn((evt: string, cb: (e: Event) => void) => {
      windowListeners.get(evt)?.delete(cb);
    });
    const dispatchWindowEvent = (evt: string, target: unknown = null) => {
      const event = { target } as unknown as Event;
      for (const cb of [...(windowListeners.get(evt) ?? [])]) {
        cb(event);
      }
    };

    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', {
      AudioContext: FakeAudioContext,
      addEventListener,
      removeEventListener,
    });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));

    return { bgmEl, doc, contexts, play, pause, dispatchWindowEvent, windowListeners };
  }

  const flush = () => new Promise((r) => setTimeout(r, 0));

  function makeAudioBuffer(duration = 10) {
    const ch = new Float32Array(44100);
    ch.fill(0.5);
    return {
      duration,
      sampleRate: 44100,
      numberOfChannels: 1,
      length: ch.length,
      getChannelData: () => ch,
    };
  }

  it('waits for Continue even after other gestures, then resumes once at the saved offset', async () => {
    const { contexts, bgmEl, dispatchWindowEvent } = setupAudioEnv(false, {
      decodeImpl: async () => makeAudioBuffer(10),
    });
    let paused = false;
    const audio = createAudioManager({
      getMusicVolume: () => 1,
      getSfxVolume: () => 1,
      isResumeRequired: () => paused,
      bgmAudioEl: bgmEl,
    });
    audio.setBgmRawBytes(new ArrayBuffer(4));
    audio.unlockFromGesture();
    await flush();
    const ctx = contexts[0];
    ctx.currentTime = 3.25;
    audio.suspendForBackground();
    paused = true;
    for (const event of ['touchend', 'click', 'keydown']) dispatchWindowEvent(event);
    expect(audio.ensureAudio()).toBeNull();
    audio.sfx.uiClick();
    audio.tryStartBgm();
    await flush();
    expect(ctx.state).toBe('suspended');
    expect(ctx.resume).not.toHaveBeenCalled();
    paused = false;
    audio.resumeFromBackground({ fromGesture: true });
    await flush();
    expect(ctx.state).toBe('running');
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    const tracks = ctx.bufferSources.filter((source) => source.loop);
    expect(tracks).toHaveLength(2);
    expect(tracks[1].start).toHaveBeenCalledWith(0, 3.25);
  });

  it('pauses BGM, suspends AudioContext, and blocks playback while backgrounded', async () => {
    const { bgmEl, contexts, play, pause } = setupAudioEnv(false);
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
    expect(contexts[0].suspend).toHaveBeenCalledTimes(1);

    audio.tryStartBgm();
    await flush();
    expect(play).not.toHaveBeenCalled();
  });

  it('resumes audio only when visible and music volume > 0', async () => {
    const { bgmEl, doc, contexts, play } = setupAudioEnv(false);
    let musicVol = 0.55;
    const audio = createAudioManager({
      getMusicVolume: () => musicVol,
      getSfxVolume: () => 0.55,
      bgmAudioEl: bgmEl,
    });

    audio.tryStartBgm();
    await flush();
    audio.suspendForBackground();
    contexts[0].resume.mockClear();
    play.mockClear();

    // Still hidden -> stay silent
    doc.hidden = true;
    audio.resumeFromBackground();
    await flush();
    expect(contexts[0].resume).not.toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();

    // Visible again with music muted -> resume context but do not start BGM
    doc.hidden = false;
    musicVol = 0;
    audio.resumeFromBackground();
    await flush();
    expect(contexts[0].resume).toHaveBeenCalledTimes(1);
    expect(play).not.toHaveBeenCalled();

    // Visible with music enabled -> resume and restart BGM
    musicVol = 0.55;
    audio.resumeFromBackground();
    await flush();
    expect(play).toHaveBeenCalled();
  });

  it('recovers from iOS Safari interrupted state on resumeFromBackground and touchend gesture', async () => {
    let allowResume = true;
    const { bgmEl, contexts, dispatchWindowEvent } = setupAudioEnv(false, {
      initialState: 'running',
      decodeImpl: async () => makeAudioBuffer(10),
      resumeImpl: async (ctx) => {
        if (!allowResume) return; // stays interrupted until gesture
        ctx.state = 'running';
        ctx.emitState('running');
      },
    });
    const audio = createAudioManager({
      getMusicVolume: () => 0.55,
      getSfxVolume: () => 0.55,
      bgmAudioEl: bgmEl,
    });
    audio.setBgmRawBytes(new Uint8Array([1, 2, 3, 4]).buffer);

    audio.tryStartBgm();
    await flush();
    const ctx = contexts[0];
    // Simulate BGM played for 3.2 seconds before iOS interrupted it and blocked non-gesture resume
    allowResume = false;
    ctx.currentTime = 3.2;
    ctx.emitState('interrupted');
    await flush();

    audio.resumeFromBackground();
    await flush();
    expect(ctx.state).toBe('interrupted');

    // User taps (touchend) -> recreates context cleanly and restarts BGM preserving offset
    allowResume = true;
    dispatchWindowEvent('touchend');
    await flush();
    const active = contexts[contexts.length - 1];
    expect(active.state).toBe('running');
    const lastBgmStart = active.bufferSources.filter((s) => s.loop).pop();
    expect(lastBgmStart).toBeDefined();
    expect(lastBgmStart?.start).toHaveBeenCalledWith(0, expect.closeTo(3.2, 2));
  });

  it('clears stuck background flag after blur without matching focus on next gesture', async () => {
    const { bgmEl, contexts, dispatchWindowEvent } = setupAudioEnv(false, {
      decodeImpl: async () => makeAudioBuffer(10),
    });
    const audio = createAudioManager({
      getMusicVolume: () => 0.55,
      getSfxVolume: () => 0.55,
      bgmAudioEl: bgmEl,
    });
    audio.setBgmRawBytes(new Uint8Array([1, 2, 3]).buffer);

    audio.tryStartBgm();
    await flush();
    // Simulate window.blur while document stays visible
    audio.suspendForBackground();
    expect(contexts[0].state).toBe('suspended');

    // Without focus event firing, user clicks back on the game
    dispatchWindowEvent('click');
    await flush();
    expect(contexts[0].state).toBe('running');
    expect(contexts[0].bufferSources.filter((s) => s.loop).length).toBeGreaterThanOrEqual(2);
  });

  it('unlocks AudioContext on return from background even when music is muted and only SFX is enabled', async () => {
    const { bgmEl, contexts, play, dispatchWindowEvent } = setupAudioEnv(false);
    const audio = createAudioManager({
      getMusicVolume: () => 0,
      getSfxVolume: () => 0.55,
      bgmAudioEl: bgmEl,
    });

    audio.ensureAudio();
    audio.suspendForBackground();
    const ctx = contexts[0];
    ctx.resume.mockImplementationOnce(async () => {
      // Simulate non-gesture resume blocked while still suspended
    });

    audio.resumeFromBackground();
    await flush();
    expect(ctx.state).toBe('suspended');

    dispatchWindowEvent('touchend');
    await flush();
    expect(ctx.state).toBe('running');
    expect(play).not.toHaveBeenCalled();
  });

  it('recreates zombie AudioContext when closed or resume rejects, preserving cached raw bytes', async () => {
    const decodeCalls: number[] = [];
    const { bgmEl, contexts, dispatchWindowEvent } = setupAudioEnv(false, {
      decodeImpl: async (_buf, ctxId) => {
        decodeCalls.push(ctxId);
        return makeAudioBuffer(8);
      },
      resumeImpl: async (ctx) => {
        if (ctx.id === 1) throw new Error('InvalidStateError');
        ctx.state = 'running';
        ctx.emitState('running');
      },
    });
    const audio = createAudioManager({
      getMusicVolume: () => 0.55,
      getSfxVolume: () => 0.55,
      bgmAudioEl: bgmEl,
    });
    audio.setBgmRawBytes(new Uint8Array([9, 8, 7, 6]).buffer);

    audio.tryStartBgm();
    await flush();
    contexts[0].emitState('interrupted');
    await flush();

    // Gesture fails to resume ctx #1 -> recreates ctx #2 and decodes from cached bytes
    dispatchWindowEvent('touchend');
    await flush();
    expect(contexts.length).toBeGreaterThanOrEqual(2);
    expect(contexts[1].state).toBe('running');
    expect(decodeCalls).toContain(2);

    // Simulating closed state also recreates cleanly
    contexts[1].emitState('closed');
    await flush();
    dispatchWindowEvent('click');
    await flush();
    expect(contexts.length).toBeGreaterThanOrEqual(3);
    expect(contexts[2].state).toBe('running');
  });

  it('clears failed decodeAudioData promise so subsequent attempts retry cleanly', async () => {
    let attempt = 0;
    const { bgmEl, contexts } = setupAudioEnv(false, {
      decodeImpl: async () => {
        attempt += 1;
        if (attempt === 1) throw new Error('transient decode error');
        return makeAudioBuffer(6);
      },
    });
    const audio = createAudioManager({
      getMusicVolume: () => 0.55,
      getSfxVolume: () => 0.55,
      bgmAudioEl: bgmEl,
    });
    audio.setBgmRawBytes(new Uint8Array([5, 4, 3, 2]).buffer);

    audio.tryStartBgm();
    await flush();
    expect(attempt).toBe(1);

    audio.tryStartBgm();
    await flush();
    expect(attempt).toBe(2);
    expect(contexts[0].bufferSources.some((s) => s.loop)).toBe(true);
  });

  it('kicks zombie running context via delayed suspend->resume and recreates when clock stays frozen', async () => {
    vi.useFakeTimers();
    const { bgmEl, contexts } = setupAudioEnv(false, {
      initialState: 'running',
      decodeImpl: async () => makeAudioBuffer(10),
    });
    const audio = createAudioManager({
      getMusicVolume: () => 0.55,
      getSfxVolume: () => 0.55,
      bgmAudioEl: bgmEl,
    });
    audio.setBgmRawBytes(new Uint8Array([1, 2, 3, 4]).buffer);

    const flushMicro = async () => {
      for (let i = 0; i < 8; i++) await Promise.resolve();
    };

    audio.tryStartBgm();
    await flushMicro();
    const ctx1 = contexts[0];
    expect(ctx1.bufferSources.some((s) => s.loop)).toBe(true);

    // Return from background while state deceitfully reports 'running' and currentTime stays frozen at 0
    audio.suspendForBackground();
    ctx1.state = 'running';
    ctx1.suspend.mockClear();
    ctx1.resume.mockClear();

    audio.resumeFromBackground();
    await flushMicro();

    // After 150ms foreground settle -> suspend() -> resume() pipeline kick fires
    await vi.advanceTimersByTimeAsync(160);
    await flushMicro();
    expect(ctx1.suspend).toHaveBeenCalledTimes(1);
    expect(ctx1.resume).toHaveBeenCalledTimes(1);

    // After another 260ms watchdog -> frozen currentTime triggers fresh AudioContext recreation from cached bytes
    await vi.advanceTimersByTimeAsync(280);
    await flushMicro();
    expect(contexts.length).toBeGreaterThanOrEqual(2);
    expect(contexts[1].state).toBe('running');
    expect(contexts[1].bufferSources.some((s) => s.loop)).toBe(true);
  });

  it('sets audioSession=playback and recreates once synchronously on gesture after background across all browsers', async () => {
    vi.useFakeTimers();
    const audioSession = { type: 'auto' };
    vi.stubGlobal('navigator', { audioSession });

    const { bgmEl, contexts, dispatchWindowEvent } = setupAudioEnv(false, {
      initialState: 'running',
      decodeImpl: async () => makeAudioBuffer(10),
    });
    const audio = createAudioManager({
      getMusicVolume: () => 0.55,
      getSfxVolume: () => 0.55,
      bgmAudioEl: bgmEl,
    });
    audio.setBgmRawBytes(new Uint8Array([4, 5, 6, 7]).buffer);

    const flushMicro = async () => {
      for (let i = 0; i < 8; i++) await Promise.resolve();
    };

    audio.tryStartBgm();
    await flushMicro();
    expect(audioSession.type).toBe('playback');
    contexts[0].currentTime = 4.5;

    audio.suspendForBackground();
    await flushMicro();
    // Simulate zombie context reporting 'running' with frozen currentTime on return across any browser
    contexts[0].state = 'running';

    // First gesture sequence (pointerdown + touchend + click) recreates AudioContext ONCE within 600ms cooldown
    dispatchWindowEvent('pointerdown');
    dispatchWindowEvent('touchend');
    dispatchWindowEvent('click');
    await flushMicro();

    expect(contexts.length).toBe(2);
    expect(contexts[1].state).toBe('running');
    const lastBgmStart = contexts[1].bufferSources.filter((s) => s.loop).pop();
    expect(lastBgmStart).toBeDefined();
    expect(lastBgmStart?.start).toHaveBeenCalledWith(0, expect.closeTo(4.5, 2));
  });

  it('clears hardware recovery and disarms unlock when currentTime advances normally', async () => {
    vi.useFakeTimers();
    const { bgmEl, contexts, windowListeners } = setupAudioEnv(false, {
      initialState: 'running',
      decodeImpl: async () => makeAudioBuffer(10),
    });
    const audio = createAudioManager({
      getMusicVolume: () => 0.55,
      getSfxVolume: () => 0.55,
      bgmAudioEl: bgmEl,
    });
    audio.setBgmRawBytes(new Uint8Array([2, 3, 4, 5]).buffer);

    const flushMicro = async () => {
      for (let i = 0; i < 8; i++) await Promise.resolve();
    };

    audio.tryStartBgm();
    await flushMicro();
    audio.suspendForBackground();
    await flushMicro();

    audio.resumeFromBackground();
    await flushMicro();
    // Simulate healthy audio hardware advancing currentTime
    contexts[0].currentTime += 0.25;
    await vi.advanceTimersByTimeAsync(300);
    await flushMicro();

    expect(contexts.length).toBe(1);
    const activeUnlockCount = [...windowListeners.values()].reduce((sum, set) => sum + set.size, 0);
    expect(activeUnlockCount).toBe(0);
  });

  it('recovers from pre-splash suspendForBackground via clearBackgroundState and starts BGM on ready', async () => {
    const { bgmEl, doc, contexts } = setupAudioEnv(false, {
      initialState: 'running',
      decodeImpl: async () => makeAudioBuffer(10),
    });
    const audio = createAudioManager({
      getMusicVolume: () => 0.55,
      getSfxVolume: () => 0.55,
      bgmAudioEl: bgmEl,
    });
    audio.setBgmRawBytes(new Uint8Array([1, 2, 3, 4]).buffer);

    // Tab hidden & blurred during splash
    doc.hidden = true;
    audio.suspendForBackground();
    // Tab returns before splashReady -> clearBackgroundState
    doc.hidden = false;
    audio.clearBackgroundState();

    // Splash completes -> tryStartBgm starts Web Audio BGM cleanly
    audio.tryStartBgm();
    await flush();
    expect(contexts.length).toBe(1);
    expect(contexts[0].bufferSources.some((s) => s.loop)).toBe(true);
  });

  it('unlocks AudioContext on gesture during splash via prepareUnlock without starting BGM early', async () => {
    const { bgmEl, contexts, dispatchWindowEvent } = setupAudioEnv(false, {
      initialState: 'running',
      decodeImpl: async () => makeAudioBuffer(10),
    });
    const audio = createAudioManager({
      getMusicVolume: () => 0.55,
      getSfxVolume: () => 0.55,
      bgmAudioEl: bgmEl,
    });
    audio.setBgmRawBytes(new Uint8Array([2, 3, 4, 5]).buffer);

    audio.prepareUnlock();
    dispatchWindowEvent('click');
    await flush();
    expect(contexts.length).toBe(1);
    expect(contexts[0].state).toBe('running');
    expect(contexts[0].bufferSources.some((s) => s.loop)).toBe(false);

    audio.tryStartBgm();
    await flush();
    expect(contexts[0].bufferSources.some((s) => s.loop)).toBe(true);
  });

  it('starts BGM from ensureAudio when prior tryStartBgm was blocked by background state', async () => {
    const { bgmEl, contexts } = setupAudioEnv(false, {
      initialState: 'running',
      decodeImpl: async () => makeAudioBuffer(10),
    });
    const audio = createAudioManager({
      getMusicVolume: () => 0.55,
      getSfxVolume: () => 0.55,
      bgmAudioEl: bgmEl,
    });
    audio.setBgmRawBytes(new Uint8Array([3, 4, 5, 6]).buffer);

    // Backgrounded when onReady called tryStartBgm
    audio.suspendForBackground();
    audio.tryStartBgm();
    await flush();
    expect(contexts.length).toBe(0);

    // User clicks gear/piece calling ensureAudio() -> creates running ctx and starts BGM
    audio.ensureAudio();
    await flush();
    expect(contexts.length).toBe(1);
    expect(contexts[0].bufferSources.some((s) => s.loop)).toBe(true);
  });

  it('preserves <audio> fallback currentTime when handing over BGM playback to Web Audio', async () => {
    const { bgmEl, contexts } = setupAudioEnv(false, {
      initialState: 'running',
      decodeImpl: async () => makeAudioBuffer(10),
    });
    const audio = createAudioManager({
      getMusicVolume: () => 0.55,
      getSfxVolume: () => 0.55,
      bgmAudioEl: bgmEl,
    });
    audio.setBgmRawBytes(new Uint8Array([5, 6, 7, 8]).buffer);

    // Simulate <audio> fallback already playing at 6.4s
    bgmEl.paused = false;
    bgmEl.currentTime = 6.4;

    audio.tryStartBgm();
    await flush();
    const lastBgmStart = contexts[0].bufferSources.filter((s) => s.loop).pop();
    expect(lastBgmStart).toBeDefined();
    expect(lastBgmStart?.start).toHaveBeenCalledWith(0, expect.closeTo(6.4, 2));
  });

  it('ignores pointerdown/touchstart (invalid iOS activations) and unlocks only on touchend/click', async () => {
    let gestureActive = false;
    const { bgmEl, contexts, dispatchWindowEvent } = setupAudioEnv(false, {
      initialState: 'suspended',
      decodeImpl: async () => makeAudioBuffer(10),
      resumeImpl: async (ctx) => {
        if (!gestureActive) return; // iOS keeps context suspended outside trusted activation
        ctx.state = 'running';
        ctx.emitState('running');
      },
    });
    const audio = createAudioManager({
      getMusicVolume: () => 0.55,
      getSfxVolume: () => 0.55,
      bgmAudioEl: bgmEl,
    });
    audio.setBgmRawBytes(new Uint8Array([1, 1, 2, 3]).buffer);

    audio.tryStartBgm();
    await flush();
    const ctx = contexts[0];
    ctx.resume.mockClear();

    dispatchWindowEvent('pointerdown');
    dispatchWindowEvent('touchstart');
    await flush();
    expect(ctx.resume).not.toHaveBeenCalled();
    expect(contexts.length).toBe(1);

    gestureActive = true;
    dispatchWindowEvent('touchend');
    await flush();
    expect(ctx.state).toBe('running');
    expect(ctx.bufferSources.some((s) => s.loop)).toBe(true);
  });

  it('unlockFromGesture primes, resumes, and starts BGM from the splash «Играть» tap', async () => {
    const { bgmEl, contexts } = setupAudioEnv(false, {
      initialState: 'suspended',
      decodeImpl: async () => makeAudioBuffer(10),
    });
    const audio = createAudioManager({
      getMusicVolume: () => 0.55,
      getSfxVolume: () => 0.55,
      bgmAudioEl: bgmEl,
    });
    audio.setBgmRawBytes(new Uint8Array([7, 7, 8, 9]).buffer);

    audio.unlockFromGesture();
    expect(contexts.length).toBe(1);
    // 1-sample primer started synchronously inside the gesture
    expect(contexts[0].bufferSources.some((s) => !s.loop && s.start.mock.calls.length > 0)).toBe(true);
    expect(contexts[0].resume).toHaveBeenCalled();
    await flush();
    expect(contexts[0].state).toBe('running');
    expect(contexts[0].bufferSources.some((s) => s.loop)).toBe(true);
  });

  it('unlockFromGesture keeps BGM silent when music is muted but still unlocks SFX', async () => {
    const { bgmEl, contexts, play } = setupAudioEnv(false, {
      initialState: 'suspended',
      decodeImpl: async () => makeAudioBuffer(10),
    });
    const audio = createAudioManager({
      getMusicVolume: () => 0,
      getSfxVolume: () => 0.55,
      bgmAudioEl: bgmEl,
    });

    audio.unlockFromGesture();
    await flush();
    expect(contexts[0].state).toBe('running');
    expect(contexts[0].bufferSources.some((s) => s.loop)).toBe(false);
    expect(play).not.toHaveBeenCalled();
  });
});
