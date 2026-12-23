import { TILE_NAMES } from '../core/constants';
import type { Match } from '../core/match';
import { createTile } from './renderer';

const crown = document.getElementById('crown')!;
const heading = document.getElementById('best-value')!;
const score = document.getElementById('score-value')!;
const goals = document.getElementById('goals')!;
const status = document.getElementById('banner-layer')!;

export function showScore(match: Match, best: number, bonus = 0) {
  const level = match.goal;
  crown.classList.toggle('hidden', !!level);
  heading.textContent = level ? 'Уровень ' + level.level : String(best);
  score.textContent = level ? '' : String(match.stats.totalScore);
  if (level) {
    goals.replaceChildren(...level.goals.map(({ color, target, progress }) => {
      const item = document.createElement('span');
      item.className = 'goal';
      item.setAttribute('aria-label', TILE_NAMES[color] + ' ' + progress + ' из ' + target);
      item.append(createTile(color), progress === target ? '✓' : progress + '/' + target);
      return item;
    }));
  } else goals.replaceChildren();
  const combo = match.combo > 1 ? '×' + match.combo : '';
  const reward = bonus && !level ? '+' + bonus : '';
  status.textContent = match.gameOver ? (match.won() ? 'Уровень пройден!' : 'Нет ходов')
    : !match.started ? (level ? 'Собирай фигуры в линиях' : 'Перетащи фигуру на поле')
    : [combo, reward].filter(Boolean).join('   ');
  status.classList.toggle('reward', !!(combo || reward) && !match.gameOver);
}
