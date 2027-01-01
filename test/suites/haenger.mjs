// Endloses Laden: hängt eine Datei, ein Ordner oder der Zwischenspeicher, muss der Vault trotzdem öffnen,
// und das Diagnose-Log nennt die Stelle – ohne Datei-, Ordnernamen oder Inhalte
import path from 'node:path';
import { check, root, version, memoryVaults } from '../lib.mjs';

async function run(browser, fault) {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('https://reader.test/**', r => r.fulfill({ contentType: 'text/html', path: path.join(root, 'dist/obsidian-reader.html') }));
  await page.addInitScript(memoryVaults);
  await page.addInitScript(fault => {
    localStorage.setItem('or.autoUpdate', 'false');
    localStorage.setItem('or.cache', 'true');
    const never = () => new Promise(() => {});
    if (fault === 'datei') {
      const get = FileSystemFileHandle.prototype.getFile;
      FileSystemFileHandle.prototype.getFile = function () { return this.name === 'Geheimnotiz.md' ? never() : get.call(this); };
    }
    if (fault === 'ordner') {
      const entries = FileSystemDirectoryHandle.prototype.entries;
      FileSystemDirectoryHandle.prototype.entries = function () { return this.name === 'Geheimordner' ? { next: never, [Symbol.asyncIterator]() { return this; } } : entries.call(this); };
    }
    if (fault === 'speicher') {
      const get = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function (k) { return String(k).startsWith('enc.cache.') ? {} : get.call(this, k); };
    }
  }, fault);
  await page.goto('https://reader.test/');
  await page.evaluate(async () => {
    Object.assign(OR.limits || {}, { fs: 700, db: 700 });
    const top = await navigator.storage.getDirectory();
    const vault = await top.getDirectoryHandle('Geheimvault', { create: true });
    const write = async (dir, name, data) => { const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(data); await w.close(); };
    await write(vault, 'obsidian-reader-schluessel.txt', btoa('k'.repeat(32)));
    await write(vault, 'index.md', 'Start');
    await write(vault, 'Geheimnotiz.md', 'Geheiminhalt');
    await write(await vault.getDirectoryHandle('Geheimordner', { create: true }), 'x.md', 'x');
    window.showDirectoryPicker = async () => vault;
  });
  await page.locator('#btn-open').click();
  const opened = await page.waitForSelector('.note-title', { timeout: 6000 }).then(() => true, () => false);
  check(`${fault}: Vault öffnet trotz Hänger`, opened);
  await page.locator('#ribbon [data-act=about]').click();
  await page.locator('#about [data-diag]').click();
  const log = await page.locator('#diag textarea').inputValue();
  const want = { datei: 'Zeitüberschreitung Datei', ordner: 'Zeitüberschreitung Ordner', speicher: 'Zeitüberschreitung Zwischenspeicher' }[fault];
  check(`${fault}: Log nennt die Stelle`, log.includes(want) && log.includes('Version ' + version));
  check(`${fault}: Log ohne Namen und Inhalte`, !/Geheim|index\.md/.test(log));
  if (errors.length) check('Keine Fehler: ' + errors.join(' | '), false);
  await page.close();
}

export default async function ({ browser }) {
  for (const fault of ['datei', 'ordner', 'speicher']) await run(browser, fault);
}
