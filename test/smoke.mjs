// Smoke-Test: führt die Suiten aus test/suites aus. Einzeln: node test/smoke.mjs update cache
import { createRequire } from 'node:module';
import { check, result } from './lib.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const all = ['reader', 'sortierung', 'mermaid', 'cache', 'anhaenge', 'haenger', 'schnell', 'abgleich', 'autostart', 'tresor', 'robust', 'pwa', 'update', 'html-file', 'style'];
const names = process.argv.slice(2).length ? process.argv.slice(2) : all;
const browser = await chromium.launch();
for (const name of names) {
  console.log(`\n# ${name}`);
  try { await (await import(`./suites/${name}.mjs`)).default({ browser }); }
  catch (e) { check(`Suite ${name} abgebrochen: ${e.message}`, false); }
}
await browser.close();
console.log(result.failed ? `\n${result.failed} Prüfung(en) fehlgeschlagen` : '\nAlle Prüfungen bestanden');
process.exit(result.failed ? 1 : 0);
