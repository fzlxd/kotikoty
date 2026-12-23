import './styles/tokens.css';
import './styles/board.css';
import './styles/tray.css';
import './styles/modals.css';
import './styles/loader.css';
import './styles/responsive.css';

import { createMatch, type Mode, type Placement } from './core/match';
import { LEVEL_COUNT } from './core/journey';
import { resolveCelebration } from './core/rules';
import { createFxManager } from './engine/fx';
import { GameTimers } from './engine/gameTimers';
import { runSplashPreloader } from './engine/preloader';
import { loadPlayer } from './platform/player';
import { applyUserResetEpochIfNeeded, localProgress, localRuns } from './platform/storage';
import { createCelebrations } from './ui/board/celebrations';
import { bindBoardInput } from './ui/board/input';
import { bindShelves } from './ui/board/shelves';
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
const records = { sprint: localProgress('sprint'), journey: localProgress('journey'), shelves: localProgress('shelves') };
const stage = localProgress('stage');
const runs = localRuns();
const best = () => match.mode === 'classic' ? player.best : records[match.mode].value;
const score = createScoreView(match, best, gameTimers);
const board = createBoardView(match);
const shelves = bindShelves(match, board, audio, nativeBridge, advanceShelf);
const input = bindBoardInput(match, board, audio, nativeBridge, placePiece, (): void => {
  shelves.cancel();
  fx.resize();
});
function deselect() {
  shelves.cancel();
  input.deselect();
}
const isSplashBlocking = () => Boolean(loaderScreen
  && !loaderScreen.classList.contains('hidden') && !loaderScreen.classList.contains('done'));
const fx = createFxManager({
  boardEl,
  fxCanvas: document.getElementById('fx-canvas') as HTMLCanvasElement,
  bubbleCanvas: document.getElementById('bubble-canvas') as HTMLCanvasElement | null,
  isInputBlocked: () => isSplashBlocking() || pauseDialog.open || appShell.inert,
  isDragging: () => input.dragging || shelves.dragging,
});
const appUpdater = setupUpdates(nativeBridge.isNative, () =>
  match.mode === 'classic' && !pauseDialog.open && !input.busy && match.canPlay && match.stats.totalScore === 0
  && (isSplashBlocking() || !appShell.inert));
const ranking = createRanking(player, match, nativeBridge.isNative);
const dialogs = bindDialogs({
  player, match, audio, fx, nativeBridge, appUpdater, ranking, isSplashBlocking,
  syncScore: score.syncScore, deselect, timers: gameTimers, play: restart, completed: () => stage.value,
  escape() { shelves.cancel(); input.escape(); },
});
const celebrations = createCelebrations(match, board, fx, gameTimers);
const startFromGesture = bindLifecycle(audio, fx, gameTimers, () => { shelves.cancel(); input.cancel(); }, () => {
  score.syncScore();
  if (deadline) saveRun();
});

let deadline = 0;

function tick(): void {
  if (match.gameOver) return;
  const left = Math.max(0, deadline - gameTimers.now());
  const seconds = Math.ceil(left / 1000);
  score.countdown(seconds);
  if (seconds) gameTimers.schedule(tick, left - (seconds - 1) * 1000);
  else {
    deselect();
    match.expire();
    if (match.gameOver) finish();
  }
}

let beatBest = false;
let singleWordIdx = 0;

function saveRun(): void {
  const run = match.checkpoint(deadline ? Math.max(1, Math.ceil(deadline - gameTimers.now())) : 0, beatBest);
  if (run) runs.save(run.mode, run.level, run);
}

function commitPoints(suppressBanner: boolean, clear?: Placement): void {
  const { totalScore, maxCombo } = match.stats;
  const previousBest = best();
  const newBest = totalScore > previousBest;
  if (newBest) {
    const announce = !beatBest && best() > 0;
    beatBest = true;
    if (match.mode === 'classic') {
      player.record(totalScore, maxCombo);
      void ranking.sync();
    } else records[match.mode].save(totalScore);
    if (announce) {
      audio.sfx.newBest();
      nativeBridge.hapticNewRecord();
      celebrations.newRecord(suppressBanner);
    }
  }
  score.bump(newBest, previousBest, clear);
}

function placePiece(slot: number, row: number, col: number): void {
  input.deselect();
  if (deadline && gameTimers.now() >= deadline) return tick();
  const move = match.place(slot, row, col);
  if (!move) return;
  if (match.mode === 'sprint' && !deadline) {
    deadline = gameTimers.now() + 300_000;
    tick();
  }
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
  clearLines(move);
}

function advanceShelf(): void {
  if (!match.combo) score.syncScore();
  const phase = match.advanceShelf();
  if (!phase) {
    if (match.gameOver) finish();
    else saveRun();
    return;
  }
  if (phase.clear) return clearLines(phase.clear);
  shelves.render(phase);
  gameTimers.schedule(advanceShelf, 205);
}

function clearLines(move: Placement): void {
  const celebration = resolveCelebration({ linesCleared: move.lines, combo: match.combo, singleWordIdx });
  if (move.lines === 1 && match.combo === 1) singleWordIdx++;
  commitPoints(Boolean(celebration.banner), move);
  nativeBridge.hapticClear(move.lines, match.combo);
  const delay = celebrations.clear(move, match.combo, celebration);
  audio.sfx.clear(move.lines, match.combo);
  gameTimers.schedule(() => settle(move), delay);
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
  if (match.mode === 'shelves') return advanceShelf();
  score.progress();
  if (result.refilled) {
    audio.sfx.trayRefill();
    gameTimers.schedule(() => nativeBridge.hapticTrayRefill(), 65);
  }
  input.renderTray();
  if (match.gameOver) finish();
  else saveRun();
}

function finish(): void {
  runs.save(match.mode, match.goal?.level ?? 0, null);
  appShell.inert = true;
  score.finish(beatBest);
  if (match.mode === 'classic') {
    player.record(match.stats.totalScore, match.stats.maxCombo);
    void ranking.sync({ forceSubmit: true });
  }
  if (match.goal && match.won()) {
    stage.save(Math.max(stage.value, match.goal.level));
    audio.sfx.newBest();
    nativeBridge.hapticNewRecord();
  } else {
    audio.sfx.gameOver();
    nativeBridge.hapticGameOver();
  }
  gameTimers.schedule(dialogs.finish, match.won() ? 650 : match.expired ? 260 : 1150);
}

function restart(mode: Mode = match.mode, level = match.goal?.level ?? 1): void {
  if (pauseDialog.open || isSplashBlocking() || !player.name) return;
  audio.ensureAudio();
  audio.sfx.uiClick();
  nativeBridge.hapticUiTap();
  if (appUpdater.isUpdateReady()) {
    void appUpdater.applyUpdate();
    return;
  }
  if (match.mode === 'classic' && match.rankedCombo > 0) player.record(player.best, match.rankedCombo);
  if (mode !== 'journey') level = 0;
  if (mode === match.mode && level === (match.goal?.level ?? 0)) runs.save(mode, level, null);
  else if (deadline) saveRun();
  const saved = runs.load(mode, level);
  gameTimers.clear();
  deselect();
  deadline = 0;
  match.reset(mode, level, saved);
  beatBest = match.started && !!saved?.beatBest;
  singleWordIdx = 0;
  if (mode === 'shelves') shelves.render();
  else board.reset();
  celebrations.reset();
  dialogs.reset();
  score.reset();
  input.renderTray();
  if (mode === 'sprint' && match.started && saved) {
    deadline = gameTimers.now() + saved.remaining;
    tick();
  }
}

document.getElementById('play-again-btn')!.addEventListener('click', () => {
  if (match.gameOver) restart(match.mode, match.goal && match.won()
    ? match.goal.level % LEVEL_COUNT + 1 : match.goal?.level);
});
settingsUpdateBtn?.addEventListener('click', () => {
  audio.ensureAudio();
  audio.sfx.uiClick();
  nativeBridge.hapticUiTap();
  void appUpdater.applyUpdate();
});

void nativeBridge.initNativeChrome();
if (stage.value > LEVEL_COUNT) stage.save(0);
score.reset();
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
