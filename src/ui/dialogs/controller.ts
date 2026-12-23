import { RANDOM_CAT_NAMES, TILE_NAMES } from '../../core/constants';
import { LEVEL_COUNT } from '../../core/journey';
import { containsProfanity } from '../../core/profanity';
import { sanitizePlayerName } from '../../core/playerName';
import type { GameTimers } from '../../engine/gameTimers';
import type { Match } from '../../core/match';
import type { AudioManager } from '../../engine/audio';
import type { NativeBridge } from '../../platform/nativeBridge';
import type { Player } from '../../platform/player';
import type { AppUpdater } from '../../platform/updater';
import { createAvatar } from '../renderer';
import type { Ranking } from './ranking';
import { pauseDialog, appShell, settingsBtn, gameoverModal, nameModal, leaderboardModal } from '../elements';

const byId = (id: string) => document.getElementById(id)!;
const settings = byId('settings-modal');
const confirm = byId('restart-modal');
const input = byId('player-name-input') as HTMLInputElement;
const error = byId('name-error');

interface DialogOptions {
  timers: GameTimers;
  player: Player;
  match: Match;
  audio: AudioManager;
  nativeBridge: NativeBridge;
  appUpdater: AppUpdater;
  ranking: Ranking;
  deselect(): void;
  escape(): void;
  setPlaying(active: boolean): void;
  restart(): void;
  menu(): void;
}

export function bindDialogs({
  player, match, audio, nativeBridge, appUpdater, ranking, timers, restart, menu, setPlaying, deselect, escape,
}: DialogOptions) {
  let active: HTMLElement | null = null;
  let previous: HTMLElement = settings;
  let draft = player.avatar;

  function show(next: HTMLElement | null) {
    active?.classList.add('hidden');
    active = next;
    next?.classList.remove('hidden');
    appShell.inert = !!next;
    if (next) {
      deselect();
      timers.pause('modal');
      next.querySelector('button')?.focus({ preventScroll: true });
    } else timers.resume('modal');
    setPlaying(!next && !match.gameOver);
  }

  function labels() {
    for (const prefix of ['settings', 'leaderboard']) {
      byId(prefix + '-player-name').textContent = player.name || 'Задать имя';
      byId(prefix + '-player-avatar').replaceChildren(createAvatar(player.avatar));
    }
  }

  function leaders() {
    byId('leaderboard-title').textContent = match.goal ? 'Лидеры уровней' : 'Лидеры классики';
    labels();
    show(leaderboardModal);
    ranking.refresh();
  }

  function close() {
    if (active === nameModal) {
      if (previous === leaderboardModal) leaders();
      else show(settings);
    } else if (active === confirm) show(settings);
    else if (active === leaderboardModal && match.gameOver) show(gameoverModal);
    else if (active !== gameoverModal) show(null);
  }

  const picker = byId('avatar-picker');
  function choose(index: number) {
    draft = index;
    Array.from(picker.children).forEach((el, i) => el.setAttribute('aria-checked', String(i === index)));
  }
  TILE_NAMES.forEach((name, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'avatar-option';
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-label', 'Аватар «' + name + '»');
    button.append(createAvatar(i));
    button.onclick = () => choose(i);
    picker.append(button);
  });
  function clearError() {
    error.classList.add('hidden');
    input.removeAttribute('aria-invalid');
  }
  function edit() {
    previous = active ?? settings;
    clearError();
    choose(player.avatar);
    input.value = player.name;
    show(nameModal);
    input.focus();
    input.select();
  }
  input.addEventListener('input', clearError);
  byId('random-name-btn').onclick = () => {
    const options = RANDOM_CAT_NAMES.filter(name => name !== input.value);
    input.value = options[Math.floor(Math.random() * options.length)];
    clearError();
    input.focus();
  };
  byId('name-form').onsubmit = event => {
    event.preventDefault();
    const clean = sanitizePlayerName(input.value);
    if (!clean || containsProfanity(clean)) {
      error.textContent = clean ? 'Недопустимое имя. Выбери другое.' : 'Введи имя';
      error.classList.remove('hidden');
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      nativeBridge.hapticInvalid();
      return;
    }
    player.edit(clean, draft, match.rankedCombo);
    labels();
    if (previous !== leaderboardModal) void ranking.sync(true);
    close();
  };

  function request(action: () => void) {
    if (match.goal || !match.started) return action();
    byId('restart-title').textContent = action === restart ? 'Начать заново?' : 'Выйти в меню?';
    const button = byId('confirm-restart-btn');
    button.textContent = action === restart ? 'Начать заново' : 'В меню';
    button.onclick = action;
    show(confirm);
  }
  settingsBtn.onclick = () => {
    labels();
    show(settings);
    void appUpdater.checkNow();
  };
  byId('restart-btn').onclick = () => request(restart);
  byId('to-menu-btn').onclick = () => request(menu);
  byId('end-menu-btn').onclick = menu;
  byId('settings-rename-btn').onclick = edit;
  byId('change-name-btn').onclick = edit;
  byId('leaderboard-btn').onclick = leaders;
  byId('gameover-leaderboard-btn').onclick = leaders;

  for (const id of ['keep-playing-btn', 'settings-done-btn', 'leaderboard-done-btn', 'close-name-btn']) {
    byId(id).onclick = close;
  }
  for (const overlay of [settings, confirm, nameModal, leaderboardModal]) {
    overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
  }
  document.addEventListener('keydown', event => {
    if (pauseDialog.open || event.key !== 'Escape') return;
    if (active) close();
    else escape();
  });
  document.addEventListener('click', event => {
    const button = (event.target as Element).closest('button');
    if (!button || pauseDialog.open || button.closest('#main-menu, #level-select')
      || button.matches('#to-menu-btn, #end-menu-btn, #confirm-restart-btn, #music-mute-btn, #sfx-mute-btn, #haptics-toggle-btn')) return;
    audio.sfx.uiClick();
    nativeBridge.hapticUiTap();
  }, true);

  function finish() {
    const won = match.won();
    const level = match.goal?.level;
    byId('result-title').textContent = won ? 'Уровень пройден!' : 'Нет ходов';
    byId('result-text').textContent = level
      ? (won && level === LEVEL_COUNT ? 'Все уровни пройдены' : 'Уровень ' + level)
      : 'Счёт ' + match.stats.totalScore + ' · Рекорд ' + player.best;
    byId('play-again-btn').textContent = won ? (level === LEVEL_COUNT ? 'К уровням' : 'Дальше') : 'Играть снова';
    show(gameoverModal);
  }

  return { finish, reset() { show(null); } };
}
