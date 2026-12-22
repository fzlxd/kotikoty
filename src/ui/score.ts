import type { Match } from '../core/match';
import type { Player } from '../platform/player';
import { createScoreAnimator, triggerElementAnim } from './renderer';
import { finalRankLabel, finalRankEl } from './elements';

const scoreEl = document.getElementById('score-value')!;
const bestEl = document.getElementById('best-value')!;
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

export function createScoreView(match: Match, player: Player) {
  const scoreAnimator = createScoreAnimator(scoreEl, bestEl);
  scoreEl.addEventListener('animationend', () => scorePillEl?.classList.remove('score-bump'));
  bestPillEl?.addEventListener('animationend', () => bestPillEl?.classList.remove('record-glow'));

  function updateHud(instant = false): void {
    const { combo, comboGrace } = match;
    scoreAnimator.sync(match.stats.totalScore, player.best, instant);
    const activeCombo = combo > 0 && comboGrace > 0;
    comboBarEl.classList.toggle('active', activeCombo);
    comboBarEl.classList.toggle('hot', activeCombo && combo >= 3);
    comboTextEl.textContent = `Комбо ×${Math.max(1, combo)}`;
    comboPipEls.forEach((pip, i) => {
      pip.classList.toggle('lit', activeCombo && i < comboGrace);
    });
  }

  function finish(beatBestThisRun: boolean): void {
    const stats = match.stats;
    finalScoreEl.textContent = String(stats.totalScore);
    finalBestEl.textContent = String(player.best);
    if (finalLinesEl) finalLinesEl.textContent = String(stats.linesCleared);
    if (finalComboEl) finalComboEl.textContent = `×${stats.maxCombo}`;
    finalRankLabel.textContent = 'Место';
    if (finalRankEl) finalRankEl.textContent = player.name ? '…' : '—';
    newBestBadge.classList.toggle('hidden', !(beatBestThisRun && stats.totalScore > 0));
  }

  return {
    finish,
    syncScore: () => updateHud(true),
    bump(newBest: boolean) {
      triggerElementAnim(scorePillEl, 'score-bump');
      if (newBest) triggerElementAnim(bestPillEl, 'record-glow');
      updateHud();
    },
    reset() {
      bestPillEl?.classList.remove('record-glow');
      scorePillEl?.classList.remove('score-bump');
      updateHud(true);
    },
  };
}
