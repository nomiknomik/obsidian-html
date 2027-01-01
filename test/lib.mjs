// Gemeinsames für alle Smoke-Test-Suiten
import path from 'node:path';
import fs from 'node:fs';

export const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
export const out = path.join(root, 'test/out'); fs.mkdirSync(out, { recursive: true });
export const sv = path.join(root, 'test/sample-vault');
export const appFile = 'file://' + path.join(root, 'dist/obsidian-reader.html');
export const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version;

export const result = { failed: 0 };
export const check = (name, ok) => { console.log((ok ? '✓ ' : '✗ ') + name); if (!ok) result.failed++; };

// Kopie des Beispiel-Vaults mit Schlüsseldatei (test/out ist nicht eingecheckt)
export const keyedVault = name => {
  const dir = path.join(fs.mkdtempSync(path.join(out, 'vault-')), name);
  fs.cpSync(sv, dir, { recursive: true, preserveTimestamps: true });
  fs.writeFileSync(path.join(dir, '.obsidian/obsidian-reader-schluessel.txt'), Buffer.alloc(32, 1).toString('base64'));
  return dir;
};

// Init-Skript: Die Liste der Ordner-Handles (vaults) bleibt im Arbeitsspeicher. Chromium in der CI stürzt ab,
// wenn Handles aus dem privaten Testdateisystem gemerkt und wieder gelesen werden.
export const memoryVaults = () => {
  let list;
  const { put, get } = IDBObjectStore.prototype;
  IDBObjectStore.prototype.put = function (v, k) {
    if (k !== 'vaults') return put.call(this, v, k);
    list = v;
    return put.call(this, null, k);
  };
  IDBObjectStore.prototype.get = function (k) {
    const r = get.call(this, k);
    if (k === 'vaults') Object.defineProperty(r, 'result', { get: () => list });
    return r;
  };
};

// Wartet, bis die Bedingung zutrifft (statt fester Wartezeiten)
export const until = async (cond, timeout = 10000) => {
  for (const end = Date.now() + timeout; ;) {
    if (await cond()) return true;
    if (Date.now() > end) return false;
    await new Promise(r => setTimeout(r, 50));
  }
};

// Öffnet die HTML-Datei mit dem Beispiel-Vault; finish() prüft Netzwerk und Fehler
export async function openReader(browser) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, serviceWorkers: 'block' });
  const problems = [], requests = [];
  page.on('console', m => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', e => problems.push('pageerror: ' + e.message));
  page.on('dialog', d => { problems.push('dialog (XSS!): ' + d.message()); d.dismiss(); });
  page.on('request', r => { if (!/^(file|blob|data):|^https:\/\/reader\.test\/$/.test(r.url())) requests.push(r.url()); });
  await page.addInitScript(() => localStorage.setItem('or.autoUpdate', 'false'));
  await page.goto(appFile);
  await page.setInputFiles('#dir-input', sv);
  await page.waitForSelector('.note-title');
  const t = s => page.locator(s).first().textContent();
  const openNote = async name => {
    await page.keyboard.press('Control+o');
    await page.fill('#switcher-input', name);
    await page.keyboard.press('Enter');
    await page.waitForFunction(n => document.querySelector('.note-title')?.textContent.toLowerCase() === n.toLowerCase(), name);
  };
  // Die Suche ist entprellt: ein Marker verschwindet erst, wenn neu gerendert wurde
  const freshResults = async act => {
    await page.evaluate(() => document.querySelector('#search-results').append(Object.assign(document.createElement('i'), { className: 'stale' })));
    await act();
    await page.waitForFunction(() => !document.querySelector('#search-results .stale'));
  };
  const search = q => freshResults(() => page.fill('#search-input', q));
  const finish = async () => {
    check('Keine Netzwerk-Requests: ' + (requests.join(', ') || 'keine'), requests.length === 0);
    const real = problems.filter(p => !/Content Security Policy|ERR_BLOCKED/.test(p));
    check('Keine Fehler/Dialoge: ' + (real.join(' | ') || 'keine') + ` (${problems.length - real.length} von CSP geblockt)`, real.length === 0);
    await page.close();
  };
  return { page, t, openNote, freshResults, search, finish };
}
