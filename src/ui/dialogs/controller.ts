import { CAT_PALETTES, RANDOM_CAT_NAMES } from '../../core/constants';
import { LEVEL_COUNT, levelGoal } from '../../core/journey';
import { containsProfanity } from '../../core/profanity';
import { sanitizePlayerName } from '../../core/playerName';
import type { GameTimers } from '../../engine/gameTimers';
import type { Mode, Match } from '../../core/match';
import type { AudioManager } from '../../engine/audio';
import type { FxManager } from '../../engine/fx';
import type { NativeBridge } from '../../platform/nativeBridge';
import type { Player } from '../../platform/player';
import type { AppUpdater } from '../../platform/updater';
import type { ModalReturnTarget, NameModalMode } from '../../types/game';
import { createCatTileElement, triggerElementAnim } from '../renderer';
import type { Ranking } from './ranking';
import { pauseDialog, appShell, settingsBtn, gameoverModal, nameModal, leaderboardModal } from '../elements';

const journeyModal = document.getElementById('journey-modal')!;
const restartModal = document.getElementById('restart-modal')!;
const restartBtn = document.getElementById('restart-btn')!;
const keepPlaying = document.getElementById('keep-playing-btn')!;
const modeModal = document.getElementById('mode-modal')!;
const leaderboardBtn = document.getElementById('leaderboard-btn');
const settingsModal = document.getElementById('settings-modal')!;
const closeSettingsBtn = document.getElementById('close-settings-btn')!;
const settingsDoneBtn = document.getElementById('settings-done-btn')!;
const settingsPlayerNameEl = document.getElementById('settings-player-name');
const settingsPlayerAvatarEl = document.getElementById('settings-player-avatar');
const settingsRenameBtn = document.getElementById('settings-rename-btn');
const gameoverCatEl = document.getElementById('gameover-cat');
const gameoverLeaderboardBtn = document.getElementById('gameover-leaderboard-btn');
const nameModalCatEl = document.getElementById('name-modal-cat');
const avatarPickerEl = document.getElementById('avatar-picker');
const nameModalTitleEl = document.getElementById('name-modal-title');
const nameModalSubtitleEl = document.getElementById('name-modal-subtitle');
const closeNameBtn = document.getElementById('close-name-btn');
const nameForm = document.getElementById('name-form') as HTMLFormElement | null;
const playerNameInput = document.getElementById('player-name-input') as HTMLInputElement | null;
const randomNameBtn = document.getElementById('random-name-btn');
const nameErrorEl = document.getElementById('name-error');
const nameSubmitBtn = document.getElementById('name-submit-btn');
const closeLeaderboardBtn = document.getElementById('close-leaderboard-btn');
const leaderboardDoneBtn = document.getElementById('leaderboard-done-btn');
const leaderboardPlayerNameEl = document.getElementById('leaderboard-player-name');
const leaderboardPlayerAvatarEl = document.getElementById('leaderboard-player-avatar');
const changeNameBtn = document.getElementById('change-name-btn');

interface DialogOptions {
  timers: GameTimers;
  play(mode: Mode, level?: number): void;
  completed(): number;
  player: Player;
  match: Match;
  audio: AudioManager;
  fx: FxManager;
  nativeBridge: NativeBridge;
  appUpdater: AppUpdater;
  ranking: Ranking;
  isSplashBlocking(): boolean;
  syncScore(): void;
  deselect(): void;
  escape(): void;
}

export function bindDialogs({
  player, match, audio, fx, nativeBridge, appUpdater, ranking, timers, play, completed,
  isSplashBlocking, syncScore, deselect, escape,
}: DialogOptions) {
  let draftAvatar = player.avatar;
  let leaderboardReturnTo: ModalReturnTarget = null;
  let nameModalMode: NameModalMode = 'onboard';
  let nameModalReturnTo: ModalReturnTarget = null;

  const avatarOptionBtns: HTMLButtonElement[] = [];

  function setMiniAvatar(container: HTMLElement | null, avatarIdx: number): void {
    if (!container) return;
    const cat = CAT_PALETTES[avatarIdx] || CAT_PALETTES[4];
    const img = document.createElement('img');
    img.src = cat.src;
    img.alt = '';
    img.draggable = false;
    container.replaceChildren(img);
  }

  function updateAvatarPickerSelection(avatarIdx: number): void {
    draftAvatar = avatarIdx;
    if (nameModalCatEl) {
      nameModalCatEl.replaceChildren(createCatTileElement(avatarIdx, { extraClass: 'modal-cat-tile' }));
    }
    avatarOptionBtns.forEach((btn, idx) => {
      const selected = idx === avatarIdx;
      btn.classList.toggle('selected', selected);
      btn.setAttribute('aria-checked', String(selected));
    });
  }

  if (avatarPickerEl) {
    avatarPickerEl.replaceChildren();
    CAT_PALETTES.forEach((cat, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'avatar-option';
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-label', cat.name);
      btn.setAttribute('aria-checked', String(idx === player.avatar));
      btn.title = cat.name;
      btn.appendChild(createCatTileElement(idx, { includeShine: false }));
      btn.addEventListener('click', () => {
        audio.ensureAudio();
        audio.sfx.pick();
        nativeBridge.hapticUiTap();
        updateAvatarPickerSelection(idx);
      });
      avatarOptionBtns.push(btn);
      avatarPickerEl.appendChild(btn);
    });
  }

  function syncPlayerNameLabels(): void {
    const label = player.name || 'Котик';
    if (leaderboardPlayerNameEl) leaderboardPlayerNameEl.textContent = label;
    if (settingsPlayerNameEl) settingsPlayerNameEl.textContent = label;
    setMiniAvatar(leaderboardPlayerAvatarEl, player.avatar);
    setMiniAvatar(settingsPlayerAvatarEl, player.avatar);
    if (gameoverCatEl) {
      gameoverCatEl.replaceChildren(createCatTileElement(player.avatar, { extraClass: 'modal-cat-tile' }));
    }
  }

  // Modals: Name Onboarding / Rename, Leaderboard, Settings
  function showModal(active: HTMLElement | null): void {
    for (const modal of [nameModal, leaderboardModal, settingsModal, gameoverModal, modeModal, journeyModal, restartModal]) {
      modal?.classList.toggle('hidden', modal !== active);
    }
    appShell.inert = Boolean(active) || isSplashBlocking();
    if (active) timers.pause('modal');
    else timers.resume('modal');
  }

  function clearNameError(): void {
    nameErrorEl?.classList.add('hidden');
    playerNameInput?.classList.remove('shake');
    playerNameInput?.removeAttribute('aria-invalid');
  }

  function openNameModal({ mode = 'onboard', returnTo = null }: { mode?: NameModalMode; returnTo?: ModalReturnTarget } = {}): void {
    if (!nameModal) return;
    deselect();
    nameModalMode = mode;
    nameModalReturnTo = returnTo;
    const isRename = mode === 'rename';
    if (closeNameBtn) closeNameBtn.classList.toggle('hidden', !isRename);
    if (nameModalTitleEl) nameModalTitleEl.textContent = isRename ? 'Профиль игрока' : 'Добро пожаловать!';
    if (nameModalSubtitleEl) {
      nameModalSubtitleEl.textContent = isRename
        ? 'Выбери котика и имя для таблицы лидеров'
        : 'Выбери своего котика и напиши имя';
    }
    if (nameSubmitBtn) nameSubmitBtn.textContent = isRename ? 'Сохранить' : 'Начать игру';
    clearNameError();
    updateAvatarPickerSelection(player.avatar);
    if (playerNameInput) {
      playerNameInput.value = isRename ? player.name : '';
    }
    showModal(nameModal);
    window.setTimeout(() => {
      if (!pauseDialog.open && playerNameInput && nameModal && !nameModal.classList.contains('hidden')) {
        playerNameInput.focus();
        if (isRename) playerNameInput.select();
      }
    }, 60);
  }

  function closeNameModal(): void {
    if (!nameModal || nameModalMode !== 'rename') return;
    showModal(nameModalReturnTo === 'leaderboard' ? leaderboardModal : settingsModal);
    if (nameModalReturnTo === 'leaderboard') ranking.render();
    nameModalReturnTo = null;
  }

  function submitPlayerName(): void {
    if (!nameModal || nameModal.classList.contains('hidden')) return;
    const clean = sanitizePlayerName(playerNameInput ? playerNameInput.value : '');

    const error = !clean ? 'Введи имя (хотя бы 1 символ)'
      : containsProfanity(clean) ? 'Недопустимое имя — выбери другое, без нецензурных слов' : null;
    if (error) {
      audio.sfx.invalid();
      nativeBridge.hapticInvalid();
      if (nameErrorEl) {
        nameErrorEl.textContent = error;
        nameErrorEl.classList.remove('hidden');
      }
      if (playerNameInput) {
        playerNameInput.setAttribute('aria-invalid', 'true');
        triggerElementAnim(playerNameInput, 'shake');
        playerNameInput.focus();
      }
      return;
    }

    player.edit(clean, draftAvatar, match.rankedCombo);
    syncPlayerNameLabels();
    syncScore();

    audio.sfx.select();
    nativeBridge.hapticPick();
    if (nameModalReturnTo === 'leaderboard') {
      openLeaderboard(leaderboardReturnTo);
    } else {
      if (player.best > 0 || ranking.hasRemoteEntry) void ranking.sync({ forceSubmit: true });
      if (nameModalReturnTo === 'settings') {
        showModal(settingsModal);
      } else {
        const rect = nameModalCatEl?.getBoundingClientRect();
        showModal(null);
        if (rect && rect.width > 0) {
          fx.spawnSoapBubbles(rect.left + rect.width / 2, rect.top + rect.height / 2, 12, {
            spread: 18, minR: 5, maxR: 15, speedMin: 30, speedMax: 105, lift: 58, maxLifeMin: 0.7, maxLifeMax: 1.2,
          });
        }
      }
    }
    nameModalReturnTo = null;
  }

  function isMandatoryOnboardingOpen(): boolean {
    return Boolean(nameModal && !nameModal.classList.contains('hidden') && nameModalMode === 'onboard');
  }

  function openLeaderboard(returnTo: ModalReturnTarget = null): void {
    if (!leaderboardModal || isMandatoryOnboardingOpen()) return;
    deselect();
    leaderboardReturnTo = returnTo;
    document.getElementById('leaderboard-title')!.textContent = match.mode === 'classic' ? 'Таблица лидеров' : 'Рейтинг классики';

    player.record(player.best, match.rankedCombo);
    syncPlayerNameLabels();
    showModal(leaderboardModal);
    ranking.refresh();
  }

  function closeLeaderboard(): void {
    if (!leaderboardModal) return;
    showModal(leaderboardReturnTo === 'gameover' && match.gameOver ? gameoverModal : null);
    leaderboardReturnTo = null;
  }

  function openSettings(): void {
    if (isMandatoryOnboardingOpen()) return;
    leaderboardReturnTo = null;
    deselect();
    syncPlayerNameLabels();
    showModal(settingsModal);
    void appUpdater.checkNow();
  }

  function closeSettings(): void {
    showModal(null);
  }

  function requestGame(mode: Mode, level?: number) {
    if (!match.started || match.gameOver) return play(mode, level);
    const same = mode === match.mode && level === match.goal?.level;
    document.getElementById('restart-title')!.textContent = same ? 'Начать заново?' : 'Сменить игру?';
    document.getElementById('restart-note')!.textContent = same || match.mode === 'classic'
      ? 'Текущее поле исчезнет. Рекорды и пройденные уровни сохранятся.'
      : 'К этой партии можно вернуться с последнего завершённого хода.';
    deselect();
    showModal(restartModal);
    keepPlaying.focus();
    document.getElementById('confirm-restart-btn')!.onclick = () => play(mode, level);
  }

  function keepGame() {
    showModal(null);
    restartBtn.focus({ preventScroll: true });
  }

  restartBtn.addEventListener('click', () => {
    if (match.goal) play('journey', match.goal.level);
    else requestGame(match.mode);
  });
  keepPlaying.addEventListener('click', keepGame);
  restartModal.addEventListener('click', e => { if (e.target === restartModal) keepGame(); });
  modeModal.querySelectorAll('button[data-mode]').forEach((button, index) => {
    button.prepend(createCatTileElement([4, 1, 3, 0][index], { includeShine: false }));
  });

  function openStages() {
    const stages = document.getElementById('stages')!;
    stages.replaceChildren();
    for (let i = 1; i <= LEVEL_COUNT; i++) {
      const { cat, target } = levelGoal(i);
      if (cat === null) stages.append(createCatTileElement((i - 1) / 2, { includeShine: false }));
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.level = String(i);
      button.disabled = i > completed() + 1;
      const title = document.createElement('strong');
      title.textContent = `${i <= completed() ? '✓ ' : ''}Ур. ${i}`;
      button.append(title, cat === null ? `${target} очков` : `${target} котиков`);
      button.addEventListener('click', () => requestGame('journey', i));
      stages.append(button);
    }
    showModal(journeyModal);
    stages.querySelectorAll<HTMLButtonElement>('button:enabled')[Math.min(completed(), LEVEL_COUNT - 1)].focus();
  }
  journeyModal.addEventListener('click', e => {
    if (e.target === journeyModal || e.target === journeyModal.querySelector('.secondary-btn')) showModal(modeModal);
  });

  function closeModes() {
    showModal(match.gameOver ? gameoverModal : null);
  }

  for (const id of ['modes-btn', 'end-modes-btn']) {
    document.getElementById(id)!.addEventListener('click', () => {
      deselect();
      audio.sfx.uiClick();
      nativeBridge.hapticUiTap();
      document.getElementById('stage-number')!.textContent = `${completed()}/${LEVEL_COUNT}`;
      showModal(modeModal);
      modeModal.querySelector('button')!.focus({ preventScroll: true });
    });
  }
  modeModal.addEventListener('click', (e) => {
    const button = (e.target as Element).closest('button');
    if (button?.dataset.mode === 'journey') return openStages();
    if (button?.dataset.mode) requestGame(button.dataset.mode as Mode);
    else if (button || e.target === modeModal) closeModes();
  });
  document.addEventListener('keydown', (e: KeyboardEvent) => {
    if (pauseDialog.open || e.key !== 'Escape') return;
    if (!restartModal.classList.contains('hidden')) return keepGame();
    if (!journeyModal.classList.contains('hidden')) return showModal(modeModal);
    if (!modeModal.classList.contains('hidden')) return closeModes();
    if (nameModal && !nameModal.classList.contains('hidden')) {
      if (nameModalMode === 'rename') closeNameModal();
      return;
    }
    if (leaderboardModal && !leaderboardModal.classList.contains('hidden')) {
      closeLeaderboard();
      return;
    }
    if (!settingsModal.classList.contains('hidden')) {
      closeSettings();
      return;
    }
    escape();
  });

  if (leaderboardBtn) leaderboardBtn.addEventListener('click', () => { audio.ensureAudio(); audio.sfx.uiClick(); nativeBridge.hapticUiTap(); openLeaderboard(null); });
  if (gameoverLeaderboardBtn) gameoverLeaderboardBtn.addEventListener('click', () => { audio.ensureAudio(); audio.sfx.uiClick(); nativeBridge.hapticUiTap(); openLeaderboard('gameover'); });
  if (closeLeaderboardBtn) closeLeaderboardBtn.addEventListener('click', () => { audio.sfx.uiClick(); nativeBridge.hapticUiTap(); closeLeaderboard(); });
  if (leaderboardDoneBtn) leaderboardDoneBtn.addEventListener('click', () => { audio.sfx.uiClick(); nativeBridge.hapticUiTap(); closeLeaderboard(); });
  if (leaderboardModal) leaderboardModal.addEventListener('click', (e) => { if (e.target === leaderboardModal) closeLeaderboard(); });

  if (changeNameBtn) {
    changeNameBtn.addEventListener('click', () => {
      audio.ensureAudio();
      audio.sfx.uiClick();
      nativeBridge.hapticUiTap();
      openNameModal({ mode: 'rename', returnTo: 'leaderboard' });
    });
  }

  if (settingsRenameBtn) {
    settingsRenameBtn.addEventListener('click', () => {
      audio.ensureAudio();
      audio.sfx.uiClick();
      nativeBridge.hapticUiTap();
      openNameModal({ mode: 'rename', returnTo: 'settings' });
    });
  }

  if (closeNameBtn) closeNameBtn.addEventListener('click', () => { audio.sfx.uiClick(); nativeBridge.hapticUiTap(); closeNameModal(); });
  if (nameModal) nameModal.addEventListener('click', (e) => { if (e.target === nameModal && nameModalMode === 'rename') closeNameModal(); });

  if (randomNameBtn) {
    randomNameBtn.addEventListener('click', () => {
      audio.ensureAudio();
      audio.sfx.pick();
      nativeBridge.hapticPick();
      if (!playerNameInput) return;
      const current = playerNameInput.value.trim();
      let pick = RANDOM_CAT_NAMES[Math.floor(Math.random() * RANDOM_CAT_NAMES.length)];
      if (RANDOM_CAT_NAMES.length > 1 && pick === current) {
        pick = RANDOM_CAT_NAMES[(RANDOM_CAT_NAMES.indexOf(pick) + 1) % RANDOM_CAT_NAMES.length];
      }
      playerNameInput.value = pick;
      clearNameError();
      playerNameInput.focus();
    });
  }

  playerNameInput?.addEventListener('input', clearNameError);
  if (nameForm) nameForm.addEventListener('submit', (e) => { e.preventDefault(); audio.ensureAudio(); submitPlayerName(); });

  settingsBtn.addEventListener('click', () => { audio.ensureAudio(); audio.sfx.uiClick(); nativeBridge.hapticUiTap(); openSettings(); });
  closeSettingsBtn.addEventListener('click', () => { audio.sfx.uiClick(); nativeBridge.hapticUiTap(); closeSettings(); });
  settingsDoneBtn.addEventListener('click', () => { audio.sfx.uiClick(); nativeBridge.hapticUiTap(); closeSettings(); });
  settingsModal.addEventListener('click', (e) => { if (e.target === settingsModal) closeSettings(); });

  syncPlayerNameLabels();
  showModal(null);

  return {
    start() {
      if (!player.name) openNameModal();
      else showModal(null);
    },
    reset() {
      leaderboardReturnTo = null;
      showModal(null);
    },
    finish() { showModal(gameoverModal); },
  };
}
