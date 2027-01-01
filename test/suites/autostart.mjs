// Autostart: der zuletzt geöffnete Vault erscheint ohne Klick; ohne Freigabe genügt ein Klick
import path from 'node:path';
import { check, root } from '../lib.mjs';

export default async function ({ browser }) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.route('https://reader.test/**', r => r.fulfill({ contentType: 'text/html', path: path.join(root, 'dist/obsidian-reader.html') }));
  await context.addInitScript(() => {
    localStorage.setItem('or.autoUpdate', 'false');
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('AutoVault', { create: true });
    // Freigabe verloren: der Browser fragt erst wieder nach einem Klick
    if (localStorage.getItem('prompt')) {
      FileSystemHandle.prototype.queryPermission = async () => 'prompt';
      FileSystemHandle.prototype.requestPermission = async () => 'granted';
    }
  });
  const errors = [];
  // Neue Seite statt reload(): Chromium stürzt in der CI beim Neuladen mit gemerktem Test-Handle ab
  let page;
  const start = async () => {
    await page?.close();
    page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('https://reader.test/');
  };
  const shown = () => page.waitForSelector('.note-title', { timeout: 10000 }).then(() => true, () => false);

  await start();
  await page.evaluate(async () => {
    const w = await (await (await window.showDirectoryPicker()).getFileHandle('index.md', { create: true })).createWritable();
    await w.write('Hallo'); await w.close();
  });
  await page.locator('#btn-open').click();
  await page.waitForSelector('.note-title');

  await start();
  check('Neustart öffnet den letzten Vault ohne Klick', await shown() && (await page.locator('#vault-name').textContent()) === 'AutoVault');

  await page.evaluate(() => localStorage.setItem('prompt', '1'));
  await start();
  const recent = page.locator('#btn-recent');
  await page.locator('#permission-hint').waitFor();
  check('Ohne Freigabe: Startseite mit „Bei jedem Besuch zulassen“', (await page.locator('#permission-hint').textContent()).includes('Bei jedem Besuch zulassen') && await page.locator('.note-title').count() === 0);
  check('Ohne Freigabe: Vault-Knopf ist vorausgewählt, anderer Vault wählbar', await recent.evaluate(b => b === document.activeElement && b.textContent === '„AutoVault“ öffnen') && await page.locator('#btn-open').isVisible());
  await page.keyboard.press('Enter');
  check('Ohne Freigabe: ein Klick öffnet den Vault', await shown());

  check('Keine Fehler: ' + (errors.join(' | ') || 'keine'), errors.length === 0);
  await context.close();
}
