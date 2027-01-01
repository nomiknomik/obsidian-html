// Update per Klick auf die Version und tägliche Suche
import path from 'node:path';
import fs from 'node:fs';
import { check, until, keyedVault, out, root, version } from '../lib.mjs';

export default async function ({ browser }) {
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
    const vault = keyedVault('UpdateVault'); // Tabs überdauern einen Neustart nur mit Schlüsseldatei
    const openIn = async p => { await p.setInputFiles('#dir-input', vault); await p.waitForSelector('.note-title'); };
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
      const icons = asked[hung] || 0;
      await p.locator('#st-version').click();
      await says(p, 'wird installiert');
      await until(() => (asked['/icon-192.png'] || 0) > icons); // Download hängt jetzt
      await p.clock.fastForward(5 * 60 * 1000);
      check('Hängender Download bricht mit Meldung ab, alte Version läuft', await says(p, 'Installation.*Zeitüberschreitung') && await shows(p, version));
      await ctx.close();
    }
    check('Keine Fehler beim Update: ' + (errs.join(' | ') || 'keine'), errs.length === 0);
    srv.closeAllConnections(); srv.close();
  }
}
