// Notizen, Suche, Graph, Sortierung, Formeln, Lesezeichen, Tabs
import path from 'node:path';
import fs from 'node:fs';
import { check, until, openReader, out, sv } from '../lib.mjs';

export default async function ({ browser }) {
  // Änderungsdaten für Sortiertest festlegen
  fs.utimesSync(path.join(sv, 'Besprechung 2026-12-01.md'), new Date('2026-01-01'), new Date('2026-01-01'));
  fs.utimesSync(path.join(sv, 'Referenzen.md'), new Date('2026-06-01'), new Date('2026-06-01'));
  fs.utimesSync(path.join(sv, 'Formeln.md'), new Date('2025-01-01'), new Date('2025-01-01'));
  fs.utimesSync(path.join(sv, 'Willkommen.md'), new Date('2026-12-01'), new Date('2026-12-01'));
  const { page, t, freshResults, search, finish } = await openReader(browser);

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
  await search('tag:#projekt');
  check('Tag-Suche (inkl. Untertags)', await page.locator('.sr').count() === 2);
  await search('projekt -beta path:archiv');
  check('Operatoren path/-', await page.locator('.sr').count() === 1);
  const titlesFor = async q => { await search(q); return (await page.locator('.sr-title').allTextContents()).sort().join('|'); };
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
  const painted = sel => until(() => page.evaluate(s => { const c = document.querySelector(s); return c.width > 100 && c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(x => x > 0); }, sel));
  check('Lokaler Graph gezeichnet', await painted('#local-graph'));
  await page.keyboard.press('Control+g');
  await page.waitForSelector('.graph-view canvas');
  check('Globaler Graph', await painted('.graph-view canvas'));
  await page.screenshot({ path: path.join(out, 'graph.png') });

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
  check('Sortierung Geändert neu→alt', await until(async () => (await rootFiles()).join('|') === 'Willkommen|Referenzen|Besprechung 2026-12-01|Formeln'));
  await page.selectOption('#tree-sort', 'name-desc');
  check('Sortierung Name Z–A', await until(async () => (await rootFiles()).join('|') === 'Willkommen|Referenzen|Formeln|Besprechung 2026-12-01' && (await page.$$eval('#tree > .tree-folder', e => e[0].dataset.folder)) === 'Projekte'));
  await page.selectOption('#tree-sort', 'name-asc');
  await page.locator('#ribbon [data-act=search]').click();
  await search('projekt');
  await freshResults(() => page.selectOption('#search-sort', 'name-asc'));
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
  const leaked = await page.evaluate(() => Object.keys(localStorage).filter(k => /^or\.(tabs|last)\./.test(k)).length);
  check('Tabs liegen nicht im Klartext im Browser', leaked === 0);
  await finish();
}
