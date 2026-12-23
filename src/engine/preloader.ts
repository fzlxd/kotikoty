import { ASSET_PATHS } from '../core/constants';
import type { AudioManager } from './audio';

function fetchWithProgress(url: string, onFraction: (frac: number) => void, signal: AbortSignal): Promise<ArrayBuffer | null> {
  return fetch(url, { signal })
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

export async function runSplashPreloader(audio: AudioManager, indicator: HTMLProgressElement) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  let music = 0, effect = 0;
  try {
    await Promise.all([
      fetchWithProgress(ASSET_PATHS.BGM, part => {
        music = part;
        indicator.value = music * 0.9 + effect * 0.1;
      }, controller.signal).then(data => { if (data) audio.setBgmRawBytes(data); }),
      fetchWithProgress(ASSET_PATHS.PLACE_SFX, part => {
        effect = part;
        indicator.value = music * 0.9 + effect * 0.1;
      }, controller.signal).then(data => { if (data) audio.setPlaceSfxRawBytes(data); }),
    ]);
  } finally {
    clearTimeout(timeout);
    indicator.value = 1;
  }
}
