/* Diagnose: Zeitlimits und ein kopierbares Log. Das Log enthält nur Zahlen, Zeiten und Fehlerarten, nie Namen oder Inhalte. */
/* Schnellstart ist Standard; neuer Schlüssel, damit auch ein früher gespeichertes „aus“ nicht mehr gilt */
OR.cacheOn = () => OR.store.get('schnellstart', true) !== false;

OR.limits = { fs: 20000, db: 8000 }; // ms je Datei-/Ordnerzugriff bzw. Zwischenspeicher-Zugriff

OR.within = (promise, ms) => new Promise((res, rej) => {
  const t = setTimeout(() => rej(Object.assign(new Error('Zeitlimit'), { name: 'Zeitüberschreitung' })), ms);
  Promise.resolve(promise).then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); });
});

OR.log = {
  t0: Date.now(),
  prev: OR.store.get('diag', []), // letzter Start mit Einträgen, auch wenn die App dort hing
  lines: [`--- Start ${new Date().toISOString()}`],
  add(msg) {
    this.lines.push(`+${((Date.now() - this.t0) / 1000).toFixed(1)}s ${msg}`);
    if (this.lines.length > 200) this.lines.splice(1, 1);
    OR.store.set('diag', this.lines);
  },
  /* Fehlgeschlagener Zugriff: nur Stelle und Fehlerart, die ersten 20 je Stelle */
  counts: {},
  fail(where, e) {
    const key = e?.name === 'Zeitüberschreitung' ? `Zeitüberschreitung ${where}` : `Fehler ${where}: ${e?.name || 'unbekannt'}`;
    const n = this.counts[key] = (this.counts[key] || 0) + 1;
    if (n <= 20) this.add(key);
  },
  text() {
    const total = Object.entries(this.counts).map(([k, n]) => `${k} × ${n}`);
    return [
      `Obsidian Reader Diagnose · Version ${OR_BUILD.version}`,
      navigator.userAgent,
      `Ordnerzugriff verfügbar: ${window.showDirectoryPicker ? 'ja' : 'nein'} · Schnellstart: ${OR.cacheOn() ? 'an' : 'aus'} · Adresse: ${location.protocol}`,
      ...this.lines, ...(total.length ? ['Summen: ' + total.join(' · ')] : []),
      ...(this.prev.length ? ['', '=== voriger Start ===', ...this.prev] : [])
    ].join('\n');
  }
};
window.addEventListener('error', e => OR.log.fail('Skript', e.error));
window.addEventListener('unhandledrejection', e => OR.log.fail('Skript', e.reason));
