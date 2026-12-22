import { ASSET_PATHS, CAT_PALETTES } from '../core/constants';

interface SplashPreloaderOptions {
  loaderScreen: HTMLElement | null;
  loaderTrackWrap: HTMLElement | null;
  loaderFillLeft: HTMLElement | null;
  loaderFillRight: HTMLElement | null;
  loaderStatusEl: HTMLElement | null;
  loaderPctEl: HTMLElement | null;
  playBtn?: HTMLElement | null;
  onBgmBytes?: (buf: ArrayBuffer) => void;
  onPlaceSfxBytes?: (buf: ArrayBuffer) => void;
  onReady?: () => void;
  onStart?: () => void;
  onHidden?: () => void;
}

function preloadImage(src: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(resolve);
      } else {
        resolve();
      }
    };
    img.onerror = () => resolve();
    img.src = src;
  });
}

function fetchWithProgress(url: string, onFraction: (frac: number) => void): Promise<ArrayBuffer | null> {
  return fetch(url)
    .then(async (res) => {
      if (!res.ok) return null;
      const total = Number(res.headers.get('content-length')) || 0;
      if (res.body && typeof res.body.getReader === 'function' && total > 0) {
        const reader = res.body.getReader();
        const chunks: Uint8Array[] = [];
        let received = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            received += value.byteLength;
            onFraction(Math.min(1, received / total));
          }
        }
        const combined = new Uint8Array(received);
        let offset = 0;
        for (const chunk of chunks) {
          combined.set(chunk, offset);
          offset += chunk.byteLength;
        }
        onFraction(1);
        return combined.buffer;
      }
      const buf = await res.arrayBuffer();
      onFraction(1);
      return buf;
    })
    .catch(() => {
      onFraction(1);
      return null;
    });
}

export function runSplashPreloader({
  loaderScreen,
  loaderTrackWrap,
  loaderFillLeft,
  loaderFillRight,
  loaderStatusEl,
  loaderPctEl,
  playBtn,
  onBgmBytes,
  onPlaceSfxBytes,
  onReady,
  onStart,
  onHidden,
}: SplashPreloaderOptions): void {
  if (!loaderScreen) {
    if (onReady) onReady();
    if (onStart) onStart();
    if (onHidden) onHidden();
    return;
  }

  const updateVisuals = (pct: number): void => {
    const clamped = Math.max(0, Math.min(100, pct));
    const p = clamped / 100;
    if (loaderTrackWrap) loaderTrackWrap.style.setProperty('--p', p.toFixed(4));
    if (loaderFillLeft) loaderFillLeft.style.width = `${(clamped / 2).toFixed(2)}%`;
    if (loaderFillRight) loaderFillRight.style.width = `${(clamped / 2).toFixed(2)}%`;
    const percent = `${Math.round(clamped)}%`;
    if (loaderPctEl && loaderPctEl.textContent !== percent) loaderPctEl.textContent = percent;
    const status = clamped < 40 ? 'Загрузка котиков…'
      : clamped < 80 ? 'Загрузка музыки и звуков…'
      : clamped < 100 ? 'Готовим поле…' : 'Мяу! Готово!';
    if (loaderStatusEl && loaderStatusEl.textContent !== status) loaderStatusEl.textContent = status;
  };

  const preloadAllAssets = (onProgress: (pct: number) => void): Promise<void> => {
    const weights = {
      cats: CAT_PALETTES.map(() => 0.10),
      place: 0.10,
      bgm: 0.35,
      fonts: 0.05,
    };
    const state = {
      cats: CAT_PALETTES.map(() => 0),
      place: 0,
      bgm: 0,
      fonts: 0,
    };

    const emit = (): void => {
      let sum = 0;
      for (let i = 0; i < state.cats.length; i++) sum += state.cats[i] * weights.cats[i];
      sum += state.place * weights.place;
      sum += state.bgm * weights.bgm;
      sum += state.fonts * weights.fonts;
      onProgress(Math.min(100, sum * 100));
    };

    const catTasks = CAT_PALETTES.map((cat, idx) => preloadImage(cat.src).then(() => {
      state.cats[idx] = 1;
      emit();
    }));

    const placeTask = fetchWithProgress(ASSET_PATHS.PLACE_SFX, (frac) => {
      state.place = frac;
      emit();
    }).then((buf) => {
      if (buf && onPlaceSfxBytes) onPlaceSfxBytes(buf);
    });

    const bgmTask = fetchWithProgress(ASSET_PATHS.BGM, (frac) => {
      state.bgm = frac;
      emit();
    }).then((buf) => {
      if (buf && onBgmBytes) onBgmBytes(buf);
    });

    const fontsTask = (document.fonts?.load
      ? Promise.allSettled([
          document.fonts.load('900 32px "Nunito Variable"', 'Счёт Ёж 0123 ×'),
          document.fonts.load('700 40px Fredoka', 'kotikoty'),
        ])
      : Promise.resolve()
    ).then(() => {
      state.fonts = 1;
      emit();
    });

    return Promise.all([...catTasks, placeTask, bgmTask, fontsTask]).then(() => {
      onProgress(100);
    });
  };

  let realProgress = 0;
  let displayProgress = 0;
  let assetsFinished = false;
  let finished = false;
  let lastTime = performance.now();

  const hideSplash = (): void => {
    loaderScreen.classList.add('done');
    window.setTimeout(() => {
      loaderScreen.classList.add('hidden');
      if (onHidden) onHidden();
    }, 440);
  };

  const completeSplash = (): void => {
    if (finished) return;
    finished = true;
    updateVisuals(100);
    if (loaderTrackWrap) loaderTrackWrap.classList.add('met');
    if (onReady) onReady();
    if (!playBtn) {
      window.setTimeout(() => {
        if (onStart) onStart();
        hideSplash();
      }, 450);
      return;
    }
    // Wait for a trusted tap: iOS Safari only unlocks audio inside a real click/touchend
    window.setTimeout(() => {
      loaderScreen.classList.add('ready');
      playBtn.classList.remove('hidden');
      try { playBtn.focus({ preventScroll: true }); } catch { /* ignore */ }
    }, 380);
    let started = false;
    playBtn.addEventListener('click', () => {
      if (started) return;
      started = true;
      if (onStart) onStart();
      hideSplash();
    });
  };

  const failSafe = window.setTimeout(() => {
    realProgress = 100;
    assetsFinished = true;
    completeSplash();
  }, 8000);

  void preloadAllAssets((pct) => {
    realProgress = Math.max(realProgress, pct);
  }).then(() => {
    realProgress = 100;
    assetsFinished = true;
  });

  const tick = (now: number): void => {
    if (finished) return;
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    if (displayProgress < realProgress) {
      const speed = assetsFinished ? 240 : 120;
      displayProgress = Math.min(realProgress, displayProgress + speed * dt);
      updateVisuals(displayProgress);
    }

    if (assetsFinished && displayProgress >= 99.9) {
      window.clearTimeout(failSafe);
      completeSplash();
      return;
    }
    requestAnimationFrame(tick);
  };

  updateVisuals(0);
  requestAnimationFrame(tick);
}
