import { USER_RESET_EPOCH } from '../../src/core/constants.ts';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block',
    });
    page.setDefaultTimeout(5000);
    const errors = [], posts = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/api/**', route => {
      if (route.request().method() === 'POST') posts.push({
        ...route.request().postDataJSON(), mode: new URL(route.request().url()).searchParams.get('mode'),
      });
      return route.abort();
    });
    await page.addInitScript(() => {
      Math.random = () => 0.4934;
      const loops = new Set();
      for (const method of ['start', 'stop']) {
        const original = AudioBufferSourceNode.prototype[method];
        AudioBufferSourceNode.prototype[method] = function (...args) {
          if (this.loop) {
            if (method === 'start') loops.add(this);
            else loops.delete(this);
            document.body.dataset.loops = String(loops.size);
          }
          return original.apply(this, args);
        };
      }
    });
    await page.goto(server.resolvedUrls.local[0]);
    const tap = selector => page.locator(selector).first().tap();
    const text = selector => page.textContent(selector);
    const place = async (type, index) => {
      await tap('.tray-piece:has(.type-' + type + ')');
      await page.locator('.cell').nth(index).tap();
    };
    const mode = name => tap('button[data-mode=' + name + ']');
    const stage = n => tap('[data-level="' + n + '"]');
    await page.waitForSelector('#main-menu');
    assert.deepEqual(await page.locator('#main-menu button').allTextContents(), ['Уровни', 'Классика']);
    await mode('journey');
    assert.equal(await page.locator('#stages button:disabled').count(), 9);
    const silent = () => page.evaluate(() => !Number(document.body.dataset.loops) && document.querySelector('audio').paused);
    assert.ok(await silent());
    await tap('#menu-back');
    assert.ok(await silent());
    await mode('classic');
    assert.ok(await page.isHidden('#level-back'));
    await page.waitForFunction(() => document.body.dataset.loops === '1');
    await tap('.tray-piece');
    await tap('.cell');
    assert.equal(await text('#score-value'), '4');
    await tap('#settings-btn');
    await tap('#to-menu-btn');
    await tap('#confirm-restart-btn');
    assert.ok(await silent());
    await mode('journey');
    await stage(1);
    await tap('#leaderboard-btn');
    await tap('#change-name-btn');
    await page.fill('#player-name-input', 'х.у.й');
    await tap('#name-submit-btn');
    await page.waitForSelector('#name-error');
    await page.fill('#player-name-input', 'Луна');
    await tap('#name-submit-btn');
    await page.getByText('Локально', {exact:true}).filter({visible:true}).waitFor();
    await tap('#leaderboard-done-btn');
    await place(0, 0);
    assert.equal(await text('.goal'), '0/4');
    await tap('.tray-piece');
    await page.locator('.cell').nth(7).tap();
    await page.waitForSelector('.clearing');
    await tap('#settings-btn');
    await page.waitForTimeout(500);
    assert.equal(await text('.goal'), '0/4');
    await tap('#settings-done-btn');
    await page.waitForSelector('#gameover-modal');
    assert.equal(await text('#result-title'), 'Уровень пройден!');
    assert.equal(await text('#final-rank-label'), 'Локально');
    assert.equal(posts.at(-1).epoch, USER_RESET_EPOCH);
    assert.equal(posts.at(-1).level, 1);
    assert.equal(posts.at(-1).score, 4);
    assert.equal(posts.at(-1).maxCombo, 0);
    assert.equal(posts.at(-1).mode, 'journey');
    await tap('#play-again-btn');
    assert.equal(await text('#best-value'), 'Уровень 2');
    await place(0, 0);
    await place(1, 7);
    await page.waitForSelector('.clearing');
    await tap('#level-back');
    assert.equal(await page.locator('.complete').count(), 1);
    assert.equal(await page.locator('#stages button:disabled').count(), 8);
    await page.reload();
    await mode('journey');
    await stage(2);
    assert.deepEqual(await page.locator('.goal').allTextContents(), ['4/5', '✓']);
    assert.equal(await page.locator('.tray-piece').count(), 1);
    await tap('#leaderboard-btn');
    await page.waitForSelector('.lb-row.is-me');
    assert.equal(await text('.lb-score'), 'Ур. 1');
    await tap('#leaderboard-done-btn');
    await tap('#settings-btn');
    await tap('#restart-btn');
    assert.deepEqual(await page.locator('.goal').allTextContents(), ['0/5', '0/4']);
    await tap('#settings-btn');
    await tap('#to-menu-btn');
    await mode('classic');
    assert.equal(await text('#best-value'), '4');
    assert.equal(await page.locator('.filled').count(), 0);
    await tap('#leaderboard-btn');
    await page.waitForSelector('.lb-row.is-me');
    assert.equal(await text('.lb-score'), '4');
    assert.deepEqual(errors, []);
    console.log('Navigation, offline ranking, filters, multi-goal collection, save and replay OK');
    await page.close();

    // A real offline reload, isolated from the profile scenarios above.
    const offline = await browser.newPage();
    offline.setDefaultTimeout(6000);
    await offline.route('**/api/**', r => r.abort());
    await offline.goto(server.resolvedUrls.local[0]);
    await offline.waitForFunction(() => !!navigator.serviceWorker.controller);
    await offline.context().setOffline(true);
    await offline.reload();
    await offline.click('button[data-mode=classic]');
    await offline.waitForSelector('.tray-piece');
    assert.equal(await offline.locator('.cell').count(), 64);
    console.log('Service worker offline reload OK');
  } finally { await browser.close(); }
} finally { await server.close(); }
