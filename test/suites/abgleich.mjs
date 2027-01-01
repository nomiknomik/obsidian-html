// Abgleich bei offener App und beim Schnellstart: Gelöschtes verschwindet aus Anzeige, Tabs, Baum und Suche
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
    // wie in schnell.mjs: kein Handle merken (CI-Chromium stürzt sonst beim Neuladen ab)
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (v, k) { return put.call(this, k === 'lastHandle' || k === 'vaults' ? null : v, k); };
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('AbgleichVault', { create: true });
  });
  const inVault = (fn, arg) => page.evaluate(async ([fn, arg]) => {
    const dir = await window.showDirectoryPicker();
    if (fn === 'remove') return dir.removeEntry(arg);
    const w = await (await dir.getFileHandle(arg[0], { create: true })).createWritable();
    await w.write(arg[1]); await w.close();
  }, [fn, arg]);
  const title = () => page.locator('.note-title').first().textContent();
  const inTree = p => page.locator(`#tree [data-path="${p}"]`).count();
  const tabs = () => page.locator('#tabbar .tab').allTextContents();
  // Rückkehr zum Fenster, z. B. aus Obsidian
  const focus = () => page.evaluate(() => { OR.limits.resync = 0; window.dispatchEvent(new Event('focus')); });

  await page.goto('https://reader.test/');
  await inVault('write', ['obsidian-reader-schluessel.txt', Buffer.alloc(32, 1).toString('base64')]);
  await inVault('write', ['index.md', 'Start [[weg]]']);
  await inVault('write', ['weg.md', 'Nur noch kurz da: Einhorn']);
  await inVault('write', ['spaeter.md', 'x']);
  await page.locator('#btn-open').click();
  await page.waitForSelector('.note-title');
  await page.locator('#tree [data-path="weg.md"]').click({ modifiers: ['Control'] });
  await page.waitForFunction(() => document.querySelector('.note-title')?.textContent === 'weg');
  await page.keyboard.press('Control+Shift+F');
  await page.fill('#search-input', 'Einhorn');
  await page.waitForSelector('.sr');

  await inVault('remove', 'weg.md');
  await focus();
  check('Offene App: Gelöschtes verschwindet aus dem Dateibaum', await until(async () => (await inTree('weg.md')) === 0, 5000));
  check('Offene App: Tab geschlossen, andere Notiz angezeigt', await until(async () => (await title()) === 'index' && !(await tabs()).join().includes('weg'), 5000));
  check('Offene App: kein Suchtreffer mehr', await until(async () => (await page.locator('.sr').count()) === 0, 5000));
  check('Offene App: Link als fehlend markiert', await until(async () => (await page.locator('a.internal-link.unresolved').count()) === 1, 5000));
  await inVault('write', ['neu.md', 'x']);
  await focus();
  check('Offene App: neue Notiz erscheint', await until(async () => (await inTree('neu.md')) === 1, 5000));

  // Schnellstart: gelöscht, während die App zu war
  await page.locator('.pane-tabs [data-tab=files]').click();
  await page.locator('#tree [data-path="spaeter.md"]').click();
  await page.waitForFunction(() => document.querySelector('.note-title')?.textContent === 'spaeter');
  await new Promise(r => setTimeout(r, 1000)); // Zwischenspeicher und Tabs schreiben asynchron
  await inVault('remove', 'spaeter.md');
  await page.reload();
  await page.locator('#btn-open').click();
  await page.waitForFunction(() => /abgeglichen in/.test(document.querySelector('#st-left').textContent));
  check('Schnellstart: Gelöschtes nicht mehr im Baum', (await inTree('spaeter.md')) === 0);
  check('Schnellstart: gelöschte offene Notiz wird ersetzt', await until(async () => (await title()) === 'index' && !(await tabs()).join().includes('spaeter'), 5000));
  check('Keine Fehler: ' + (errors.join(' | ') || 'keine'), errors.length === 0);
  await page.close();
}
