import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({
      viewport: { width: 320, height: 480 }, isMobile: true, hasTouch: true, serviceWorkers: 'block',
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(4500);
    const cdp = await page.context().newCDPSession(page);
    await page.route('**/api/**', route => route.abort());
    await page.addInitScript(() => { Math.random = () => 0.4934; });
    await page.goto(server.resolvedUrls.local[0]);
    const tap = selector => page.locator(selector).first().tap();
    const pause = page.locator('#pause-dialog');
    const resume = async () => {
      await pause.waitFor({ state: 'visible' });
      await page.bringToFront();
      await page.locator('#resume-btn').click();
      await pause.waitFor({ state: 'hidden' });
    };
    await tap('button[data-mode=classic]');
    await tap('.tray-piece');
    await page.locator('.cell').last().tap();
    assert.equal(await page.locator('.filled').count(), 4);
    const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', {
      type, touchPoints: points.map(({ x, y }, id) => ({ id, x, y, radiusX: 1, radiusY: 1 })),
    });
    const slot = page.locator('.tray-slot:has(.tray-piece)').first();
    await page.evaluate(() => document.fonts.ready);
    const box = await slot.boundingBox();
    const start = { x: box.x + 4, y: box.y + box.height / 2 };
    const last = await page.locator('.cell').last().boundingBox();
    const a = await page.locator('.cell').nth(56).boundingBox();
    const b = await page.locator('.cell').nth(59).boundingBox();
    const center = { x: (a.x + b.x + b.width) / 2, y: last.y + last.height / 2 };
    const end = { ...center, y: box.y - last.height * 0.75 };
    const clean = async () => {
      assert.equal(await page.locator('.ghost,.will-clear,.drag-piece,.dragging,.pressing,[style*="--shine-delay"]').count(), 0);
      assert.equal(await page.locator('.filled').count(), 4);
      assert.equal(await page.locator('.tray-piece').count(), 2);
    };
    for (const reason of ['cancel', 'second', 'blur', 'resize', 'tray']) {
      // A headless window may lose focus between gestures. Never drag through a modal.
      if (await pause.isVisible()) await resume();
      await slot.tap({ trial: true, position: { x: 4, y: box.height / 2 } });
      await touch('touchStart', start);
      await slot.locator('.pressing').waitFor({ state: 'attached' });
      await touch('touchMove', end);
      await page.waitForSelector('.cell.will-clear');
      assert.equal(await page.locator('.cell.will-clear').count(), 8, reason);
      assert.equal(await page.locator('.drag-piece .will-clear').count(), 4);
      assert.equal(await page.locator('.ghost .will-clear').count(), 4);
      const ghost = page.locator('.ghost');
      const aligned = await ghost.boundingBox();
      assert.ok(Math.abs(aligned.x - a.x) < 1 && Math.abs(aligned.y - a.y) < 1);
      assert.ok(Math.abs(aligned.x + aligned.width - b.x - b.width) < 1);
      if (reason === 'cancel') {
        const preview = await ghost.elementHandle();
        await touch('touchMove', { x: end.x, y: end.y - (last.height + 4) });
        await page.waitForSelector('.will-clear', { state: 'detached' });
        assert.ok(await preview.evaluate(el => el.isConnected));
        if (process.env.KOTIKOTY_SHOTS) {
          await page.screenshot({ path: process.env.KOTIKOTY_SHOTS + '/drag.png' });
        }
      }
      if (reason === 'second') await touch('touchStart', end, { x: 10, y: 30 });
      if (reason === 'blur') await page.evaluate(() => dispatchEvent(new Event('blur')));
      if (reason === 'resize') await page.evaluate(() => visualViewport.dispatchEvent(new Event('resize')));
      if (reason === 'tray') {
        await touch('touchMove', { x: end.x, y: box.y + 2 });
        await page.waitForSelector('.drag-piece.invalid');
      }
      if (reason !== 'cancel') assert.equal(await page.locator('.will-clear').count(), 0, reason);
      await touch(reason === 'cancel' ? 'touchCancel' : 'touchEnd');
      if (reason === 'blur') await resume();
      await clean();
    }
    for (const reason of ['capture', 'buttons', 'outside', 'escape']) {
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(center.x, center.y + 14, { steps: 10 });
      assert.equal(await page.locator('.cell.will-clear').count(), 8);
      if (reason === 'capture') {
        await slot.evaluate(el => el.releasePointerCapture(1));
        await page.mouse.move(center.x + 1, center.y + 14);
      } else if (reason === 'buttons') {
        await slot.dispatchEvent('pointermove', { pointerType: 'mouse', pointerId: 1, buttons: 0 });
      } else if (reason === 'outside') {
        await slot.dispatchEvent('pointerup', { pointerType: 'mouse', pointerId: 1, clientX: -1, clientY: center.y });
      } else await page.keyboard.press('Escape');
      await clean();
      await page.mouse.up();
    }
    const pointer = { pointerId: 77, pointerType: 'touch', isPrimary: true, button: 0 };
    await slot.dispatchEvent('pointerdown', { ...pointer, clientX: start.x, clientY: start.y });
    await slot.dispatchEvent('pointerup', { ...pointer, clientX: end.x, clientY: end.y });
    await page.waitForSelector('.clearing');
    await page.waitForSelector('.clearing', { state: 'detached' });
    await page.waitForFunction(() => document.querySelector('#score-value').textContent === '378');
    assert.equal(await page.textContent('#banner-layer'), '+370');
    await tap('#settings-btn');
    await tap('#restart-btn');
    await tap('#keep-playing-btn');
    assert.equal(await page.textContent('#score-value'), '378');
    // Four 3x3 squares in the corners leave only two-cell gaps.
    await page.evaluate(() => { Math.random = () => 0.47; });
    await tap('#restart-btn');
    await tap('#confirm-restart-btn');
    assert.equal(await page.locator('.tray-piece .tile').count(), 27);
    for (const index of [0, 7, 56, 63]) {
      await tap('.tray-piece');
      await page.locator('.cell').nth(index).tap();
    }
    assert.equal(await page.locator('.unplaceable').count(), 2);
    assert.equal(await page.textContent('#banner-layer'), 'Нет ходов');
    await page.waitForFunction(() => document.querySelector('#score-value').textContent === '36');
    if (process.env.KOTIKOTY_SHOTS) {
      await page.screenshot({ path: process.env.KOTIKOTY_SHOTS + '/no-moves.png' });
    }
    await page.evaluate(() => dispatchEvent(new Event('blur')));
    await page.waitForTimeout(1250);
    assert.ok(await page.isHidden('#gameover-modal'));
    await resume();
    await page.waitForSelector('#gameover-modal');
    assert.match(await page.textContent('#result-text'), /Счёт 36/);
    await tap('#play-again-btn');
    assert.equal(await page.textContent('#banner-layer'), 'Перетащи фигуру на поле');
    assert.equal(await page.locator('.filled,.unplaceable').count(), 0);
    // A tall piece should clear the finger by the same distance as a short one.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => document.querySelector('#board').clientWidth > 340);
    if (await pause.isVisible()) await resume();
    const mobileSlot = await slot.boundingBox();
    const board = await page.locator('#board').boundingBox();
    const finger = { x: board.x + board.width * 3 / 16, y: board.y + board.height * 3 / 8 + 104 };
    await touch('touchStart', { x: mobileSlot.x + mobileSlot.width / 2, y: mobileSlot.y + mobileSlot.height / 2 });
    await slot.locator('.pressing').waitFor({ state: 'attached' });
    await touch('touchMove', finger);
    await page.waitForSelector('.ghost');
    for (const dy of [0, 40]) {
      if (dy) {
        await touch('touchMove', { ...finger, y: finger.y + dy });
        await page.waitForFunction(y => document.querySelector('.drag-piece').getBoundingClientRect().top > y,
          board.y + dy / 2);
      }
      const piece = await page.locator('.drag-piece').boundingBox();
      assert.ok(piece.height > 120);
      assert.ok(Math.abs(finger.y + dy - piece.y - piece.height - 104) < 2);
    }
    if (process.env.KOTIKOTY_SHOTS) {
      await page.screenshot({ path: process.env.KOTIKOTY_SHOTS + '/lift.png' });
    }
    await touch('touchEnd');
    await page.waitForSelector('.cell.filled');
    assert.equal(await page.locator('.filled').count(), 9);
    assert.equal(await page.locator('.filled').first().getAttribute('data-row'), '1');
    assert.deepEqual(errors, []);
    console.log('320x480 drag, touch interruption, capture, bottom row, fast release and restart OK');
  } finally { await browser.close(); }
} finally { await server.close(); }
