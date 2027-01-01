// Schnellstart: Vault erscheint ohne Dateizugriff aus dem Zwischenspeicher, der Abgleich folgt
import path from 'node:path';
import { check, until, root, memoryVaults } from '../lib.mjs';

export default async function ({ browser }) {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('https://reader.test/**', r => r.fulfill({ contentType: 'text/html', path: path.join(root, 'dist/obsidian-reader.html') }));
  await page.addInitScript(memoryVaults);
  await page.addInitScript(() => {
    localStorage.setItem('or.autoUpdate', 'false');
    // Chromium in der CI stürzt beim Neuladen ab, wenn ein Handle aus dem privaten Testdateisystem gemerkt ist; hier nicht nötig
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (v, k) { return put.call(this, k === 'lastHandle' || k === 'vaults' ? null : v, k); };
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('SchnellVault', { create: true });
    // Beim zweiten Öffnen den Ordner erst auflisten, wenn der Test ihn freigibt
    if (sessionStorage.getItem('gate')) {
      const entries = FileSystemDirectoryHandle.prototype.entries;
      const gate = new Promise(r => { window.release = r; });
      FileSystemDirectoryHandle.prototype.entries = async function* () { await gate; yield* entries.call(this); };
    }
  });
  const write = (name, text) => page.evaluate(async ([name, text]) => {
    const w = await (await (await window.showDirectoryPicker()).getFileHandle(name, { create: true })).createWritable();
    await w.write(text); await w.close();
  }, [name, text]);
  const status = () => page.locator('#st-left').textContent();
  await page.goto('https://reader.test/');
  await write('obsidian-reader-schluessel.txt', Buffer.alloc(32, 1).toString('base64'));
  await write('index.md', 'Alter Stand [[b]]');
  await write('b.md', 'B');
  // Anhänge: Name A–Z ist das Gegenteil von „neu → alt“
  await write('alt.png', 'x');
  await new Promise(r => setTimeout(r, 20)); // Dateidatum muss sich unterscheiden
  await write('neu.png', 'x');
  await page.evaluate(() => localStorage.setItem('or.sort.tree', '"mtime-desc"'));
  await page.locator('#btn-open').click();
  await page.waitForSelector('.note-title');
  const cached = () => page.evaluate(async () => (await (await OR.tresor.open({ name: 'SchnellVault', handle: await window.showDirectoryPicker() })).box.get('cache'))?.files?.length);
  check('Zwischenspeicher enthält die Dateiliste', await until(async () => (await cached()) === 4));
  await write('index.md', 'Neuer Stand [[b]]');
  await write('c.md', 'C');
  await page.evaluate(() => sessionStorage.setItem('gate', '1'));
  await page.reload();
  await page.locator('#btn-open').click();
  await page.waitForSelector('.note-title');
  check('Anzeige sofort, ohne den Ordner aufzulisten', (await page.locator('.note-body').textContent()).includes('Alter Stand') && (await status()).includes('aus dem Zwischenspeicher'));
  await page.evaluate(() => window.release());
  await page.waitForFunction(() => document.querySelector('.note-body')?.textContent.includes('Neuer Stand'));
  check('Nach dem Abgleich ist die offene Notiz aktuell', true);
  check('Abgleich zählt Änderungen', await until(async () => (await status()).includes('2 geändert, 0 entfernt')));
  check('Neue Notiz im Dateibaum', await page.locator('#tree .tree-item', { hasText: 'c' }).count() === 1);
  const order = () => page.$$eval('#tree > .tree-item', els => els.map(e => e.dataset.path).join());
  check('Nach dem Abgleich bleibt „Geändert neu → alt“ auch für Anhänge richtig', await until(async () => (await order()) === 'c.md,index.md,neu.png,alt.png,b.md'));
  check('Zwischenspeicher aktualisiert', await until(async () => (await cached()) === 5));
  check('Keine Fehler: ' + (errors.join(' | ') || 'keine'), errors.length === 0);
  await page.close();
}
