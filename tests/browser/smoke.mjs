import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
  try {
    for (const limited of [false, true]) {
      const page = await browser.newPage({
        viewport: { width: 360, height: 720 }, hasTouch: true, serviceWorkers: 'block',
      });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route('**/api/**', (route) => route.abort());
      await page.addInitScript((limited) => {
        Math.random = () => 0.4934;
        if (limited) {
          HTMLCanvasElement.prototype.getContext = () => null;
          Object.defineProperty(globalThis, 'localStorage', {
            get() { throw new DOMException('Storage blocked', 'SecurityError'); },
          });
        }
      }, limited);
      await page.goto(server.resolvedUrls.local[0]);
      const tap = (selector) => page.locator(selector).first().tap();
      await tap('#loader-play-btn');
      await page.fill('#player-name-input', ' ');
      await tap('#name-submit-btn');
      await page.waitForSelector('#name-error');
      await page.fill('#player-name-input', 'Луна');
      await tap('#name-submit-btn');
      assert.equal(await page.locator('.cell').count(), 64);
      await tap('.tray-piece');
      await tap('.cell');
      await page.waitForFunction(() => document.querySelector('#score-value').textContent === '4');
      await tap('.tray-piece');
      await tap('.cell.filled');
      assert.equal(await page.locator('.tray-piece.selected').count(), 1);
      await page.evaluate(() => dispatchEvent(new Event('blur')));
      await page.keyboard.press('Escape');
      assert.ok(await page.isVisible('#resume-btn'));
      await tap('#resume-btn');
      await page.locator('.cell').nth(7).tap();
      await page.waitForSelector('.cell.clearing');
      await page.waitForSelector('.cell.filled', { state: 'detached' });
      await page.waitForFunction(() => Number(document.querySelector('#score-value').textContent) > 360);
      await tap('#restart-btn');
      assert.equal(await page.textContent('#score-value'), '0');
      assert.ok(Number(await page.textContent('#best-value')) > 360);
      assert.deepEqual(errors, []);
      await page.close();
      console.log(limited ? 'No storage or canvas: OK' : 'Normal profile: OK');
    }
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
