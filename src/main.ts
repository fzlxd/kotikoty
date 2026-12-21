import './styles/tokens.css';
import './styles/board.css';
import './styles/tray.css';
import './styles/modals.css';
import './styles/loader.css';
import './styles/responsive.css';

import type { BoardMetrics, GlobalLeaderboardResponse, Grid, GridCoord, LeaderboardEntry, ModalReturnTarget, NameModalMode, TrayPiece } from './types/game';
import {
  ALL_CLEAR_BONUS,
  CAT_PALETTES,
  COMBO_GRACE_MOVES,
  DEFAULT_MUSIC_VOL,
  DEFAULT_SFX_VOL,
  GRID_SIZE,
  RANDOM_CAT_NAMES,
  TOP_BANNERS,
} from './core/constants';
import {
  canFitAnywhere,
  canPlace,
  computeClearGroups,
  createEmptyGrid,
  getFullLines,
  getPreviewClears,
  resolveCelebration,
} from './core/rules';
import { generateBalancedTray } from './core/balance';
import { createRunLedger } from './core/integrity';
import { containsProfanity } from './core/profanity';
import {
  applyUserResetEpochIfNeeded,
  clamp01,
  getLeaderboardEntry,
  getOrCreatePlayerCredentials,
  getPlayerRank,
  loadAudioSettings,
  loadBestScore,
  loadHapticsEnabled,
  loadLeaderboard,
  loadPlayerAvatar,
  loadPlayerName,
  sanitizePlayerName,
  saveBestScore,
  saveHapticsEnabled,
  saveMusicVolume,
  savePlayerAvatar,
  savePlayerName,
  saveSfxVolume,
  upsertPlayerScore,
} from './platform/storage';
import { fetchGlobalLeaderboard, submitGlobalScore } from './platform/leaderboardApi';
import { Capacitor } from '@capacitor/core';
import { createNativeBridge } from './platform/nativeBridge';
import { createAppUpdater } from './platform/updater';
import { createAudioManager } from './engine/audio';
import { createFxManager } from './engine/fx';
import { runSplashPreloader } from './engine/preloader';
import {
  createCatTileElement,
  createScoreAnimator,
  renderLeaderboardList,
  showCenterCallout,
  showTopBanner,
  triggerElementAnim,
} from './ui/renderer';

interface DragState {
  slotIndex: number;
  piece: TrayPiece;
  pieceEl: HTMLDivElement;
  floatingEl: HTMLDivElement | null;
  metrics: BoardMetrics;
  liftY: number;
  startX: number;
  startY: number;
  dragThreshold: number;
  moved: boolean;
  pointerId: number;
  captureEl: HTMLElement | null;
  row: number | null;
  col: number | null;
}

// DOM References
const boardFrameEl = document.querySelector<HTMLElement>('.board-frame');
const boardEl = document.getElementById('board')!;
const traySlotEls = Array.from(document.querySelectorAll<HTMLElement>('.tray-slot'));
const scoreEl = document.getElementById('score-value')!;
const bestEl = document.getElementById('best-value')!;
const scorePillEl = scoreEl.closest<HTMLElement>('.score-pill');
const bestPillEl = bestEl.closest<HTMLElement>('.score-pill');
const comboBarEl = document.getElementById('combo-bar')!;
const comboTextEl = document.getElementById('combo-text')!;
const comboPipEls = Array.from(document.querySelectorAll<HTMLElement>('.combo-pip'));
const leaderboardBtn = document.getElementById('leaderboard-btn');
const settingsBtn = document.getElementById('settings-btn')!;
const settingsModal = document.getElementById('settings-modal')!;
const closeSettingsBtn = document.getElementById('close-settings-btn')!;
const settingsDoneBtn = document.getElementById('settings-done-btn')!;
const settingsPlayerNameEl = document.getElementById('settings-player-name');
const settingsPlayerAvatarEl = document.getElementById('settings-player-avatar');
const settingsRenameBtn = document.getElementById('settings-rename-btn');
const musicSlider = document.getElementById('music-slider') as HTMLInputElement;
const musicPctEl = document.getElementById('music-pct');
const musicMuteBtn = document.getElementById('music-mute-btn')!;
const sfxSlider = document.getElementById('sfx-slider') as HTMLInputElement;
const sfxPctEl = document.getElementById('sfx-pct');
const sfxMuteBtn = document.getElementById('sfx-mute-btn')!;
const hapticsStatusEl = document.getElementById('haptics-status');
const hapticsToggleBtn = document.getElementById('haptics-toggle-btn');
const restartBtn = document.getElementById('restart-btn')!;
const dragLayerEl = document.getElementById('drag-layer')!;
const bannerLayerEl = document.getElementById('banner-layer');
const bubbleCanvas = document.getElementById('bubble-canvas') as HTMLCanvasElement | null;
const calloutsLayerEl = document.getElementById('callouts-layer')!;
const fxCanvas = document.getElementById('fx-canvas') as HTMLCanvasElement;
const gameoverModal = document.getElementById('gameover-modal')!;
const gameoverCatEl = document.getElementById('gameover-cat');
const newBestBadge = document.getElementById('new-best-badge')!;
const finalScoreEl = document.getElementById('final-score')!;
const finalBestEl = document.getElementById('final-best')!;
const finalLinesEl = document.getElementById('final-lines');
const finalComboEl = document.getElementById('final-combo');
const finalRankEl = document.getElementById('final-rank');
const playAgainBtn = document.getElementById('play-again-btn')!;
const gameoverLeaderboardBtn = document.getElementById('gameover-leaderboard-btn');
const nameModal = document.getElementById('name-modal');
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
const leaderboardModal = document.getElementById('leaderboard-modal');
const closeLeaderboardBtn = document.getElementById('close-leaderboard-btn');
const leaderboardDoneBtn = document.getElementById('leaderboard-done-btn');
const leaderboardPlayerNameEl = document.getElementById('leaderboard-player-name');
const leaderboardPlayerAvatarEl = document.getElementById('leaderboard-player-avatar');
const changeNameBtn = document.getElementById('change-name-btn');
const leaderboardStatusEl = document.getElementById('leaderboard-status');
const leaderboardListEl = document.getElementById('leaderboard-list');
const bgmAudio = document.getElementById('bgm-audio') as HTMLAudioElement | null;
const loaderScreen = document.getElementById('loader-screen');
const loaderTrackWrap = document.getElementById('loader-track-wrap');
const loaderFillLeft = document.getElementById('loader-fill-left');
const loaderFillRight = document.getElementById('loader-fill-right');
const loaderStatusEl = document.getElementById('loader-status');
const loaderPctEl = document.getElementById('loader-pct');
const loaderPlayBtn = document.getElementById('loader-play-btn');
const settingsUpdateBtn = document.getElementById('settings-update-btn');
const settingsUpdateDotEl = document.getElementById('settings-update-dot');
const appVersionEl = document.getElementById('app-version');

if (appVersionEl) {
  appVersionEl.textContent = `kotikoty v${__APP_VERSION__}`;
}

if (bgmAudio) {
  bgmAudio.loop = true;
}

// Build 8x8 board cells once
const cellEls: HTMLDivElement[][] = [];
for (let r = 0; r < GRID_SIZE; r++) {
  const rowArr: HTMLDivElement[] = [];
  for (let c = 0; c < GRID_SIZE; c++) {
    const cell = document.createElement('div');
    cell.className = 'cell';
    cell.dataset.row = String(r);
    cell.dataset.col = String(c);
    cell.setAttribute('role', 'gridcell');
    boardEl.appendChild(cell);
    rowArr.push(cell);
  }
  cellEls.push(rowArr);
}

if (gameoverCatEl) gameoverCatEl.replaceChildren(createCatTileElement(4, { extraClass: 'modal-cat-tile' }));
if (nameModalCatEl) nameModalCatEl.replaceChildren(createCatTileElement(3, { extraClass: 'modal-cat-tile' }));

// Module-scoped game state (zero window globals)
let hapticsEnabled = loadHapticsEnabled();

const nativeBridge = createNativeBridge({
  getHapticsEnabled: () => hapticsEnabled,
});
const canAutoApplyUpdate = (): boolean => {
  if (dragState || isAnimating || isGameOver) return false;
  if (score !== 0) return false;
  if (nameModal && !nameModal.classList.contains('hidden')) return false;
  return !grid.some((row) => row.some((cell) => cell !== null));
};
const appUpdater = createAppUpdater({
  currentVersion: __APP_VERSION__,
  isNative: Capacitor.isNativePlatform(),
  canAutoApply: canAutoApplyUpdate,
  onUpdateReady: (nextVersion) => {
    const hasNum = /^\d+\.\d+\.\d+$/.test(nextVersion);
    if (settingsUpdateBtn) {
      settingsUpdateBtn.textContent = hasNum ? `Обновить до v${nextVersion}` : 'Установить обновление';
      settingsUpdateBtn.classList.remove('hidden');
    }
    if (settingsUpdateDotEl) {
      settingsUpdateDotEl.classList.remove('hidden');
    }
    settingsBtn.setAttribute('aria-label', 'Настройки — доступно обновление');
  },
});
const runLedger = createRunLedger();
const scoreAnimator = createScoreAnimator(scoreEl, bestEl);

const initialAudio = loadAudioSettings();
let musicVolume = initialAudio.musicVol;
let sfxVolume = initialAudio.sfxVol;
let lastMusicVol = musicVolume > 0 ? musicVolume : DEFAULT_MUSIC_VOL;
let lastSfxVol = sfxVolume > 0 ? sfxVolume : DEFAULT_SFX_VOL;

const audio = createAudioManager({
  getMusicVolume: () => musicVolume,
  getSfxVolume: () => sfxVolume,
  bgmAudioEl: bgmAudio,
});

let dragState: DragState | null = null;
let splashReady = false;
const isSplashBlocking = (): boolean => Boolean(
  loaderScreen
  && !loaderScreen.classList.contains('hidden')
  && !loaderScreen.classList.contains('done'),
);

const fx = createFxManager({
  boardEl,
  fxCanvas,
  bubbleCanvas,
  isSplashBlocking,
  isDragging: () => Boolean(dragState && dragState.moved),
});

applyUserResetEpochIfNeeded();
const playerCreds = getOrCreatePlayerCredentials();
let globalSnapshot: GlobalLeaderboardResponse | null = null;
let lastGlobalSubmitAt = 0;

let leaderboard: LeaderboardEntry[] = loadLeaderboard();
let playerName = loadPlayerName();
let playerAvatar = loadPlayerAvatar(playerName);
let draftAvatar = playerAvatar;
let bestScore = (() => {
  const storedBest = loadBestScore();
  if (playerName) {
    const entry = getLeaderboardEntry(leaderboard, playerName);
    if (entry) {
      playerAvatar = savePlayerAvatar(loadPlayerAvatar(playerName));
      if (entry.avatar !== playerAvatar) {
        const res = upsertPlayerScore(leaderboard, playerName, entry.score, entry.maxCombo, playerAvatar);
        leaderboard = res.leaderboard;
      }
      return entry.score;
    }
    const res = upsertPlayerScore(leaderboard, playerName, storedBest, 0, playerAvatar);
    leaderboard = res.leaderboard;
    return storedBest;
  }
  return storedBest;
})();

let grid: Grid = createEmptyGrid();
let tray: (TrayPiece | null)[] = [null, null, null];
let score = 0;
let initialBestAtRunStart = bestScore;
let beatBestThisRun = false;
let beatBestToastShown = false;
let combo = 0;
let maxComboThisRun = 0;
let comboGrace = 0;
let singleClearWordIdx = 0;
let isAnimating = false;
let isGameOver = false;
let selectedSlot: number | null = null;
let returningSlotIndex: number | null = null;
const spawnedPieceIds = new Set<number>();
let previewCells: GridCoord[] = [];
let previewClearCells: GridCoord[] = [];
let lastPreviewKey = '';
let lastPreviewHadClears = false;
let cachedBoardMetrics: BoardMetrics | null = null;
let clearTimer: number | null = null;
let clearSubTimers: number[] = [];
let gameOverTimer: number | null = null;
let trayRefillHapticTimer: number | null = null;
let nextPieceId = 1;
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
    btn.setAttribute('aria-checked', String(idx === playerAvatar));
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
  const label = playerName || 'Котик';
  if (leaderboardPlayerNameEl) leaderboardPlayerNameEl.textContent = label;
  if (settingsPlayerNameEl) settingsPlayerNameEl.textContent = label;
  setMiniAvatar(leaderboardPlayerAvatarEl, playerAvatar);
  setMiniAvatar(settingsPlayerAvatarEl, playerAvatar);
  if (gameoverCatEl) {
    gameoverCatEl.replaceChildren(createCatTileElement(playerAvatar, { extraClass: 'modal-cat-tile' }));
  }
}

function updateMuteBtnUI(btn: HTMLElement | null, muted: boolean): void {
  if (!btn) return;
  const onIcon = btn.querySelector('.icon-on');
  const offIcon = btn.querySelector('.icon-off');
  if (onIcon) onIcon.classList.toggle('hidden', muted);
  if (offIcon) offIcon.classList.toggle('hidden', !muted);
  btn.setAttribute('aria-pressed', String(muted));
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

// Geometry helpers
function getBoardMetrics(forceFresh = false): BoardMetrics {
  if (!forceFresh && cachedBoardMetrics) return cachedBoardMetrics;
  const first = cellEls[0][0].getBoundingClientRect();
  const last = cellEls[GRID_SIZE - 1][GRID_SIZE - 1].getBoundingClientRect();
  const cellW = first.width;
  const cellH = first.height;
  const stepX = (last.left - first.left) / (GRID_SIZE - 1);
  const stepY = (last.top - first.top) / (GRID_SIZE - 1);
  cachedBoardMetrics = {
    originX: first.left,
    originY: first.top,
    cellW,
    cellH,
    stepX,
    stepY,
    gapX: Math.max(0, stepX - cellW),
    gapY: Math.max(0, stepY - cellH),
    boardRect: boardEl.getBoundingClientRect(),
  };
  return cachedBoardMetrics;
}

// Rendering helpers
function renderCell(r: number, c: number): void {
  const cell = cellEls[r][c];
  const val = grid[r][c];
  if (val === null) {
    cell.classList.remove('filled', 'ghost', 'just-placed');
    cell.replaceChildren();
  } else {
    cell.classList.add('filled');
    cell.classList.remove('ghost');
    const expectedClass = `cat-tile cat-${val}`;
    const existing = cell.firstElementChild;
    if (!existing || existing.className !== expectedClass) {
      cell.replaceChildren(createCatTileElement(val, { includeShine: true }));
    }
  }
}

function renderBoard(): void {
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      renderCell(r, c);
    }
  }
}

function clearPreview(): void {
  if (dragState && dragState.floatingEl) {
    dragState.floatingEl.querySelectorAll<HTMLElement>('.cat-tile').forEach((tile) => {
      tile.classList.remove('will-clear');
      tile.style.removeProperty('--shine-delay');
    });
  }
  if (!lastPreviewKey && previewCells.length === 0 && previewClearCells.length === 0) return;
  for (const { r, c } of previewCells) {
    const cell = cellEls[r][c];
    cell.classList.remove('ghost');
    if (grid[r][c] === null) cell.replaceChildren();
  }
  for (const { r, c } of previewClearCells) {
    const cell = cellEls[r][c];
    cell.classList.remove('will-clear');
    cell.style.removeProperty('--shine-delay');
  }
  previewCells = [];
  previewClearCells = [];
  lastPreviewKey = '';
  lastPreviewHadClears = false;
}

function showPreview(piece: TrayPiece, startRow: number, startCol: number): void {
  if (!piece || !canPlace(piece.matrix, startRow, startCol, grid)) {
    clearPreview();
    return;
  }
  const key = `${piece.id}:${startRow}:${startCol}`;
  if (key === lastPreviewKey) return;

  const prevHadClears = lastPreviewHadClears;
  clearPreview();
  lastPreviewKey = key;

  const clears = getPreviewClears(grid, piece.matrix, startRow, startCol);
  const hasClears = clears.rows.length > 0 || clears.cols.length > 0;
  lastPreviewHadClears = hasClears;
  if (hasClears && !prevHadClears) {
    nativeBridge.hapticSnapPreview();
  }
  const clearSet = new Set<string>();
  clears.rows.forEach((r) => {
    for (let c = 0; c < GRID_SIZE; c++) clearSet.add(`${r},${c}`);
  });
  clears.cols.forEach((c) => {
    for (let r = 0; r < GRID_SIZE; r++) clearSet.add(`${r},${c}`);
  });

  for (let r = 0; r < piece.rows; r++) {
    for (let c = 0; c < piece.cols; c++) {
      if (!piece.matrix[r][c]) continue;
      const gr = startRow + r;
      const gc = startCol + c;
      const cell = cellEls[gr][gc];
      cell.classList.add('ghost');
      cell.replaceChildren(createCatTileElement(piece.color, { includeShine: true }));
      previewCells.push({ r: gr, c: gc });
    }
  }

  clearSet.forEach((cellKey) => {
    const [r, c] = cellKey.split(',').map(Number);
    const cell = cellEls[r][c];
    cell.style.setProperty('--shine-delay', `${-((14 - (r + c)) * 65)}ms`);
    cell.classList.add('will-clear');
    previewClearCells.push({ r, c });
  });

  // Strict per-tile shine on the dragged piece: ONLY squares inside a clearable row/column gleam
  if (dragState && dragState.floatingEl) {
    const blocks = dragState.floatingEl.children;
    let idx = 0;
    for (let r = 0; r < piece.rows; r++) {
      for (let c = 0; c < piece.cols; c++) {
        const block = blocks[idx++] as HTMLElement | undefined;
        if (!piece.matrix[r][c] || !block) continue;
        const gr = startRow + r;
        const gc = startCol + c;
        const inClearLine = clearSet.has(`${gr},${gc}`);
        block.classList.toggle('will-clear', inClearLine);
        if (inClearLine) {
          block.style.setProperty('--shine-delay', `${-((14 - (gr + gc)) * 65)}ms`);
        } else {
          block.style.removeProperty('--shine-delay');
        }
      }
    }
  }
}

function renderTray(): void {
  const sampleRect = traySlotEls[0].getBoundingClientRect();
  const maxW = Math.max(48, sampleRect.width - 18);
  const maxH = Math.max(48, sampleRect.height - 18);

  traySlotEls.forEach((slotEl, idx) => {
    slotEl.replaceChildren();
    const piece = tray[idx];
    if (!piece) return;

    const gap = 4;
    const cellSize = Math.floor(Math.min(
      26,
      (maxW - (piece.cols - 1) * gap) / piece.cols,
      (maxH - (piece.rows - 1) * gap) / piece.rows,
    ));

    const pieceEl = document.createElement('div');
    pieceEl.className = 'tray-piece';
    pieceEl.dataset.slot = String(idx);
    pieceEl.style.gridTemplateColumns = `repeat(${piece.cols}, ${cellSize}px)`;
    pieceEl.style.gridTemplateRows = `repeat(${piece.rows}, ${cellSize}px)`;
    pieceEl.style.gap = `${gap}px`;

    if (!spawnedPieceIds.has(piece.id)) {
      spawnedPieceIds.add(piece.id);
      pieceEl.classList.add('tray-spawn');
      pieceEl.style.setProperty('--spawn-delay', `${idx * 65}ms`);
    } else if (returningSlotIndex === idx) {
      pieceEl.classList.add('tray-return');
    }

    if (!canFitAnywhere(piece.matrix, grid)) pieceEl.classList.add('unplaceable');
    if (selectedSlot === idx) pieceEl.classList.add('selected');
    if (dragState && dragState.moved && dragState.slotIndex === idx) pieceEl.classList.add('dragging');

    for (let r = 0; r < piece.rows; r++) {
      for (let c = 0; c < piece.cols; c++) {
        if (piece.matrix[r][c]) {
          pieceEl.appendChild(createCatTileElement(piece.color, { includeShine: false }));
        } else {
          const gapEl = document.createElement('div');
          gapEl.className = 'piece-gap';
          pieceEl.appendChild(gapEl);
        }
      }
    }

    slotEl.appendChild(pieceEl);
  });
  returningSlotIndex = null;
}

function updateHud(instant = false): void {
  scoreAnimator.sync(score, bestScore, instant);
  const activeCombo = combo > 0 && comboGrace > 0;
  comboBarEl.classList.toggle('active', activeCombo);
  comboBarEl.classList.toggle('hot', activeCombo && combo >= 3);
  comboTextEl.textContent = `Комбо ×${Math.max(1, combo)}`;
  comboPipEls.forEach((pip, i) => {
    pip.classList.toggle('lit', activeCombo && i < comboGrace);
  });
}

function scheduleClearSubTimer(fn: () => void, delayMs: number): void {
  const id = window.setTimeout(() => {
    const idx = clearSubTimers.indexOf(id);
    if (idx !== -1) clearSubTimers.splice(idx, 1);
    fn();
  }, delayMs);
  clearSubTimers.push(id);
}

function clearScheduledSubTimers(): void {
  while (clearSubTimers.length > 0) {
    const id = clearSubTimers.pop();
    if (id !== undefined) window.clearTimeout(id);
  }
}

function stripCellClearVars(cell: HTMLElement): void {
  cell.style.removeProperty('--clear-dx');
  cell.style.removeProperty('--clear-dy');
  cell.style.removeProperty('--clear-delay');
  cell.style.removeProperty('--clear-dur');
  cell.style.removeProperty('--clear-z');
  cell.style.removeProperty('--shine-delay');
}

function renderCurrentLeaderboard(): void {
  if (globalSnapshot) {
    renderLeaderboardList(leaderboardListEl, globalSnapshot.top, playerName, {
      activePlayerId: playerCreds.playerId,
      playerRank: globalSnapshot.playerRank,
      playerEntry: globalSnapshot.playerEntry,
    });
  } else {
    renderLeaderboardList(leaderboardListEl, leaderboard, playerName);
  }
}

function setLeaderboardStatus(text: string): void {
  if (leaderboardStatusEl) leaderboardStatusEl.textContent = text;
}

async function syncGlobalLeaderboard({
  submit = false,
  scoreOverride,
  comboOverride,
  updateModal = false,
  forceSubmit = false,
}: {
  submit?: boolean;
  scoreOverride?: number;
  comboOverride?: number;
  updateModal?: boolean;
  forceSubmit?: boolean;
} = {}): Promise<void> {
  const isNative = Capacitor.isNativePlatform();
  const targetScore = scoreOverride ?? Math.max(bestScore, score);
  const targetCombo = comboOverride ?? maxComboThisRun;
  const shouldSubmit =
    submit &&
    Boolean(playerName) &&
    (targetScore > 0 || Boolean(globalSnapshot?.playerEntry));

  if (shouldSubmit && !forceSubmit && Date.now() - lastGlobalSubmitAt < 8000) {
    return;
  }

  let res: GlobalLeaderboardResponse | null = null;
  if (shouldSubmit) {
    lastGlobalSubmitAt = Date.now();
    res = await submitGlobalScore(
      {
        playerId: playerCreds.playerId,
        playerToken: playerCreds.playerToken,
        name: playerName,
        score: targetScore,
        maxCombo: targetCombo,
        avatar: playerAvatar,
      },
      isNative,
    );
  } else {
    res = await fetchGlobalLeaderboard(playerCreds.playerId, isNative);
  }

  if (res) {
    globalSnapshot = res;
    setLeaderboardStatus(
      res.totalPlayers > 0
        ? `Общий рейтинг · Топ-10 · Игроков: ${res.totalPlayers}`
        : 'Общий рейтинг · Топ-10',
    );
    if (finalRankEl && isGameOver) {
      const rank = res.playerRank ?? (playerName ? getPlayerRank(leaderboard, playerName) : null);
      finalRankEl.textContent = rank ? `#${rank}` : '—';
    }
  } else if (!globalSnapshot) {
    setLeaderboardStatus('Локальный рейтинг (нет сети)');
  } else {
    setLeaderboardStatus('Показан сохранённый Топ-10 (нет сети)');
  }

  if (updateModal || (leaderboardModal && !leaderboardModal.classList.contains('hidden'))) {
    renderCurrentLeaderboard();
  }
}

function commitScoreIncrease({ suppressNewRecordBanner = false }: { suppressNewRecordBanner?: boolean } = {}): void {
  score = runLedger.getStats().totalScore;
  triggerElementAnim(scorePillEl, 'score-bump');
  if (score > bestScore) {
    bestScore = saveBestScore(score);
    beatBestThisRun = true;
    triggerElementAnim(bestPillEl, 'record-glow');
    if (playerName) {
      const res = upsertPlayerScore(leaderboard, playerName, bestScore, maxComboThisRun, playerAvatar);
      leaderboard = res.leaderboard;
      void syncGlobalLeaderboard({
        submit: true,
        scoreOverride: bestScore,
        comboOverride: maxComboThisRun,
      });
    }
    if (initialBestAtRunStart > 0 && !beatBestToastShown) {
      beatBestToastShown = true;
      audio.sfx.newBest();
      nativeBridge.hapticNewRecord();
      const bRect = boardEl.getBoundingClientRect();
      fx.spawnSoapBubbles(bRect.left + bRect.width / 2, bRect.top + 36, 14, {
        spread: 42, minR: 5, maxR: 15, speedMin: 35, speedMax: 120, lift: 52, maxLifeMin: 0.75, maxLifeMax: 1.25,
      });
      if (suppressNewRecordBanner) {
        scheduleClearSubTimer(() => {
          showTopBanner(bannerLayerEl, TOP_BANNERS.NEW_RECORD);
        }, 1520);
      } else {
        showTopBanner(bannerLayerEl, TOP_BANNERS.NEW_RECORD);
      }
    }
  }
  updateHud();
}

function dealTray(): void {
  tray = generateBalancedTray({
    grid,
    score,
    makePieceId: () => nextPieceId++,
  });
}

// Placement & Clear Execution
function placePiece(slotIndex: number, startRow: number, startCol: number): void {
  if (isAnimating || isGameOver) return;
  const piece = tray[slotIndex];
  if (!piece || !canPlace(piece.matrix, startRow, startCol, grid)) return;

  clearPreview();

  let placedCount = 0;
  for (let r = 0; r < piece.rows; r++) {
    for (let c = 0; c < piece.cols; c++) {
      if (!piece.matrix[r][c]) continue;
      const gr = startRow + r;
      const gc = startCol + c;
      grid[gr][gc] = piece.color;
      renderCell(gr, gc);
      const cell = cellEls[gr][gc];
      triggerElementAnim(cell, 'just-placed');
      placedCount++;
    }
  }

  tray[slotIndex] = null;
  selectedSlot = null;
  runLedger.recordPlace(placedCount);
  audio.sfx.place();

  const { rows, cols } = getFullLines(grid);
  const linesCleared = rows.length + cols.length;

  if (linesCleared > 0) {
    combo += 1;
    if (combo > maxComboThisRun) maxComboThisRun = combo;
    comboGrace = COMBO_GRACE_MOVES;
    const clearBonus = runLedger.recordClear(linesCleared, combo);
    const celebration = resolveCelebration({
      linesCleared,
      combo,
      singleWordIdx: singleClearWordIdx,
    });
    if (linesCleared === 1 && combo <= 1) singleClearWordIdx += 1;

    commitScoreIncrease({ suppressNewRecordBanner: Boolean(celebration.banner) });

    if (celebration.banner) {
      showTopBanner(bannerLayerEl, celebration.banner);
    }
    nativeBridge.hapticClear(linesCleared, combo);

    const toClear = new Map<string, GridCoord>();
    rows.forEach((r) => {
      for (let c = 0; c < GRID_SIZE; c++) toClear.set(`${r},${c}`, { r, c });
    });
    cols.forEach((c) => {
      for (let r = 0; r < GRID_SIZE; r++) toClear.set(`${r},${c}`, { r, c });
    });

    const metrics = getBoardMetrics();
    const clearGroups = computeClearGroups(rows, cols);
    isAnimating = true;

    if (linesCleared >= 3 || combo >= 4) {
      triggerElementAnim(boardFrameEl, 'board-mega');
    } else if (linesCleared >= 2 || combo >= 2) {
      triggerElementAnim(boardFrameEl, 'board-pop');
    }

    const avgCenterR = clearGroups.reduce((s, g) => s + g.centerR, 0) / clearGroups.length;
    const avgCenterC = clearGroups.reduce((s, g) => s + g.centerC, 0) / clearGroups.length;
    const popupXPercent = ((avgCenterC + 0.5) / GRID_SIZE) * 100;
    const popupYPercent = ((avgCenterR + 0.5) / GRID_SIZE) * 100;

    clearGroups.forEach((group) => {
      const maxDist = Math.max(
        0.5,
        ...group.cells.map(({ r, c }) => Math.hypot(r - group.centerR, c - group.centerC)),
      );
      const centerX = metrics.originX + group.centerC * metrics.stepX + metrics.cellW / 2;
      const centerY = metrics.originY + group.centerR * metrics.stepY + metrics.cellH / 2;

      group.cells.forEach(({ r, c }) => {
        const cell = cellEls[r][c];
        const dx = (group.centerC - c) * metrics.stepX;
        const dy = (group.centerR - r) * metrics.stepY;
        const dist = Math.hypot(r - group.centerR, c - group.centerC);
        const delayMs = Math.round((1 - dist / maxDist) * 150);
        const zBias = Math.round((1 - dist / maxDist) * 4);

        cell.classList.remove('just-placed');
        cell.style.setProperty('--clear-dx', `${dx.toFixed(1)}px`);
        cell.style.setProperty('--clear-dy', `${dy.toFixed(1)}px`);
        cell.style.setProperty('--clear-delay', `${delayMs}ms`);
        cell.style.setProperty('--clear-dur', '310ms');
        cell.style.setProperty('--clear-z', String(zBias));
        cell.classList.add('clearing');
      });

      scheduleClearSubTimer(() => {
        fx.spawnCenterRing(centerX, centerY, Math.min(metrics.cellW * 1.45, 78));
        fx.spawnSoapBubbles(centerX, centerY, 14 + linesCleared * 4, {
          spread: Math.min(metrics.cellW * 0.55, 28),
          minR: 6,
          maxR: 20,
          speedMin: 45,
          speedMax: 145,
          lift: 55,
          maxLifeMin: 0.75,
          maxLifeMax: 1.3,
        });
      }, 215);

      scheduleClearSubTimer(() => {
        fx.spawnSoapBubbles(centerX, centerY, 8 + linesCleared * 2, {
          spread: Math.min(metrics.cellW * 0.35, 16),
          minR: 5,
          maxR: 15,
          speedMin: 25,
          speedMax: 95,
          lift: 70,
          maxLifeMin: 0.7,
          maxLifeMax: 1.2,
        });
      }, 345);
    });

    // Points popup appears right at the bubble convergence center synced with the burst
    scheduleClearSubTimer(() => {
      showCenterCallout(
        calloutsLayerEl,
        `+${clearBonus + placedCount}`,
        celebration.smallLabel,
        popupXPercent,
        popupYPercent,
        celebration.smallTier,
      );
    }, 205);

    audio.sfx.clear(linesCleared, combo);

    clearTimer = window.setTimeout(() => {
      clearTimer = null;
      toClear.forEach(({ r, c }) => {
        grid[r][c] = null;
        const cell = cellEls[r][c];
        cell.classList.remove('clearing');
        stripCellClearVars(cell);
        renderCell(r, c);
      });

      const isBoardEmpty = grid.every((row) => row.every((v) => v === null));
      if (isBoardEmpty) {
        runLedger.recordAllClear();
        commitScoreIncrease({ suppressNewRecordBanner: true });
        audio.sfx.allClear();
        nativeBridge.hapticAllClear();
        triggerElementAnim(boardFrameEl, 'board-mega');
        fx.spawnAllClearCelebration();
        const bRect = boardEl.getBoundingClientRect();
        fx.spawnCenterRing(bRect.left + bRect.width / 2, bRect.top + bRect.height / 2, bRect.width * 0.42);
        fx.spawnSoapBubbles(bRect.left + bRect.width / 2, bRect.top + bRect.height / 2, 28, {
          spread: 36,
          minR: 7,
          maxR: 22,
          speedMin: 55,
          speedMax: 190,
          lift: 62,
          maxLifeMin: 0.9,
          maxLifeMax: 1.5,
        });
        showCenterCallout(calloutsLayerEl, `+${ALL_CLEAR_BONUS}`, 'Всё поле!', 50, 50, 'mega');
        showTopBanner(bannerLayerEl, TOP_BANNERS.ALL_CLEAR);
      }

      isAnimating = false;
      postMoveCheck();
    }, 480);
  } else {
    nativeBridge.hapticPlace();
    commitScoreIncrease();
    if (combo > 0) {
      comboGrace -= 1;
      if (comboGrace <= 0) combo = 0;
    }
    postMoveCheck();
  }
}

function postMoveCheck(): void {
  if (tray.every((p) => p === null)) {
    dealTray();
    audio.sfx.trayRefill();
    if (trayRefillHapticTimer !== null) window.clearTimeout(trayRefillHapticTimer);
    trayRefillHapticTimer = window.setTimeout(() => {
      trayRefillHapticTimer = null;
      nativeBridge.hapticTrayRefill();
    }, 65);
  }
  updateHud();
  renderTray();

  const anyFits = tray.some((p) => p !== null && canFitAnywhere(p.matrix, grid));
  if (!anyFits) {
    triggerGameOver();
  }
}

function triggerGameOver(): void {
  isGameOver = true;
  selectedSlot = null;
  clearPreview();
  const stats = runLedger.getStats();
  if (playerName) {
    const res = upsertPlayerScore(leaderboard, playerName, Math.max(bestScore, stats.totalScore), stats.maxCombo, playerAvatar);
    leaderboard = res.leaderboard;
    void syncGlobalLeaderboard({
      submit: true,
      scoreOverride: Math.max(bestScore, stats.totalScore),
      comboOverride: stats.maxCombo,
      forceSubmit: true,
    });
  }
  audio.sfx.gameOver();
  nativeBridge.hapticGameOver();
  finalScoreEl.textContent = String(stats.totalScore);
  finalBestEl.textContent = String(bestScore);
  if (finalLinesEl) finalLinesEl.textContent = String(stats.linesCleared);
  if (finalComboEl) finalComboEl.textContent = `×${stats.maxCombo}`;
  if (finalRankEl) {
    const rank = globalSnapshot?.playerRank ?? (playerName ? getPlayerRank(leaderboard, playerName) : null);
    finalRankEl.textContent = rank ? `#${rank}` : '—';
  }
  newBestBadge.classList.toggle('hidden', !(beatBestThisRun && stats.totalScore > 0));
  gameOverTimer = window.setTimeout(() => {
    gameOverTimer = null;
    gameoverModal.classList.remove('hidden');
  }, 260);
}

function resetGame(): void {
  if (clearTimer !== null) {
    window.clearTimeout(clearTimer);
    clearTimer = null;
  }
  clearScheduledSubTimers();
  if (gameOverTimer !== null) {
    window.clearTimeout(gameOverTimer);
    gameOverTimer = null;
  }
  if (trayRefillHapticTimer !== null) {
    window.clearTimeout(trayRefillHapticTimer);
    trayRefillHapticTimer = null;
  }
  scoreAnimator.cancel();
  clearPreview();
  cancelDrag();
  fx.clearBoardFx();
  if (boardFrameEl) boardFrameEl.classList.remove('board-pop', 'board-mega');
  if (bestPillEl) bestPillEl.classList.remove('record-glow');
  if (scorePillEl) scorePillEl.classList.remove('score-bump');
  if (bannerLayerEl) bannerLayerEl.replaceChildren();
  calloutsLayerEl.replaceChildren();

  grid = createEmptyGrid();
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const cell = cellEls[r][c];
      cell.classList.remove('clearing', 'just-placed', 'will-clear', 'ghost');
      stripCellClearVars(cell);
    }
  }

  runLedger.reset();
  score = 0;
  initialBestAtRunStart = bestScore;
  beatBestThisRun = false;
  beatBestToastShown = false;
  combo = 0;
  maxComboThisRun = 0;
  comboGrace = 0;
  singleClearWordIdx = 0;
  isAnimating = false;
  isGameOver = false;
  selectedSlot = null;
  returningSlotIndex = null;
  spawnedPieceIds.clear();
  gameoverModal.classList.add('hidden');
  if (leaderboardModal) leaderboardModal.classList.add('hidden');
  leaderboardReturnTo = null;

  dealTray();
  renderBoard();
  renderTray();
  updateHud(true);
  cachedBoardMetrics = null;
}

// Drag-and-Drop (1:1 board scale) + Click-to-Select fallback
function buildDragVisual(piece: TrayPiece, metrics: BoardMetrics): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'drag-piece';
  el.style.gridTemplateColumns = `repeat(${piece.cols}, ${metrics.cellW}px)`;
  el.style.gridTemplateRows = `repeat(${piece.rows}, ${metrics.cellH}px)`;
  el.style.gap = `${metrics.gapX}px`;

  for (let r = 0; r < piece.rows; r++) {
    for (let c = 0; c < piece.cols; c++) {
      if (piece.matrix[r][c]) {
        el.appendChild(createCatTileElement(piece.color, { includeShine: true }));
      } else {
        const gapEl = document.createElement('div');
        gapEl.className = 'piece-gap';
        el.appendChild(gapEl);
      }
    }
  }
  return el;
}

function computeDropCoords(piece: TrayPiece, clientX: number, clientY: number, liftY: number, metrics: BoardMetrics) {
  const pieceW = piece.cols * metrics.cellW + (piece.cols - 1) * metrics.gapX;
  const pieceH = piece.rows * metrics.cellH + (piece.rows - 1) * metrics.gapY;
  const topLeftX = clientX - pieceW / 2;
  const topLeftY = clientY + liftY - pieceH / 2;
  const exactCol = (topLeftX - metrics.originX) / metrics.stepX;
  const exactRow = (topLeftY - metrics.originY) / metrics.stepY;
  const col = Math.round(exactCol);
  const row = Math.round(exactRow);
  return { row, col, exactRow, exactCol, topLeftX, topLeftY };
}

function getPieceCenterPx(piece: TrayPiece, row: number, col: number, metrics: BoardMetrics) {
  const pieceW = piece.cols * metrics.cellW + (piece.cols - 1) * metrics.gapX;
  const pieceH = piece.rows * metrics.cellH + (piece.rows - 1) * metrics.gapY;
  return {
    cx: metrics.originX + col * metrics.stepX + pieceW / 2,
    cy: metrics.originY + row * metrics.stepY + pieceH / 2,
  };
}

function computeClickCoords(piece: TrayPiece, clientX: number, clientY: number, metrics: BoardMetrics) {
  const base = computeDropCoords(piece, clientX, clientY, 0, metrics);
  if (canPlace(piece.matrix, base.row, base.col, grid)) return base;

  const hoverRow = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor((clientY - metrics.originY + metrics.gapY * 0.5) / metrics.stepY)));
  const hoverCol = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor((clientX - metrics.originX + metrics.gapX * 0.5) / metrics.stepX)));

  let bestCover: typeof base | null = null;
  let bestCoverDist = Infinity;
  for (let pr = 0; pr < piece.rows; pr++) {
    for (let pc = 0; pc < piece.cols; pc++) {
      if (!piece.matrix[pr][pc]) continue;
      const r = hoverRow - pr;
      const c = hoverCol - pc;
      if (!canPlace(piece.matrix, r, c, grid)) continue;
      const { cx, cy } = getPieceCenterPx(piece, r, c, metrics);
      const dist = Math.hypot(cx - clientX, cy - clientY);
      if (dist < bestCoverDist) {
        bestCoverDist = dist;
        bestCover = { ...base, row: r, col: c };
      }
    }
  }
  if (bestCover) return bestCover;

  const clampedRow = Math.max(0, Math.min(GRID_SIZE - piece.rows, base.row));
  const clampedCol = Math.max(0, Math.min(GRID_SIZE - piece.cols, base.col));
  if (canPlace(piece.matrix, clampedRow, clampedCol, grid)) {
    return { ...base, row: clampedRow, col: clampedCol };
  }

  let bestNear: typeof base | null = null;
  let bestNearDist = Infinity;
  for (let r = 0; r <= GRID_SIZE - piece.rows; r++) {
    for (let c = 0; c <= GRID_SIZE - piece.cols; c++) {
      if (Math.hypot(r - base.row, c - base.col) > 1.55) continue;
      if (!canPlace(piece.matrix, r, c, grid)) continue;
      const { cx, cy } = getPieceCenterPx(piece, r, c, metrics);
      const dist = Math.hypot(cx - clientX, cy - clientY);
      if (dist < bestNearDist) {
        bestNearDist = dist;
        bestNear = { ...base, row: r, col: c };
      }
    }
  }
  return bestNear || base;
}

function syncTraySelection(): void {
  traySlotEls.forEach((slotEl, idx) => {
    const pieceEl = slotEl.querySelector<HTMLElement>('.tray-piece');
    if (pieceEl) {
      pieceEl.classList.toggle('selected', selectedSlot === idx);
    }
  });
}

function positionDrag(clientX: number, clientY: number): void {
  if (!dragState || !dragState.floatingEl) return;
  const { piece, floatingEl, metrics, liftY } = dragState;
  const { row, col, exactRow, exactCol, topLeftX, topLeftY } = computeDropCoords(piece, clientX, clientY, liftY, metrics);
  floatingEl.style.transform = `translate3d(${topLeftX}px, ${topLeftY}px, 0)`;

  let snapRow: number | null = null;
  let snapCol: number | null = null;
  if (canPlace(piece.matrix, row, col, grid)) {
    snapRow = row;
    snapCol = col;
  } else {
    // Forgiving magnetic snap across the 4 immediate surrounding cells for shaky/imprecise releases
    const rFloor = Math.floor(exactRow);
    const rCeil = Math.ceil(exactRow);
    const cFloor = Math.floor(exactCol);
    const cCeil = Math.ceil(exactCol);
    const candidates: ReadonlyArray<readonly [number, number]> = [
      [rFloor, cFloor],
      [rFloor, cCeil],
      [rCeil, cFloor],
      [rCeil, cCeil],
    ];
    let bestDist = 0.65;
    for (const [cr, cc] of candidates) {
      if (!canPlace(piece.matrix, cr, cc, grid)) continue;
      const dist = Math.hypot(cr - exactRow, cc - exactCol);
      if (dist <= bestDist) {
        bestDist = dist;
        snapRow = cr;
        snapCol = cc;
      }
    }
  }

  if (snapRow !== null && snapCol !== null) {
    dragState.row = snapRow;
    dragState.col = snapCol;
    showPreview(piece, snapRow, snapCol);
  } else {
    dragState.row = null;
    dragState.col = null;
    clearPreview();
  }
}

function activateDrag(clientX: number, clientY: number): void {
  if (!dragState || dragState.moved) return;
  dragState.moved = true;
  if (selectedSlot !== null) {
    selectedSlot = null;
    syncTraySelection();
  }
  audio.sfx.pick();
  nativeBridge.hapticPick();
  dragState.pieceEl.classList.remove('pressing');
  dragState.pieceEl.classList.add('dragging');
  const floatingEl = buildDragVisual(dragState.piece, dragState.metrics);
  dragLayerEl.replaceChildren(floatingEl);
  dragState.floatingEl = floatingEl;
  positionDrag(clientX, clientY);
}

function onGlobalPointerMove(e: PointerEvent): void {
  if (!dragState || e.pointerId !== dragState.pointerId) return;
  if (e.pointerType === 'mouse' && e.buttons === 0) {
    onGlobalPointerUp(e);
    return;
  }
  e.preventDefault();
  if (!dragState.moved) {
    if (Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY) < dragState.dragThreshold) {
      return;
    }
    activateDrag(e.clientX, e.clientY);
    return;
  }
  positionDrag(e.clientX, e.clientY);
}

function cleanupDragListeners(): void {
  if (dragState && dragState.captureEl) {
    try {
      if (dragState.captureEl.hasPointerCapture?.(dragState.pointerId)) {
        dragState.captureEl.releasePointerCapture(dragState.pointerId);
      }
    } catch {
      // Safe no-op if pointer capture was already released
    }
  }
  window.removeEventListener('pointermove', onGlobalPointerMove);
  window.removeEventListener('pointerup', onGlobalPointerUp);
  window.removeEventListener('pointercancel', onGlobalPointerCancel);
}

function cancelDrag(): void {
  cleanupDragListeners();
  dragLayerEl.replaceChildren();
  if (dragState && dragState.pieceEl) {
    dragState.pieceEl.classList.remove('dragging', 'pressing');
  }
  dragState = null;
}

function onGlobalPointerUp(e: PointerEvent): void {
  if (!dragState || e.pointerId !== dragState.pointerId) return;
  const state = dragState;
  cleanupDragListeners();
  dragLayerEl.replaceChildren();
  state.pieceEl.classList.remove('pressing');
  dragState = null;

  if (!state.moved) {
    selectedSlot = selectedSlot === state.slotIndex ? null : state.slotIndex;
    audio.sfx.select();
    nativeBridge.hapticUiTap();
    clearPreview();
    syncTraySelection();
    return;
  }

  if (state.row !== null && state.col !== null && canPlace(state.piece.matrix, state.row, state.col, grid)) {
    placePiece(state.slotIndex, state.row, state.col);
  } else {
    audio.sfx.invalid();
    nativeBridge.hapticInvalid();
    returningSlotIndex = state.slotIndex;
    clearPreview();
    renderTray();
  }
}

function onGlobalPointerCancel(e: PointerEvent): void {
  if (!dragState || e.pointerId !== dragState.pointerId) return;
  const wasDragging = dragState.moved;
  if (wasDragging) returningSlotIndex = dragState.slotIndex;
  cancelDrag();
  clearPreview();
  if (wasDragging) renderTray();
}

function onPiecePointerDown(e: PointerEvent, slotIndex: number, pieceEl: HTMLDivElement, captureEl: HTMLElement | null = null): void {
  if (isAnimating || isGameOver || dragState) return;
  if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
  const piece = tray[slotIndex];
  if (!piece || !canFitAnywhere(piece.matrix, grid)) return;

  e.preventDefault();
  clearPreview();
  audio.ensureAudio();

  const metrics = getBoardMetrics();
  const liftY = e.pointerType === 'touch' ? -76 : -14;

  // Defer drag sprite creation & lift until movement crosses touch-slop threshold so taps never jitter
  dragState = {
    slotIndex,
    piece,
    pieceEl,
    floatingEl: null,
    metrics,
    liftY,
    startX: e.clientX,
    startY: e.clientY,
    dragThreshold: e.pointerType === 'mouse' ? 6 : 8,
    moved: false,
    pointerId: e.pointerId,
    captureEl,
    row: null,
    col: null,
  };

  try {
    captureEl?.setPointerCapture?.(e.pointerId);
  } catch {
    // Safe no-op on browsers or synthetic events without pointer capture
  }

  pieceEl.classList.add('pressing');

  window.addEventListener('pointermove', onGlobalPointerMove, { passive: false });
  window.addEventListener('pointerup', onGlobalPointerUp);
  window.addEventListener('pointercancel', onGlobalPointerCancel);
}

// Whole-slot forgiving touch targets bound once on permanent tray slot containers
const trayEl = document.getElementById('tray');
traySlotEls.forEach((slotEl, idx) => {
  slotEl.addEventListener('pointerdown', (e) => {
    const pieceEl = slotEl.querySelector<HTMLDivElement>('.tray-piece');
    if (pieceEl) onPiecePointerDown(e, idx, pieceEl, slotEl);
  });
});

// Prevent browser long-press / right-click menus on interactive game surfaces
const preventContextMenu = (e: Event): void => {
  e.preventDefault();
};
if (boardFrameEl) boardFrameEl.addEventListener('contextmenu', preventContextMenu);
if (trayEl) trayEl.addEventListener('contextmenu', preventContextMenu);

// Modals: Name Onboarding / Rename, Leaderboard, Settings
function openNameModal({ mode = 'onboard', returnTo = null }: { mode?: NameModalMode; returnTo?: ModalReturnTarget } = {}): void {
  if (!nameModal) return;
  cancelDrag();
  selectedSlot = null;
  clearPreview();
  renderTray();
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
  if (nameErrorEl) nameErrorEl.classList.add('hidden');
  updateAvatarPickerSelection(playerAvatar);
  if (playerNameInput) {
    playerNameInput.classList.remove('shake');
    playerNameInput.value = isRename ? playerName : '';
  }
  nameModal.classList.remove('hidden');
  window.setTimeout(() => {
    if (playerNameInput && !nameModal.classList.contains('hidden')) {
      playerNameInput.focus();
      if (isRename) playerNameInput.select();
    }
  }, 60);
}

function closeNameModal(): void {
  if (!nameModal || nameModalMode !== 'rename') return;
  nameModal.classList.add('hidden');
  if (nameModalReturnTo === 'leaderboard') {
    openLeaderboard(leaderboardReturnTo);
  } else if (nameModalReturnTo === 'settings') {
    settingsModal.classList.remove('hidden');
  }
  nameModalReturnTo = null;
}

function submitPlayerName(): void {
  if (!nameModal || nameModal.classList.contains('hidden')) return;
  const clean = sanitizePlayerName(playerNameInput ? playerNameInput.value : '');
  if (!clean) {
    audio.sfx.invalid();
    nativeBridge.hapticInvalid();
    if (nameErrorEl) {
      nameErrorEl.textContent = 'Введи имя (хотя бы 1 символ)';
      nameErrorEl.classList.remove('hidden');
    }
    if (playerNameInput) {
      triggerElementAnim(playerNameInput, 'shake');
      playerNameInput.focus();
    }
    return;
  }
  if (containsProfanity(clean)) {
    audio.sfx.invalid();
    nativeBridge.hapticInvalid();
    if (nameErrorEl) {
      nameErrorEl.textContent = 'Недопустимое имя — выбери другое, без нецензурных слов';
      nameErrorEl.classList.remove('hidden');
    }
    if (playerNameInput) {
      triggerElementAnim(playerNameInput, 'shake');
      playerNameInput.focus();
    }
    return;
  }

  const wasOnboard = nameModalMode === 'onboard';
  playerName = savePlayerName(clean);
  playerAvatar = savePlayerAvatar(draftAvatar);
  const existing = getLeaderboardEntry(leaderboard, playerName);
  const storedBest = loadBestScore();

  if (existing) {
    bestScore = Math.max(existing.score, score);
  } else if (wasOnboard && storedBest > 0) {
    bestScore = Math.max(storedBest, score);
  } else {
    bestScore = score;
  }

  const res = upsertPlayerScore(leaderboard, playerName, bestScore, maxComboThisRun, playerAvatar);
  leaderboard = res.leaderboard;
  saveBestScore(bestScore);
  initialBestAtRunStart = bestScore;
  beatBestThisRun = false;
  beatBestToastShown = false;
  syncPlayerNameLabels();
  updateHud(true);

  if (bestScore > 0 || globalSnapshot?.playerEntry) {
    void syncGlobalLeaderboard({
      submit: true,
      scoreOverride: bestScore,
      comboOverride: maxComboThisRun,
      updateModal: nameModalReturnTo === 'leaderboard',
      forceSubmit: true,
    });
  }

  audio.sfx.select();
  nativeBridge.hapticPick();
  if (nameModal) nameModal.classList.add('hidden');

  if (nameModalReturnTo === 'leaderboard') {
    setLeaderboardStatus('Обновляем Топ-10…');
    renderCurrentLeaderboard();
    if (leaderboardModal) leaderboardModal.classList.remove('hidden');
  } else if (nameModalReturnTo === 'settings') {
    settingsModal.classList.remove('hidden');
  } else {
    const rect = nameModalCatEl ? nameModalCatEl.getBoundingClientRect() : null;
    if (rect && rect.width > 0) {
      fx.spawnSoapBubbles(rect.left + rect.width / 2, rect.top + rect.height / 2, 12, {
        spread: 18, minR: 5, maxR: 15, speedMin: 30, speedMax: 105, lift: 58, maxLifeMin: 0.7, maxLifeMax: 1.2,
      });
    }
  }
  nameModalReturnTo = null;
}

function isMandatoryOnboardingOpen(): boolean {
  return Boolean(nameModal && !nameModal.classList.contains('hidden') && nameModalMode === 'onboard');
}

function openLeaderboard(returnTo: ModalReturnTarget = null): void {
  if (!leaderboardModal || isMandatoryOnboardingOpen()) return;
  settingsModal.classList.add('hidden');
  cancelDrag();
  selectedSlot = null;
  clearPreview();
  renderTray();
  leaderboardReturnTo = returnTo;
  if (returnTo === 'gameover') {
    gameoverModal.classList.add('hidden');
  }
  if (playerName) {
    const res = upsertPlayerScore(leaderboard, playerName, Math.max(bestScore, score), maxComboThisRun, playerAvatar);
    leaderboard = res.leaderboard;
  }
  syncPlayerNameLabels();
  setLeaderboardStatus('Обновляем Топ-10…');
  renderCurrentLeaderboard();
  leaderboardModal.classList.remove('hidden');
  void syncGlobalLeaderboard({
    submit: Boolean(playerName && (Math.max(bestScore, score) > 0 || globalSnapshot?.playerEntry)),
    scoreOverride: Math.max(bestScore, score),
    comboOverride: maxComboThisRun,
    updateModal: true,
    forceSubmit: true,
  });
}

function closeLeaderboard(): void {
  if (!leaderboardModal) return;
  leaderboardModal.classList.add('hidden');
  if (leaderboardReturnTo === 'gameover' && isGameOver) {
    gameoverModal.classList.remove('hidden');
  }
  leaderboardReturnTo = null;
}

function openSettings(): void {
  if (isMandatoryOnboardingOpen()) return;
  if (leaderboardModal) leaderboardModal.classList.add('hidden');
  leaderboardReturnTo = null;
  cancelDrag();
  selectedSlot = null;
  clearPreview();
  renderTray();
  syncPlayerNameLabels();
  settingsModal.classList.remove('hidden');
  void appUpdater.checkNow();
}

function closeSettings(): void {
  settingsModal.classList.add('hidden');
}

function handleViewportChange(): void {
  cachedBoardMetrics = null;
  cancelDrag();
  clearPreview();
  fx.resize();
  renderTray();
}

// Event Listeners
window.addEventListener('resize', handleViewportChange);
window.addEventListener('orientationchange', handleViewportChange);
window.visualViewport?.addEventListener('resize', handleViewportChange);

// Block Safari pinch zoom, multi-touch zoom, and double-tap zoom across non-input surfaces
const preventZoomGesture = (e: Event): void => {
  e.preventDefault();
};
document.addEventListener('gesturestart', preventZoomGesture, { passive: false });
document.addEventListener('gesturechange', preventZoomGesture, { passive: false });
document.addEventListener('gestureend', preventZoomGesture, { passive: false });
document.addEventListener('touchstart', (e: TouchEvent) => {
  if (e.touches.length > 1) e.preventDefault();
}, { passive: false });
document.addEventListener('touchmove', (e: TouchEvent) => {
  if (e.touches.length > 1) e.preventDefault();
}, { passive: false });
let lastNonInteractiveTouchEnd = 0;
document.addEventListener('touchend', (e: TouchEvent) => {
  const target = e.target as Element | null;
  if (target && target.closest('button, input, label, a, [role="switch"], [role="radio"], .cell, .tray-piece')) {
    lastNonInteractiveTouchEnd = 0;
    return;
  }
  const now = performance.now();
  if (now - lastNonInteractiveTouchEnd <= 320) {
    e.preventDefault();
    lastNonInteractiveTouchEnd = 0;
    return;
  }
  lastNonInteractiveTouchEnd = now;
}, { passive: false });
document.addEventListener('dblclick', (e: MouseEvent) => {
  if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
}, { passive: false });
window.addEventListener('touchcancel', () => {
  if (dragState) {
    returningSlotIndex = dragState.slotIndex;
    cancelDrag();
    clearPreview();
    renderTray();
  }
});

window.addEventListener('blur', () => {
  audio.suspendForBackground();
  cancelDrag();
  clearPreview();
  fx.clearTrails();
});

window.addEventListener('focus', () => {
  if (!document.hidden) {
    if (splashReady) audio.resumeFromBackground();
    else audio.clearBackgroundState();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    audio.suspendForBackground();
    cancelDrag();
    clearPreview();
    fx.clearTrails();
  } else if (splashReady) {
    audio.resumeFromBackground();
  } else {
    audio.clearBackgroundState();
  }
});

window.addEventListener('pagehide', () => {
  audio.suspendForBackground();
  cancelDrag();
  clearPreview();
});

window.addEventListener('pageshow', () => {
  if (!document.hidden) {
    if (splashReady) audio.resumeFromBackground();
    else audio.clearBackgroundState();
  }
});

document.addEventListener('freeze', () => {
  audio.suspendForBackground();
});

document.addEventListener('resume', () => {
  if (!document.hidden) {
    if (splashReady) audio.resumeFromBackground();
    else audio.clearBackgroundState();
  }
});

boardEl.addEventListener('pointermove', (e: PointerEvent) => {
  if (dragState || selectedSlot === null || isAnimating || isGameOver) return;
  const piece = tray[selectedSlot];
  if (!piece) return;
  const metrics = getBoardMetrics();
  const { row, col } = computeClickCoords(piece, e.clientX, e.clientY, metrics);
  if (canPlace(piece.matrix, row, col, grid)) showPreview(piece, row, col);
  else clearPreview();
});

boardEl.addEventListener('pointerleave', () => {
  if (!dragState) clearPreview();
});

boardEl.addEventListener('click', (e: MouseEvent) => {
  if (dragState || selectedSlot === null || isAnimating || isGameOver) return;
  const piece = tray[selectedSlot];
  if (!piece) return;
  const metrics = getBoardMetrics();
  const { row, col } = computeClickCoords(piece, e.clientX, e.clientY, metrics);
  if (canPlace(piece.matrix, row, col, grid)) {
    placePiece(selectedSlot, row, col);
  } else {
    audio.sfx.invalid();
    nativeBridge.hapticInvalid();
  }
});

document.addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.key !== 'Escape') return;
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
  if (dragState) {
    returningSlotIndex = dragState.slotIndex;
    cancelDrag();
    clearPreview();
    renderTray();
    return;
  }
  if (selectedSlot !== null) {
    selectedSlot = null;
    clearPreview();
    renderTray();
  }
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
    if (leaderboardModal) leaderboardModal.classList.add('hidden');
    openNameModal({ mode: 'rename', returnTo: 'leaderboard' });
  });
}

if (settingsRenameBtn) {
  settingsRenameBtn.addEventListener('click', () => {
    audio.ensureAudio();
    audio.sfx.uiClick();
    nativeBridge.hapticUiTap();
    settingsModal.classList.add('hidden');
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
    if (nameErrorEl) nameErrorEl.classList.add('hidden');
    playerNameInput.focus();
  });
}

if (playerNameInput) playerNameInput.addEventListener('input', () => { if (nameErrorEl) nameErrorEl.classList.add('hidden'); });
if (nameForm) nameForm.addEventListener('submit', (e) => { e.preventDefault(); audio.ensureAudio(); submitPlayerName(); });

settingsBtn.addEventListener('click', () => { audio.ensureAudio(); audio.sfx.uiClick(); nativeBridge.hapticUiTap(); openSettings(); });
closeSettingsBtn.addEventListener('click', () => { audio.sfx.uiClick(); nativeBridge.hapticUiTap(); closeSettings(); });
settingsDoneBtn.addEventListener('click', () => { audio.sfx.uiClick(); nativeBridge.hapticUiTap(); closeSettings(); });
settingsModal.addEventListener('click', (e) => { if (e.target === settingsModal) closeSettings(); });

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

restartBtn.addEventListener('click', () => {
  if (isMandatoryOnboardingOpen()) return;
  audio.ensureAudio();
  audio.sfx.uiClick();
  nativeBridge.hapticUiTap();
  if (appUpdater.isUpdateReady()) {
    void appUpdater.applyUpdate();
    return;
  }
  resetGame();
});
playAgainBtn.addEventListener('click', () => {
  if (!isGameOver) return;
  audio.ensureAudio();
  audio.sfx.uiClick();
  nativeBridge.hapticUiTap();
  if (appUpdater.isUpdateReady()) {
    void appUpdater.applyUpdate();
    return;
  }
  resetGame();
});

if (settingsUpdateBtn) {
  settingsUpdateBtn.addEventListener('click', () => {
    audio.ensureAudio();
    audio.sfx.uiClick();
    nativeBridge.hapticUiTap();
    void appUpdater.applyUpdate();
  });
}

// Initialize
void nativeBridge.initNativeChrome();
syncPlayerNameLabels();
applyMusicVolume(musicVolume, false);
applySfxVolume(sfxVolume, false);
applyHapticsEnabled(hapticsEnabled, false);
fx.resize();
resetGame();

audio.prepareUnlock();
runSplashPreloader({
  loaderScreen,
  loaderTrackWrap,
  loaderFillLeft,
  loaderFillRight,
  loaderStatusEl,
  loaderPctEl,
  playBtn: loaderPlayBtn,
  onBgmBytes: (buf) => audio.setBgmRawBytes(buf),
  onPlaceSfxBytes: (buf) => audio.setPlaceSfxRawBytes(buf),
  onReady: () => {
    void nativeBridge.hideNativeSplash();
    fx.resize();
    renderTray();
    appUpdater.start();
  },
  onStart: () => {
    // Runs synchronously inside the «Играть» click: a trusted activation for iOS Safari audio
    splashReady = true;
    audio.unlockFromGesture();
    nativeBridge.hapticUiTap();
  },
  onHidden: () => {
    if (!playerName) openNameModal({ mode: 'onboard' });
  },
});
