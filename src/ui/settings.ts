import { DEFAULT_MUSIC_VOL, DEFAULT_SFX_VOL } from '../core/constants';
import { createAudioManager } from '../engine/audio';
import { createNativeBridge } from '../platform/nativeBridge';
import {
  clamp01, loadAudioSettings, loadHapticsEnabled, saveHapticsEnabled, saveMusicVolume, saveSfxVolume,
} from '../platform/storage';
import { pauseDialog } from './elements';

const musicSlider = document.getElementById('music-slider') as HTMLInputElement;
const musicPctEl = document.getElementById('music-pct');
const musicMuteBtn = document.getElementById('music-mute-btn')!;
const sfxSlider = document.getElementById('sfx-slider') as HTMLInputElement;
const sfxPctEl = document.getElementById('sfx-pct');
const sfxMuteBtn = document.getElementById('sfx-mute-btn')!;
const hapticsStatusEl = document.getElementById('haptics-status');
const hapticsToggleBtn = document.getElementById('haptics-toggle-btn');
const bgmAudio = document.getElementById('bgm-audio') as HTMLAudioElement | null;

export function createSettings() {
  let hapticsEnabled = loadHapticsEnabled();

  const nativeBridge = createNativeBridge({
    getHapticsEnabled: () => hapticsEnabled && !document.hidden && !pauseDialog.open,
  });
  const initialAudio = loadAudioSettings();
  let musicVolume = initialAudio.musicVol;
  let sfxVolume = initialAudio.sfxVol;
  let lastMusicVol = musicVolume > 0 ? musicVolume : DEFAULT_MUSIC_VOL;
  let lastSfxVol = sfxVolume > 0 ? sfxVolume : DEFAULT_SFX_VOL;

  const audio = createAudioManager({
    getMusicVolume: () => musicVolume,
    getSfxVolume: () => sfxVolume,
    bgmAudioEl: bgmAudio,
    isResumeRequired: () => pauseDialog.open,
  });

  function updateMuteBtnUI(btn: HTMLElement | null, muted: boolean): void {
    if (!btn) return;
    const onIcon = btn.querySelector('.icon-on');
    const offIcon = btn.querySelector('.icon-off');
    if (onIcon) onIcon.classList.toggle('hidden', muted);
    if (offIcon) offIcon.classList.toggle('hidden', !muted);
    btn.setAttribute('aria-pressed', String(muted));
    const channel = btn === musicMuteBtn ? 'музыку' : 'звуковые эффекты';
    btn.setAttribute('aria-label', `${muted ? 'Включить' : 'Выключить'} ${channel}`);
  }

  function applyMusicVolume(vol: number, persist = true): void {
    musicVolume = clamp01(vol);
    if (musicVolume > 0) lastMusicVol = musicVolume;
    const pct = Math.round(musicVolume * 100);
    if (musicSlider) {
      musicSlider.value = String(pct);
      musicSlider.style.setProperty('--fill', `${pct}%`);
    }
    if (musicPctEl) musicPctEl.textContent = `${pct}%`;
    updateMuteBtnUI(musicMuteBtn, pct === 0);
    audio.syncMusicVolume(musicVolume);

    if (persist) saveMusicVolume(musicVolume);
    if (musicVolume <= 0) audio.pauseBgm();
    else if (persist) audio.tryStartBgm();
  }

  function applySfxVolume(vol: number, persist = true): void {
    sfxVolume = clamp01(vol);
    if (sfxVolume > 0) lastSfxVol = sfxVolume;
    const pct = Math.round(sfxVolume * 100);
    if (sfxSlider) {
      sfxSlider.value = String(pct);
      sfxSlider.style.setProperty('--fill', `${pct}%`);
    }
    if (sfxPctEl) sfxPctEl.textContent = `${pct}%`;
    updateMuteBtnUI(sfxMuteBtn, pct === 0);
    audio.syncSfxVolume(sfxVolume);
    if (persist) saveSfxVolume(sfxVolume);
  }

  function applyHapticsEnabled(enabled: boolean, persist = true): void {
    hapticsEnabled = Boolean(enabled);
    if (hapticsToggleBtn) {
      hapticsToggleBtn.classList.toggle('is-on', hapticsEnabled);
      hapticsToggleBtn.setAttribute('aria-checked', String(hapticsEnabled));
    }
    if (hapticsStatusEl) {
      if (!hapticsEnabled) {
        hapticsStatusEl.textContent = 'Выключена';
      } else if (nativeBridge.hapticsMode === 'unsupported') {
        hapticsStatusEl.textContent = 'Включена (для телефона)';
      } else {
        hapticsStatusEl.textContent = 'Включена';
      }
    }
    if (persist) {
      saveHapticsEnabled(hapticsEnabled);
    }
  }

  musicSlider.addEventListener('input', () => applyMusicVolume(Number(musicSlider.value) / 100, true));
  musicMuteBtn.addEventListener('click', () => {
    nativeBridge.hapticUiTap();
    if (musicVolume > 0) {
      lastMusicVol = musicVolume;
      applyMusicVolume(0, true);
    } else {
      applyMusicVolume(lastMusicVol > 0 ? lastMusicVol : DEFAULT_MUSIC_VOL, true);
    }
  });

  sfxSlider.addEventListener('input', () => applySfxVolume(Number(sfxSlider.value) / 100, true));
  sfxSlider.addEventListener('change', () => {
    if (sfxVolume > 0) {
      audio.ensureAudio();
      audio.sfx.place();
    }
  });
  sfxMuteBtn.addEventListener('click', () => {
    nativeBridge.hapticUiTap();
    if (sfxVolume > 0) {
      lastSfxVol = sfxVolume;
      applySfxVolume(0, true);
    } else {
      applySfxVolume(lastSfxVol > 0 ? lastSfxVol : DEFAULT_SFX_VOL, true);
      audio.ensureAudio();
      audio.sfx.pick();
    }
  });

  if (hapticsToggleBtn) {
    hapticsToggleBtn.addEventListener('click', () => {
      audio.ensureAudio();
      audio.sfx.uiClick();
      const next = !hapticsEnabled;
      applyHapticsEnabled(next, true);
      if (next) nativeBridge.hapticPreview();
    });
  }

  applyMusicVolume(musicVolume, false);
  applySfxVolume(sfxVolume, false);
  applyHapticsEnabled(hapticsEnabled, false);

  return { audio, nativeBridge };
}
