// Smoke-Test: lädt den Beispiel-Vault im Kompatibilitätsmodus und prüft Kernfunktionen
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import path from 'node:path';
import fs from 'node:fs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.join(root, 'test/out'); fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const problems = [], requests = [];
page.on('console', m => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', e => problems.push('pageerror: ' + e.message));
page.on('dialog', d => { problems.push('dialog (XSS!): ' + d.message()); d.dismiss(); });
page.on('request', r => { if (!/^(file|blob|data):/.test(r.url())) requests.push(r.url()); });

let failed = 0;
const check = (name, ok) => { console.log((ok ? '✓ ' : '✗ ') + name); if (!ok) failed++; };

// Änderungsdaten für Sortiertest festlegen
const sv = path.join(root, 'test/sample-vault');
fs.utimesSync(path.join(sv, 'Besprechung 2026-12-01.md'), new Date('2026-01-01'), new Date('2026-01-01'));
fs.utimesSync(path.join(sv, 'Referenzen.md'), new Date('2026-06-01'), new Date('2026-06-01'));
fs.utimesSync(path.join(sv, 'Formeln.md'), new Date('2025-01-01'), new Date('2025-01-01'));
fs.utimesSync(path.join(sv, 'Willkommen.md'), new Date('2026-12-01'), new Date('2026-12-01'));
await page.addInitScript(() => localStorage.setItem('or.autoUpdate', 'false'));
await page.goto('file://' + path.join(root, 'dist/obsidian-reader.html'));
await page.setInputFiles('#dir-input', path.join(root, 'test/sample-vault'));
await page.waitForSelector('.note-title');
const t = s => page.locator(s).first().textContent();

check('Startnotiz Willkommen geöffnet', (await t('.note-title')) === 'Willkommen');
check('.obsidian ignoriert', !(await page.locator('#tree').textContent()).includes('.obsidian'));
check('Frontmatter-Eigenschaften', await page.locator('.properties dt').count() >= 3);
check('Wikilink aufgelöst', await page.locator('a.internal-link[data-target="Projekte/Projekt Alpha.md"]').count() > 0);
check('Fehlender Link markiert', await page.locator('a.internal-link.unresolved').count() === 1);
const tags = await page.locator('.note-body a.tag').allTextContents();
check('Tags erkannt: ' + tags.join(' '), tags.join(' ') === '#wichtig #projekt/alpha');
check('Kein Tag aus Code', !(await page.locator('.note-body pre').textContent()).includes('#keintag') === false && await page.locator('pre a').count() === 0);
check('Highlight', await page.locator('.note-body mark').count() === 1);
check('Kommentar unsichtbar', !(await page.locator('.note-body').textContent()).includes('Kommentar ist'));
check('Callouts (2, einer eingeklappt)', await page.locator('.callout').count() === 2 && await page.locator('.callout.folded').count() === 1);
await page.waitForFunction(() => [...document.querySelectorAll('.note-body img')].every(i => i.complete));
check('Bilder geladen und dekodiert (2)', await page.locator('.note-body img[src^="blob:"]').evaluateAll(a => a.filter(i => i.naturalWidth > 0).length) === 2);
check('Externes Bild blockiert', await page.locator('.blocked-image').count() === 1);
check('PDF eingebettet', await page.locator('iframe.pdf-embed[src^="blob:"]').count() === 1);
check('Transklusion nur Abschnitt Ziele', (await page.locator('.note-embed').textContent()).includes('Datenschutz') && !(await page.locator('.note-embed').textContent()).includes('Nicht Teil'));
check('Block-ID ausgeblendet', !(await page.locator('.note-embed').textContent()).includes('^block1'));
check('Kein Script/onclick', await page.locator('.note-body script, .note-body [onclick], .note-body [onerror]').count() === 0);
check('Tabelle mit Wikilink-Alias', (await page.locator('.note-body td a.internal-link').textContent()) === 'Beta-Alias');
check('Rückverweise vorhanden', await page.locator('#backlinks .link-item').count() >= 1);
check('Gliederung', await page.locator('#outline div').count() >= 3);
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(out, 'note.png') });

// Navigation
await page.locator('a.internal-link[data-target="Projekte/Projekt Alpha.md"]').first().click();
await page.waitForFunction(() => document.querySelector('.note-title')?.textContent === 'Projekt Alpha');
check('Navigation per Wikilink', true);
await page.goBack();
await page.waitForFunction(() => document.querySelector('.note-title')?.textContent === 'Willkommen');
check('Zurück-Navigation', true);

// Suche (Tippfehler + ohne Umlaut)
await page.keyboard.press('Control+Shift+F');
await page.fill('#search-input', 'elektrofysiologie');
await page.waitForSelector('.sr');
check('Tippfehler-Suche findet Altes Projekt', (await t('.sr-title')) === 'Altes Projekt');
await page.fill('#search-input', 'mueller');
await page.fill('#search-input', 'muller schafer');
await page.waitForFunction(() => document.querySelector('.sr-title')?.textContent === 'Besprechung 2026-12-01');
check('Umlaut-tolerante Suche', true);
await page.fill('#search-input', 'tag:#projekt');
await page.waitForTimeout(300);
check('Tag-Suche (inkl. Untertags)', await page.locator('.sr').count() === 2);
await page.fill('#search-input', 'projekt -beta path:archiv');
await page.waitForTimeout(300);
check('Operatoren path/-', await page.locator('.sr').count() === 1);
const titlesFor = async q => { await page.fill('#search-input', q); await page.waitForTimeout(250); return (await page.locator('.sr-title').allTextContents()).sort().join('|'); };
for (const [q, want] of [
  ['file:alpha', 'Projekt Alpha'],
  ['datenschutz OR elektrophysiologie', 'Altes Projekt|Projekt Beta'],
  ['line:(müller schäfer)', 'Besprechung 2026-12-01'],
  ['task-todo:offen', 'Willkommen'],
  ['task-done:offen', ''],
  ['[status:aktiv]', 'Projekt Alpha'],
  ['/ziel (eins|zwei)/', 'Projekt Beta'],
  ['section:(ziele datenschutz)', 'Projekt Beta'],
  ['(alpha OR beta) -file:projekt path:projekte', ''],
  ['match-case:Altes', 'Altes Projekt|Projekt Alpha'],
  ['match-case:altes', ''],
]) check(`Suche ${q} → ${want || '(nichts)'}`, (await titlesFor(q)) === want);
await page.screenshot({ path: path.join(out, 'search.png') });

// Schnellwechsler mit Alias
await page.keyboard.press('Control+o');
await page.fill('#switcher-input', 'startseite');
check('Schnellwechsler findet Alias', (await page.locator('.sw').first().textContent()).includes('Willkommen'));
await page.fill('#switcher-input', 'prjbeta');
await page.keyboard.press('Enter');
await page.waitForFunction(() => document.querySelector('.note-title')?.textContent === 'Projekt Beta');
check('Schnellwechsler fuzzy + Enter', true);

// Graph
check('Lokaler Graph gezeichnet', await page.evaluate(() => { const c = document.querySelector('#local-graph'); return c.width > 100 && c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(x => x > 0); }));
await page.keyboard.press('Control+g');
await page.waitForSelector('.graph-view canvas');
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(out, 'graph.png') });
check('Globaler Graph', true);

// Bild-/PDF-Datei direkt öffnen
await page.locator('#ribbon [data-act=files]').click();
await page.locator('.tree-folder[data-folder="Anhaenge"] > .tree-item').click();
await page.locator('.tree-item[data-path="Anhaenge/diagramm.png"]').click();
await page.waitForSelector('.viewer img[src^="blob:"]');
check('Bild im Viewer', true);

// Fußnoten + Block-Referenzen
await page.keyboard.press('Control+o');
await page.fill('#switcher-input', 'referenzen');
await page.keyboard.press('Enter');
await page.waitForFunction(() => document.querySelector('.note-title')?.textContent === 'Referenzen');
check('Fußnoten gerendert', await page.locator('.note-body .footnotes li').count() === 2);
const blk = await page.locator('.note-embed').textContent();
check('Block-Embed zeigt nur ^block1', blk.includes('Sicherheit') && !blk.includes('Datenschutz'));
await page.locator('.note-body a.internal-link[data-sub="^block1"]').first().click();
await page.waitForFunction(() => document.querySelector('.note-title')?.textContent === 'Projekt Beta');
check('Block-Link springt zum Block', await page.locator('.flash').count() === 1);

// Sortierung
const rootFiles = () => page.$$eval('#tree > .tree-item', els => els.map(e => e.textContent));
check('Sortierung Name A–Z', (await rootFiles()).join('|') === 'Besprechung 2026-12-01|Formeln|Referenzen|Willkommen');
await page.selectOption('#tree-sort', 'mtime-desc');
await page.waitForTimeout(200);
check('Sortierung Geändert neu→alt', (await rootFiles()).join('|') === 'Willkommen|Referenzen|Besprechung 2026-12-01|Formeln');
await page.selectOption('#tree-sort', 'name-desc');
await page.waitForTimeout(200);
check('Sortierung Name Z–A', (await rootFiles()).join('|') === 'Willkommen|Referenzen|Formeln|Besprechung 2026-12-01' && (await page.$$eval('#tree > .tree-folder', e => e[0].dataset.folder)) === 'Projekte');
await page.selectOption('#tree-sort', 'name-asc');
await page.locator('#ribbon [data-act=search]').click();
await page.fill('#search-input', 'projekt');
await page.selectOption('#search-sort', 'name-asc');
await page.waitForTimeout(300);
const titles = await page.locator('.sr-title').allTextContents();
check('Suchtreffer nach Name sortiert', titles.join('|') === [...titles].sort((a, b) => a.localeCompare(b, 'de')).join('|') && titles.length >= 3);

// Formeln
await page.keyboard.press('Control+o');
await page.fill('#switcher-input', 'formeln');
await page.keyboard.press('Enter');
await page.waitForFunction(() => document.querySelector('.note-title')?.textContent === 'Formeln');
check('KaTeX inline + Block', await page.locator('.note-body .katex').count() === 2 && await page.locator('.note-body .katex-display').count() === 1);
check('Dollar-Preise bleiben Text', (await page.locator('.note-body').textContent()).includes('5$ bis 10$'));
await page.screenshot({ path: path.join(out, 'formeln.png') });

// Mermaid-Diagramme
const openNote = async name => {
  await page.keyboard.press('Control+o');
  await page.fill('#switcher-input', name);
  await page.keyboard.press('Enter');
  await page.waitForFunction(n => document.querySelector('.note-title')?.textContent === n, name);
};
check('Mermaid ohne Diagramm nicht ausgeführt', await page.evaluate(() => typeof window.mermaid) === 'undefined');
const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
check('CSP ohne unsafe-eval und Skript nur per Hash', !csp.includes('unsafe-eval') && /script-src( 'sha256-[^']+')+;/.test(csp));
await openNote('Diagramme');
await page.locator('.note-body .mermaid-error').waitFor();
await page.waitForFunction(() => document.querySelectorAll('.note-body .mermaid-box > svg').length >= 12, null, { timeout: 30000 });
check('Diagramme als SVG sichtbar (9 Typen, breit, Callout)', await page.locator('.note-body .mermaid-box > svg').count() === 12);
check('Diagramm im Callout', await page.locator('.callout .mermaid-box > svg').isVisible());
check('Fehlerhaftes Diagramm: Hinweis und Quelltext', (await t('.mermaid-error')).includes('Diagramm konnte nicht dargestellt werden') && (await t('.mermaid-error pre')).includes('A[ohne Ende --> B'));
check('Rest der Notiz normal', (await page.locator('.note-body').textContent()).includes('Text nach den Diagrammen.'));
check('Keine Reste außerhalb der Notiz', await page.evaluate(() => [...document.body.children].every(e => !/^d?mermaid/.test(e.id) || e.id === 'mermaid-src')));
check('Kein Link/Skript aus dem Diagramm', await page.locator('.mermaid-box [href^="http"], .mermaid-box [*|href^="http"], .mermaid-box script, .mermaid-box [onerror], .mermaid-box [onclick]').count() === 0);
const wide = await page.evaluate(() => { const v = document.querySelector('#view'); const b = [...document.querySelectorAll('.mermaid-box')][9]; return { page: v.scrollWidth <= v.clientWidth, scroll: b.scrollWidth > b.clientWidth, h: b.querySelector('svg').getBoundingClientRect().height }; });
check('Breites Diagramm rollt, Seitenlayout bleibt', wide.page && wide.scroll);
const nodeFill = () => page.locator('.mermaid-box .node rect').first().evaluate(e => getComputedStyle(e).fill);
const darkFill = await nodeFill();
await page.screenshot({ path: path.join(out, 'mermaid-dark.png') });
await page.locator('#ribbon [data-act=theme]').click(); // hell
await page.waitForFunction(() => document.querySelectorAll('.mermaid-box[data-drawn=light] > svg').length === 12, null, { timeout: 30000 });
check('Designwechsel zeichnet neu', await nodeFill() !== darkFill);
await page.screenshot({ path: path.join(out, 'mermaid-light.png') });
await page.locator('#ribbon [data-act=theme]').click(); // automatisch
await page.locator('#ribbon [data-act=theme]').click(); // dunkel
await openNote('Einbettung');
await page.locator('.note-embed .mermaid-box > svg').waitFor();
check('Diagramm in eingebetteter Notiz', true);

// Lesezeichen
await page.locator('.pane-tabs [data-tab=bookmarks]').click();
check('Lesezeichen aus bookmarks.json', await page.locator('#bookmarks .link-item').count() === 3 && await page.locator('#bookmarks .bm-group').count() === 1);
await page.locator('#bookmarks .link-item', { hasText: 'Transklusion' }).click();
await page.waitForFunction(() => document.querySelector('.note-title')?.textContent === 'Willkommen');
check('Lesezeichen mit Überschrift öffnet Notiz', true);

// Tabs
const tabCount = () => page.locator('#tabbar .tab').count();
const before = await tabCount();
await page.locator('.note-body a.internal-link[data-target="Projekte/Projekt Alpha.md"]').first().click({ modifiers: ['Control'] });
await page.waitForFunction(() => document.querySelector('.note-title')?.textContent === 'Projekt Alpha');
check('Strg+Klick öffnet neuen Tab', await tabCount() === before + 1 && (await page.locator('#tabbar .tab.active').textContent()).startsWith('Projekt Alpha'));
await page.keyboard.press('Alt+1');
await page.waitForFunction(() => document.querySelector('.note-title')?.textContent === 'Willkommen');
check('Alt+1 wechselt zu Tab 1', true);
await page.locator('#tabbar .tab').nth(1).locator('.tab-x').click();
check('Tab schließen', await tabCount() === before);
const stored = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('or.tabs.')).length);
check('Tabs werden gespeichert', stored === 1);

// Version + Schnellstart-Zwischenspeicher
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version;
check('Versionsanzeige in der Statusleiste', (await t('#st-version')) === 'v' + version);
const cacheKeys = () => page.evaluate(() => new Promise(res => { const o = indexedDB.open('obsidian-reader', 1); o.onupgradeneeded = () => o.result.createObjectStore('kv'); o.onsuccess = () => { const r = o.result.transaction('kv').objectStore('kv').getAllKeys(); r.onsuccess = () => { o.result.close(); res(r.result.filter(k => k.startsWith('cache.'))); }; }; }));
check('Ohne Schnellstart nichts gespeichert', (await cacheKeys()).length === 0);
const vault = path.join(fs.mkdtempSync(path.join(out, 'vault-')), 'CacheVault'); // test/out ist nicht eingecheckt
fs.cpSync(sv, vault, { recursive: true, preserveTimestamps: true });
const openVault = async () => {
  await page.setInputFiles('#dir-input', vault);
  await page.waitForFunction(() => /eingelesen in/.test(document.querySelector('#st-left').textContent) && document.querySelector('#vault-name').textContent === 'CacheVault');
  return Number(/\((\d+) unverändert/.exec(await t('#st-left'))?.[1] || 0);
};
const restart = async () => { await page.reload(); await page.waitForSelector('#welcome .cache-opt'); };
await restart();
await page.locator('#welcome .cache-opt input').check();
check('Erstes Öffnen liest alles', (await openVault()) === 0);
const total = Number(/^(\d+) Notizen/.exec(await t('#st-left'))[1]);
// IndexedDB schreibt asynchron: auf den Zielzustand warten statt fest zu schlafen
const cacheBecomes = async want => { for (const end = Date.now() + 10000; Date.now() < end; await page.waitForTimeout(50)) if ((await cacheKeys()).join() === want) return true; return false; };
check('Schnellstart speichert Vault', await cacheBecomes('cache.CacheVault'));
fs.appendFileSync(path.join(vault, 'Formeln.md'), '\nNEUERINHALT\n');
await restart();
const reused = await openVault();
check('Nach Neustart nur Geändertes gelesen', reused === total - 1);
if (reused !== total - 1) console.log('  #st-left: ' + await t('#st-left'));
await page.keyboard.press('Control+Shift+F');
await page.fill('#search-input', 'NEUERINHALT');
await page.waitForSelector('.sr');
check('Geänderter Inhalt ist aktuell', (await t('.sr-title')) === 'Formeln');
await page.locator('#ribbon [data-act=about]').click();
await page.locator('#about .cache-opt input').uncheck();
check('Ausschalten leert den Zwischenspeicher', await cacheBecomes(''));
await page.locator('#about [data-close]').click();

check('Keine Netzwerk-Requests: ' + (requests.join(', ') || 'keine'), requests.length === 0);
const real = problems.filter(p => !/Content Security Policy|ERR_BLOCKED/.test(p));
check('Keine Fehler/Dialoge: ' + (real.join(' | ') || 'keine') + ` (${problems.length - real.length} von CSP geblockt)`, real.length === 0);
// PWA über lokalen Webserver (wie GitHub Pages)
{
  const http = await import('node:http');
  const types = { html: 'text/html', js: 'text/javascript', json: 'application/json', webmanifest: 'application/manifest+json', png: 'image/png' };
  const srv = http.createServer((req, res) => {
    const f = path.join(root, 'dist', decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/$/, '/index.html'));
    if (!f.startsWith(path.join(root, 'dist')) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': types[f.split('.').pop()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  }).listen(0);
  const port = srv.address().port;
  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  const errs = []; p2.on('pageerror', e => errs.push(e.message)); p2.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p2.goto(`http://localhost:${port}/`);
  const sw = await p2.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
  check('Service Worker aktiv (offline nutzbar)', sw);
  const man = await p2.evaluate(async () => (await (await fetch(document.querySelector('link[rel=manifest]').href)).json()).display);
  check('Manifest installierbar (standalone)', man === 'standalone');
  await ctx.setOffline(true);
  await p2.reload();
  check('Lädt offline aus dem Cache', (await p2.locator('#btn-open').count()) === 1);
  check('Keine Fehler in Web-Version: ' + (errs.join(' | ') || 'keine'), errs.filter(e => !/Failed to fetch|ERR_INTERNET_DISCONNECTED/.test(e)).length === 0);
  await ctx.close(); srv.close();
}
// Update per Klick auf die Version (Web-App über localhost: Build A, dann Build B)
{
  const http = await import('node:http');
  const { execFileSync } = await import('node:child_process');
  // Build B: Kopie der Quellen mit höherer Versionsnummer
  const bRoot = fs.mkdtempSync(path.join(out, 'build-b-'));
  for (const d of ['src', 'scripts']) fs.cpSync(path.join(root, d), path.join(bRoot, d), { recursive: true });
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(bRoot, 'node_modules'));
  const next = version.replace(/\d+$/, n => +n + 1);
  fs.writeFileSync(path.join(bRoot, 'package.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(root, 'package.json'))), version: next }));
  execFileSync('node', [path.join(bRoot, 'scripts/build.mjs')]);

  const types = { html: 'text/html', js: 'text/javascript', json: 'application/json', webmanifest: 'application/manifest+json', png: 'image/png' };
  let dist, delay, broken, hung, body; // was der Server gerade ausliefert
  const serveA = () => { dist = path.join(root, 'dist'); delay = 0; broken = null; hung = null; body = null; };
  const asked = {}; // Anfragen je Datei
  const srv = http.createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/$/, '/index.html');
    const f = path.join(dist, name);
    asked[name] = (asked[name] || 0) + 1;
    if (name === hung) return; // Antwort bleibt aus
    if (name === broken) { res.writeHead(500); return res.end(); }
    if (body && name === '/version.json') { res.writeHead(200, { 'content-type': types.json }); return res.end(body); }
    if (!f.startsWith(dist) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    setTimeout(() => { res.writeHead(200, { 'content-type': types[f.split('.').pop()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); }, name === '/version.json' ? delay : 0);
  }).listen(0);
  const url = `http://localhost:${srv.address().port}/`;
  const errs = [];
  const open = async () => {
    serveA();
    const ctx = await browser.newContext();
    await ctx.addInitScript(() => localStorage.setItem('or.autoUpdate', 'false'));
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(url);
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.reload(); // wie ein späterer Start: aus dem Cache des Service Workers
    return { ctx, p };
  };
  const says = (p, re) => p.waitForFunction(s => !document.querySelector('#update-banner').hidden && new RegExp(s).test(document.querySelector('#update-text').textContent), re, { timeout: 10000 }).then(() => true, () => false);
  const shows = (p, v) => p.waitForFunction(x => document.querySelector('#st-version')?.textContent === 'v' + x, v, { timeout: 15000 }).then(() => true, () => false);
  const openIn = async p => { await p.setInputFiles('#dir-input', sv); await p.waitForSelector('.note-title'); };
  const tabs = p => p.locator('#tabbar .tab').allTextContents();

  let { ctx, p } = await open();
  delay = 600;
  await p.locator('#st-version').click();
  check('Klick auf Version: Rückmeldung während der Suche', await says(p, 'Suche nach Updates'));
  check('Klick auf Version: aktuell gemeldet', await says(p, `aktuelle Version \\(${version}\\)`));
  check('Klick auf Version öffnet keinen Dialog', await p.locator('#about').isHidden());
  delay = 0;
  await ctx.setOffline(true);
  await p.locator('#st-version').click();
  check('Offline verständlich gemeldet', await says(p, 'offline'));
  await ctx.setOffline(false);
  broken = '/version.json';
  await p.locator('#st-version').click();
  check('Fehler verständlich gemeldet', await says(p, 'fehlgeschlagen.*500'));
  dist = path.join(bRoot, 'dist'); broken = '/icon-192.png';
  await p.locator('#st-version').click();
  check('Fehlgeschlagene Installation gemeldet, alte Version läuft', await says(p, 'Installation.*fehlgeschlagen') && await shows(p, version));
  broken = null;
  body = JSON.stringify({ date: '2027-01-01' });
  await p.locator('#st-version').click();
  check('Versionsdatei ohne Version: Fehler statt „offline“', await says(p, 'fehlgeschlagen.*ohne Versionsangabe'));
  body = null;
  await openIn(p);
  await p.locator('.note-body a.internal-link[data-target="Projekte/Projekt Alpha.md"]').first().click({ modifiers: ['Control'] });
  await p.waitForFunction(() => document.querySelector('.note-title')?.textContent === 'Projekt Alpha');
  const tabsBefore = await tabs(p);
  await p.locator('#st-version').click();
  check('Klick installiert B und startet neu (Vault offen)', await shows(p, next));
  await openIn(p);
  check('Tabs bleiben nach dem Neustart: ' + tabsBefore.join(', '), tabsBefore.length === 2 && (await tabs(p)).join('|') === tabsBefore.join('|'));
  await ctx.close();

  ({ ctx, p } = await open());
  await openIn(p);
  dist = path.join(bRoot, 'dist');
  await p.locator('#ribbon [data-act=about]').click();
  await p.locator('#btn-update').click();
  check('„Nach Updates suchen“ installiert und startet neu', await shows(p, next));
  await ctx.close();

  // Neue Version wurde schon im Hintergrund installiert (Vault offen) → Klick startet neu
  ({ ctx, p } = await open());
  await openIn(p);
  dist = path.join(bRoot, 'dist');
  await p.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update()); // wie die eigene Prüfung des Browsers
  check('Hintergrund-Update: Hinweis statt Zwangsneustart', await says(p, 'Update installiert') && await shows(p, version));
  await p.locator('#st-version').click();
  check('Klick nach Hintergrund-Update startet neu', await shows(p, next));
  await ctx.close();

  // Neuer Service Worker hat übernommen, bevor die Seite zuhörte → Klick lädt trotzdem neu
  {
    serveA();
    const ctx = await browser.newContext();
    await ctx.addInitScript(() => {
      localStorage.setItem('or.autoUpdate', 'false');
      navigator.serviceWorker?.addEventListener('controllerchange', e => e.stopImmediatePropagation()); // Ereignis „verpasst“
    });
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(url);
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.reload();
    dist = path.join(bRoot, 'dist');
    await p.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration(), old = reg.active;
      await reg.update();
      while (reg.installing || reg.waiting || reg.active === old || reg.active.state !== 'activated') await new Promise(r => setTimeout(r, 50));
    });
    await p.locator('#st-version').click();
    check('Schon aktivierter Service Worker: Klick startet neu', await shows(p, next));
    await ctx.close();
  }

  // Suche beim Start: höchstens einmal pro Kalendertag
  {
    serveA();
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(e.message));
    await p.clock.install(); // Zeitgeber der Seite vorspulbar
    const checks = () => asked['/version.json'] || 0;
    const later = async ms => { await p.clock.fastForward(ms); await p.waitForTimeout(400); };
    const start = async () => { const n = checks(); await (p.url() === url ? p.reload() : p.goto(url)); await p.evaluate(() => navigator.serviceWorker.ready); await later(5000); return checks() - n; };
    const banner = () => p.locator('#update-banner').isVisible();
    const yesterday = () => p.evaluate(() => localStorage.setItem('or.lastUpdateCheck', String(Date.now() - 24 * 60 * 60 * 1000)));
    broken = '/version.json';
    check('Erster Start des Tages sucht', await start() === 1);
    check('Fehlgeschlagene Suche beim Start bleibt still', !(await banner()));
    broken = null;
    check('Fehlgeschlagene Suche zählt nicht als heute gesucht', await start() === 1);
    check('Ohne neue Version keine Meldung', !(await banner()));
    check('Zweiter Start am selben Tag sucht nicht', await start() === 0);
    const sw = asked['/sw.js'];
    await later(3 * 60 * 60 * 1000);
    check('Keine stündliche Suche', asked['/sw.js'] === sw);
    let n = checks();
    await p.locator('#st-version').click();
    check('Klick sucht auch nach der Tagessuche', await says(p, 'aktuelle Version') && checks() === n + 1);
    await yesterday();
    check('Am Folgetag sucht der Start wieder', await start() === 1);
    await yesterday();
    await p.reload(); await p.evaluate(() => navigator.serviceWorker.ready);
    await openIn(p);
    dist = path.join(bRoot, 'dist');
    await later(5000);
    check('Fund beim Start: Hinweis statt Zwangsneustart', await says(p, 'Update installiert') && await shows(p, version));
    await ctx.close();
  }

  // Hängender Download: Zeitlimit statt endlosem „wird installiert …“
  {
    serveA();
    const ctx = await browser.newContext();
    await ctx.addInitScript(() => localStorage.setItem('or.autoUpdate', 'false'));
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(e.message));
    await p.clock.install();
    await p.goto(url);
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.reload();
    hung = '/version.json';
    await p.locator('#st-version').click();
    await says(p, 'Suche nach Updates');
    await p.clock.fastForward(60 * 1000);
    check('Hängende Suche bricht mit Meldung ab', await says(p, 'fehlgeschlagen.*Zeitüberschreitung'));
    hung = '/icon-192.png'; dist = path.join(bRoot, 'dist');
    await p.locator('#st-version').click();
    await says(p, 'wird installiert');
    await p.waitForTimeout(500);
    await p.clock.fastForward(5 * 60 * 1000);
    check('Hängender Download bricht mit Meldung ab, alte Version läuft', await says(p, 'Installation.*Zeitüberschreitung') && await shows(p, version));
    await ctx.close();
  }
  check('Keine Fehler beim Update: ' + (errs.join(' | ') || 'keine'), errs.length === 0);
  srv.closeAllConnections(); srv.close();
}

// HTML-Datei: nur Suche und Link zur neuen Version
{
  const ctx = await browser.newContext();
  await ctx.addInitScript(() => localStorage.setItem('or.autoUpdate', 'false'));
  await ctx.route('**/version.json', r => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ version: '99.0.0', date: '2027-01-01', download: 'https://nomiknomik.github.io/obsidian-html/' }) }));
  const p = await ctx.newPage();
  await p.goto('file://' + path.join(root, 'dist/obsidian-reader.html'));
  await p.locator('#welcome').waitFor();
  await p.setInputFiles('#dir-input', sv);
  await p.waitForSelector('.note-title');
  await p.locator('#st-version').click();
  const link = p.locator('#update-banner a');
  check('HTML-Datei: Link zur neuen Version', await link.waitFor({ timeout: 5000 }).then(() => link.getAttribute('href'), () => null) === 'https://nomiknomik.github.io/obsidian-html/obsidian-reader.html');
  check('HTML-Datei: Hinweis zum Speichern', /Speichern|speichern/.test(await p.locator('#update-text').textContent()));
  await ctx.close();
}
await browser.close();
console.log(failed ? `\n${failed} Prüfung(en) fehlgeschlagen` : '\nAlle Prüfungen bestanden');
process.exit(failed ? 1 : 0);
