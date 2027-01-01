// PWA über lokalen Webserver (wie GitHub Pages)
import path from 'node:path';
import fs from 'node:fs';
import { check, until, root } from '../lib.mjs';

export default async function ({ browser }) {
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
    // Caches anlegen, bevor der Service Worker aktiv wird (gleiche Adresse, noch ohne App)
    await p2.goto(`http://localhost:${port}/manifest.webmanifest`);
    await p2.evaluate(async () => { await caches.open('andere-app'); await caches.open('obsidian-reader-0.0.0'); });
    await p2.goto(`http://localhost:${port}/`);
    const sw = await p2.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
    check('Service Worker aktiv (offline nutzbar)', sw);
    check('Service Worker löscht nur eigene alte Caches', await until(async () => {
      const keys = await p2.evaluate(() => caches.keys());
      return keys.includes('andere-app') && !keys.includes('obsidian-reader-0.0.0');
    }));
    const man = await p2.evaluate(async () => (await (await fetch(document.querySelector('link[rel=manifest]').href)).json()).display);
    check('Manifest installierbar (standalone)', man === 'standalone');
    await ctx.setOffline(true);
    await p2.reload();
    check('Lädt offline aus dem Cache', (await p2.locator('#btn-open').count()) === 1);
    check('Keine Fehler in Web-Version: ' + (errs.join(' | ') || 'keine'), errs.filter(e => !/Failed to fetch|ERR_INTERNET_DISCONNECTED/.test(e)).length === 0);
    await ctx.close(); srv.close();
  }
}
