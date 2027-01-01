'use strict';
/* Obsidian Reader – gemeinsame Hilfsfunktionen */
const OR = window.OR = {};

OR.$ = (s, r = document) => r.querySelector(s);
OR.$$ = (s, r = document) => Array.from(r.querySelectorAll(s));

OR.el = (tag, attrs = {}, ...children) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null) e.append(c);
  return e;
};

OR.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* Normalisierung für Suche: klein, ohne Akzente/Umlaut-Punkte, LÄNGENERHALTEND (für Snippet-Positionen) */
const _normCache = new Map();
OR.norm = s => {
  let l = s.toLowerCase();
  if (l.length !== s.length) l = Array.from(s, c => { const x = c.toLowerCase(); return x.length === c.length ? x : c; }).join('');
  return l.replace(/[^\x00-\x7f]/g, c => {
    let r = _normCache.get(c);
    if (r === undefined) { const d = c.normalize('NFD')[0]; r = d.length === c.length ? d : c; _normCache.set(c, r); }
    return r;
  });
};

OR.ext = name => { const i = name.lastIndexOf('.'); return i > 0 ? name.slice(i + 1).toLowerCase() : ''; };
OR.basename = p => p.slice(p.lastIndexOf('/') + 1);
OR.dirname = p => { const i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i); };
OR.stem = p => { const b = OR.basename(p); const i = b.lastIndexOf('.'); return i > 0 ? b.slice(0, i) : b; };
OR.joinPath = (dir, rel) => {
  const out = dir ? dir.split('/') : [];
  for (const part of rel.split('/')) {
    if (part === '..') out.pop(); else if (part && part !== '.') out.push(part);
  }
  return out.join('/');
};
OR.slug = s => 'h-' + OR.norm(String(s)).replace(/[^a-z0-9\u00c0-\uffff]+/g, '-').replace(/^-|-$/g, '');

OR.IMAGE = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif', 'ico']);
OR.AUDIO = new Set(['mp3', 'wav', 'm4a', 'ogg', 'flac', 'webm3']);
OR.VIDEO = new Set(['mp4', 'webm', 'mov', 'mkv', 'ogv']);
OR.MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  bmp: 'image/bmp', avif: 'image/avif', ico: 'image/x-icon', pdf: 'application/pdf', mp3: 'audio/mpeg', wav: 'audio/wav',
  m4a: 'audio/mp4', ogg: 'audio/ogg', flac: 'audio/flac', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', ogv: 'video/ogg'
};
OR.kind = path => {
  const e = OR.ext(path);
  if (e === 'md') return 'note';
  if (OR.IMAGE.has(e)) return 'image';
  if (e === 'pdf') return 'pdf';
  if (OR.AUDIO.has(e)) return 'audio';
  if (OR.VIDEO.has(e)) return 'video';
  return 'other';
};

OR.debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

OR.collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

/* Vergleichsfunktion für Sortiermodi: name-asc|name-desc|created-desc|created-asc|mtime-desc|mtime-asc|size-desc
   „Erstellt“: Dateien ohne Datum stehen in beiden Richtungen am Ende, nach Name */
OR.sorter = (mode, nameOf, fileOf = x => x) => {
  const byName = (a, b) => OR.collator.compare(nameOf(a), nameOf(b));
  switch (mode) {
    case 'name-desc': return (a, b) => byName(b, a);
    case 'created-desc':
    case 'created-asc': {
      const dir = mode === 'created-asc' ? 1 : -1;
      return (a, b) => {
        const x = fileOf(a).created, y = fileOf(b).created;
        return (x == null) - (y == null) || (x != null && y != null && (x - y) * dir) || byName(a, b);
      };
    }
    case 'mtime-desc': return (a, b) => (fileOf(b).mtime || 0) - (fileOf(a).mtime || 0) || byName(a, b);
    case 'mtime-asc': return (a, b) => (fileOf(a).mtime || 0) - (fileOf(b).mtime || 0) || byName(a, b);
    case 'size-desc': return (a, b) => (fileOf(b).size || 0) - (fileOf(a).size || 0) || byName(a, b);
    default: return byName;
  }
};

/* Kleiner IndexedDB-Speicher: Verzeichnis-Handle; inhaltsbezogene Einträge nur verschlüsselt über OR.tresor (enc.*) */
OR.idb = {
  _db: null,
  async db() {
    if (this._db) return this._db;
    this._db = await new Promise((res, rej) => {
      const r = indexedDB.open('obsidian-reader', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return this._db;
  },
  async get(k) {
    // Zeitlimit: ein hängender Speicher darf das Einlesen nicht aufhalten
    try { return await OR.within(this.db().then(db => new Promise((res, rej) => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); })), OR.limits.db); }
    catch (e) { OR.log.fail('Zwischenspeicher', e); return undefined; }
  },
  async set(k, v) {
    try { await OR.within(this.db().then(db => new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error); })), OR.limits.db); }
    catch (e) { OR.log.fail('Speichern', e); }
  },
  async keys() {
    try { return await OR.within(this.db().then(db => new Promise((res, rej) => { const r = db.transaction('kv').objectStore('kv').getAllKeys(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); })), OR.limits.db); }
    catch (e) { OR.log.fail('Zwischenspeicher', e); return []; }
  },
  async del(k) {
    try { await OR.within(this.db().then(db => new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error); })), OR.limits.db); }
    catch (e) { OR.log.fail('Löschen', e); }
  },
  async delPrefix(prefix) {
    try { const db = await this.db(); await new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(IDBKeyRange.bound(prefix, prefix + '\uffff')); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
    catch { /* ignorieren */ }
  }
};

OR.store = {
  get(k, d) { try { const v = localStorage.getItem('or.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('or.' + k, JSON.stringify(v)); } catch { /* ignorieren */ } }
};
