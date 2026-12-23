import type { BoardMetrics, LeaderboardEntry, TrayPiece } from '../types/game';
import { TOP_LIMIT } from '../core/leaderboard';
import { sanitizePlayerName } from '../platform/storage';

export function createTile(color: number): HTMLDivElement {
  const tile = document.createElement('div');
  tile.className = 'tile type-' + color;
  return tile;
}

export function createAvatar(index: number) {
  const avatar = document.createElement('span');
  avatar.className = 'avatar type-' + index;
  avatar.setAttribute('aria-hidden', 'true');
  return avatar;
}

export function createPieceGrid(piece: TrayPiece, className: string, metrics?: BoardMetrics): HTMLDivElement {
  const el = document.createElement('div');
  el.className = className;
  if (metrics) {
    el.style.gridTemplateColumns = `repeat(${piece.cols}, ${metrics.cellW}px)`;
    el.style.gridTemplateRows = `repeat(${piece.rows}, ${metrics.cellH}px)`;
    el.style.columnGap = `${metrics.gapX}px`;
    el.style.rowGap = `${metrics.gapY}px`;
  }
  for (const row of piece.matrix) {
    for (const filled of row) {
      if (filled) el.appendChild(createTile(piece.color));
      else {
        const gap = document.createElement('div');
        gap.className = 'piece-gap';
        el.appendChild(gap);
      }
    }
  }
  return el;
}

interface RenderLeaderboardOptions {
  activePlayerId?: string;
  playerRank?: number | null;
  playerEntry?: LeaderboardEntry | null;
}

// Player names and scores are always inserted as text.
export function renderLeaderboardList(
  listEl: HTMLElement | null,
  leaderboard: readonly LeaderboardEntry[],
  activePlayerName: string,
  options: RenderLeaderboardOptions = {},
): void {
  if (!listEl) return;
  listEl.replaceChildren();
  if (leaderboard.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'lb-empty';
    empty.textContent = 'Пока нет рекордов — сыграй первую партию и стань #1!';
    listEl.appendChild(empty);
    return;
  }

  const activeKey = sanitizePlayerName(activePlayerName).toLowerCase();
  const activeId = options.activePlayerId || '';
  const isEntryMe = (entry: LeaderboardEntry): boolean => {
    if (activeId && entry.id) return entry.id === activeId;
    return Boolean(activeKey) && entry.name.toLowerCase() === activeKey;
  };
  const top = leaderboard.slice(0, TOP_LIMIT);
  const activeIdx = leaderboard.findIndex(isEntryMe);

  const buildRow = (entry: LeaderboardEntry, rankNum: number): HTMLLIElement => {
    const isMe = isEntryMe(entry);
    const li = document.createElement('li');
    li.className = isMe ? 'lb-row is-me' : 'lb-row';

    const rank = document.createElement('span');
    rank.className = 'lb-rank';
    rank.textContent = String(rankNum);

    const avatar = createAvatar(entry.avatar);
    const nameWrap = document.createElement('span');
    nameWrap.className = 'lb-name-wrap';

    const nameLine = document.createElement('span');
    nameLine.className = 'lb-name-line';

    const nameSpan = document.createElement('span');
    nameSpan.className = 'lb-name';
    nameSpan.textContent = entry.name;
    nameLine.appendChild(nameSpan);

    if (isMe) {
      const badge = document.createElement('span');
      badge.className = 'lb-you-badge';
      badge.textContent = 'Вы';
      nameLine.appendChild(badge);
    }

    nameWrap.append(nameLine);
    if (!entry.level && entry.maxCombo >= 2) {
      const comboSpan = document.createElement('span');
      comboSpan.className = 'lb-combo';
      comboSpan.textContent = `Комбо ×${entry.maxCombo}`;
      nameWrap.append(comboSpan);
    }

    const scoreSpan = document.createElement('span');
    scoreSpan.className = 'lb-score';
    scoreSpan.textContent = entry.level ? `Ур. ${entry.level}` : String(entry.score);

    li.append(rank, avatar, nameWrap, scoreSpan);
    return li;
  };

  let place = 0;
  top.forEach((entry, idx) => {
    if (!entry.level || entry.level !== top[idx - 1]?.level) place = idx + 1;
    listEl.appendChild(buildRow(entry, place));
  });

  const ownEntry = activeIdx >= TOP_LIMIT ? leaderboard[activeIdx] : options.playerEntry;
  const rank = activeIdx >= 0 ? activeIdx + 1 : options.playerRank;
  if (ownEntry && rank && (activeIdx < 0 || activeIdx >= TOP_LIMIT)) {
    const sep = document.createElement('li');
    sep.className = 'lb-separator';
    sep.setAttribute('aria-hidden', 'true');
    sep.textContent = '•••';
    listEl.appendChild(sep);
    listEl.appendChild(buildRow(ownEntry, rank));
  }
}
