import './styles/tokens.css';
import './styles/board.css';
import './styles/tray.css';
import './styles/modals.css';
import './styles/loader.css';
import './styles/responsive.css';

import { ALL_CLEAR_BONUS } from './core/constants';
import { createMatch, type Mode, type Placement } from './core/match';
import { LEVEL_COUNT } from './core/journey';
import { GameTimers } from './engine/gameTimers';
import { runSplashPreloader } from './engine/preloader';
import { loadPlayer } from './platform/player';
import { applyUserResetEpochIfNeeded, localProgress, localRuns } from './platform/storage';
import { bindBoardInput } from './ui/board/input';
import { createBoardView } from './ui/board/view';
import { bindDialogs } from './ui/dialogs/controller';
import { createRanking } from './ui/dialogs/ranking';
import { appShell, loaderScreen, pauseDialog, settingsUpdateBtn, traySlotEls } from './ui/elements';
import { bindLifecycle } from './ui/lifecycle';
import { showScore } from './ui/score';
import { createSettings } from './ui/settings';
import { setupUpdates } from './ui/updates';

applyUserResetEpochIfNeeded();
const player = loadPlayer();
const match = createMatch();
const timers = new GameTimers();
const { audio, nativeBridge, setPlaying } = createSettings();
const stage = localProgress();
const runs = localRuns();
const board = createBoardView(match);
const input = bindBoardInput(match, board, audio, nativeBridge, placePiece);
const menu = document.getElementById('main-menu')!;
const levels = document.getElementById('level-select')!;
const game = document.getElementById('game')!;
const inGame = () => !game.classList.contains('hidden');
const appUpdater = setupUpdates(nativeBridge.isNative, () =>
  !pauseDialog.open && !appShell.inert && !input.busy && (!inGame() || (!match.started && match.canPlay)));
const ranking = createRanking(player, match, nativeBridge.isNative, stage);
const dialogs = bindDialogs({
  player, match, audio, nativeBridge, appUpdater, ranking, timers, deselect: input.deselect,
  setPlaying: value => setPlaying(inGame() && value),
  menu: () => navigate(menu),
  restart: () => play(match.mode, match.goal?.level, true),
  escape() {
    if (inGame()) input.escape();
    else if (!levels.classList.contains('hidden')) navigate(menu);
  },
});
bindLifecycle(audio, timers, input.cancel, inGame);

let clearing: Placement | null = null;

function navigate(screen: HTMLElement) {
  // A clear already accepted before opening settings must still be committed exactly once.
  if (clearing) settle(clearing);
  input.deselect();
  timers.clear();
  for (const page of [game, levels, menu]) page.classList.toggle('hidden', page !== screen);
  dialogs.reset();
  if (screen === menu) audio.suspendForBackground();
  if (screen === levels) {
    const stages = document.getElementById('stages')!;
    stages.replaceChildren();
    for (let level = 1; level <= LEVEL_COUNT; level++) {
      const button = document.createElement('button');
      button.dataset.level = String(level);
      button.textContent = String(level);
      button.disabled = level > stage.value + 1;
      const done = level <= stage.value;
      button.classList.toggle('complete', done);
      if (level === stage.value + 1) button.setAttribute('aria-current', 'step');
      button.setAttribute('aria-label', 'Уровень ' + level + (done ? ', пройден' : button.disabled ? ', закрыт' : ', текущий'));
      button.onclick = () => play('journey', level);
      stages.append(button);
    }
  }
}

function play(mode: Mode, level = 1, restart = false) {
  if (appUpdater.isUpdateReady()) {
    void appUpdater.applyUpdate();
    return;
  }
  if (clearing) settle(clearing);
  if (restart) runs.save(mode, level, null);
  match.reset(mode, level, runs.load(mode, level));
  game.dataset.mode = mode;
  document.getElementById('level-back')!.classList.toggle('hidden', mode === 'classic');
  navigate(game);
  audio.unlockFromGesture();
  board.reset();
  input.renderTray();
  showScore(match, player.best);
}

function placePiece(slot: number, row: number, col: number) {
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
    settle(move);
    return;
  }
  clearing = move;
  nativeBridge.hapticClear(move.lines, match.combo);
  audio.sfx.clear(move.lines, match.combo);
  for (const group of move.groups) {
    for (const { r, c } of group.cells) board.cellEls[r][c].classList.add('clearing');
  }
  timers.schedule(() => settle(move), 320);
}

function settle(move: Placement) {
  const result = match.settle(move);
  if (!result) return;
  clearing = null;
  for (const group of move.groups) {
    for (const { r, c } of group.cells) board.finishClear(r, c);
  }
  if (result.allClear) nativeBridge.hapticAllClear();
  if (result.refilled) timers.schedule(() => nativeBridge.hapticTrayRefill(), 65);
  if (match.goal) {
    if (match.won() && match.goal.level > stage.value) stage.save(match.goal.level);
    runs.save('journey', match.goal.level, match.checkpoint());
  } else {
    const { totalScore, maxCombo } = match.stats;
    const record = totalScore > player.best;
    if (record || move.lines || match.gameOver) {
      player.record(totalScore, maxCombo);
      if (!match.gameOver) void ranking.sync();
    }
  }
  input.renderTray();
  const bonus = move.points - move.cells.length + (result.allClear ? ALL_CLEAR_BONUS : 0);
  showScore(match, player.best, bonus);
  if (!match.gameOver) return;
  appShell.inert = true;
  setPlaying(false);
  ranking.result();
  if (match.won()) nativeBridge.hapticNewRecord();
  else nativeBridge.hapticGameOver();
  timers.schedule(dialogs.finish, match.won() ? 650 : 1000);
}

menu.querySelector<HTMLElement>('[data-mode=journey]')!.onclick = () => {
  audio.unlockFromGesture();
  navigate(levels);
};
menu.querySelector<HTMLElement>('[data-mode=classic]')!.onclick = () => play('classic');
document.getElementById('menu-back')!.onclick = () => navigate(menu);
document.getElementById('level-back')!.onclick = () => navigate(levels);
document.getElementById('play-again-btn')!.onclick = () => {
  if (match.won() && match.goal) {
    if (match.goal.level === LEVEL_COUNT) navigate(levels);
    else play('journey', match.goal.level + 1);
  } else play(match.mode, match.goal?.level);
};
settingsUpdateBtn.onclick = () => { void appUpdater.applyUpdate(); };

void nativeBridge.initNativeChrome();
if (stage.value > LEVEL_COUNT) stage.save(0);
void runSplashPreloader(audio, document.querySelector<HTMLProgressElement>('#load-progress')!).then(() => {
  loaderScreen.classList.add('hidden');
  navigate(menu);
  void nativeBridge.hideNativeSplash();
  appUpdater.start();
});
