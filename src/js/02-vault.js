/* Vault: Dateien einlesen, Metadaten parsen, Links auflösen */
OR.SKIP_DIRS = new Set(['.obsidian', '.trash', '.git', 'node_modules', '.stfolder']);

OR.parseFrontmatter = text => {
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!m) return { fm: null, body: text, raw: '' };
  const fm = {};
  let key = null;
  for (const line of m[1].split(/\r?\n/)) {
    const li = /^\s+-\s*(.*)$/.exec(line);
    if (li && key) { if (!Array.isArray(fm[key])) fm[key] = fm[key] ? [fm[key]] : []; fm[key].push(OR.yamlScalar(li[1])); continue; }
    const kv = /^([^:#\s][^:]*):\s*(.*)$/.exec(line);
    if (!kv) continue;
    key = kv[1].trim();
    const v = kv[2].trim();
    if (v.startsWith('[') && v.endsWith(']')) fm[key] = v.slice(1, -1).split(',').map(s => OR.yamlScalar(s.trim())).filter(Boolean);
    else fm[key] = v === '' ? '' : OR.yamlScalar(v);
  }
  return { fm, body: text.slice(m[0].length), raw: m[1] };
};
/* Property „created“ -> Zeitstempel; 2024-03-05[ 14:30[:00][Z|+01:00]] oder 05.03.2024[ 14:30], ohne Zone = Ortszeit */
OR.parseDate = v => {
  const s = String(v ?? '').trim();
  if (/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:?\d\d)$/.test(s)) return Date.parse(s.replace(' ', 'T')) || null;
  let m = /^(\d{4})-(\d\d?)-(\d\d?)(?:[T ](\d\d?):(\d\d)(?::(\d\d))?)?/.exec(s), y, mo, d;
  if (m) [, y, mo, d] = m;
  else if ((m = /^(\d\d?)\.(\d\d?)\.(\d{4})(?:,? (\d\d?):(\d\d)(?::(\d\d))?)?/.exec(s))) [, d, mo, y] = m;
  else return null;
  return new Date(y, mo - 1, d, m[4] || 0, m[5] || 0, m[6] || 0).getTime();
};
OR.yamlScalar = s => s.replace(/^(["'])(.*)\1$/, '$2');

OR.asList = v => v == null || v === '' ? [] : (Array.isArray(v) ? v : String(v).split(/[,\s]+/)).map(String).filter(Boolean);

/* Code entfernen, damit Links/Tags in Codeblöcken nicht zählen */
OR.stripCode = s => s.replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, '').replace(/`[^`\n]*`/g, '').replace(/%%[\s\S]*?%%/g, '');

OR.parseTarget = raw => {
  raw = raw.replace(/\\\|/g, '|');
  const pi = raw.indexOf('|');
  const left = pi < 0 ? raw : raw.slice(0, pi);
  const alias = pi < 0 ? '' : raw.slice(pi + 1).trim();
  const hi = left.indexOf('#');
  return { path: (hi < 0 ? left : left.slice(0, hi)).trim(), sub: hi < 0 ? '' : left.slice(hi + 1).trim(), alias };
};

OR.TAG_RE = /(^|[\s(])#([\p{L}\p{N}_\-/]*[\p{L}_\-/][\p{L}\p{N}_\-/]*)/gu;

/* Zähler des laufenden Einlesens (für Anzeige und Log) */
OR.diag = { files: 0, dirs: 0, open: 0, read: 0, total: 0 };

OR.Vault = class {
  constructor(name) {
    this.name = name;
    this.files = new Map();   // path -> {path, name, ext, kind, getFile}
    this.lower = new Map();   // lowercase path -> path
    this.byName = new Map();  // lowercase basename (mit und ohne .md) -> [paths]
    this.notes = new Map();   // path -> note meta
    this.backlinks = new Map(); // path -> Set(paths)
    this.blobs = new Map();
    this.unresolved = 0;
    this.config = new Map(); // Dateien aus .obsidian (nur Lesezeichen)
    this.bookmarks = [];
  }

  add(path, getFile) {
    const name = OR.basename(path);
    const f = { path, name, ext: OR.ext(name), kind: OR.kind(name), getFile };
    this.files.set(path, f);
    this.lower.set(path.toLowerCase(), path);
    const keys = [name.toLowerCase()];
    if (f.ext === 'md') keys.push(OR.stem(name).toLowerCase());
    for (const k of keys) { if (!this.byName.has(k)) this.byName.set(k, []); this.byName.get(k).push(path); }
  }

  static async fromHandle(dir) {
    const v = new OR.Vault(dir.name);
    v.handle = dir;
    // Fester Anhangsordner aus den Obsidian-Einstellungen: wird erst nach der ersten Anzeige durchsucht
    let later = '';
    try {
      const read = async () => (await (await (await dir.getDirectoryHandle('.obsidian')).getFileHandle('app.json')).getFile()).text();
      const p = JSON.parse(await OR.within(read(), OR.limits.fs)).attachmentFolderPath || '';
      if (!p.startsWith('.')) later = p.replace(/^\/+|\/+$/g, ''); // "./…" = neben der Notiz, kein fester Ordner
    } catch (e) { if (e.name !== 'NotFoundError') OR.log.fail('Einstellungen', e); }
    const walk = async (h, prefix) => {
      const subdirs = [];
      OR.diag.dirs++; OR.diag.open++;
      const entries = h.entries();
      for (;;) {
        let next;
        try { next = await OR.within(entries.next(), OR.limits.fs); }
        catch (e) { if (!prefix) throw e; OR.log.fail('Ordner', e); break; } // Unterordner überspringen
        if (next.done) break;
        const [name, child] = next.value;
        if (!prefix && name === '.obsidian' && child.kind === 'directory') {
          for (const cfg of ['bookmarks.json', 'starred.json']) {
            try { const fh = await OR.within(child.getFileHandle(cfg), OR.limits.fs); v.config.set(cfg, () => fh.getFile()); }
            catch (e) { if (e.name !== 'NotFoundError') OR.log.fail('Einstellungen', e); }
          }
        }
        if (name.startsWith('.') || OR.SKIP_DIRS.has(name) || name === OR.tresor.FILE) continue;
        const p = prefix ? prefix + '/' + name : name;
        if (child.kind === 'directory' && p === later && !v.rest) v.rest = () => walk(child, p);
        else if (child.kind === 'directory') subdirs.push(walk(child, p)); // Unterordner parallel lesen
        else { v.add(p, () => child.getFile()); OR.diag.files++; }
      }
      OR.diag.open--;
      await Promise.all(subdirs);
    };
    await walk(dir, '');
    return v;
  }

  static fromFileList(list) {
    const files = Array.from(list);
    const root = (files[0]?.webkitRelativePath || '').split('/')[0] || 'Vault';
    const v = new OR.Vault(root);
    for (const file of files) {
      const parts = (file.webkitRelativePath || file.name).split('/');
      if (parts.length > 1) parts.shift();
      if (parts.length === 2 && parts[0] === '.obsidian' && /^(bookmarks|starred)\.json$/.test(parts[1])) v.config.set(parts[1], async () => file);
      // Schlüsseldatei: in .obsidian, sonst (angelegt bis 1.12) im Wurzelordner
      if (parts.length === 1 && parts[0] === OR.tresor.FILE) v.keyFile ||= async () => file;
      if (parts.length === 2 && parts[0] === '.obsidian' && parts[1] === OR.tresor.FILE) v.keyFile = async () => file;
      if (parts.some(p => p.startsWith('.') || OR.SKIP_DIRS.has(p) || p === OR.tresor.FILE)) continue;
      v.add(parts.join('/'), async () => file);
      Object.assign(v.files.get(parts.join('/')), { mtime: file.lastModified, size: file.size });
    }
    return v;
  }

  /* Stand der gelesenen Notizen: Pfad -> [Änderungsdatum, Größe, Text] */
  snapshot() {
    return new Map([...this.notes].map(([p, n]) => { const f = this.files.get(p); return [p, [f.mtime, f.size, n.text]]; }));
  }

  /* Inhalt des Schnellstart-Zwischenspeichers */
  record() {
    return { files: [...this.files.values()].map(f => [f.path, f.mtime, f.size]), notes: [...this.snapshot()], bookmarks: this.bookmarks };
  }

  /* Vault nur aus dem Zwischenspeicher: kein Dateizugriff, Anhänge werden erst beim Anzeigen geholt */
  static fromCache(dir, record) {
    const v = new OR.Vault(dir.name);
    v.handle = dir;
    v.fromCache = true;
    const getter = path => async () => {
      const parts = path.split('/'), name = parts.pop();
      let d = dir;
      for (const p of parts) d = await d.getDirectoryHandle(p);
      return (await d.getFileHandle(name)).getFile();
    };
    for (const [path, mtime, size] of record.files) { v.add(path, getter(path)); Object.assign(v.files.get(path), { mtime, size }); }
    for (const [path, [, , text]] of record.notes) v.notes.set(path, v.parseNote(path, text));
    v.failed = [];
    v.reused = 0;
    v.bookmarks = record.bookmarks || [];
    v.buildLinks();
    return v;
  }

  /* cache: früherer snapshot(); unveränderte Dateien (Datum + Größe) werden nicht erneut gelesen */
  async load(cache) {
    this.failed = [];
    this.reused = 0;
    await this.readNotes([...this.files.values()].filter(f => f.kind === 'note'), cache);
    for (const cfg of ['bookmarks.json', 'starred.json']) {
      const get = this.config.get(cfg);
      if (!get || this.bookmarks.length) continue;
      try { this.bookmarks = JSON.parse(await OR.within(get().then(f => f.text()), OR.limits.fs)).items || []; } catch (e) { OR.log.fail('Lesezeichen', e); }
    }
    this.buildLinks();
  }

  /* zurückgestellten Anhangsordner durchsuchen (auch Notizen darin lesen) */
  async loadRest(cache) {
    try { await this.rest(); } catch (e) { console.warn('Anhangsordner nicht lesbar:', e); }
    await this.readNotes([...this.files.values()].filter(f => f.kind === 'note' && !this.notes.has(f.path) && !this.failed.includes(f.path)), cache);
    this.buildLinks();
  }

  async readNotes(notes, cache) {
    OR.diag.total = notes.length; OR.diag.read = 0; OR.diag.parseMs = 0;
    const work = async f => {
      try {
        const file = await OR.within(f.getFile(), OR.limits.fs);
        f.mtime = file.lastModified; f.size = file.size;
        const old = cache?.get(f.path);
        const same = !!old && old[0] === file.lastModified && old[1] === file.size;
        const text = same ? old[2] : await OR.within(file.text(), OR.limits.fs);
        const t = performance.now();
        this.notes.set(f.path, this.parseNote(f.path, text));
        OR.diag.parseMs += performance.now() - t; // getrennt vom Dateizugriff, fürs Log
        if (same) this.reused++;
      } catch (e) {
        this.failed.push(f.path); // unlesbare Datei überspringen statt abzubrechen
        OR.log.fail('Datei', e);
      }
      OR.diag.read++;
    };
    // feste Anzahl paralleler Leser statt Stapel (kein Warten auf den langsamsten im Stapel)
    let next = 0;
    const reader = async () => { while (next < notes.length) await work(notes[next++]); };
    await Promise.all(Array.from({ length: Math.min(64, notes.length) }, reader));
  }

  parseNote(path, text) {
    const { fm, body } = OR.parseFrontmatter(text);
    const clean = OR.stripCode(body);
    const links = [];
    for (const m of clean.matchAll(/(!?)\[\[([^\]\n]+?)\]\]/g)) links.push({ ...OR.parseTarget(m[2]), embed: !!m[1] });
    for (const m of clean.matchAll(/(!?)\[[^\]\n]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      let href = m[2];
      if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('#')) continue;
      try { href = decodeURIComponent(href); } catch { /* roh lassen */ }
      const hi = href.indexOf('#');
      links.push({ path: hi < 0 ? href : href.slice(0, hi), sub: hi < 0 ? '' : href.slice(hi + 1), embed: !!m[1], md: true });
    }
    const tags = new Set(OR.asList(fm?.tags ?? fm?.tag).map(t => t.replace(/^#/, '')));
    for (const m of clean.matchAll(OR.TAG_RE)) tags.add(m[2]);
    const headings = [];
    for (const m of clean.matchAll(/^(#{1,6})[ \t]+(.+?)[ \t#]*$/gm)) headings.push({ level: m[1].length, text: m[2].trim() });
    const aliases = OR.asList(fm?.aliases ?? fm?.alias);
    const key = fm && Object.keys(fm).find(k => k.toLowerCase() === 'created');
    const file = this.files.get(path);
    if (file) file.created = key ? OR.parseDate(fm[key]) : null;
    return { path, text, body, fm, links, tags: [...tags], headings, aliases, title: OR.stem(path), out: new Set() };
  }

  buildLinks() {
    this.backlinks.clear();
    this.unresolved = 0;
    for (const n of this.notes.values()) {
      n.out = new Set();
      for (const l of n.links) {
        if (!l.path) continue;
        const t = this.resolve(l.path, n.path);
        l.resolved = t;
        if (!t) { this.unresolved++; continue; }
        if (t === n.path) continue;
        n.out.add(t);
        if (!this.backlinks.has(t)) this.backlinks.set(t, new Set());
        this.backlinks.get(t).add(n.path);
      }
    }
  }

  /* Auflösung wie Obsidian: exakter Pfad, relativ, dann kürzester passender Dateiname */
  resolve(link, from = '') {
    if (!link) return null;
    link = link.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\//, '');
    const tries = [link, link + '.md'];
    const dir = OR.dirname(from);
    if (dir) { const r = OR.joinPath(dir, link); tries.push(r, r + '.md'); }
    for (const t of tries) { const p = this.lower.get(t.toLowerCase()); if (p) return p; }
    const base = OR.basename(link).toLowerCase();
    const cands = this.byName.get(base) || [];
    if (!cands.length) return null;
    if (cands.length === 1) return cands[0];
    const ll = link.toLowerCase();
    const suffix = cands.filter(c => { const cl = c.toLowerCase(); return cl.endsWith(ll) || cl.endsWith(ll + '.md'); });
    const pool = suffix.length ? suffix : cands;
    const same = pool.find(c => OR.dirname(c) === dir);
    return same || pool.slice().sort((a, b) => a.length - b.length)[0];
  }

  /* Änderungsdatum/Größe für alle Dateien nachladen (nur bei Bedarf, z. B. Sortierung) */
  async stats() {
    const todo = [...this.files.values()].filter(f => f.mtime == null);
    for (let i = 0; i < todo.length; i += 64) await Promise.all(todo.slice(i, i + 64).map(async f => {
      try { const file = await OR.within(f.getFile(), OR.limits.fs); f.mtime = file.lastModified; f.size = file.size; } catch (e) { f.mtime = 0; f.size = 0; OR.log.fail('Dateidatum', e); }
    }));
  }

  async url(path) {
    if (this.blobs.has(path)) return this.blobs.get(path);
    const f = this.files.get(path);
    const file = await f.getFile();
    const type = OR.MIME[f.ext] || file.type || 'application/octet-stream';
    const u = URL.createObjectURL(new Blob([file], { type }));
    this.blobs.set(path, u);
    return u;
  }

  dispose() { for (const u of this.blobs.values()) URL.revokeObjectURL(u); this.blobs.clear(); }
};
