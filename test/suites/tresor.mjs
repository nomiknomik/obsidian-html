// Tresor: auf C: liegt über den Vault-Inhalt nur Verschlüsseltes, der Schlüssel nur im Vault
import path from 'node:path';
import fs from 'node:fs';
import { check, until, root, keyedVault, memoryVaults } from '../lib.mjs';

const KEYFILE = 'obsidian-reader-schluessel.txt';
const KEYPATH = '.obsidian/' + KEYFILE;
const SECRET = /MARKERTEXT|Geheim/; // Notiztext, Datei- und Ordnernamen aus dem Vault

export default async function ({ browser }) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  for (const url of ['https://reader.test/**', 'http://reader.test/**'])
    await page.route(url, r => r.fulfill({ contentType: 'text/html', path: path.join(root, 'dist/obsidian-reader.html') }));
  await page.addInitScript(memoryVaults);
  await page.addInitScript(KEYFILE => {
    localStorage.setItem('or.autoUpdate', 'false');
    // Chromium in der CI stürzt beim Neuladen ab, wenn ein Handle aus dem privaten Testdateisystem gemerkt ist; hier nicht nötig
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (v, k) { return put.call(this, k === 'lastHandle' ? null : v, k); };
    const vault = async () => (await navigator.storage?.getDirectory()).getDirectoryHandle('TresorVault', { create: true });
    window.showDirectoryPicker = vault;
    // Speichern-Dialog: die nutzende Person bleibt im vorgeschlagenen Ordner, oder (Test) wählt einen anderen
    window.showSaveFilePicker = async ({ startIn }) => {
      window.saveDialogs = (window.saveDialogs || 0) + 1;
      const dir = window.saveElsewhere ? await (await navigator.storage.getDirectory()).getDirectoryHandle('Anderswo', { create: true }) : startIn;
      return dir.getFileHandle(KEYFILE, { create: true });
    };
  }, KEYFILE);

  /* Helfer: Vault-Dateien im privaten Testdateisystem */
  const write = (file, text) => page.evaluate(async ([file, text]) => {
    let dir = await window.showDirectoryPicker();
    const parts = file.split('/'), name = parts.pop();
    for (const p of parts) dir = await dir.getDirectoryHandle(p, { create: true });
    const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
    await w.write(text); await w.close();
  }, [file, text]);
  const read = file => page.evaluate(async file => {
    try {
      let dir = await window.showDirectoryPicker();
      const parts = file.split('/'), name = parts.pop();
      for (const p of parts) dir = await dir.getDirectoryHandle(p);
      return await (await (await dir.getFileHandle(name)).getFile()).text();
    } catch { return null; }
  }, file);
  const remove = file => page.evaluate(async file => {
    let dir = await window.showDirectoryPicker();
    const parts = file.split('/'), name = parts.pop();
    for (const p of parts) dir = await dir.getDirectoryHandle(p);
    await dir.removeEntry(name);
  }, file);

  /* Alles, was dauerhaft im Browser liegt, plus die Adresse – als Text */
  const stored = () => page.evaluate(async () => {
    const plain = v => v instanceof Map ? plain([...v]) : ArrayBuffer.isView(v) || v instanceof ArrayBuffer ? new TextDecoder().decode(v)
      : Array.isArray(v) ? v.map(plain) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)])) : v;
    const db = await new Promise(res => { const o = indexedDB.open('obsidian-reader', 1); o.onupgradeneeded = () => o.result.createObjectStore('kv'); o.onsuccess = () => res(o.result); });
    const req = r => new Promise(res => { r.onsuccess = () => res(r.result); });
    const store = () => db.transaction('kv').objectStore('kv');
    const [keys, values] = await Promise.all([req(store().getAllKeys()), req(store().getAll())]);
    db.close();
    return { keys, text: JSON.stringify([Object.entries(localStorage), keys, values.map(plain), decodeURIComponent(location.href)]) };
  });
  const entries = async () => (await stored()).keys.filter(k => !['lastHandle', 'vaults', 'starts'].includes(k)).sort().join();
  const clean = async () => !SECRET.test((await stored()).text);
  const both = 'enc.cache.TresorVault,enc.tabs.TresorVault';
  const becomes = want => until(async () => (await entries()) === want);

  const title = () => page.locator('.note-title').textContent();
  const banner = page.locator('#key-banner');
  const create = () => banner.locator('button', { hasText: 'Schlüsseldatei anlegen' }).click();
  const says = re => until(async () => re.test(await banner.textContent()));
  const open = async () => { await page.locator('#btn-open').click(); await page.waitForSelector('.note-title'); };
  const restart = async () => { await page.reload(); await open(); };
  const goTo = async name => {
    await page.keyboard.press('Control+o');
    await page.fill('#switcher-input', name);
    await page.keyboard.press('Enter');
    await page.waitForFunction(n => document.querySelector('.note-title')?.textContent === n, name);
  };
  const status = () => page.locator('#st-left').textContent();

  await page.goto('https://reader.test/');
  await write('index.md', 'Start mit [[Geheimnotiz]] MARKERTEXT');
  await write('Geheimordner/Geheimnotiz.md', 'Nur hier: MARKERTEXT');
  await write('.obsidian/bookmarks.json', '{"items":[{"type":"file","path":"Geheimordner/Geheimnotiz.md"}]}');

  /* Ohne Schlüsseldatei: lesen ja, speichern nein */
  await open();
  await goTo('Geheimnotiz');
  check('Ohne Schlüssel: Hinweis mit „Schlüsseldatei anlegen“', await banner.isVisible());
  check('Ohne Schlüssel: nichts über den Inhalt gespeichert', (await entries()) === '' && await clean());
  check('Adresse enthält nur eine Nummer', /#\/\d+$/.test(page.url()));
  await page.locator('#btn-back').click();
  check('Zurück funktioniert mit Nummern', await until(async () => (await title()) === 'index'));
  await page.locator('#btn-fwd').click();
  await until(async () => (await title()) === 'Geheimnotiz');
  await page.locator('#ribbon [data-act=reload]').click();
  await page.waitForFunction(() => /eingelesen in/.test(document.querySelector('#st-left').textContent));
  check('Ohne Schlüssel: Tabs gelten in der laufenden Sitzung', (await title()) === 'Geheimnotiz');

  /* Anlegen */
  await create();
  check('Schlüsseldatei liegt in .obsidian (32 Byte)', await until(async () => Buffer.from((await read(KEYPATH)) || '', 'base64').length === 32));
  check('Nach dem Anlegen verschwindet der Hinweis', await until(async () => await banner.isHidden()));
  check('Mit Schlüssel: Schnellstart ist ohne Einstellung an und speichert', await becomes(both));
  check('Mit Schlüssel: weder Text noch Namen lesbar gespeichert', await clean());
  await page.locator('#ribbon [data-act=reload]').click();
  await page.waitForFunction(() => /eingelesen in/.test(document.querySelector('#st-left').textContent));
  check('Schlüsseldatei fehlt im Dateibaum', await page.locator(`#tree .tree-item[data-path="${KEYFILE}"]`).count() === 0 && await page.locator('#tree .tree-item[data-path="index.md"]').count() === 1);
  await page.locator('#status [data-storage]').click();
  await page.waitForSelector('#storage:not([hidden])');
  const storage = await page.locator('#storage-body').textContent();
  check('„Wo liegen meine Daten?“ nennt Verschlüsselung, Ausnahmen, Schlüsselort', ['Verschlüsselt', 'Nicht verschlüsselt', KEYFILE, 'Browserverlauf'].every(s => storage.includes(s)));
  await page.locator('#storage [data-close]').click();

  /* Einstellungen: in der Schlüsseldatei, gelten auch ohne Browser-Speicher (anderer Rechner) */
  const keyBefore = (await read(KEYPATH)).split('\n')[0];
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  await page.locator('#ribbon [data-act=theme]').click();
  await page.selectOption('#tree-sort', 'name-desc');
  check('Einstellungen stehen hinter dem unveränderten Schlüssel', await until(async () => {
    const [key, json] = (await read(KEYPATH) || '').split('\n');
    return key === keyBefore && /"theme":"light"/.test(json) && /"sortTree":"name-desc"/.test(json);
  }));
  await page.evaluate(() => { localStorage.removeItem('or.theme'); localStorage.removeItem('or.sort.tree'); });
  await restart();
  check('Ohne Browser-Speicher gelten die Einstellungen aus der Datei', await until(async () => (await theme()) === 'light' && (await page.locator('#tree-sort').inputValue()) === 'name-desc'));
  check('Mit Einstellungen in der Datei: Speicher bleibt lesbar', await becomes(both) && await banner.isHidden());

  /* Aufgeklappte Ordner überstehen den Neustart, auch ohne Browser-Tabs */
  const folder = page.locator('#tree .tree-folder[data-folder="Geheimordner"]');
  await page.locator('#collapse-all').click();
  await folder.locator(':scope > .tree-item').click();
  check('Aufgeklappter Ordner steht in der Schlüsseldatei', await until(async () => /"folders":\["Geheimordner"\]/.test(await read(KEYPATH) || '')));
  check('Ordnername im Browser nicht lesbar gespeichert', await clean());
  await restart();
  check('Ordner ist nach dem Neustart aufgeklappt', await until(async () => /open/.test(await folder.getAttribute('class'))));
  check('Diagnose-Log: Start-Zähler, ohne Namen', await until(async () => {
    const log = await page.evaluate(() => OR.log.text());
    return /Start Nr\. \d+/.test(log) && !/Geheim|TresorVault/.test(log);
  }));

  /* Pfad aus der Verknüpfung */
  const linked = await context.newPage();
  linked.on('pageerror', e => errors.push(e.message));
  await linked.route('https://reader.test/**', r => r.fulfill({ contentType: 'text/html', path: path.join(root, 'dist/obsidian-reader.html') }));
  await linked.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.copied = t; } } });
    window.showDirectoryPicker = async () => { throw new DOMException('zu', 'AbortError'); };
  });
  await linked.goto('https://reader.test/#vault=H:\\Mein%20Vault');
  await linked.waitForSelector('#path-hint:not([hidden])');
  await linked.locator('#btn-open').click();
  check('Pfad aus der Adresse wird beim Öffnen kopiert und aus der Adresse entfernt',
    await until(async () => (await linked.evaluate(() => window.copied)) === 'H:\\Mein Vault') && !linked.url().includes('vault='));
  await linked.close();

  /* Neustart: aus dem verschlüsselten Speicher, mit den Tabs */
  await page.reload();
  await page.locator('#btn-open').click();
  await page.waitForSelector('.note-title');
  check('Neustart zeigt den Vault aus dem verschlüsselten Speicher', (await status()).includes('aus dem Zwischenspeicher') || (await status()).includes('abgeglichen'));
  check('Neustart öffnet die zuletzt geöffnete Notiz', (await title()) === 'Geheimnotiz');

  /* Ausgetauschter Schlüssel: verwerfen, normal einlesen, neu speichern */
  await write(KEYPATH, Buffer.alloc(32, 7).toString('base64'));
  await restart();
  check('Falscher Schlüssel: normal eingelesen', (await status()).includes('eingelesen in'));
  check('Falscher Schlüssel: neu gespeichert', await becomes(both));
  await restart();
  check('Neuer Speicher ist mit dem neuen Schlüssel lesbar', (await status()).includes('aus dem Zwischenspeicher') || (await status()).includes('abgeglichen'));

  /* Gelöschter Schlüssel */
  await remove(KEYPATH);
  await restart();
  check('Gelöschter Schlüssel: alter Speicher verworfen, Hinweis', await becomes('') && await banner.isVisible());

  /* Schlüsseldatei aus V1.11/1.12 im Wurzelordner */
  const old = Buffer.alloc(32, 5).toString('base64');
  await write(KEYFILE, old);
  await restart();
  check('Schlüsseldatei im Wurzelordner gilt weiter', await becomes(both) && await banner.isHidden());
  await write(KEYPATH, old); // in den Ordner .obsidian verschoben
  await remove(KEYFILE);
  await restart();
  check('Nach .obsidian verschoben: Speicher bleibt lesbar', (await status()).includes('aus dem Zwischenspeicher') || (await status()).includes('abgeglichen'));
  await write(KEYFILE, Buffer.alloc(32, 6).toString('base64'));
  await restart();
  check('Liegt in beiden Ordnern eine: die in .obsidian gilt', (await status()).includes('aus dem Zwischenspeicher') || (await status()).includes('abgeglichen'));
  await remove(KEYFILE);
  await remove(KEYPATH);
  await restart();

  /* Vorhandene oder falsch abgelegte Dateien */
  await write(KEYPATH, 'kein Schlüssel');
  await restart();
  check('Unbrauchbare Schlüsseldatei wird nicht ersetzt', await says(/nicht ersetzt/) && await banner.locator('#key-create').isHidden() && (await read(KEYPATH)) === 'kein Schlüssel' && (await entries()) === '');
  await remove(KEYPATH);
  await restart();
  const other = Buffer.alloc(32, 9).toString('base64');
  await write(KEYPATH, other); // z. B. von einem anderen Rechner angelegt, während die App offen ist
  await create();
  check('Vorhandene Schlüsseldatei wird verwendet, ohne Speichern-Dialog', await becomes(both) && (await read(KEYPATH)).split('\n')[0] === other && !(await page.evaluate(() => window.saveDialogs)));
  await remove(KEYPATH);
  await restart();
  await page.evaluate(() => { window.saveElsewhere = true; });
  await create();
  check('Außerhalb des Vaults gespeichert: Hinweis, nichts gespeichert', await says(/\.obsidian/) && (await entries()) === '');

  /* Altbestand früherer Versionen */
  await write(KEYPATH, other);
  await page.evaluate(async () => {
    localStorage.setItem('or.tabs.TresorVault', '{"tabs":["Geheimordner/Geheimnotiz.md"],"active":0}');
    localStorage.setItem('or.last.TresorVault', '"Geheimordner/Geheimnotiz.md"');
    await OR.idb.set('cache.TresorVault', { files: [['Geheimordner/Geheimnotiz.md']], notes: new Map(), bookmarks: [] });
  });
  await page.reload();
  await page.waitForSelector('#btn-open');
  check('Klartext-Einträge sind gleich nach dem Start weg', await until(clean));
  await open();
  check('Alte Tabs werden mit Schlüssel übernommen', (await title()) === 'Geheimnotiz' && await becomes(both) && await clean());

  /* Netzlaufwerk weg: nichts ist mehr lesbar – das ist kein gelöschter Schlüssel */
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('offline')) return;
    const gone = () => Promise.reject(new DOMException('weg', 'NotFoundError'));
    FileSystemDirectoryHandle.prototype.getFileHandle = gone;
    FileSystemDirectoryHandle.prototype.getDirectoryHandle = function (name) { return name === 'TresorVault' ? Promise.resolve(window.offlineVault) : gone(); };
    FileSystemDirectoryHandle.prototype.entries = () => ({ next: gone, [Symbol.asyncIterator]() { return this; } });
    window.showDirectoryPicker = async () => ({ name: 'TresorVault', kind: 'directory', getFileHandle: gone, getDirectoryHandle: gone, entries: () => ({ next: gone }) });
  });
  await page.evaluate(() => sessionStorage.setItem('offline', '1'));
  await page.reload();
  await page.locator('#btn-open').click();
  await page.waitForFunction(() => /abgebrochen/.test(document.querySelector('#st-left').textContent));
  check('Laufwerk nicht erreichbar: Speicher bleibt erhalten', (await entries()) === both);
  await page.evaluate(() => sessionStorage.removeItem('offline'));
  await restart();

  /* Rohe HTML-Links in Notizen dürfen keinen Pfad in die Adresse bringen */
  await write('Link.md', '<a href="Geheimordner/Geheimnotiz">roh</a>');
  await page.locator('#ribbon [data-act=reload]').click();
  await page.locator('#tree .tree-item[data-path="Link.md"]').click();
  await page.locator('.note-body a', { hasText: 'roh' }).click();
  await page.waitForTimeout(300); // es darf nichts passieren
  check('Roher HTML-Link ändert die Adresse nicht', /^https:\/\/reader\.test\/(#\/\d+)?$/.test(page.url()));
  await remove('Link.md');
  await restart();

  /* Der frühere Schalter „Schnellstart aus“ zählt nicht mehr */
  await page.evaluate(() => { localStorage.setItem('or.cache', 'false'); return OR.idb.del('enc.cache.TresorVault'); });
  await restart();
  check('Früher ausgeschaltet: speichert trotzdem', await becomes(both));

  /* Ohne WebCrypto (unsichere Adresse) */
  const insecure = await context.newPage();
  insecure.on('pageerror', e => errors.push(e.message));
  await insecure.route('http://reader.test/**', r => r.fulfill({ contentType: 'text/html', path: path.join(root, 'dist/obsidian-reader.html') }));
  await insecure.goto('http://reader.test/');
  await insecure.setInputFiles('#dir-input', path.join(root, 'test/sample-vault'));
  await insecure.waitForSelector('.note-title');
  const leftovers = await insecure.evaluate(async () => (await OR.idb.keys()).filter(k => k !== 'starts').length + Object.keys(localStorage).filter(k => /tabs|last\./.test(k)).length);
  check('Ohne WebCrypto wird nichts Inhaltsbezogenes gespeichert', leftovers === 0 && await insecure.locator('#key-banner').isHidden());
  await insecure.close();

  /* Kompatibilitätsmodus: Schlüsseldatei herunterladen und selbst ablegen */
  const compat = await context.newPage();
  compat.on('pageerror', e => errors.push(e.message));
  await compat.goto('file://' + path.join(root, 'dist/obsidian-reader.html'));
  await compat.setInputFiles('#dir-input', path.join(root, 'test/sample-vault'));
  await compat.waitForSelector('.note-title');
  const download = compat.waitForEvent('download', { timeout: 5000 }).catch(() => null);
  await compat.locator('#key-banner button', { hasText: 'Schlüsseldatei anlegen' }).click();
  const file = await download;
  const content = file ? fs.readFileSync(await file.path(), 'utf8') : '';
  check('Kompatibilitätsmodus: Download der Schlüsseldatei', file?.suggestedFilename() === KEYFILE && Buffer.from(content, 'base64').length === 32);
  await compat.close();

  /* Kompatibilitätsmodus: Schlüsseldatei wird in .obsidian und (alt) im Wurzelordner gefunden */
  const legacyVault = path.join(path.dirname(keyedVault('AltVault')), 'AltVault');
  fs.renameSync(path.join(legacyVault, KEYPATH), path.join(legacyVault, KEYFILE));
  for (const [where, dir] of [['.obsidian', keyedVault('NeuVault')], ['Wurzelordner', legacyVault]]) {
    const p = await context.newPage();
    p.on('pageerror', e => errors.push(e.message));
    await p.goto('file://' + path.join(root, 'dist/obsidian-reader.html'));
    await p.setInputFiles('#dir-input', dir);
    await p.waitForSelector('.note-title');
    check(`Kompatibilitätsmodus: Schlüsseldatei in ${where} wird gefunden`, await until(async () => (await p.evaluate(() => OR.idb.keys())).some(k => k.startsWith('enc.'))) && await p.locator('#key-banner').isHidden());
    await p.close();
  }

  check('Keine Fehler: ' + (errors.join(' | ') || 'keine'), errors.length === 0);
  await context.close();
}
