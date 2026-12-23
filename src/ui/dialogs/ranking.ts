import type { GlobalLeaderboardResponse, LeaderboardEntry } from '../../types/game';
import type { Match } from '../../core/match';
import type { Player } from '../../platform/player';
import { getOrCreatePlayerCredentials, getPlayerRank } from '../../platform/storage';
import { fetchGlobalLeaderboard, submitGlobalScore } from '../../platform/leaderboardApi';
import { renderLeaderboardList } from '../renderer';
import { finalRankLabel, finalRankEl, leaderboardModal, leaderboardStatusEl, leaderboardListEl } from '../elements';

export function createRanking(player: Player, match: Match, isNative: boolean, stage: { readonly value: number; readonly completedAt?: number }) {
  const credentials = getOrCreatePlayerCredentials();
  let lastSubmit = 0;
  let requestId = 0;

  function localRows(): readonly LeaderboardEntry[] {
    const journey = match.mode === 'journey';
    if (!journey && player.name) return player.leaderboard.filter(entry => entry.score > 0);
    if (!(journey ? stage.value : player.best)) return [];
    return [{
      name: player.name || 'Вы', avatar: player.avatar, level: journey ? stage.value : undefined,
      score: player.best, maxCombo: player.maxCombo,
    }];
  }

  function render(snapshot: GlobalLeaderboardResponse | null) {
    if (match.gameOver) {
      const localRank = match.mode === 'journey' || !player.name
        ? (localRows().length ? 1 : null) : getPlayerRank(player.leaderboard, player.name);
      const rank = snapshot ? snapshot.playerRank : localRank;
      finalRankLabel.textContent = snapshot ? 'Место' : 'Локально';
      finalRankEl.textContent = rank ? '#' + rank : '—';
    }
    if (leaderboardModal.classList.contains('hidden')) return;
    leaderboardStatusEl.textContent = snapshot ? 'Общий рейтинг · Топ-10' : 'Локально';
    renderLeaderboardList(leaderboardListEl, snapshot?.top ?? localRows(), player.name, {
      activePlayerId: credentials.playerId,
      playerRank: snapshot?.playerRank,
      playerEntry: snapshot?.playerEntry,
    });
  }

  async function sync(force = false) {
    const mode = match.mode;
    const submit = player.name && (player.best > 0 || stage.value > 0);
    if (!force && (!submit || Date.now() - lastSubmit < 8000)) return;
    const id = ++requestId;
    if (submit) lastSubmit = Date.now();
    const response = submit ? await submitGlobalScore({
      ...credentials, name: player.name, score: player.best, level: stage.value, completedAt: stage.completedAt,
      maxCombo: player.maxCombo,
      avatar: player.avatar,
    }, isNative, mode) : await fetchGlobalLeaderboard(credentials.playerId, isNative, mode);
    if (id === requestId && mode === match.mode) render(response);
  }

  function refresh() {
    render(null);
    leaderboardStatusEl.textContent = 'Обновляем Топ-10…';
    void sync(true);
  }

  window.addEventListener('online', () => {
    if (player.name && (player.best || stage.value)) void sync(true);
  });

  return { sync, refresh, result() { render(null); void sync(true); } };
}

export type Ranking = ReturnType<typeof createRanking>;
