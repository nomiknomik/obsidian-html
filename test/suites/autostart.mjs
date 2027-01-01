// Autostart: der zuletzt geöffnete Vault erscheint ohne Klick; ohne Freigabe genügt ein Klick
import path from 'node:path';
import { check, root, memoryVaults } from '../lib.mjs';

export default async function ({ browser }) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.route('https://reader.test/**', r => r.fulfill({ contentType: 'text/html', path: path.join(root, 'dist/obsidian-reader.html') }));
  await context.addInitScript(memoryVaults);
  await context.addInitScript(() => {
    localStorage.setItem('or.autoUpdate', 'false');
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(window.pick || 'AutoVault', { create: true });
    // Chromium in der CI stürzt ab, wenn ein Handle aus dem privaten Testdateisystem gemerkt ist: nur vormerken
    // und beim Lesen durch ein Ersatz-Objekt ersetzen, das an den echten Ordner weiterreicht
    const real = () => window.showDirectoryPicker();
    const lost = () => localStorage.getItem('prompt'); // Freigabe verloren: erst wieder nach einem Klick
    const remembered = {
      kind: 'directory', name: 'AutoVault',
      queryPermission: async () => lost() ? 'prompt' : 'granted',
      requestPermission: async () => 'granted',
      entries: async function* () {
        if (localStorage.getItem('slow')) await new Promise(r => { window.release = r; }); // träges Netzlaufwerk
        yield* (await real()).entries();
      },
      getDirectoryHandle: async (...a) => (await real()).getDirectoryHandle(...a),
      getFileHandle: async (...a) => (await real()).getFileHandle(...a)
    };
    const { put, get } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.put = function (v, k) {
      if (k === 'vaults') return put.call(this, null, k);
      if (k !== 'lastHandle') return put.call(this, v, k);
      localStorage.setItem('remembered', v.name);
      return put.call(this, null, k);
    };
    IDBObjectStore.prototype.get = function (k) {
      const r = get.call(this, k);
      if (k === 'lastHandle' && localStorage.getItem('remembered')) Object.defineProperty(r, 'result', { get: () => remembered });
      return r;
    };
  });
  const errors = [];
  // Neustart = neue Seite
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

  await page.evaluate(() => { window.pick = 'Leer'; });
  await page.locator('#ribbon [data-act=open]').click();
  await page.waitForFunction(() => /keine Dateien/.test(document.querySelector('#st-left').textContent));
  check('Leerer Ordner wird nicht als letzter Vault gemerkt', (await page.evaluate(() => localStorage.getItem('remembered'))) === 'AutoVault');

  await page.evaluate(() => localStorage.setItem('slow', '1'));
  await start();
  await page.waitForFunction(() => window.release);
  check('Während des Öffnens ist der Vault-Knopf gesperrt', await page.locator('#btn-recent').isDisabled());
  await page.evaluate(() => { localStorage.removeItem('slow'); window.release(); });
  check('Danach erscheint der Vault', await shown());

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
