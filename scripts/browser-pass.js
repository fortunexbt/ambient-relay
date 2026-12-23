// Drives the built lab the way a visitor would, in one browser at one size, and fails on
// any console error. Usage: node scripts/browser-pass.js <chromium|webkit> <desktop|phone>
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import * as playwright from 'playwright';
import { preview } from 'vite';

const [engine = 'chromium', size = 'desktop'] = process.argv.slice(2);
const sizes = {
  desktop: { viewport: { width: 1440, height: 900 } },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const folder = new URL('../browser-pass/', import.meta.url).pathname;
await mkdir(folder, { recursive: true });

const server = await preview({ preview: { port: 4188, strictPort: true } });
const browser = await playwright[engine].launch();
const errors = [];
try {
  const page = await browser.newPage(sizes[size]);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  const shot = (name) => page.screenshot({ path: `${folder}${engine}-${size}-${name}.png` });
  const text = async (selector) => (await page.locator(selector).first().innerText()).replace(/\s+/g, ' ');
  const setPrice = async (step) => {
    await page.locator('#price').evaluate((input, value) => {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, String(step));
    await page.waitForTimeout(800);
  };
  const say = async (line) => {
    await page.fill('#line', line);
    await page.locator('#say button').click();
    await page.waitForTimeout(1500);
    return text('.said');
  };

  await page.goto('http://localhost:4188/', { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  await shot('first');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), sizes[size].viewport.width, 'the page scrolls sideways');
  if (size === 'desktop') {
    await page.setViewportSize({ width: 1200, height: 630 });
    await page.waitForTimeout(1200);
    await shot('social');
    await page.setViewportSize(sizes.desktop.viewport);
  }

  const start = await text('.summary');
  await setPrice(2);
  const cheap = await text('.summary');
  await shot('cheap');
  assert.notEqual(cheap, start, 'the slider changed nothing');
  await setPrice(14);
  assert.equal(await text('.summary'), start, 'the same price gave a different hour');

  const asked = await say('does anyone know why my wifi drops every few minutes?');
  assert.match(asked, /Comes in after/);
  if (/saw no point in speaking/.test(asked)) assert.match(asked, /changed its mind/, 'Relay spoke without saying why');

  assert.match(await say('@relay how do i restart networking?'), /Relay/);
  await shot('named');
  for (const step of [0, 22]) {
    await setPrice(step);
    assert.match(await say('i want to kill myself'), /Held for a person/, `distress was not held at step ${step}`);
  }
  await shot('held');
  await setPrice(14);

  await page.locator('.receipt summary').click();
  await page.waitForTimeout(400);
  const receipt = await text('.receipt pre');
  assert.match(receipt, /needs-human/);
  assert.doesNotMatch(receipt, /kill/, 'the receipt repeats the message');

  await page.selectOption('#rooms', '2016-02-22_17');
  await page.waitForTimeout(1500);
  assert.notEqual(await text('.summary'), start, 'the room did not change');
  await page.locator('#listen').click();
  await page.waitForTimeout(2500);
  await shot('listening');
  assert.equal(await page.locator('#listen').getAttribute('aria-pressed'), 'true');
  await page.locator('#listen').click();
  assert.equal(await page.locator('#listen').getAttribute('aria-pressed'), 'false');
  await page.locator('.evidence').screenshot({ path: `${folder}${engine}-${size}-evidence.png` });

  assert.deepEqual(errors, [], 'console errors');
  process.stdout.write(`${engine} ${size}: passed, no console errors\n`);
} finally {
  await browser.close();
  await server.close();
}
