// Ordnerzugriff: fester Anhangsordner wird erst nach der ersten Anzeige durchsucht
import path from 'node:path';
import { check, root, memoryVaults } from '../lib.mjs';

export default async function ({ browser }) {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('https://reader.test/**', r => r.fulfill({ contentType: 'text/html', path: path.join(root, 'dist/obsidian-reader.html') }));
  await page.addInitScript(memoryVaults);
  await page.addInitScript(() => {
    localStorage.setItem('or.autoUpdate', 'false');
    // Anhangsordner erst auflisten, wenn der Test ihn freigibt
    const entries = FileSystemDirectoryHandle.prototype.entries;
    const gate = new Promise(r => { window.release = r; });
    FileSystemDirectoryHandle.prototype.entries = async function* () {
      if (this.name === 'Anhaenge') await gate;
      yield* entries.call(this);
    };
  });
  await page.goto('https://reader.test/');
  // Test-Vault im privaten Browser-Dateisystem statt Ordnerdialog
  await page.evaluate(async () => {
    const top = await navigator.storage.getDirectory();
    const vault = await top.getDirectoryHandle('OpfsVault', { create: true });
    const write = async (dir, name, data) => { const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(data); await w.close(); };
    await write(await vault.getDirectoryHandle('.obsidian', { create: true }), 'app.json', '{"attachmentFolderPath":"Anhaenge"}');
    await write(await vault.getDirectoryHandle('Anhaenge', { create: true }), 'bild.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>');
    await write(vault, 'index.md', 'Start ohne Anhang');
    await write(vault, 'Mit Bild.md', '![[bild.svg]]');
    window.showDirectoryPicker = async () => vault;
  });
  await page.locator('#btn-open').click();
  await page.waitForSelector('.note-title');
  const status = () => page.locator('#st-left').textContent();
  check('Start ohne auf den Anhangsordner zu warten', (await status()).includes('Anhänge werden gesucht'));
  await page.locator('#tree .tree-item', { hasText: 'Mit Bild' }).click();
  await page.evaluate(() => window.release());
  await page.waitForFunction(() => document.querySelector('.note-body img')?.naturalWidth > 0);
  check('Bild erscheint, sobald der Ordner gelesen ist', true);
  check('Anhang wird nachgezählt', (await status()).includes('1 Anhänge · 0 offene Links'));
  check('Keine Fehler: ' + (errors.join(' | ') || 'keine'), errors.length === 0);
  await page.close();
}
