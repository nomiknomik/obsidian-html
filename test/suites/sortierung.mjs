// Sortierung „Erstellt“ nach der Property created: sichtbare Reihenfolge in Baum und Suche
import fs from 'node:fs';
import path from 'node:path';
import { check, until, out, appFile } from '../lib.mjs';

export default async function ({ browser }) {
  const dir = path.join(fs.mkdtempSync(path.join(out, 'vault-')), 'SortVault');
  fs.mkdirSync(dir);
  const note = (name, prop) => fs.writeFileSync(path.join(dir, name), (prop ? `---\n${prop}\n---\n` : '') + 'Wort');
  note('a-mitte.md', 'created: 2024-03-05T14:30');
  note('b-ohne.md');
  note('c-neu.md', 'Created: "05.03.2025"');
  note('d-alt.md', 'created: 2023-01-31');
  note('e-kaputt.md', 'created: gestern');
  fs.writeFileSync(path.join(dir, 'anhang.png'), 'x');
  const page = await browser.newPage({ serviceWorkers: 'block' });
  await page.addInitScript(() => localStorage.setItem('or.autoUpdate', 'false'));
  await page.goto(appFile);
  await page.setInputFiles('#dir-input', dir);
  await page.waitForSelector('#tree .tree-item');
  const tree = () => page.$$eval('#tree > .tree-item', els => els.map(e => e.dataset.path.replace(/\.(md|png)$/, '')).join());
  await page.selectOption('#tree-sort', 'created-desc');
  check('Erstellt neu→alt, ohne Datum ans Ende', await until(async () => (await tree()) === 'c-neu,a-mitte,d-alt,anhang,b-ohne,e-kaputt'));
  await page.selectOption('#tree-sort', 'created-asc');
  check('Erstellt alt→neu, ohne Datum ans Ende', await until(async () => (await tree()) === 'd-alt,a-mitte,c-neu,anhang,b-ohne,e-kaputt'));
  await page.locator('#ribbon [data-act=search]').click();
  await page.fill('#search-input', 'Wort');
  await page.selectOption('#search-sort', 'created-desc');
  const hits = async () => (await page.locator('.sr-title').allTextContents()).join();
  check('Suchtreffer nach Erstellt sortiert', await until(async () => (await hits()) === 'c-neu,a-mitte,d-alt,b-ohne,e-kaputt'));
  await page.close();
}
