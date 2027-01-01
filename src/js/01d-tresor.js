/* Tresor: Schlüsseldatei im Vault, AES-256-GCM. Nur hierüber werden inhaltsbezogene Daten gespeichert.
   Zeile 1 der Datei ist der Schlüssel, Zeile 2 (optional) die Einstellungen als JSON, gültig auf allen Rechnern.
   Der Schlüssel liegt nur in der Datei im Vault und als nicht exportierbarer Schlüssel im Arbeitsspeicher. */
OR.tresor = (() => {
  const FILE = 'obsidian-reader-schluessel.txt';
  const DIR = '.obsidian'; // Ablageort im Vault; bis 1.12 war es der Wurzelordner
  const VERSION = 1;
  let queue = Promise.resolve(); // Schreiben nacheinander, damit nie ein älterer Stand gewinnt

  const available = () => !!window.crypto?.subtle;
  const entry = (kind, vault) => `enc.${kind}.${vault}`;

  const keyLine = text => text.trim().split(/\r?\n/)[0];
  const settingsIn = text => {
    try { return JSON.parse(text.trim().split(/\r?\n/).slice(1).join('\n')) || null; }
    catch { return null; }
  };
  const decode = text => {
    try { const raw = Uint8Array.from(atob(keyLine(text)), c => c.charCodeAt(0)); return raw.length === 32 ? raw : null; }
    catch { return null; }
  };

  /* Kennung der Einträge: der Vault-Name; ein zweiter Ordner mit gleichem Namen bekommt „Name/2“ („/“ kommt in Namen nicht vor).
     Ohne direkten Ordnerzugriff sind gleichnamige Ordner nicht unterscheidbar. */
  async function idFor(v) {
    if (!v.handle?.isSameEntry) return v.name;
    const list = await OR.idb.get('vaults') || [];
    const same = list.filter(e => e.handle?.name === v.name);
    for (const e of same) if (await e.handle.isSameEntry(v.handle)) return e.id;
    const id = same.length ? `${v.name}/${same.length + 1}` : v.name;
    await OR.idb.set('vaults', [...list, { id, handle: v.handle }]);
    return id;
  }

  /* Zugriff auf die Einträge eines Vaults mit dessen Schlüssel; Werte sind JSON-fähig */
  const box = (key, vault) => ({
    set(kind, value) {
      const data = new TextEncoder().encode(JSON.stringify(value));
      return queue = queue.then(async () => {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        await OR.idb.set(entry(kind, vault), { v: VERSION, iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data) });
      }).catch(e => OR.log.fail('Verschlüsseln', e));
    },
    async get(kind) {
      const stored = await OR.idb.get(entry(kind, vault));
      if (!stored) return undefined;
      try {
        if (stored.v !== VERSION) throw Object.assign(new Error('Format'), { name: 'Format' });
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: stored.iv }, key, stored.data);
        return JSON.parse(new TextDecoder().decode(plain));
      } catch (e) {
        OR.log.fail('Entschlüsseln', e); // anderer Schlüssel oder beschädigt: verwerfen, neu aufbauen
        await OR.idb.del(entry(kind, vault));
        return undefined;
      }
    }
  });

  const forget = async vault => { await queue; for (const kind of ['cache', 'tabs']) await OR.idb.del(entry(kind, vault)); };

  /* Inhalt der Schlüsseldatei; null = es gibt keine */
  const readFile = async getFile => {
    if (!getFile) return null;
    try { return await OR.within(getFile().then(f => f.text()), OR.limits.fs); }
    catch (e) { if (e.name === 'NotFoundError') return null; throw e; }
  };
  /* Ein getrenntes Netzlaufwerk meldet auch „nicht gefunden“: gelöscht ist die Datei nur, wenn der Vault selbst lesbar ist */
  const reachable = async v => { if (v.handle) await OR.within(v.handle.entries().next(), OR.limits.fs); };
  const handleOf = async v => {
    try { return await (await v.handle.getDirectoryHandle(DIR)).getFileHandle(FILE); }
    catch (e) { if (e.name !== 'NotFoundError') throw e; }
    return v.handle.getFileHandle(FILE);
  };
  const source = v => v.handle ? async () => (await handleOf(v)).getFile() : v.keyFile;

  /* Einstellungen hinter den Schlüssel schreiben. Schreibrecht gibt es nur für diese eine Datei; der Browser
     fragt beim ersten Mal nach (braucht einen Klick). createWritable ersetzt die Datei erst beim Schließen.
     Ergebnis: true gespeichert, false nicht erlaubt oder fehlgeschlagen */
  let declined = false;
  const writer = file => file?.createWritable && (async settings => {
    if (declined) return false;
    try {
      const answer = await file.requestPermission?.({ mode: 'readwrite' }) ?? 'granted';
      OR.log.add('Schreibrecht Schlüsseldatei: ' + answer);
      if (answer !== 'granted') { declined = true; return false; }
      return await (queue = queue.then(async () => {
        const key = keyLine(await OR.within(file.getFile().then(f => f.text()), OR.limits.fs));
        if (!decode(key)) return false; // nie eine Datei überschreiben, die kein Schlüssel (mehr) ist
        const w = await file.createWritable();
        await w.write(`${key}\n${JSON.stringify(settings)}\n`);
        await w.close();
        return true;
      }).catch(e => { OR.log.fail('Einstellungen speichern', e); return false; }));
    } catch (e) { OR.log.fail('Einstellungen speichern', e); return false; }
  });

  /* Schlüssel aus dem Vault laden → { state: 'ok' | 'missing' | 'invalid' | 'error' | 'unsupported', box } */
  async function open(v) {
    if (!available()) return { state: 'unsupported' };
    let text;
    try { text = await readFile(source(v)); if (text == null) await reachable(v); }
    catch (e) { OR.log.fail('Schlüsseldatei', e); return { state: 'error' }; } // vorübergehend: nichts verwerfen
    const raw = text == null ? null : decode(text);
    const id = await idFor(v);
    if (!raw) { await forget(id); return { state: text == null ? 'missing' : 'invalid', id }; }
    const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
    // Datei-Verweis schon jetzt holen: beim Speichern muss die Nachfrage direkt auf den Klick folgen
    const save = v.handle ? writer(await handleOf(v).catch(() => null)) : null;
    return { state: 'ok', box: box(key, id), id, settings: settingsIn(text), save };
  }

  const newKey = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));

  function download() {
    const url = URL.createObjectURL(new Blob([newKey()], { type: 'text/plain' }));
    const a = OR.el('a', { href: url, download: FILE });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { state: 'downloaded' };
  }

  /* Schlüsseldatei anlegen; eine vorhandene wird nie ersetzt. Ergebnis wie open(), zusätzlich 'downloaded' | 'elsewhere' | 'aborted' */
  async function create(v) {
    const existing = await open(v);
    if (existing.state !== 'missing') return existing;
    if (!v.handle || !window.showSaveFilePicker) return download();
    let file;
    const startIn = await v.handle.getDirectoryHandle(DIR).catch(() => v.handle);
    try {
      // Speichern-Dialog für genau diese Datei: der Vault selbst bleibt nur lesend freigegeben
      file = await window.showSaveFilePicker({ suggestedName: FILE, startIn, types: [{ description: 'Schlüsseldatei', accept: { 'text/plain': ['.txt'] } }] });
    } catch (e) { if (e.name === 'AbortError') return { state: 'aborted' }; throw e; }
    if (!(await file.getFile()).size) {
      const w = await file.createWritable();
      await w.write(newKey());
      await w.close();
    }
    const saved = await open(v);
    return saved.state === 'missing' ? { state: 'elsewhere' } : saved;
  }

  /* Vault-Namen aller Schnellstart-Datensätze */
  const cached = async () => (await OR.idb.keys()).filter(k => k.startsWith(entry('cache', ''))).map(k => k.slice(entry('cache', '').length));

  return { FILE, open, create, cached };
})();
