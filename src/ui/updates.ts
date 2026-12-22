import { createAppUpdater } from '../platform/updater';
import { settingsBtn, settingsUpdateBtn } from './elements';

const settingsUpdateDotEl = document.getElementById('settings-update-dot');
const appVersionEl = document.getElementById('app-version');

export function setupUpdates(isNative: boolean, canAutoApply: () => boolean) {
  if (appVersionEl) {
    appVersionEl.textContent = `kotikoty v${__APP_VERSION__}`;
  }
  const appUpdater = createAppUpdater({
    currentVersion: __APP_VERSION__,
    isNative,
    canAutoApply,
    onUpdateReady: (nextVersion) => {
      const hasNum = /^\d+\.\d+\.\d+$/.test(nextVersion);
      if (settingsUpdateBtn) {
        settingsUpdateBtn.textContent = hasNum ? `Обновить до v${nextVersion}` : 'Установить обновление';
        settingsUpdateBtn.classList.remove('hidden');
      }
      if (settingsUpdateDotEl) {
        settingsUpdateDotEl.classList.remove('hidden');
      }
      settingsBtn.setAttribute('aria-label', 'Настройки — доступно обновление');
    },
  });
  return appUpdater;
}
