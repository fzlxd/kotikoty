import type { Match, Placement } from '../core/match';
import type { GameTimers } from '../engine/gameTimers';
import { CAT_PALETTES } from '../core/constants';
import { LEVEL_COUNT } from '../core/journey';
import { createScoreAnimator, triggerElementAnim } from './renderer';
import { appShell, finalRankLabel, finalRankEl } from './elements';

const scoreEl = document.getElementById('score-value')!;
const placedEl = document.getElementById('placed-value')!;
const reasonEl = document.getElementById('no-moves')!;
const bestEl = document.getElementById('best-value')!;
const sprintBest = document.getElementById('sprint-best')!;
const scorePillEl = scoreEl.closest<HTMLElement>('.score-pill');
const bestPillEl = bestEl.closest<HTMLElement>('.score-pill');
const comboBarEl = document.getElementById('combo-bar')!;
const comboTextEl = document.getElementById('combo-text')!;
const comboPipEls = Array.from(document.querySelectorAll<HTMLElement>('.combo-pip'));
const newBestBadge = document.getElementById('new-best-badge')!;
const finalScoreEl = document.getElementById('final-score')!;
const finalBestEl = document.getElementById('final-best')!;
const finalLinesEl = document.getElementById('final-lines');
const finalComboEl = document.getElementById('final-combo');

const meter = document.querySelector<HTMLProgressElement>('#goal-meter')!;
const value = document.getElementById('goal-value')!;
const label = document.getElementById('goal-label')!;

export function createScoreView(match: Match, best: () => number, timers: GameTimers) {
  let interim: { score: number; best: number } | null = null;
  function countdown(seconds: number) {
    const digits = (n: number) => String(n).padStart(2, '0');
    value.textContent = `${digits(Math.floor(seconds / 60))}:${digits(seconds % 60)}`;
    value.classList.toggle('urgent', seconds <= 15);
  }

  function modeLabel() {
    const { mode, goal } = match;
    appShell.dataset.mode = mode;
    appShell.dataset.collect = String(goal?.cat ?? '');
    document.getElementById('mode-name')!.textContent = goal ? `Ур. ${goal.level}/${LEVEL_COUNT}`
      : mode === 'sprint' ? '5 минут' : mode === 'shelves' ? 'Полочки' : '';
    countdown(300);
    label.textContent = mode === 'sprint' ? 'Осталось' : 'Цель';
    if (goal?.cat != null) {
      const cat = CAT_PALETTES[goal.cat];
      const img = document.createElement('img');
      img.alt = cat.name;
      img.src = cat.src;
      label.replaceChildren('Собери', img);
    }
  }

  const scoreAnimator = createScoreAnimator(scoreEl, bestEl);
  scoreEl.addEventListener('animationend', () => scorePillEl?.classList.remove('score-bump'));
  bestPillEl?.addEventListener('animationend', () => bestPillEl?.classList.remove('record-glow'));

  function updateHud(instant = false): void {
    const { combo, comboGrace } = match;
    const record = interim?.best ?? best();
    scoreAnimator.sync(interim?.score ?? match.stats.totalScore, record, instant);
    if (match.mode === 'sprint') sprintBest.textContent = String(record);
    scoreEl.classList.toggle('streak', combo >= 2);
    const activeCombo = combo > 0 && comboGrace > 0;
    comboBarEl.classList.toggle('active', activeCombo);
    comboBarEl.classList.toggle('hot', activeCombo && combo >= 3);
    comboTextEl.textContent = `Комбо ×${Math.max(1, combo)}`;
    comboPipEls.forEach((pip, i) => {
      pip.classList.toggle('lit', activeCombo && i < comboGrace);
    });
  }

  function progress() {
    if (!match.goal) return;
    const goal = match.goal;
    meter.max = goal.target;
    meter.value = goal.progress;
    value.textContent = `${goal.progress}/${goal.target}`;
    meter.setAttribute('aria-valuetext', `${goal.progress} из ${goal.target}`);
  }

  function finish(beatBestThisRun: boolean): void {
    const win = match.won();
    if (!win && !match.expired) {
      reasonEl.textContent = match.mode === 'shelves' ? 'Нет места для ряда' : 'Фигуры не помещаются';
    }
    const last = match.goal?.level === LEVEL_COUNT;
    document.getElementById('gameover-title')!.textContent = win ? (last ? 'Тропа пройдена!' : 'Цель достигнута!')
      : match.expired ? 'Время вышло' : match.mode === 'shelves' ? 'Полочки заполнены' : 'Ходов больше нет';
    document.getElementById('play-again-btn')!.textContent = win ? (last ? 'Пройти заново' : 'Следующий уровень') : 'Играть снова';
    document.getElementById('gameover-leaderboard-btn')!.classList.toggle('hidden', match.mode !== 'classic');
    const stats = match.stats;
    finalScoreEl.textContent = String(stats.totalScore);
    finalBestEl.textContent = String(best());
    if (finalLinesEl) finalLinesEl.textContent = String(stats.linesCleared);
    if (finalComboEl) finalComboEl.textContent = `×${stats.maxCombo}`;
    const ranked = match.mode === 'classic';
    finalRankLabel.textContent = ranked ? 'Место' : match.goal ? 'Цель' : 'Режим';
    if (finalRankEl) finalRankEl.textContent = ranked ? '…' : match.goal ? value.textContent : document.getElementById('mode-name')!.textContent;
    newBestBadge.classList.toggle('hidden', !(beatBestThisRun && stats.totalScore > 0));
  }

  return {
    finish, progress, countdown,
    syncScore: () => updateHud(true),
    bump(newBest: boolean, previousBest: number, clear?: Placement) {
      function reveal() {
        interim = null;
        placedEl.textContent = '';
        triggerElementAnim(scorePillEl, 'score-bump');
        if (newBest) triggerElementAnim(bestPillEl, 'record-glow');
        updateHud();
      }
      if (!clear?.cells.length) return reveal();
      // The ledger already includes the bonus. Hold only the displayed values during a pause.
      const score = match.stats.totalScore - clear.points + clear.cells.length;
      interim = { score, best: Math.max(previousBest, score) };
      placedEl.textContent = `+${clear.cells.length}`;
      updateHud(true);
      timers.schedule(reveal, 180);
    },
    reset() {
      interim = null;
      placedEl.textContent = reasonEl.textContent = '';
      modeLabel();
      progress();
      bestPillEl?.classList.remove('record-glow');
      scorePillEl?.classList.remove('score-bump');
      updateHud(true);
    },
  };
}
