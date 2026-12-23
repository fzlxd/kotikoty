// Elements shared across more than one view. Feature-specific controls stay with their view.
export const pauseDialog = document.querySelector<HTMLDialogElement>('#pause-dialog')!;
export const appShell = document.querySelector<HTMLElement>('.app-shell')!;
export const boardFrameEl = document.querySelector<HTMLElement>('.board-frame')!;
export const boardEl = document.getElementById('board')!;
export const traySlotEls = Array.from(document.querySelectorAll<HTMLElement>('.tray-slot'));
export const settingsBtn = document.getElementById('settings-btn')!;
export const gameoverModal = document.getElementById('gameover-modal')!;
export const finalRankLabel = document.getElementById('final-rank-label')!;
export const finalRankEl = document.getElementById('final-rank')!;
export const nameModal = document.getElementById('name-modal')!;
export const leaderboardModal = document.getElementById('leaderboard-modal')!;
export const leaderboardStatusEl = document.getElementById('leaderboard-status')!;
export const leaderboardListEl = document.getElementById('leaderboard-list')!;
export const loaderScreen = document.getElementById('loader-screen')!;
export const settingsUpdateBtn = document.getElementById('settings-update-btn')!;
