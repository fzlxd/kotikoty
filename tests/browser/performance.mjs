import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });

async function measure(rate) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true,
    serviceWorkers: 'block',
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/api/**', (route) => route.abort());
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await cdp.send('Performance.enable');
  async function metrics() {
    const { metrics } = await cdp.send('Performance.getMetrics');
    return Object.fromEntries(metrics.map(({ name, value }) => [name, value]));
  }
  await page.addInitScript(() => {
    Math.random = () => 0.4934;
    const ready = new MutationObserver(() => {
      if (!document.querySelector('#loader-play-btn:not(.hidden)')) return;
      performance.mark('play-visible');
      ready.disconnect();
    });
    ready.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('#loader-play-btn').waitFor();
  const readyMs = await page.evaluate(() => Math.round(performance.getEntriesByName('play-visible')[0].startTime));
  await page.click('#loader-play-btn');
  await page.fill('#player-name-input', 'Луна');
  await page.click('#name-submit-btn');
  await page.waitForTimeout(1400);

  const slot = page.locator('.tray-slot').first();
  const tiles = await slot.locator('.cat-tile').count();
  const { x, y, width, height } = await slot.boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2);
  const before = await metrics();
  const sampling = page.evaluate(() => new Promise((resolve) => {
    const frames = [];
    let last;
    let input;
    let firstResponse;
    addEventListener('pointerdown', (event) => { input = event.timeStamp; }, { once: true, capture: true });
    const tick = (time) => {
      if (last !== undefined) frames.push(time - last);
      last = time;
      if (input !== undefined && firstResponse === undefined && document.querySelector('.pressing, .drag-piece')) {
        firstResponse = performance.now() - input;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    addEventListener('pointerup', () => resolve({ frames, firstResponse }), { once: true });
  }));
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await page.mouse.down();
  for (let i = 0; i < 144; i++) {
    await page.mouse.move(195 + Math.sin(i / 5) * 112, 420 + Math.cos(i / 8) * 108);
  }
  await page.mouse.move(195, 414);
  await page.mouse.up();
  const { frames, firstResponse } = await sampling;
  const after = await metrics();
  await page.waitForFunction(() => Number(document.querySelector('#score-value').textContent) > 0);
  assert.deepEqual(errors, []);
  assert.ok(frames.length && Number.isFinite(firstResponse));
  frames.sort((a, b) => a - b);
  console.log({
    version: await page.textContent('#app-version'), rate, tiles, readyMs,
    downToObservedStateMs: Math.round(firstResponse),
    frameP95Ms: +frames[Math.ceil(frames.length * .95) - 1].toFixed(1),
    framesOver25Ms: frames.filter((dt) => dt > 25).length, frames: frames.length,
    layouts: after.LayoutCount - before.LayoutCount,
    scriptMs: Math.round((after.ScriptDuration - before.ScriptDuration) * 1000),
  });
  await page.close();
}

try {
  for (const rate of [1, 6]) await measure(rate);
} finally {
  await browser.close();
}
