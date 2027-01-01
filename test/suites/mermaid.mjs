// Mermaid-Diagramme
import path from 'node:path';
import { check, openReader, out } from '../lib.mjs';

export default async function ({ browser }) {
  const { page, t, openNote, finish } = await openReader(browser);
  check('Mermaid ohne Diagramm nicht ausgeführt', await page.evaluate(() => typeof window.mermaid) === 'undefined');
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  check('CSP ohne unsafe-eval und Skript nur per Hash', !csp.includes('unsafe-eval') && /script-src( 'sha256-[^']+')+;/.test(csp));
  await openNote('Diagramme');
  await page.locator('.note-body .mermaid-error').waitFor();
  await page.waitForFunction(() => document.querySelectorAll('.note-body .mermaid-box > svg').length >= 13, null, { timeout: 30000 });
  check('Diagramme als SVG sichtbar (9 Typen, breit, Verzweigung, Callout)', await page.locator('.note-body .mermaid-box > svg').count() === 13);
  check('Diagramm im Callout', await page.locator('.callout .mermaid-box > svg').isVisible());
  check('Fehlerhaftes Diagramm: Hinweis und Quelltext', (await t('.mermaid-error')).includes('Diagramm konnte nicht dargestellt werden') && (await t('.mermaid-error pre')).includes('A[ohne Ende --> B'));
  check('Rest der Notiz normal', (await page.locator('.note-body').textContent()).includes('Text nach den Diagrammen.'));
  check('Keine Reste außerhalb der Notiz', await page.evaluate(() => [...document.body.children].every(e => !/^d?mermaid/.test(e.id) || e.id === 'mermaid-src')));
  check('Kein Link/Skript aus dem Diagramm', await page.locator('.mermaid-box [href^="http"], .mermaid-box [*|href^="http"], .mermaid-box script, .mermaid-box [onerror], .mermaid-box [onclick]').count() === 0);
  const wide = await page.evaluate(() => { const v = document.querySelector('#view'); const b = [...document.querySelectorAll('.mermaid-box')][9]; return { page: v.scrollWidth <= v.clientWidth, scroll: b.scrollWidth > b.clientWidth, h: b.querySelector('svg').getBoundingClientRect().height }; });
  check('Breites Diagramm rollt, Seitenlayout bleibt', wide.page && wide.scroll);
  // Breiter Bildschirm mit beiden Seitenleisten: ein mittelbreites Diagramm ist ganz sichtbar
  await page.setViewportSize({ width: 1920, height: 993 });
  const fork = await page.evaluate(() => { const b = [...document.querySelectorAll('.mermaid-box')][10]; return { scroll: b.scrollWidth > b.clientWidth, w: b.querySelector('svg').getBoundingClientRect().width }; });
  const sides = await page.locator('#left').isVisible() && await page.locator('#right').isVisible();
  // breiter als die frühere Spalte (760 px): dort hätte es rollen müssen
  check(`Verzweigtes Diagramm auf breitem Bildschirm ohne Rollen (${Math.round(fork.w)} px)`, sides && fork.w > 760 && !fork.scroll);
  await page.setViewportSize({ width: 1400, height: 900 });
  const nodeFill = () => page.locator('.mermaid-box .node rect').first().evaluate(e => getComputedStyle(e).fill);
  const darkFill = await nodeFill();
  await page.screenshot({ path: path.join(out, 'mermaid-dark.png') });
  await page.locator('#ribbon [data-act=theme]').click(); // hell
  await page.waitForFunction(() => document.querySelectorAll('.mermaid-box[data-drawn=light] > svg').length === 13, null, { timeout: 30000 });
  check('Designwechsel zeichnet neu', await nodeFill() !== darkFill);
  await page.screenshot({ path: path.join(out, 'mermaid-light.png') });
  await page.locator('#ribbon [data-act=theme]').click(); // automatisch
  await page.locator('#ribbon [data-act=theme]').click(); // dunkel
  await openNote('Einbettung');
  await page.locator('.note-embed .mermaid-box > svg').waitFor();
  check('Diagramm in eingebetteter Notiz', true);
  await finish();
}
