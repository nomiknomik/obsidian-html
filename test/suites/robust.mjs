// Unlesbare Notiz, Tab-Position und gleichnamige Vaults
import path from 'node:path';
import { check, until, root, memoryVaults } from '../lib.mjs';

export default async function ({ browser }) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('https://reader.test/**', r => r.fulfill({ contentType: 'text/html', path: path.join(root, 'dist/obsidian-reader.html') }));
  await page.addInitScript(memoryVaults);
  await page.addInitScript(() => {
    localStorage.setItem('or.autoUpdate', 'false');
    const getFile = FileSystemFileHandle.prototype.getFile;
    FileSystemFileHandle.prototype.getFile = function () { return this.name === 'Kaputt.md' ? Promise.reject(new DOMException('defekt', 'NotReadableError')) : getFile.call(this); };
  });
  await page.goto('https://reader.test/');
  // zwei verschiedene Ordner mit dem Namen „Gleich“, beide mit Schlüsseldatei
  await page.evaluate(async () => {
    const top = await navigator.storage.getDirectory();
    const write = async (dir, name, data) => { const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(data); await w.close(); };
    window.vaults = {};
    for (const [id, notes] of [['a', { 'index.md': '![[Kaputt]]\n\nDanach $x$', 'Eins.md': '1', 'Kaputt.md': 'x', 'Zwei.md': '2', 'Drei.md': '3' }], ['b', { 'index.md': 'anderer Vault' }]]) {
      const dir = await (await top.getDirectoryHandle(id, { create: true })).getDirectoryHandle('Gleich', { create: true });
      for (const [name, text] of Object.entries(notes)) await write(dir, name, text);
      await write(await dir.getDirectoryHandle('.obsidian', { create: true }), 'obsidian-reader-schluessel.txt', btoa('k'.repeat(32)));
      window.vaults[id] = dir;
    }
    window.showDirectoryPicker = async () => window.vaults.a;
  });
  const title = () => page.locator('.note-title').textContent();
  const tab = name => page.locator('#tabbar .tab', { hasText: name });
  const newTab = async name => {
    await page.locator('#tabbar .tab-new').click();
    await page.locator(`#tree .tree-item[data-path="${name}.md"]`).click();
    await tab(name).waitFor();
  };

  await page.locator('#btn-open').click();
  await page.waitForSelector('.note-title');
  check('Unlesbare eingebettete Notiz: Hinweis, Rest wird dargestellt', await until(async () => (await page.locator('.note-body .embed-missing').count()) === 1 && (await page.locator('.note-body .katex').count()) === 1));
  await page.locator('#tree .tree-item[data-path="Kaputt.md"]').click();
  check('Unlesbare Notiz öffnen: Hinweis statt alter Inhalt', await until(async () => (await page.locator('#view').textContent()).includes('Notiz nicht lesbar')));

  /* Tab vor dem aktiven verschwindet: der aktive bleibt aktiv */
  await page.locator('#tree .tree-item[data-path="Eins.md"]').click();
  await until(async () => (await title()) === 'Eins');
  await newTab('Zwei');
  await newTab('Drei');
  await tab('Zwei').click();
  await until(async () => (await title()) === 'Zwei');
  await page.evaluate(() => window.vaults.a.removeEntry('Eins.md'));
  await page.locator('#ribbon [data-act=reload]').click();
  await page.waitForFunction(() => /eingelesen in/.test(document.querySelector('#st-left').textContent) && document.querySelectorAll('#tabbar .tab').length === 2);
  check('Nach dem Löschen eines Tabs davor bleibt der aktive Tab aktiv', (await page.locator('#tabbar .tab.active').textContent()).includes('Zwei'));

  /* Gleichnamiger zweiter Vault */
  const keys = () => page.evaluate(async () => (await OR.idb.keys()).filter(k => k.startsWith('enc.cache.')).sort().join());
  await until(async () => (await keys()) === 'enc.cache.Gleich');
  await page.evaluate(() => { window.showDirectoryPicker = async () => window.vaults.b; });
  await page.locator('#ribbon [data-act=open]').click();
  check('Gleichnamiger Vault bekommt eigene Einträge', await until(async () => (await keys()) === 'enc.cache.Gleich,enc.cache.Gleich/2'));
  check('Keine Fehler: ' + (errors.join(' | ') || 'keine'), errors.length === 0);
  await context.close();
}
