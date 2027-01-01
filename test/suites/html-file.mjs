// HTML-Datei: nur Suche und Link zur neuen Version
import path from 'node:path';
import fs from 'node:fs';
import { check, until, appFile, keyedVault } from '../lib.mjs';

export default async function ({ browser }) {
  {
    const ctx = await browser.newContext();
    await ctx.addInitScript(() => localStorage.setItem('or.autoUpdate', 'false'));
    await ctx.route('**/version.json', r => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ version: '99.0.0', date: '2027-01-01', download: 'https://nomiknomik.github.io/obsidian-html/' }) }));
    const p = await ctx.newPage();
    await p.goto(appFile);
    await p.locator('#welcome').waitFor();
    // Anleitung zu alten Daten: auch ohne Vault, mit den Ordnernamen der lokalen Datei
    await p.locator('#welcome [data-storage]').click();
    await p.getByRole('button', { name: 'Alte unverschlüsselte Daten' }).click();
    check('HTML-Datei: Anleitung ohne Vault nennt die Ordner', (await p.locator('#old-data').innerText()).includes('file__0.indexeddb.blob'));
    await p.locator('#storage [data-close]').click();
    await p.setInputFiles('#dir-input', keyedVault('DateiVault'));
    await p.waitForSelector('.note-title');
    check('HTML-Datei: Schnellstart speichert verschlüsselt', await until(() => p.evaluate(async () => { const e = await OR.idb.get('enc.cache.DateiVault'); return !!e?.iv && e.data.byteLength > 100; })));
    await p.locator('#st-version').click();
    const link = p.locator('#update-banner a');
    check('HTML-Datei: Link zur neuen Version', await link.waitFor({ timeout: 5000 }).then(() => link.getAttribute('href'), () => null) === 'https://nomiknomik.github.io/obsidian-html/obsidian-reader.html');
    check('HTML-Datei: Hinweis zum Speichern', /Speichern|speichern/.test(await p.locator('#update-text').textContent()));
    await ctx.close();
  }
}
