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
check('Bilder als blob geladen (2)', await page.locator('.note-body img[src^="blob:"]').count() === 2);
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
await page.locator('.tree-folder[data-folder="Anhänge"] > .tree-item').click();
await page.locator('.tree-item[data-path="Anhänge/diagramm.png"]').click();
await page.waitForSelector('.viewer img[src^="blob:"]');
check('Bild im Viewer', true);

check('Keine Netzwerk-Requests: ' + (requests.join(', ') || 'keine'), requests.length === 0);
const real = problems.filter(p => !/Content Security Policy|ERR_BLOCKED/.test(p));
check('Keine Fehler/Dialoge: ' + (real.join(' | ') || 'keine') + ` (${problems.length - real.length} von CSP geblockt)`, real.length === 0);
await browser.close();
console.log(failed ? `\n${failed} Prüfung(en) fehlgeschlagen` : '\nAlle Prüfungen bestanden');
process.exit(failed ? 1 : 0);
