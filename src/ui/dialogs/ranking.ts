import type { GlobalLeaderboardResponse } from '../../types/game';
import type { Match } from '../../core/match';
import type { Player } from '../../platform/player';
import { getLeaderboardEntry, getOrCreatePlayerCredentials, getPlayerRank } from '../../platform/storage';
import { fetchGlobalLeaderboard, submitGlobalScore } from '../../platform/leaderboardApi';
import { renderLeaderboardList } from '../renderer';
import { finalRankLabel, finalRankEl, leaderboardModal, leaderboardStatusEl, leaderboardListEl } from '../elements';

export function createRanking(player: Player, match: Match, isNative: boolean) {
  const playerCreds = getOrCreatePlayerCredentials();
  let globalSnapshot: GlobalLeaderboardResponse | null = null;
  let lastGlobalSubmitAt = 0;
  let leaderboardRequestId = 0;

  function renderCurrentLeaderboard(): void {
    if (globalSnapshot) {
      renderLeaderboardList(leaderboardListEl, globalSnapshot.top, player.name, {
        activePlayerId: playerCreds.playerId,
        playerRank: globalSnapshot.playerRank,
        playerEntry: globalSnapshot.playerEntry,
      });
    } else {
      renderLeaderboardList(leaderboardListEl, player.leaderboard, player.name);
    }
  }

  function setLeaderboardStatus(text: string): void {
    if (leaderboardStatusEl) leaderboardStatusEl.textContent = text;
  }

  async function syncGlobalLeaderboard({ forceSubmit = false }: { forceSubmit?: boolean } = {}): Promise<void> {
    const shouldSubmit = player.name && (player.best > 0 || globalSnapshot?.playerEntry);

    if (shouldSubmit && !forceSubmit && Date.now() - lastGlobalSubmitAt < 8000) {
      return;
    }

    const requestId = ++leaderboardRequestId;
    let res: GlobalLeaderboardResponse | null = null;
    if (shouldSubmit) {
      lastGlobalSubmitAt = Date.now();
      res = await submitGlobalScore(
        {
          playerId: playerCreds.playerId,
          playerToken: playerCreds.playerToken,
          name: player.name,
          score: player.best,
          maxCombo: getLeaderboardEntry(player.leaderboard, player.name)?.maxCombo ?? match.rankedCombo,
          avatar: player.avatar,
        },
        isNative,
      );
    } else {
      res = await fetchGlobalLeaderboard(playerCreds.playerId, isNative);
    }

    // A slow request started before a profile edit or game over must not overwrite newer data.
    if (requestId !== leaderboardRequestId) return;
    if (finalRankEl && match.gameOver && match.mode === 'classic') {
      const rank = res ? res.playerRank : getPlayerRank(player.leaderboard, player.name);
      finalRankLabel.textContent = res ? 'Место' : 'Локально';
      finalRankEl.textContent = rank ? `#${rank}` : '—';
    }
    if (res) {
      globalSnapshot = res;
      setLeaderboardStatus(
        res.totalPlayers > 0
          ? `Общий рейтинг · Топ-10 · Игроков: ${res.totalPlayers}`
          : 'Общий рейтинг · Топ-10',
      );
    } else if (!globalSnapshot) {
      setLeaderboardStatus('Локальный рейтинг (нет сети)');
    } else {
      setLeaderboardStatus('Показан сохранённый Топ-10 (нет сети)');
    }

    if (leaderboardModal && !leaderboardModal.classList.contains('hidden')) {
      renderCurrentLeaderboard();
    }
  }

  return {
    sync: syncGlobalLeaderboard,
    render: renderCurrentLeaderboard,
    refresh() {
      setLeaderboardStatus('Обновляем Топ-10…');
      renderCurrentLeaderboard();
      void syncGlobalLeaderboard({ forceSubmit: true });
    },
    get hasRemoteEntry() { return Boolean(globalSnapshot?.playerEntry); },
  };
}

export type Ranking = ReturnType<typeof createRanking>;
