// Versionsanzeige und Schnellstart-Zwischenspeicher
import path from 'node:path';
import fs from 'node:fs';
import { check, until, openReader, keyedVault, out, sv, version, root } from '../lib.mjs';

export default async function ({ browser }) {
  const { page, t, finish } = await openReader(browser);
  // Version + Schnellstart-Zwischenspeicher
  check('Versionsanzeige in der Statusleiste', (await t('#st-version')) === 'v' + version);
  const cacheKeys = () => page.evaluate(() => new Promise(res => { const o = indexedDB.open('obsidian-reader', 1); o.onupgradeneeded = () => o.result.createObjectStore('kv'); o.onsuccess = () => { const r = o.result.transaction('kv').objectStore('kv').getAllKeys(); r.onsuccess = () => { o.result.close(); res(r.result.filter(k => k.startsWith('enc.cache.'))); }; }; }));
  check('Ohne Schlüsseldatei nichts gespeichert', (await cacheKeys()).length === 0);
  const vault = keyedVault('CacheVault');
  const openVault = async () => {
    await page.setInputFiles('#dir-input', vault);
    await page.waitForFunction(() => /eingelesen in/.test(document.querySelector('#st-left').textContent) && document.querySelector('#vault-name').textContent === 'CacheVault');
    return Number(/\((\d+) unverändert/.exec(await t('#st-left'))?.[1] || 0);
  };
  // Unter file:// verliert Chromium bei reload() gelegentlich frische localStorage-Einträge, deshalb über https (WebCrypto braucht eine sichere Adresse)
  await page.route('https://reader.test/**', r => r.fulfill({ contentType: 'text/html', path: path.join(root, 'dist/obsidian-reader.html') }));
  await page.goto('https://reader.test/');
  await page.setInputFiles('#dir-input', sv);
  await page.waitForSelector('.note-title');
  const restart = async () => { await page.reload(); await page.waitForSelector('#welcome .cache-opt'); };
  await restart();
  check('Schnellstart ist ohne Einstellung an', await page.locator('#welcome .cache-opt input').isChecked());
  check('Erstes Öffnen liest alles', (await openVault()) === 0);
  const total = Number(/^(\d+) Notizen/.exec(await t('#st-left'))[1]);
  // IndexedDB schreibt asynchron
  const cacheBecomes = want => until(async () => (await cacheKeys()).join() === want);
  check('Schnellstart speichert Vault', await cacheBecomes('enc.cache.CacheVault'));
  fs.appendFileSync(path.join(vault, 'Formeln.md'), '\nNEUERINHALT\n');
  await restart();
  const reused = await openVault();
  check('Nach Neustart nur Geändertes gelesen', reused === total - 1);
  if (reused !== total - 1) console.log('  #st-left: ' + await t('#st-left'));
  await page.keyboard.press('Control+Shift+F');
  await page.fill('#search-input', 'NEUERINHALT');
  await page.waitForSelector('.sr');
  check('Geänderter Inhalt ist aktuell', (await t('.sr-title')) === 'Formeln');
  await page.locator('#status [data-storage]').click();
  await page.waitForSelector('#storage:not([hidden])');
  const storage = await t('#storage-body');
  check('Speicherort nennt Vault, Zugriffsart und Schnellstart', ['„CacheVault“', 'Kompatibilitätsmodus', 'Notiztexte und Dateiliste von'].every(s => storage.includes(s)));
  check('Speicherort nennt Ordner im Edge-Profil', storage.includes('https_reader.test_0.indexeddb.leveldb'));
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async s => { window.copiedText = s; } } }));
  await page.locator('#storage-body > ul .copy-path', { hasText: 'indexeddb.leveldb' }).click();
  check('Klick kopiert den vollständigen Pfad', await until(async () => (await page.evaluate(() => window.copiedText)) === '%LOCALAPPDATA%\\Microsoft\\Edge\\User Data\\Default\\IndexedDB\\https_reader.test_0.indexeddb.leveldb'));
  await page.screenshot({ path: path.join(out, 'storage.png') });
  // Alte unverschlüsselte Daten: Anleitung hinter dem Infobutton
  const info = page.getByRole('button', { name: 'Alte unverschlüsselte Daten' });
  const old = page.locator('#old-data');
  check('Anleitung zu alten Daten ist zunächst verborgen', !(await old.isVisible()));
  await info.click();
  check('Infobutton zeigt die Anleitung', await old.isVisible());
  const guide = await old.innerText();
  check('Anleitung nennt Blob-Ordner, Verlauf und gemeinsame Ordner', ['https_reader.test_0.indexeddb.blob', 'edge://history', 'Daten aller Webseiten'].every(s => guide.includes(s)));
  await old.locator('.copy-path', { hasText: 'indexeddb.blob' }).click();
  check('Klick kopiert den Blob-Ordner', await until(async () => (await page.evaluate(() => window.copiedText)) === '%LOCALAPPDATA%\\Microsoft\\Edge\\User Data\\Default\\IndexedDB\\https_reader.test_0.indexeddb.blob'));
  await page.screenshot({ path: path.join(out, 'storage-alt.png') });
  await info.click();
  check('Zweiter Klick verbirgt die Anleitung', !(await old.isVisible()));
  await page.locator('#storage [data-close]').click();
  await page.locator('#ribbon [data-act=about]').click();
  await page.locator('#about .cache-opt input').uncheck();
  check('Ausschalten leert den Zwischenspeicher', await cacheBecomes(''));
  await page.locator('#about [data-close]').click();
  await finish();
}
