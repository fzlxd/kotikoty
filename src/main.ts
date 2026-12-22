import './styles/tokens.css';
import './styles/board.css';
import './styles/tray.css';
import './styles/modals.css';
import './styles/loader.css';
import './styles/responsive.css';

import { createMatch, type Placement } from './core/match';
import { resolveCelebration } from './core/rules';
import { createFxManager } from './engine/fx';
import { GameTimers } from './engine/gameTimers';
import { runSplashPreloader } from './engine/preloader';
import { loadPlayer } from './platform/player';
import { applyUserResetEpochIfNeeded } from './platform/storage';
import { createCelebrations } from './ui/board/celebrations';
import { bindBoardInput } from './ui/board/input';
import { createBoardView } from './ui/board/view';
import { bindDialogs } from './ui/dialogs/controller';
import { createRanking } from './ui/dialogs/ranking';
import { appShell, boardEl, loaderScreen, pauseDialog, settingsUpdateBtn, traySlotEls } from './ui/elements';
import { bindLifecycle } from './ui/lifecycle';
import { createScoreView } from './ui/score';
import { createSettings } from './ui/settings';
import { setupUpdates } from './ui/updates';

applyUserResetEpochIfNeeded();
const player = loadPlayer();
const match = createMatch();
const gameTimers = new GameTimers();
const { audio, nativeBridge } = createSettings();
const score = createScoreView(match, player);
const board = createBoardView(match);
const input = bindBoardInput(match, board, audio, nativeBridge, placePiece, (): void => fx.resize());
const isSplashBlocking = () => Boolean(loaderScreen
  && !loaderScreen.classList.contains('hidden') && !loaderScreen.classList.contains('done'));
const fx = createFxManager({
  boardEl,
  fxCanvas: document.getElementById('fx-canvas') as HTMLCanvasElement,
  bubbleCanvas: document.getElementById('bubble-canvas') as HTMLCanvasElement | null,
  isInputBlocked: () => isSplashBlocking() || pauseDialog.open || appShell.inert,
  isDragging: () => input.dragging,
});
const appUpdater = setupUpdates(nativeBridge.isNative, () =>
  !pauseDialog.open && !input.busy && match.canPlay && match.stats.totalScore === 0
  && (isSplashBlocking() || !appShell.inert));
const ranking = createRanking(player, match, nativeBridge.isNative);
const dialogs = bindDialogs({
  player, match, audio, fx, nativeBridge, appUpdater, ranking, isSplashBlocking,
  syncScore: score.syncScore, deselect: input.deselect, escape: input.escape,
});
const celebrations = createCelebrations(board, fx, gameTimers);
const startFromGesture = bindLifecycle(audio, fx, gameTimers, input.cancel, score.syncScore);

let beatBest = false;
let singleWordIdx = 0;

function commitPoints(suppressBanner: boolean): void {
  const { totalScore, maxCombo } = match.stats;
  const newBest = totalScore > player.best;
  if (newBest) {
    const announce = !beatBest && player.best > 0;
    beatBest = true;
    player.record(totalScore, maxCombo);
    void ranking.sync();
    if (announce) {
      audio.sfx.newBest();
      nativeBridge.hapticNewRecord();
      celebrations.newRecord(suppressBanner);
    }
  }
  score.bump(newBest);
}

function placePiece(slot: number, row: number, col: number): void {
  input.deselect();
  const move = match.place(slot, row, col);
  if (!move) return;
  traySlotEls[slot].replaceChildren();
  for (const { r, c } of move.cells) {
    board.renderCell(r, c);
    board.cellEls[r][c].classList.add('just-placed');
  }
  audio.sfx.place();
  if (!move.lines) {
    nativeBridge.hapticPlace();
    commitPoints(false);
    settle(move);
    return;
  }
  const celebration = resolveCelebration({ linesCleared: move.lines, combo: match.combo, singleWordIdx });
  if (move.lines === 1 && match.combo === 1) singleWordIdx++;
  commitPoints(Boolean(celebration.banner));
  nativeBridge.hapticClear(move.lines, match.combo);
  celebrations.clear(move, match.combo, celebration);
  audio.sfx.clear(move.lines, match.combo);
  gameTimers.schedule(() => settle(move), 480);
}

function settle(move: Placement): void {
  const result = match.settle(move);
  if (!result) return;
  for (const group of move.groups) {
    for (const { r, c } of group.cells) board.finishClear(r, c);
  }
  if (result.allClear) {
    commitPoints(true);
    audio.sfx.allClear();
    nativeBridge.hapticAllClear();
    celebrations.allClear();
  }
  if (result.refilled) {
    audio.sfx.trayRefill();
    gameTimers.schedule(() => nativeBridge.hapticTrayRefill(), 65);
  }
  input.renderTray();
  if (!match.gameOver) return;
  appShell.inert = true;
  player.record(match.stats.totalScore, match.stats.maxCombo);
  score.finish(beatBest);
  void ranking.sync({ forceSubmit: true });
  audio.sfx.gameOver();
  nativeBridge.hapticGameOver();
  gameTimers.schedule(dialogs.finish, 260);
}

function restart(): void {
  if (pauseDialog.open || isSplashBlocking() || !player.name) return;
  audio.ensureAudio();
  audio.sfx.uiClick();
  nativeBridge.hapticUiTap();
  if (appUpdater.isUpdateReady()) {
    void appUpdater.applyUpdate();
    return;
  }
  gameTimers.clear();
  input.deselect();
  match.reset();
  beatBest = false;
  singleWordIdx = 0;
  board.reset();
  celebrations.reset();
  dialogs.reset();
  score.reset();
  input.renderTray();
}

document.getElementById('restart-btn')!.addEventListener('click', restart);
document.getElementById('play-again-btn')!.addEventListener('click', () => {
  if (match.gameOver) restart();
});
settingsUpdateBtn?.addEventListener('click', () => {
  audio.ensureAudio();
  audio.sfx.uiClick();
  nativeBridge.hapticUiTap();
  void appUpdater.applyUpdate();
});

void nativeBridge.initNativeChrome();
score.syncScore();
audio.prepareUnlock();
runSplashPreloader({
  loaderScreen,
  loaderTrackWrap: document.getElementById('loader-track-wrap'),
  loaderFillLeft: document.getElementById('loader-fill-left'),
  loaderFillRight: document.getElementById('loader-fill-right'),
  loaderStatusEl: document.getElementById('loader-status'),
  loaderPctEl: document.getElementById('loader-pct'),
  playBtn: document.getElementById('loader-play-btn'),
  onBgmBytes: (buf) => audio.setBgmRawBytes(buf),
  onPlaceSfxBytes: (buf) => audio.setPlaceSfxRawBytes(buf),
  onReady: () => {
    void nativeBridge.hideNativeSplash();
    fx.resize();
    input.renderTray();
    appUpdater.start();
  },
  onStart: () => {
    startFromGesture();
    nativeBridge.hapticUiTap();
  },
  onHidden: dialogs.start,
});
