/* Oberfläche & Ablauf */
(() => {
  const { $, $$, el } = OR;
  const app = OR.app = { vault: null, search: null, current: null, highlight: null, folderOpen: new Set() };
  const view = $('#view'), welcome = $('#welcome');

  const CALLOUTS = {
    note: ['pencil', '#448aff'], info: ['info', '#00b8d4'], todo: ['clipboard', '#448aff'], abstract: ['list', '#00b0ff'], summary: ['list', '#00b0ff'], tldr: ['list', '#00b0ff'],
    tip: ['flame', '#00bfa5'], hint: ['flame', '#00bfa5'], important: ['flame', '#00bfa5'], success: ['check-circle', '#08b94e'], check: ['check-circle', '#08b94e'], done: ['check-circle', '#08b94e'],
    question: ['question', '#e0ac00'], help: ['question', '#e0ac00'], faq: ['question', '#e0ac00'], warning: ['warning', '#ec7500'], caution: ['warning', '#ec7500'], attention: ['warning', '#ec7500'],
    failure: ['x-circle', '#e93147'], fail: ['x-circle', '#e93147'], missing: ['x-circle', '#e93147'], danger: ['bolt', '#e93147'], error: ['bolt', '#e93147'], bug: ['bug', '#e93147'],
    example: ['list', '#7c4dff'], quote: ['quote', '#9e9e9e'], cite: ['quote', '#9e9e9e']
  };
  OR.hydrateIcons();

  /* ---------- Vault laden ---------- */
  const loadStatus = $('#load-status');
  const status = msg => { loadStatus.textContent = msg; $('#st-left').textContent = msg; };

  /* Verknüpfung mit „…/#vault=<Pfad>“: der Browser öffnet keinen Ordner per Pfad, aber die App legt ihn zum Einfügen in die Zwischenablage.
     Das Fragment geht nicht an den Server. Nur für diese Sitzung gemerkt (übersteht den Neustart nach einem Update) */
  const vaultPath = (() => {
    const m = /^#vault=(.+)$/.exec(location.hash);
    if (!m) return sessionStorage.getItem('or.vaultPath');
    let p = m[1];
    try { p = decodeURIComponent(p); } catch { /* „%“ im Ordnernamen */ }
    sessionStorage.setItem('or.vaultPath', p);
    history.replaceState(null, '', location.pathname + location.search);
    return p;
  })();
  if (vaultPath) $('#path-hint').hidden = false;

  async function openPicker() {
    if (!window.showDirectoryPicker) { $('#dir-input').click(); return; }
    if (vaultPath) navigator.clipboard?.writeText(vaultPath).catch(e => OR.log.fail('Zwischenablage', e));
    OR.log.add('Ordnerdialog geöffnet');
    try {
      const h = await window.showDirectoryPicker({ id: 'obsidian-vault', mode: 'read' });
      await loadHandle(h);
    } catch (e) {
      if (e.name === 'AbortError') return;
      console.warn(e);
      status('Ordnerauswahl blockiert (evtl. Firmen-Richtlinie) – bitte Kompatibilitätsmodus nutzen.');
      $('#dir-input').click();
    }
  }

  let latest = 0; // nur das zuletzt begonnene Öffnen darf die Anzeige übernehmen
  let busy = 0; // laufende Einlesevorgänge

  /* Einlesen mit laufender Anzeige; alle 5 s ein Zwischenstand ins Log */
  async function loading(mode, job) {
    Object.assign(OR.diag, { files: 0, dirs: 0, open: 0, read: 0, total: 0 });
    OR.log.add(`Einlesen beginnt (${mode})`);
    const started = performance.now();
    let ticks = 0;
    const state = () => { const d = OR.diag; return d.total ? `${d.read} / ${d.total} Notizen gelesen` : `${d.files} Dateien, ${d.dirs} Ordner (${d.open} offen)`; };
    status('Lese Ordner …');
    const timer = setInterval(() => {
      status(`Lese … ${state()} · ${Math.round((performance.now() - started) / 1000)} s`);
      if (++ticks % 5 === 0) OR.log.add('läuft: ' + state());
    }, 1000);
    busy++;
    try { await job(started, () => clearInterval(timer)); }
    catch (e) {
      console.warn(e);
      clearInterval(timer);
      OR.log.fail('Einlesen', e);
      status(`Einlesen abgebrochen (${e.name}). Bitte das Diagnose-Log kopieren.`);
    }
    finally { clearInterval(timer); busy--; syncedAt = Date.now(); }
  }

  const loadHandle = h => loading('Ordnerzugriff', async (started, done) => {
    const attempt = ++latest;
    const remember = async () => { if (attempt === latest) await OR.idb.set('lastHandle', h); };
    // Schnellstart: sofort aus dem Zwischenspeicher anzeigen, danach im Hintergrund mit dem Ordner abgleichen
    const tresor = app.vault?.name !== h.name ? await OR.tresor.open({ name: h.name, handle: h }) : null;
    const stored = await tresor?.box?.get('cache');
    if (stored?.files) {
      const quick = OR.Vault.fromCache(h, stored);
      quick.tresor = tresor;
      quick.attempt = attempt;
      quick.started = started;
      OR.log.add(`Aus Zwischenspeicher: ${quick.notes.size} Notizen, ${quick.files.size} Dateien`);
      await remember();
      await finish(quick, done);
      await sync(quick, h, true);
      return;
    }
    const v = await OR.Vault.fromHandle(h);
    v.started = started; // Einlesezeit inkl. Ordner durchsuchen
    v.attempt = attempt;
    OR.log.add(`Ordner durchsucht: ${OR.diag.files} Dateien, ${OR.diag.dirs} Ordner${v.rest ? ', Anhangsordner zurückgestellt' : ''}`);
    if (v.files.size || v.rest) await remember(); // ein leerer Ordner wird nicht „letzter Vault“
    await finish(v, done);
  });

  /* Abgleich mit dem Ordner: nach dem Schnellstart (initial) und bei offener App.
   * Ändert sich nichts, bleibt die Anzeige unberührt. */
  let syncing = false, syncedAt = 0;
  async function sync(old, h, initial = false) {
    const started = performance.now();
    const secs = () => ((performance.now() - started) / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 });
    const folderErrors = () => Object.entries(OR.log.counts).reduce((n, [k, c]) => n + (k.includes('Ordner') ? c : 0), 0);
    syncing = true;
    try {
      const before = folderErrors();
      const fresh = await OR.Vault.fromHandle(h);
      const cache = old.snapshot();
      await fresh.load(cache);
      if (fresh.rest) await fresh.loadRest(cache);
      // Unvollständig gelesen (z. B. Netzlaufwerk kurz weg): nichts als gelöscht werten
      if (folderErrors() > before || (!fresh.files.size && old.files.size)) throw Object.assign(new Error('unvollständig'), { name: 'Ordner nicht vollständig lesbar' });
      for (const p of fresh.failed) { // gerade nicht lesbar: bisherigen Stand behalten
        const note = old.notes.get(p);
        if (!note) continue;
        fresh.notes.set(p, note);
        Object.assign(fresh.files.get(p), { mtime: old.files.get(p).mtime, size: old.files.get(p).size });
      }
      if (fresh.failed.length) fresh.buildLinks();
      const changed = [...fresh.notes].filter(([p, n]) => old.notes.get(p)?.text !== n.text).length;
      const removed = [...old.files.keys()].filter(p => !fresh.files.has(p)).length;
      const differs = changed || removed || fresh.files.size !== old.files.size || JSON.stringify(fresh.bookmarks) !== JSON.stringify(old.bookmarks);
      if (initial || differs) OR.log.add(`Abgleich: ${changed} geändert, ${removed} entfernt, ${fresh.failed.length} nicht lesbar, ${secs()} s`);
      if (app.vault !== old || (!initial && !differs)) return; // inzwischen neu geöffnet bzw. nichts zu tun
      fresh.tresor = await OR.tresor.open(fresh);
      fresh.id = fresh.tresor.id || old.id;
      await adopt(old, fresh, differs);
      fresh.tresor.box?.set('cache', fresh.record());
      $('#st-left').textContent = `${fresh.notes.size} Notizen · ${fresh.files.size - fresh.notes.size - fresh.failed.length} Anhänge · ${fresh.unresolved} offene Links` +
        (fresh.failed.length ? ` · ${fresh.failed.length} nicht lesbar` : '') + ` · abgeglichen in ${secs()} s: ${changed} geändert, ${removed} entfernt`;
    } catch (e) {
      console.warn(e);
      OR.log.fail('Abgleich', e);
      if (app.vault === old) $('#st-left').textContent = `Abgleich fehlgeschlagen (${e.name}). Angezeigt wird der bisherige Stand.`;
    } finally {
      syncing = false;
      syncedAt = Date.now();
    }
  }

  /* Abgeglichenen Stand übernehmen: Gelöschtes aus Tabs, Baum, Suche und Ansicht entfernen */
  async function adopt(old, fresh, differs) {
    const cur = app.current, top = view.scrollTop, treeTop = $('#tree').scrollTop;
    const isNote = !!view.querySelector('.note'), isGraph = !!view.querySelector('.graph-view');
    // Eine Notiz wird neu aufgebaut; ein offenes Bild/PDF behält seine Adresse
    if (differs && isNote) old.dispose();
    else for (const [p, url] of old.blobs) if (fresh.files.has(p)) fresh.blobs.set(p, url);
    app.vault = fresh;
    offerKey();
    app.search = new OR.Search(fresh);
    const kept = t => !t.path || t.path === '#graph' || fresh.files.has(t.path);
    const index = app.tabs.slice(0, app.tab).filter(kept).length;
    app.tabs = app.tabs.filter(kept);
    if (!app.tabs.length) app.tabs = [{ path: null }];
    app.tab = Math.min(index, app.tabs.length - 1);
    if (app.last && !fresh.files.has(app.last)) app.last = undefined;
    renderTree(); renderBookmarks(); sortStats(fresh);
    renderTabs(); saveTabs();
    runSearch();
    if (isGraph) showGraph();
    else if (cur && fresh.files.has(cur)) {
      revealInTree(cur);
      if (differs && isNote) {
        app.current = null;
        await show(cur);
        view.scrollTop = top;
      } else updateSidebar(cur);
      $('#tree').scrollTop = treeTop;
    } else if (cur) { // die angezeigte Datei wurde gelöscht
      app.current = null;
      const next = app.tabs[app.tab].path || [...fresh.notes.keys()].find(p => /^(readme|index|start|home|welcome|willkommen)\.md$/i.test(p)) || [...fresh.notes.keys()].sort(OR.collator.compare)[0];
      if (next === '#graph' || !next) showGraph(); else go(next);
    }
  }

  /* Bei offener App abgleichen: beim Zurückkehren zum Fenster und sonst alle 5 Minuten */
  async function resync(minAge) {
    const v = app.vault;
    if (!v?.handle || v.pending || syncing || busy || document.hidden || Date.now() - syncedAt < minAge) return;
    syncedAt = Date.now();
    if (await v.handle.queryPermission?.({ mode: 'read' }).catch(() => 'denied') === 'denied') return;
    if (syncing || busy || app.vault !== v) return;
    Object.assign(OR.diag, { files: 0, dirs: 0, open: 0, read: 0, total: 0 });
    await sync(v, v.handle);
  }
  window.addEventListener('focus', () => resync(OR.limits.resync));
  document.addEventListener('visibilitychange', () => resync(OR.limits.resync));
  setInterval(() => resync(OR.limits.resyncIdle), 30000);

  // Datum/Größe der Anhänge (nur für diese Sortierungen) nicht abwarten
  function sortStats(v) {
    if (!/^(mtime|size)/.test(OR.store.get('sort.tree', ''))) return;
    v.stats().then(() => { if (app.vault !== v) return; renderTree(); if (app.current) revealInTree(app.current); });
  }

  async function finish(v, done) {
    if (!v.files.size && !v.rest) { done(); status('Der Ordner enthält keine Dateien.'); return; }
    // Neu einlesen: Stand aus dem Arbeitsspeicher; nach Neustart: Zwischenspeicher
    v.tresor ||= await OR.tresor.open(v);
    v.id = v.tresor.id || v.name;
    const stored = !v.fromCache ? await v.tresor.box?.get('cache') : undefined;
    const storedNotes = stored && new Map(stored.notes);
    const cache = app.vault?.id === v.id ? app.vault.snapshot() : storedNotes;
    if (!v.fromCache) OR.log.add(`Zwischenspeicher: ${storedNotes?.size ?? 0} Einträge`);
    const t0 = v.started ?? performance.now();
    if (!v.fromCache) await v.load(cache);
    done(); // Anzeige des Fortschritts beenden
    if (!v.fromCache) OR.log.add(`Notizen gelesen: ${v.notes.size}, unverändert ${v.reused}, nicht lesbar ${v.failed.length}, davon Auswerten ${(OR.diag.parseMs / 1000).toFixed(1)} s`);
    const secs = ((performance.now() - t0) / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 });
    // Tabs: laufende Sitzung, sonst verschlüsselter Speicher, sonst Klartext einer früheren Version
    const saved = sessions.get(v.id) || await v.tresor.box?.get('tabs') || legacyTabs(v.name);
    if (v.attempt !== latest) return; // inzwischen wurde etwas anderes geöffnet
    if (app.vault?.id !== v.id) app.folderOpen = new Set(saved?.folders || []);
    applySettings(v.tresor.settings);
    OR.log.add(`Schlüsseldatei: ${v.tresor.state}, Einstellungen darin: ${v.tresor.settings ? 'ja' : 'nein'}, aufgeklappte Ordner: ${app.folderOpen.size}`);
    app.vault?.dispose();
    app.vault = v;
    app.search = new OR.Search(v);
    $('#app').classList.remove('no-vault');
    $('#vault-name').textContent = v.name;
    document.title = v.name + ' – Obsidian Reader';
    renderTree();
    const showCounts = () => {
      $('#st-left').textContent = `${v.notes.size} Notizen · ` + (v.pending ? 'Anhänge werden gesucht …' : `${v.files.size - v.notes.size - v.failed.length} Anhänge · ${v.unresolved} offene Links`) +
        (v.failed.length ? ` · ${v.failed.length} nicht lesbar` : '') +
        (v.fromCache ? ` · aus dem Zwischenspeicher in ${secs} s · gleiche mit dem Ordner ab …` : ` · eingelesen in ${secs} s` + (v.reused ? ` (${v.reused} unverändert übernommen)` : ''));
    };
    const saveCache = () => {
      if (v.fromCache || !v.tresor.box) return;
      if (stored?.files?.length !== v.files.size || storedNotes.size !== v.notes.size || v.reused !== v.notes.size) v.tresor.box.set('cache', v.record());
    };
    if (v.rest) {
      v.pending = v.loadRest(cache).then(() => {
        v.pending = null;
        OR.log.add(`Anhangsordner durchsucht: ${v.files.size} Dateien insgesamt`);
        saveCache();
        if (app.vault !== v) return;
        app.search = new OR.Search(v);
        showCounts(); renderTree(); renderBookmarks(); sortStats(v);
        if (app.current && v.files.has(app.current)) { revealInTree(app.current); updateSidebar(app.current); }
      });
    } else saveCache();
    showCounts();
    if (v.failed.length) console.warn('Nicht lesbare Dateien:', v.failed);
    // Suchindex erst nach der ersten Anzeige im Leerlauf aufbauen
    (window.requestIdleCallback || setTimeout)(() => { if (app.search?.vault === v) app.search.docs; }, { timeout: 3000 });
    renderBookmarks();
    // zuletzt offene Datei liegt im Anhangsordner: darauf warten
    const wanted = [parseHash()?.path, saved?.last, ...(saved?.tabs || [])];
    if (v.pending && wanted.some(p => p && p !== '#graph' && !v.files.has(p))) await v.pending;
    const kept = p => p === '#graph' || v.files.has(p);
    app.tabs = (saved?.tabs || []).filter(kept).map(path => ({ path }));
    // gespeicherte Position bezieht sich auf die alte Liste: fehlende Tabs davor abziehen
    app.tab = Math.min((saved?.tabs || []).slice(0, saved?.active || 0).filter(kept).length, Math.max(0, app.tabs.length - 1));
    const last = app.tabs[app.tab]?.path || saved?.last;
    app.last = saved?.last;
    sortStats(v);
    const fromHash = parseHash();
    if (!app.tabs.length) app.tabs = [{ path: null }];
    renderTabs();
    saveTabs();
    offerKey();
    if (fromHash && v.files.has(fromHash.path)) route();
    else if (last === '#graph') showGraph();
    else if (last && v.files.has(last)) go(last);
    else {
      const start = [...v.notes.keys()].find(p => /^(readme|index|start|home|welcome|willkommen)\.md$/i.test(p)) || [...v.notes.keys()].sort(OR.collator.compare)[0];
      if (start) go(start); else showGraph();
    }
    OR.log.add('Vault angezeigt');
  }

  /* ---------- Schlüsseldatei ---------- */
  let keyDismissed = false;
  const keyText = {
    missing: 'Ohne Schlüsseldatei im Vault wird nichts über seinen Inhalt gespeichert: kein Schnellstart, Tabs nur bis zum Schließen.',
    invalid: `„${OR.tresor.FILE}“ im Vault ist keine gültige Schlüsseldatei. Sie wird nicht ersetzt; bitte selbst löschen und neu anlegen.`,
    elsewhere: 'Die Datei liegt nicht im Ordner „.obsidian“ des Vaults. Bitte dorthin verschieben (nicht kopieren) oder dort neu anlegen.',
    downloaded: `Bitte „${OR.tresor.FILE}“ aus den Downloads in den Ordner „.obsidian“ des Vaults verschieben (nicht kopieren) und den Vault neu öffnen.`,
    failed: 'Die Schlüsseldatei ließ sich nicht anlegen.'
  };
  function showKeyBanner(state) {
    $('#key-text').textContent = keyText[state] || '';
    $('#key-create').hidden = state === 'invalid';
    $('#key-banner').hidden = !keyText[state] || keyDismissed;
  }
  const offerKey = () => showKeyBanner(app.vault.tresor.state);
  $('#key-close').onclick = () => { keyDismissed = true; $('#key-banner').hidden = true; };
  $('#key-create').onclick = async () => {
    const v = app.vault;
    let tresor;
    try { tresor = await OR.tresor.create(v); }
    catch (e) { OR.log.fail('Schlüsseldatei', e); showKeyBanner('failed'); return; }
    if (app.vault !== v || tresor.state === 'aborted') return;
    if (tresor.box) {
      v.tresor = tresor;
      if (tresor.settings) applySettings(tresor.settings); else shareSettings();
      saveTabs();
      await v.pending;
      tresor.box.set('cache', v.record());
    }
    showKeyBanner(tresor.state);
  };

  /* ---------- Einstellungen: im Browser und, mit Schlüsseldatei, im Vault für alle Rechner ---------- */
  const settingValues = () => ({ theme: OR.store.get('theme', 'dark'), sortTree: sortSel.value, sortSearch: $('#search-sort').value, folders: [...app.folderOpen] });
  /* Aufgeklappte Ordner: verschlüsselt im Browser (mit den Tabs) und in der Schlüsseldatei.
     Geschrieben wird gebündelt und nur nach eigenem Klick, sonst dürfte der Browser nicht nach Schreibrecht fragen */
  let folderTimer;
  function rememberFolders(byUser) {
    saveTabs();
    if (!byUser) return;
    clearTimeout(folderTimer);
    folderTimer = setTimeout(shareSettings, 600);
  }
  /* Werte aus der Datei haben Vorrang; Unbekanntes wird ignoriert */
  function applySettings(s) {
    if (!s) return;
    if (Array.isArray(s.folders)) app.folderOpen = new Set(s.folders.filter(f => typeof f === 'string'));
    if (['dark', 'light', 'auto'].includes(s.theme)) setTheme(s.theme);
    for (const [select, key, value] of [[sortSel, 'sort.tree', s.sortTree], [$('#search-sort'), 'sort.search', s.sortSearch]]) {
      if (![...select.options].some(o => o.value === value)) continue;
      select.value = value;
      OR.store.set(key, value);
    }
  }
  async function shareSettings() {
    const save = app.vault?.tresor?.save;
    if (save && !await save(settingValues())) $('#st-left').textContent = 'Einstellung gilt nur auf diesem Rechner: Schreiben in die Schlüsseldatei nicht möglich.';
  }

  /* ---------- Tabs und zuletzt geöffnete Notiz: im Arbeitsspeicher, dauerhaft nur verschlüsselt ---------- */
  const sessions = new Map(); // Vault-Kennung -> { tabs, active, last }

  /* Bis 1.10 lagen Tabs, zuletzt geöffnete Notiz und Schnellstart unverschlüsselt: beim Start löschen, Tabs vorher merken */
  const legacy = new Map();
  for (const k of Object.keys(localStorage)) {
    const m = /^or\.(tabs|last)\.(.*)$/s.exec(k);
    if (!m) continue;
    if (!legacy.has(m[2])) legacy.set(m[2], {});
    legacy.get(m[2])[m[1]] = OR.store.get(k.slice(3));
    localStorage.removeItem(k);
  }
  OR.idb.delPrefix('cache.');
  const legacyTabs = name => { const o = legacy.get(name); return o && { tabs: o.tabs?.tabs || [], active: o.tabs?.active || 0, last: o.last }; };

  /* Start: den zuletzt geöffneten Vault ohne Klick öffnen. Verlangt der Browser die Freigabe neu, bleibt genau ein Klick */
  /* Was hat den letzten Start überlebt? Zähler in beiden Browser-Speichern; bleibt er bei 1, löscht der Browser beim Schließen */
  async function startDiag(h) {
    const starts = OR.store.get('starts', { n: 0, first: new Date().toISOString() });
    starts.n++;
    OR.store.set('starts', starts);
    const inDb = (await OR.idb.get('starts') || 0) + 1;
    await OR.idb.set('starts', inDb);
    OR.log.add(`Start Nr. ${starts.n} (Datenbank: ${inDb}), Speicher vorhanden seit ${starts.first}`);
    OR.log.add(`Gemerkter Ordner: ${h ? 'vorhanden' : 'fehlt'}, Fenster: ${matchMedia('(display-mode: standalone)').matches ? 'installierte App' : 'Browser'}, Pfad in der Adresse: ${vaultPath ? 'ja' : 'nein'}`);
    // Dauerhaften Speicher erbitten: schützt vor Verdrängung, nicht vor „beim Schließen löschen“
    const persisted = await navigator.storage?.persist?.().catch(() => undefined);
    OR.log.add('Dauerhafter Speicher: ' + (persisted === undefined ? 'unbekannt' : persisted ? 'ja' : 'nein'));
  }

  async function openRecent() {
    const h = await OR.idb.get('lastHandle');
    startDiag(h).catch(e => OR.log.fail('Diagnose', e));
    if (!h || !h.requestPermission || latest) return;
    const b = $('#btn-recent');
    b.hidden = false;
    b.textContent = `„${h.name}“ öffnen`;
    b.className = 'primary';
    $('#btn-open').className = 'secondary';
    $('#btn-open').textContent = 'Anderen Vault öffnen';
    // Während des Einlesens gesperrt: ein zweiter Klick läse den Ordner noch einmal
    const open = async () => {
      b.disabled = true;
      try { await loadHandle(h); }
      finally { b.disabled = false; }
    };
    b.onclick = async () => {
      try {
        const answer = await h.requestPermission({ mode: 'read' });
        OR.log.add('Freigabe Ordner: ' + answer);
        if (answer === 'granted') await open();
      } catch (e) { status('Zugriff nicht möglich: ' + e.message); }
    };
    b.disabled = true;
    let permission = 'prompt';
    try { permission = await h.queryPermission({ mode: 'read' }); }
    catch (e) { OR.log.fail('Freigabe', e); }
    OR.log.add('Start, Freigabe Ordner: ' + permission);
    if (!latest && permission === 'granted') return open();
    b.disabled = false;
    if (latest) return; // inzwischen selbst etwas geöffnet
    $('#permission-hint').hidden = false;
    b.focus();
  }

  async function reload() {
    if (!app.vault) return;
    if (app.vault.handle) { const cur = app.current; await loadHandle(app.vault.handle); await app.vault.pending; if (cur && app.vault.files.has(cur)) show(cur); }
    else $('#dir-input').click();
  }

  /* ---------- Dateibaum ---------- */
  function renderTree() {
    const root = { dirs: new Map(), files: [] };
    for (const f of app.vault.files.values()) {
      const parts = f.path.split('/'); let node = root;
      for (const d of parts.slice(0, -1)) { if (!node.dirs.has(d)) node.dirs.set(d, { dirs: new Map(), files: [] }); node = node.dirs.get(d); }
      node.files.push(f);
    }
    const build = (node, prefix) => {
      const frag = document.createDocumentFragment();
      const mode = OR.store.get('sort.tree', 'name-asc');
      const dirNames = [...node.dirs.keys()].sort(OR.collator.compare);
      if (mode === 'name-desc') dirNames.reverse();
      for (const name of dirNames) {
        const p = prefix ? prefix + '/' + name : name;
        const wrap = el('div', { class: 'tree-folder' + (app.folderOpen.has(p) ? ' open' : ''), 'data-folder': p });
        const head = el('div', { class: 'tree-item', role: 'treeitem' }, el('span', { class: 'arrow' }, OR.icon('chevron-right')), el('span', { text: name }));
        const kids = el('div', { class: 'tree-children' });
        let built = false;
        const fill = () => { if (!built) { kids.append(build(node.dirs.get(name), p)); built = true; } };
        if (app.folderOpen.has(p)) fill();
        head.onclick = e => {
          fill(); wrap.classList.toggle('open'); wrap.classList.contains('open') ? app.folderOpen.add(p) : app.folderOpen.delete(p);
          rememberFolders(e.isTrusted);
        };
        wrap.append(head, kids); frag.append(wrap);
      }
      for (const f of node.files.sort(OR.sorter(mode, f => f.kind === 'note' ? OR.stem(f.name) : f.name))) {
        const label = f.kind === 'note' ? OR.stem(f.name) : f.name;
        const item = el('div', { class: 'tree-item f-' + f.kind, 'data-path': f.path, role: 'treeitem', title: f.path },
          el('span', { class: 'arrow' }), OR.icon(OR.fileIcon(f.kind)), el('span', { text: label }), f.kind !== 'note' ? el('span', { class: 'ext', text: f.ext }) : null);
        item.onclick = e => (e.ctrlKey || e.metaKey ? openTab : go)(f.path);
        frag.append(item);
      }
      return frag;
    };
    $('#tree').replaceChildren(build(root, ''));
  }

  const sortSel = $('#tree-sort');
  sortSel.value = OR.store.get('sort.tree', 'name-asc');
  sortSel.onchange = async () => {
    OR.store.set('sort.tree', sortSel.value);
    shareSettings();
    if (!app.vault) return;
    if (/^(mtime|size)/.test(sortSel.value)) await app.vault.stats();
    renderTree();
    if (app.current) revealInTree(app.current);
  };

  function revealInTree(path) {
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i++) {
      const p = parts.slice(0, i).join('/');
      const f = $$('.tree-folder').find(x => x.dataset.folder === p);
      if (f && !f.classList.contains('open')) f.firstChild.click();
    }
    $$('.tree-item.active').forEach(x => x.classList.remove('active'));
    const it = $$('.tree-item').find(x => x.dataset.path === path);
    if (it) { it.classList.add('active'); it.scrollIntoView({ block: 'nearest' }); }
  }

  /* ---------- Routing ---------- */
  // In der Adresse (und damit im Browser-Verlauf) steht nur eine Nummer; die Zuordnung bleibt im Arbeitsspeicher
  const places = [], placeIds = new Map();
  if (location.hash.startsWith('#/')) history.replaceState(null, '', location.pathname + location.search); // alte Adressen mit Pfad bzw. Nummern einer früheren Sitzung
  function parseHash() {
    const m = /^#\/(\d+)$/.exec(location.hash);
    return m && places[m[1]] || null;
  }
  function go(path, sub = '') {
    const id = JSON.stringify([path, sub]);
    if (!placeIds.has(id)) placeIds.set(id, places.push({ path, sub }) - 1);
    const h = '#/' + placeIds.get(id);
    if (location.hash === h) route(); else location.hash = h;
  }
  function route() {
    if (!app.vault) return;
    if (location.hash === '#graph') return showGraph();
    const r = parseHash();
    if (r && app.vault.files.has(r.path)) show(r.path, r.sub);
  }
  window.addEventListener('hashchange', route);

  /* ---------- Anzeige ---------- */
  async function show(path, sub = '') {
    const f = app.vault.files.get(path);
    app.last = path;
    setTabPath(path);
    if (app.current !== path || !view.querySelector('.note,.viewer')) {
      app.current = path;
      $('#crumbs').replaceChildren(...path.split('/').flatMap((p, i, a) => i < a.length - 1 ? [p, ' / '] : [el('b', { text: f.kind === 'note' ? OR.stem(p) : p })]));
      revealInTree(path);
      // Notiz verweist auf noch nicht gefundene Dateien: erst den Anhangsordner abwarten
      if (app.vault.pending && app.vault.notes.get(path)?.links.some(l => l.path && !l.resolved)) await app.vault.pending;
      if (app.current !== path) return;
      if (f.kind === 'note') await renderNote(path);
      else await renderFile(f);
      if (app.current !== path) return; // inzwischen wurde weitergeklickt
      view.scrollTop = 0;
      updateSidebar(path);
    }
    if (sub) scrollToSub(sub);
    if (app.highlight) { highlightWords(view.querySelector('.note'), app.highlight); app.highlight = null; }
  }

  async function renderNote(path) {
    const n = app.vault.notes.get(path);
    if (!n) { view.replaceChildren(el('article', { class: 'note' }, unreadable(path))); return; }
    const art = el('article', { class: 'note' }, el('div', { class: 'note-title', text: n.title }));
    if (n.fm && Object.keys(n.fm).length) art.append(properties(n.fm));
    const body = el('div', { class: 'note-body' });
    body.append(OR.md.render(prep(n.body)));
    art.append(body);
    view.replaceChildren(art);
    await post(body, path, 0);
  }

  const unreadable = path => el('span', { class: 'embed-missing' }, OR.icon('warning'), 'Notiz nicht lesbar: ' + path);

  const prep = s => s.replace(/[ \t]\^([A-Za-z0-9-]+)[ \t]*$/gm, (_, id) => ` <span class="block-id" data-block="${id}"></span>`);

  function properties(fm) {
    const dl = el('dl');
    for (const [k, v] of Object.entries(fm)) {
      const dd = el('dd');
      const vals = Array.isArray(v) ? v : [v];
      vals.forEach((x, i) => {
        if (i) dd.append(', ');
        if (/^tags?$/i.test(k)) dd.append(tagEl(String(x).replace(/^#/, '')));
        else { const wl = /^\[\[(.+)\]\]$/.exec(String(x)); wl ? dd.append(linkEl(OR.parseTarget(wl[1]))) : dd.append(String(x)); }
      });
      dl.append(el('dt', { text: k }), dd);
    }
    return el('details', { class: 'properties', open: true }, el('summary', { text: 'Eigenschaften' }), dl);
  }

  const tagEl = t => el('a', { class: 'tag', href: '#', 'data-tag': t, text: '#' + t });
  const linkEl = t => el('a', { class: 'internal-link', href: '#', 'data-href': t.path, 'data-sub': t.sub, text: t.alias || t.path });

  /* Nachbearbeitung: Links, Tags, Callouts, Embeds, Bilder */
  async function post(root, from, depth) {
    // Callouts
    for (const bq of $$('blockquote', root)) {
      const p = bq.firstElementChild;
      if (!p || p.tagName !== 'P') continue;
      const m = /^\[!([\w-]+)\]([+-]?)[ \t]*([^\n]*)/.exec(p.textContent);
      if (!m) continue;
      const type = m[1].toLowerCase(), [icon, color] = CALLOUTS[type] || CALLOUTS.note;
      // Titelzeile aus erstem Absatz entfernen (bis zum ersten Zeilenumbruch)
      const titleFrag = document.createDocumentFragment();
      let node = p.firstChild, first = true;
      while (node && node.nodeName !== 'BR') {
        const next = node.nextSibling;
        if (first && node.nodeType === 3) node.textContent = node.textContent.replace(/^\[![\w-]+\][+-]?[ \t]*/, '');
        first = false; titleFrag.append(node); node = next;
      }
      if (node && node.nodeName === 'BR') node.remove();
      const title = el('div', { class: 'callout-title' }, OR.icon(icon));
      title.append(el('span', {}, titleFrag.textContent.trim() ? titleFrag : type.charAt(0).toUpperCase() + type.slice(1)));
      if (m[2]) title.append(OR.icon('chevron-down', 'fold'));
      if (!p.textContent.trim() && !p.querySelector('img,.embed-ph')) p.remove();
      const bodyEl = el('div', { class: 'callout-body' }, ...bq.childNodes);
      const c = el('div', { class: 'callout' + (m[2] ? ' foldable' : '') + (m[2] === '-' ? ' folded' : ''), 'data-callout': type }, title, bodyEl);
      c.style.setProperty('--c', color);
      bq.replaceWith(c);
    }
    // Tags in Textknoten
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest('code,pre,a,.callout-title') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    const texts = []; while (walker.nextNode()) texts.push(walker.currentNode);
    for (const t of texts) {
      OR.TAG_RE.lastIndex = 0;
      if (!OR.TAG_RE.test(t.data)) continue;
      OR.TAG_RE.lastIndex = 0;
      const frag = document.createDocumentFragment(); let last = 0;
      for (const m of t.data.matchAll(OR.TAG_RE)) {
        const s = m.index + m[1].length;
        frag.append(t.data.slice(last, s), tagEl(m[2])); last = s + 1 + m[2].length;
      }
      frag.append(t.data.slice(last)); t.replaceWith(frag);
    }
    // interne Links
    for (const a of $$('a.internal-link', root)) {
      const target = a.dataset.href ? app.vault.resolve(a.dataset.href, from) : from;
      if (target) { a.dataset.target = target; a.title = target; } else { a.classList.add('unresolved'); a.title = 'Nicht gefunden: ' + a.dataset.href; }
    }
    // Bilder mit lokaler Quelle
    for (const img of $$('img[data-vault-src]', root)) {
      const p = app.vault.resolve(img.dataset.vaultSrc, from);
      if (p) img.src = await app.vault.url(p); else img.replaceWith(el('span', { class: 'embed-missing' }, OR.icon('warning'), 'Bild nicht gefunden: ' + img.dataset.vaultSrc));
    }
    // Embeds
    for (const ph of $$('.embed-ph', root)) await embed(ph, from, depth);
    // Formeln (KaTeX, ohne \href/\url-Vertrauen)
    for (const m of $$('.math[data-tex]', root)) {
      try { katex.render(m.dataset.tex, m, { displayMode: m.classList.contains('math-block'), throwOnError: false, trust: false, strict: 'ignore' }); }
      catch (err) { m.textContent = m.dataset.tex; m.classList.add('math-error'); }
    }
    await OR.mermaid.render(root);
  }

  async function embed(ph, from, depth) {
    const { embed: link, sub, alias } = ph.dataset;
    const p = link ? app.vault.resolve(link, from) : from;
    if (!p) { ph.replaceWith(el('span', { class: 'embed-missing' }, OR.icon('warning'), 'Nicht gefunden: ' + link)); return; }
    const f = app.vault.files.get(p);
    const size = /^(\d+)(?:x(\d+))?$/.exec(alias || '');
    if (f.kind === 'image') {
      const img = el('img', { alt: size ? f.name : (alias || f.name), src: await app.vault.url(p) });
      if (size) { img.width = +size[1]; if (size[2]) img.height = +size[2]; }
      ph.replaceWith(img);
    } else if (f.kind === 'pdf') {
      const u = await app.vault.url(p);
      const page = /page=(\d+)/.exec(sub || '');
      ph.replaceWith(el('div', { class: 'embed pdf' },
        el('iframe', { class: 'pdf-embed', src: u + (page ? '#page=' + page[1] : ''), title: f.name }),
        el('div', { class: 'pdf-actions' }, el('a', { href: u, target: '_blank', rel: 'noopener' }, OR.icon('external'), f.name + ' in neuem Tab öffnen'))));
    } else if (f.kind === 'audio' || f.kind === 'video') {
      ph.replaceWith(el(f.kind, { class: 'media-embed', controls: true, src: await app.vault.url(p) }));
    } else if (f.kind === 'note') {
      if (depth >= 3) { ph.replaceWith(linkEl({ path: link, sub, alias: OR.stem(p) })); return; }
      const n = app.vault.notes.get(p);
      if (!n) { ph.replaceWith(unreadable(p)); return; }
      const src = sub ? OR.md.section(n.body, sub) : n.body;
      const box = el('div', { class: 'embed note-embed' }, el('div', { class: 'embed-title' }, el('a', { class: 'internal-link', href: '#', 'data-href': p, 'data-sub': sub, 'data-target': p }, OR.icon('embed'), OR.stem(p) + (sub ? ' › ' + sub : ''))));
      const inner = el('div');
      inner.append(src == null ? el('span', { class: 'embed-missing', text: 'Abschnitt nicht gefunden: ' + sub }) : OR.md.render(prep(src)));
      box.append(inner);
      ph.replaceWith(box);
      await post(inner, p, depth + 1);
    } else {
      ph.replaceWith(el('span', { class: 'embed-missing' }, OR.icon('file'), f.name));
    }
  }

  async function renderFile(f) {
    const u = await app.vault.url(f.path);
    const box = el('div', { class: 'viewer' });
    if (f.kind === 'image') box.append(el('img', { src: u, alt: f.name }));
    else if (f.kind === 'pdf') box.append(el('a', { href: u, target: '_blank', rel: 'noopener' }, OR.icon('external'), 'In neuem Tab öffnen'), el('iframe', { src: u, title: f.name }));
    else if (f.kind === 'audio' || f.kind === 'video') box.append(el(f.kind, { src: u, controls: true }));
    else box.append(el('p', { class: 'muted', text: `„${f.name}“ kann nicht angezeigt werden (Dateityp .${f.ext}).` }), el('a', { href: u, download: f.name }, OR.icon('download'), 'Datei herunterladen'));
    view.replaceChildren(box);
  }

  function scrollToSub(sub) {
    if (sub.startsWith('^')) {
      const b = $$('[data-block]', view).find(x => x.dataset.block === sub.slice(1));
      const t = b?.closest('li,p,blockquote,div') || b;
      if (t) { t.scrollIntoView({ block: 'center' }); t.classList.add('flash'); setTimeout(() => t.classList.remove('flash'), 1500); }
      return;
    }
    const s = OR.norm(sub.replace(/^\^/, ''));
    const h = $$('[data-heading]', view).find(x => OR.norm(x.dataset.heading) === s) || $$('[data-heading]', view).find(x => OR.norm(x.dataset.heading).includes(s));
    if (h) h.scrollIntoView({ block: 'start' });
  }

  function highlightWords(root, words) {
    if (!root || !words.length) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest('svg') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    const texts = []; while (walker.nextNode()) texts.push(walker.currentNode);
    let first = null;
    for (const t of texts) {
      const n = OR.norm(t.data); const ranges = [];
      for (const w of words) { let i = n.indexOf(w); while (i >= 0) { ranges.push([i, i + w.length]); i = n.indexOf(w, i + w.length); } }
      if (!ranges.length) continue;
      ranges.sort((a, b) => a[0] - b[0]);
      const frag = document.createDocumentFragment(); let last = 0;
      for (const [a, b] of ranges) { if (a < last) continue; frag.append(t.data.slice(last, a)); const m = el('mark', { class: 'search-hit', text: t.data.slice(a, b) }); first ||= m; frag.append(m); last = b; }
      frag.append(t.data.slice(last)); t.replaceWith(frag);
    }
    first?.scrollIntoView({ block: 'center' });
  }

  /* ---------- Rechte Seitenleiste ---------- */
  function updateSidebar(path) {
    const n = app.vault.notes.get(path);
    $('#outline').replaceChildren(...(n ? n.headings.map(h => { const d = el('div', { text: h.text, title: h.text }); d.style.paddingLeft = (h.level - 1) * 12 + 6 + 'px'; d.onclick = () => scrollToSub(h.text); return d; }) : []));
    const bl = [...(app.vault.backlinks.get(path) || [])].sort(OR.collator.compare);
    $('#bl-count').textContent = bl.length;
    $('#backlinks').replaceChildren(...bl.map(p => linkItem(p)));
    const outs = n ? n.links.filter(l => l.path) : [];
    const seen = new Set();
    const items = [];
    for (const l of outs) { const k = l.resolved || '?' + l.path; if (seen.has(k)) continue; seen.add(k); items.push(l.resolved ? linkItem(l.resolved) : el('div', { class: 'link-item missing', title: 'Nicht vorhanden' }, OR.icon('file'), l.path)); }
    $('#ol-count').textContent = items.length;
    $('#outlinks').replaceChildren(...items);
    localGraph();
  }
  const linkItem = p => { const d = el('div', { class: 'link-item', title: p }, OR.icon(OR.fileIcon(app.vault.files.get(p)?.kind)), el('span', { text: app.vault.files.get(p)?.kind === 'note' ? OR.stem(p) : OR.basename(p) })); d.onclick = () => go(p); return d; };

  function neighbors(p) {
    const s = new Set([...(app.vault.notes.get(p)?.out || [])].filter(q => app.vault.notes.has(q)));
    for (const b of app.vault.backlinks.get(p) || []) s.add(b);
    return s;
  }

  let lg;
  function localGraph() {
    if (!app.current) return;
    lg ||= new OR.Graph($('#local-graph'), p => go(p));
    const depth = +$('#graph-depth').value;
    const seen = new Set([app.current]); let frontier = [app.current];
    for (let d = 0; d < depth && seen.size < 300; d++) {
      const next = [];
      for (const p of frontier) for (const q of neighbors(p)) if (!seen.has(q)) { seen.add(q); next.push(q); }
      frontier = next;
    }
    const nodes = [...seen].map(id => ({ id, label: OR.stem(id) }));
    const edges = [];
    for (const a of seen) for (const b of app.vault.notes.get(a)?.out || []) if (seen.has(b) && b !== a) edges.push([a, b]);
    lg.set(nodes, edges, app.current);
  }
  $('#graph-depth').onchange = localGraph;

  function showGraph() {
    if (!app.vault) return;
    if (location.hash !== '#graph') { location.hash = '#graph'; return; }
    app.current = null;
    setTabPath('#graph');
    $('#crumbs').replaceChildren(el('b', { text: 'Graph' }));
    const notes = [...app.vault.notes.values()];
    const cap = 1500;
    const list = notes.length > cap ? notes.slice().sort((a, b) => (b.out.size + (app.vault.backlinks.get(b.path)?.size || 0)) - (a.out.size + (app.vault.backlinks.get(a.path)?.size || 0))).slice(0, cap) : notes;
    const ids = new Set(list.map(n => n.path));
    const canvas = el('canvas');
    view.replaceChildren(el('div', { class: 'graph-view' }, canvas, el('div', { class: 'gv-info', text: `${list.length} Notizen${notes.length > cap ? ` (Top ${cap} von ${notes.length})` : ''} · Mausrad = Zoom · Ziehen = Verschieben` })));
    const g = new OR.Graph(canvas, p => go(p));
    const edges = [];
    for (const n of list) for (const b of n.out) if (ids.has(b)) edges.push([n.path, b]);
    g.set(list.map(n => ({ id: n.path, label: n.title })), edges, null);
  }

  /* ---------- Suche ---------- */
  const runSearch = OR.debounce(() => {
    const q = $('#search-input').value;
    const out = $('#search-results');
    if (!app.search || !q.trim()) { out.replaceChildren(); $('#search-info').textContent = ''; return; }
    const t0 = performance.now();
    const { results, fuzzy, total } = app.search.search(q, 2000);
    const sm = $('#search-sort').value;
    if (sm !== 'score') results.sort(OR.sorter(sm, r => r.doc.note.title, r => app.vault.files.get(r.path)));
    $('#search-info').textContent = `${total || 0} Treffer · ${Math.round(performance.now() - t0)} ms` + (fuzzy.length ? ` · ähnlich: ${fuzzy.slice(0, 5).join(', ')}` : '');
    out.replaceChildren(...results.slice(0, 100).map(r => {
      const words = [...new Set(r.hits)];
      const d = el('div', { class: 'sr' }, el('div', { class: 'sr-title', text: r.doc.note.title }), el('div', { class: 'sr-path', text: r.path }));
      for (const s of app.search.snippets(r.doc, words, 2)) {
        const sn = el('div', { class: 'sr-snip' }); let last = 0; const ranges = [];
        for (const w of words) { let i = s.norm.indexOf(w); while (i >= 0) { ranges.push([i, i + w.length]); i = s.norm.indexOf(w, i + w.length); } }
        ranges.sort((a, b) => a[0] - b[0]);
        if (s.pre) sn.append('… ');
        for (const [a, b] of ranges) { if (a < last) continue; sn.append(s.text.slice(last, a), el('mark', { text: s.text.slice(a, b) })); last = b; }
        sn.append(s.text.slice(last) + (s.post ? ' …' : ''));
        d.append(sn);
      }
      d.onclick = () => { app.highlight = words; if (app.current === r.path) { app.current = null; } go(r.path); };
      return d;
    }));
  }, 150);
  $('#search-input').addEventListener('input', runSearch);
  // Operator-Chips in der Suchhilfe fügen den Operator ins Suchfeld ein
  $$('.search-help [data-op]').forEach(c => c.onclick = () => {
    const i = $('#search-input'); i.value = (i.value.trim() + ' ' + c.dataset.op).trimStart(); i.focus(); runSearch();
  });
  $('#search-sort').value = OR.store.get('sort.search', 'score');
  $('#search-sort').onchange = () => { OR.store.set('sort.search', $('#search-sort').value); shareSettings(); runSearch(); };

  function openSearch(q) {
    setTab('search');
    $('#app').classList.remove('hide-left');
    const i = $('#search-input');
    if (q != null) { i.value = q; runSearch(); }
    i.focus(); i.select();
  }

  function setTab(t) {
    $$('.pane-tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
    $$('.pane').forEach(p => p.classList.toggle('active', p.id === 'pane-' + t));
  }
  $$('.pane-tabs button').forEach(b => b.onclick = () => setTab(b.dataset.tab));

  /* ---------- Schnellwechsler ---------- */
  let swSel = 0, swItems = [];
  function openSwitcher() {
    if (!app.search) return;
    $('#switcher').hidden = false;
    const i = $('#switcher-input'); i.value = ''; swFill(); i.focus();
  }
  function swFill() {
    swItems = app.search.quick($('#switcher-input').value);
    swSel = 0;
    $('#switcher-list').replaceChildren(...swItems.map((r, i) => {
      const f = app.vault.files.get(r.path);
      const d = el('div', { class: 'sw' + (i === 0 ? ' sel' : '') }, (f.kind === 'note' ? OR.stem(r.path) : f.name) + (r.alias ? ` (${r.alias})` : ''), el('small', { text: OR.dirname(r.path) }));
      d.onclick = () => { $('#switcher').hidden = true; go(r.path); };
      return d;
    }));
  }
  $('#switcher-input').addEventListener('input', swFill);
  $('#switcher-input').addEventListener('keydown', e => {
    const items = $$('.sw');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      swSel = (swSel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % Math.max(1, items.length);
      items.forEach((x, i) => x.classList.toggle('sel', i === swSel));
      items[swSel]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && swItems[swSel]) { $('#switcher').hidden = true; go(swItems[swSel].path); }
  });

  /* ---------- Über & Updates ---------- */
  function openAbout() {
    $('#about-version').textContent = 'v' + OR_BUILD.version;
    $('#about-build').textContent = `Build ${OR_BUILD.date}` + (OR_BUILD.updateUrl ? ` · Update-Quelle: ${new URL(OR_BUILD.updateUrl).host}` : ' · keine Update-Quelle konfiguriert');
    $('#update-result').textContent = '';
    $('#about').hidden = false;
  }
  /* ---------- „Wo liegen meine Daten?“ ---------- */
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* Rückfall, z. B. ohne Freigabe */ }
    const area = el('textarea', {});
    area.value = text;
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
  async function openStorage() {
    const v = app.vault, web = location.protocol !== 'file:';
    const keys = await OR.idb.keys();
    const cached = await OR.tresor.cached();
    const handle = keys.includes('lastHandle') ? await OR.idb.get('lastHandle') : null;
    const used = web && (await navigator.storage?.estimate?.().catch(() => null))?.usage;
    const section = (title, ...items) => [el('h3', { text: title }), el('ul', {}, ...items.filter(Boolean).map(i => el('li', {}, ...[].concat(i))))];
    const profile = '%LOCALAPPDATA%\\Microsoft\\Edge\\User Data\\Default';
    const copied = el('div', { class: 'muted', role: 'status' });
    const copyPath = text => {
      const b = el('button', { class: 'copy-path', title: 'Klicken zum Kopieren' }, el('code', { text }));
      b.onclick = async () => {
        copied.textContent = await copyText(text) ? '✓ Kopiert' : 'Kopieren nicht möglich – bitte den Pfad markieren und Strg+C drücken.';
        b.after(copied); // Rückmeldung direkt unter dem geklickten Pfad
      };
      return b;
    };
    // Ordnername, unter dem Chromium die Datenbank dieser Webadresse ablegt
    const origin = web ? `${location.protocol.slice(0, -1)}_${location.hostname}_${location.port || 0}` : 'file__0';
    /* Anleitung für die Reste aus Versionen ohne Verschlüsselung; klappt über den Infobutton auf */
    const historyQuery = web ? location.hostname + location.pathname.replace(/[^/]*$/, '') : 'obsidian-reader';
    const database = `${profile}\\IndexedDB\\${origin}.indexeddb`;
    const localStore = profile + '\\Local Storage\\leveldb';
    const guide = el('div', { id: 'old-data' },
      el('p', { text: 'Frühere Versionen haben Notiztexte, Dateiliste, Lesezeichen und Notizpfade unverschlüsselt auf C: abgelegt. Das löscht die App beim ersten Start ab Version 1.11.0 selbst: den Schnellstart-Datensatz, die gespeicherten Tabs und die zuletzt geöffnete Notiz. Von Hand zu löschen sind die Reste in den Datenbankdateien von Edge, im Verlauf und in den Sitzungsdateien; die kann die App nicht löschen.' }),
      el('h3', { text: 'In dieser Reihenfolge' }),
      el('p', { text: 'Schreib dir die Schritte vorher auf, denn dabei ist die App geschlossen.' }),
      el('ol', {},
        el('li', { text: 'Die App auf mindestens Version 1.11.0 bringen (Version unten rechts anklicken). Ältere Versionen legen die unverschlüsselten Daten neu an.' }),
        el('li', {}, web
          ? `Alle Tabs der App schließen. In Edge: Einstellungen → „Datenschutz, Suche und Dienste“ → „Cookies“ → „Alle Cookies und Websitedaten anzeigen“, nach ${location.hostname} suchen und löschen (Bezeichnungen können je nach Edge-Version abweichen). Das betrifft alle Seiten unter dieser Adresse. Beim nächsten Öffnen brauchst du eine Internetverbindung.`
          : 'Alle Tabs der App bis auf einen schließen. Dort kann F12 → „Anwendung“ → „Speicher“ → „Websitedaten löschen“ helfen, danach auch diesen Tab schließen. Das kann alle lokalen HTML-Dateien betreffen.'),
        el('li', {}, `Bei Edge-Synchronisierung diese eingeschaltet lassen. Im Verlauf nach ${historyQuery} suchen und nur diese Einträge löschen:`, copyPath('edge://history')),
        el('li', { text: 'Die App neu öffnen und den Ordner wählen. Einstellungen wie das Design musst du neu setzen. Die Schlüsseldatei im Vault bleibt erhalten.' })),
      el('h3', { text: 'Wo Reste liegen können' }),
      el('ul', {},
        el('li', {}, 'Datenbank der App: Notiztexte, Datei- und Ordnernamen, Lesezeichen. Große Werte wie die Notiztexte des Schnellstarts können im zweiten Ordner liegen. ' + (web ? 'Beide kannst du nach Schritt 2 bei geschlossenem Edge auch von Hand löschen. Sie enthalten die Daten aller Seiten unter dieser Adresse.' : 'Diese Ordner teilen sich alle lokalen HTML-Dateien; von Hand nur löschen, wenn du deren Daten nicht brauchst.'), copyPath(database + '.leveldb'), copyPath(database + '.blob')),
        el('li', {}, 'Local Storage: Notizpfade (offene Tabs, zuletzt geöffnete Notiz).', copyPath(localStore)),
        el('li', {}, 'Browserverlauf: Notizpfade in der Adresse.', copyPath(profile + '\\History')),
        el('li', {}, 'Sitzungsdateien für wiederhergestellte Tabs: können Adressen mit Notizpfaden enthalten, auch noch eine Weile nach dem Löschen. Dafür ist nichts weiter zu tun als Schritt 2 und 3; Edge kann alte Stände mit der Zeit überschreiben.', copyPath(profile + '\\Sessions')),
        el('li', { text: 'Synchronisierter Verlauf: Bei eingeschalteter Edge-Synchronisierung können die Notizpfade auch im Microsoft-Konto und auf anderen Geräten liegen. Lösche die Einträge dieser App mit eingeschalteter Synchronisierung (Schritt 3) und prüfe das Datenschutz-Dashboard deines Microsoft-Kontos.' }),
        web && el('li', { text: 'App-Dateien im Service-Worker-Cache: enthalten keine Vault-Daten.' })),
      el('p', {}, el('strong', { text: 'Local Storage, Verlauf und Sitzungsdateien enthalten Daten aller Webseiten. Diese Ordner und Dateien nicht von Hand löschen, sondern nur über Edge.' })),
      el('p', { class: 'muted', text: 'Grenze: Auch Gelöschtes kann auf der Festplatte wiederherstellbar bleiben.' }));
    guide.hidden = true;
    const guideToggle = el('button', { class: 'secondary', 'aria-expanded': 'false', 'aria-controls': 'old-data' }, OR.icon('info'), ' Alte unverschlüsselte Daten');
    guideToggle.onclick = () => { guide.hidden = !guide.hidden; guideToggle.setAttribute('aria-expanded', String(!guide.hidden)); };
    $('#storage-body').replaceChildren(
      ...section('Dein Vault',
        v ? `„${v.name}“ bleibt in deinem Ordner auf der Festplatte. Die App verschickt nichts und schreibt höchstens die Einstellungen in die Schlüsseldatei.` : 'Noch kein Vault geöffnet. Er bleibt in deinem Ordner auf der Festplatte.',
        'Den vollständigen Ordnerpfad gibt der Browser nicht an Webseiten weiter, deshalb steht hier nur der Ordnername.',
        v?.handle && 'Zugriff: direkter Ordnerzugriff.',
        v && !v.handle && 'Zugriff: Kompatibilitätsmodus. Edge nennt diesen Dialog „Hochladen“, die Dateien werden trotzdem nur auf diesem Rechner gelesen.',
        !window.showDirectoryPicker && 'Dieser Browser bietet keinen direkten Ordnerzugriff an.'),
      ...section('Im Browser gespeichert',
        'Verschlüsselt (AES-256): Notiztexte, Dateiliste und Lesezeichen (Schnellstart), offene Tabs und zuletzt geöffnete Notiz.',
        cached.length ? `Schnellstart: Notiztexte und Dateiliste von ${cached.map(n => `„${n.replace(/\/(\d+)$/, ' ($1)')}“`).join(', ')}, verschlüsselt.` : 'Keine Notizinhalte (Schnellstart hat nichts gespeichert).',
        'Nicht verschlüsselt: Design, Sortierung, Start-Zähler, Zeitpunkt der letzten Update-Suche, Diagnose-Log (Zahlen, Zeiten, Fehlerarten, keine Namen oder Inhalte).',
        'Ebenfalls nicht verschlüsselt: der Vault-Name in den Namen der gespeicherten Einträge.',
        handle ? `Ebenfalls nicht verschlüsselt: Merker für den zuletzt geöffneten Ordner „${handle.name}“ (Verweis samt Ordnername, kein Inhalt) und je geöffnetem Vault ein solcher Verweis, um gleichnamige Ordner zu unterscheiden.` : 'Kein Ordner gemerkt.',
        web && 'Die App-Dateien selbst, damit sie offline startet.',
        used && `Belegt für diese Webadresse: ${(used / 1048576).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB.`),
      ...section('Schlüssel',
        `Datei „${OR.tresor.FILE}“ im Ordner „.obsidian“ des Vaults (eine früher im Wurzelordner angelegte gilt weiter). Der Schlüssel wird nie im Browser gespeichert; ohne diese Datei wird nichts über den Inhalt gespeichert.`,
        'In derselben Datei stehen Design, Sortierung und die Namen der aufgeklappten Ordner (unverschlüsselt), damit sie auf jedem Rechner gelten. Dafür fragt Edge nach Schreibzugriff auf diese eine Datei.',
        'Nicht geschützt: wer mit deinem Windows-Konto arbeitet oder den Vault-Ordner lesen kann, sowie Schadsoftware, Arbeitsspeicher und Auslagerungsdatei.',
        'Reste früherer Versionen einmalig entfernen: Anleitung unten unter „Alte unverschlüsselte Daten“.'),
      ...section('Ort auf der Festplatte (Edge unter Windows)',
        'Klick auf einen Pfad kopiert ihn. Webseiten dürfen den Explorer nicht selbst öffnen: Windows-Taste + E, Strg+L, Strg+V, Enter.',
        ['Einstellungen:', copyPath(localStore)],
        (handle || cached.length) && ['Ordner-Merker und Schnellstart:', copyPath(database + '.leveldb')],
        (handle || cached.length) && ['Große Einträge (z. B. Schnellstart):', copyPath(database + '.blob')],
        web && ['App-Dateien:', copyPath(profile + '\\Service Worker\\CacheStorage')],
        ['Die Pfade gelten für das Standardprofil. Bei einem anderen Profil steht der richtige Ordner unter „Profilpfad“ auf dieser Seite (in die Edge-Adressleiste einfügen):', copyPath('edge://version')],
        'Ansehen und löschen geht auch in Edge: F12 → „Anwendung“ → „Speicher“.'),
      guideToggle,
      guide
    );
    $('#storage').hidden = false;
  }
  $$('[data-storage]').forEach(b => b.onclick = openStorage);

  /* ---------- Diagnose-Log ---------- */
  function openDiag() {
    $('#about').hidden = true;
    $('#diag textarea').value = OR.log.text();
    $('#diag-status').textContent = '';
    $('#diag').hidden = false;
  }
  $$('[data-diag]').forEach(b => b.onclick = openDiag);
  $('#diag-copy').onclick = async () => {
    const text = $('#diag textarea').value = OR.log.text(); // aktueller Stand, auch während es noch lädt
    $('#diag-status').textContent = await copyText(text) ? '✓ Kopiert' : 'Kopieren nicht möglich – Text markieren (Strg+A) und Strg+C drücken.';
  };

  const cmpVer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
  /* ---------- Updates & installierbare App (PWA) ---------- */
  const isWeb = location.protocol === 'https:' || location.hostname === 'localhost';
  function showBanner(text, label, action) {
    $('#update-text').replaceChildren(...[].concat(text));
    const b = $('#update-action'); b.textContent = label || ''; b.onclick = action || null; b.hidden = !label;
    $('#update-banner').hidden = false;
  }
  $('#update-close').onclick = () => { $('#update-banner').hidden = true; };

  let swReplaced = false; // neuer Service Worker hat übernommen, die Seite läuft noch mit dem alten Stand
  let restartWanted = false; // Update per Klick: nach der Übernahme sofort neu laden
  if (isWeb && 'serviceWorker' in navigator) {
    // Updates laufen automatisch: der neue Service Worker lädt die neue Version im Hintergrund und aktiviert sich selbst.
    let controlled = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then(reg => {
      reg.waiting?.postMessage('skipWaiting');
    }).catch(e => console.warn('Service Worker:', e.message));
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (restartWanted) { location.reload(); return; }
      if (!controlled) { controlled = true; return; } // Erstinstallation
      swReplaced = true;
      if (!app.vault) { location.reload(); return; } // noch kein Vault offen → sofort neu laden
      showBanner('Update installiert – aktiv beim nächsten Start.', 'Jetzt neu starten', () => location.reload());
    });
  }

  /* Bricht ab, wenn das Netz nicht antwortet; sonst bliebe „Suche …“ bzw. „wird installiert …“ für immer stehen */
  function withTimeout(promise, ms) {
    let timer;
    const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Zeitüberschreitung')), ms); });
    return Promise.race([promise, late]).finally(() => clearTimeout(timer));
  }

  /* Web-App: neue Version holen und neu starten (der Klick auf die Version ist die Zustimmung) */
  async function installUpdate() {
    // Läuft die Seite älter als das, was der Service Worker schon ausliefert? (Übernahme vor dem Zuhören passiert)
    const servesNewer = async () => {
      const page = await (await fetch('index.html')).text();
      const v = /const OR_BUILD = \{"version":"([^"]+)"/.exec(page)?.[1];
      return !!v && cmpVer(v, OR_BUILD.version) > 0;
    };
    if (swReplaced) return location.reload();
    const reg = await navigator.serviceWorker?.getRegistration();
    if (!reg) return location.reload(); // ohne Service Worker kommt die neue Version direkt aus dem Netz
    restartWanted = true; // Neustart übernimmt 'controllerchange'
    const activate = async () => {
      await reg.update();
      const worker = reg.installing || reg.waiting || (reg.active?.state === 'activating' ? reg.active : null);
      if (!worker) {
        if (await servesNewer()) return; // schon aktiv → nur noch neu laden
        throw new Error('die neuen Dateien sind noch nicht abrufbar, bitte später erneut versuchen');
      }
      await new Promise((resolve, reject) => {
        const check = () => {
          if (worker.state === 'installed') worker.postMessage('skipWaiting');
          else if (worker.state === 'activated') resolve();
          else if (worker.state === 'redundant') reject(new Error('Dateien konnten nicht geladen werden'));
        };
        worker.addEventListener('statechange', check);
        check();
      });
    };
    // Großzügig bemessen: die App ist einige MB groß, auch langsame Leitungen sollen durchkommen
    try { await withTimeout(activate(), 3 * 60 * 1000); }
    catch (e) { restartWanted = false; throw e; }
    location.reload(); // 'controllerchange' kann schon vorbei sein
  }

  /* Versionsprüfung: lädt nur version.json (keine Vault-Daten, keine Cookies).
     silent = Prüfung beim Start; sonst Klick auf die Version bzw. „Nach Updates suchen“. */
  let checking = false;
  async function checkUpdate(silent) {
    if (!silent && checking) return;
    const tell = (text, ...link) => { // Rückmeldung als Hinweis und im Dialog „Über & Updates“
      if (silent) return;
      $('#update-result').replaceChildren(text, ...link.map(l => l.cloneNode(true)));
      showBanner([text, ...link]);
    };
    if (!OR_BUILD.updateUrl) return tell('Keine Update-Quelle konfiguriert.');
    if (!silent) checking = true;
    let found;
    try {
      tell('Suche nach Updates …');
      const url = isWeb ? new URL('version.json', location.href).href : OR_BUILD.updateUrl;
      const j = await withTimeout((async () => {
        const res = await fetch(url, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })(), 30 * 1000);
      if (typeof j?.version !== 'string') throw new Error('Versionsdatei ohne Versionsangabe');
      const newer = cmpVer(j.version, OR_BUILD.version) > 0;
      OR.store.set('lastUpdateCheck', Date.now()); // nur eine erfolgreiche Suche zählt
      if (!newer) return tell(`Du hast die aktuelle Version (${OR_BUILD.version}).`);
      found = j.version;
      if (!isWeb) {
        // Eine lokale Datei kann sich nicht selbst ersetzen → Link zur neuen HTML-Datei.
        // 'download' wirkt nicht über fremde Adressen: der Link öffnet die neue Version, gespeichert wird von Hand.
        const how = 'Öffnen, dann mit Strg+S als „Webseite, nur HTML“ speichern.';
        const file = new URL(j.download, OR_BUILD.updateUrl);
        if (file.pathname.endsWith('/')) file.pathname += 'obsidian-reader.html';
        const link = text => el('a', { href: file.href, target: '_blank', rel: 'noopener noreferrer', download: 'obsidian-reader.html', text });
        if (silent) showBanner(`Version ${j.version} verfügbar. ${how}`, 'Neue Version öffnen', () => link('').click());
        else tell(`Neue Version ${j.version} verfügbar (${j.date}). ${how} `, link('Neue Version öffnen'));
      } else if (silent) {
        const reg = await navigator.serviceWorker?.getRegistration();
        if (reg) reg.update().catch(() => {}); else showBanner(`Version ${j.version} verfügbar.`, 'Neu laden', () => location.reload());
      } else {
        tell(`Version ${j.version} wird installiert …`);
        await installUpdate();
      }
    } catch (e) {
      if (found) tell(`Installation von Version ${found} fehlgeschlagen: ${e.message}. Die aktuelle Version läuft weiter.`);
      else if (!navigator.onLine || e instanceof TypeError) tell('Keine Verbindung (offline?). Die Update-Prüfung ist nicht möglich, die aktuelle Version läuft weiter.');
      else tell(`Update-Prüfung fehlgeschlagen (${e.message}). Die aktuelle Version läuft weiter.`);
    } finally { if (!silent) checking = false; }
  }
  $('#btn-update').onclick = () => checkUpdate(false);
  // Beim Start höchstens eine eigene Suche pro Kalendertag (Ortszeit); der Klick sucht immer
  const checkedToday = () => new Date(OR.store.get('lastUpdateCheck', 0)).toDateString() === new Date().toDateString();
  if (OR.store.get('autoUpdate', true) && navigator.onLine && !checkedToday()) setTimeout(() => checkUpdate(true), 1500);

  /* ---------- Events ---------- */
  view.addEventListener('click', e => {
    const a = e.target.closest('a');
    if (a?.classList.contains('internal-link')) {
      e.preventDefault();
      if (a.dataset.target) (e.ctrlKey || e.metaKey ? openTab : go)(a.dataset.target, a.dataset.sub);
      return;
    }
    const href = a?.getAttribute('href') || '';
    if (a && !a.classList.contains('internal-link') && !a.classList.contains('tag') && href.length > 1 && href.startsWith('#')) {
      e.preventDefault();
      $$('[id]', view).find(x => x.id === href.slice(1))?.scrollIntoView({ block: 'center' });
      return;
    }
    if (a?.classList.contains('tag')) { e.preventDefault(); openSearch('tag:#' + a.dataset.tag); return; }
    if (relative(a)) { e.preventDefault(); return; }
    const ct = e.target.closest('.callout.foldable > .callout-title');
    if (ct) ct.parentElement.classList.toggle('folded');
  });

  // Link ohne Protokoll: der Browser würde den Pfad in Adresse und Verlauf schreiben
  const relative = a => !!a?.getAttribute('href') && !/^([a-z][a-z0-9+.-]*:|#)/i.test(a.getAttribute('href'));
  view.addEventListener('auxclick', e => {
    if (e.button === 1 && relative(e.target.closest('a'))) e.preventDefault();
    const a = e.button === 1 && e.target.closest('a.internal-link');
    if (a?.dataset.target) { e.preventDefault(); openTab(a.dataset.target, a.dataset.sub); }
  });

  /* ---------- Tabs ---------- */
  const tabLabel = p => p === '#graph' ? 'Graph' : p ? (app.vault.files.get(p)?.kind === 'note' ? OR.stem(p) : OR.basename(p)) : 'Neuer Tab';
  function renderTabs() {
    $('#tabbar').replaceChildren(...app.tabs.map((t, i) => {
      const d = el('div', { class: 'tab' + (i === app.tab ? ' active' : ''), role: 'tab', title: t.path || '' },
        el('span', { text: tabLabel(t.path) }),
        app.tabs.length > 1 ? el('button', { class: 'tab-x', title: 'Schließen', onclick: e => { e.stopPropagation(); closeTab(i); } }, OR.icon('close')) : null);
      d.onclick = () => activateTab(i);
      d.onauxclick = e => { if (e.button === 1) closeTab(i); };
      return d;
    }), el('button', { class: 'tab-new', title: 'Neuer Tab', onclick: () => openTab(app.tabs[app.tab]?.path) }, OR.icon('plus')));
    $('#tabbar .tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function saveTabs() {
    if (!app.vault) return;
    const state = { tabs: app.tabs.map(t => t.path).filter(Boolean), active: app.tabs.slice(0, app.tab).filter(t => t.path).length, last: app.last, folders: [...app.folderOpen] };
    sessions.set(app.vault.id, state);
    app.vault.tresor.box?.set('tabs', state);
  }
  function setTabPath(path) {
    if (!app.tabs.length) app.tabs = [{ path: null }];
    app.tabs[app.tab].path = path;
    renderTabs(); saveTabs();
  }
  function activateTab(i) {
    app.tab = Math.max(0, Math.min(i, app.tabs.length - 1));
    const p = app.tabs[app.tab].path;
    renderTabs(); saveTabs();
    if (p === '#graph') showGraph(); else if (p) go(p);
  }
  function openTab(path, sub = '') {
    app.tabs.splice(app.tab + 1, 0, { path: path || null });
    app.tab++;
    if (path === '#graph') showGraph(); else if (path) go(path, sub); else { renderTabs(); }
  }
  function closeTab(i) {
    if (app.tabs.length < 2) return;
    app.tabs.splice(i, 1);
    if (app.tab > i || app.tab >= app.tabs.length) app.tab--;
    activateTab(app.tab);
  }

  /* ---------- Lesezeichen (aus .obsidian/bookmarks.json, nur lesen) ---------- */
  function renderBookmarks() {
    const box = $('#bookmarks');
    const build = items => items.map(it => {
      if (it.type === 'group') {
        const g = el('div', { class: 'bm-group' }, el('div', { class: 'bm-title' }, OR.icon('chevron-down'), it.title || 'Gruppe'), el('div', { class: 'bm-items' }, ...build(it.items || [])));
        g.firstChild.onclick = () => g.classList.toggle('closed');
        return g;
      }
      if (it.type === 'search') { const d = el('div', { class: 'link-item' }, OR.icon('search'), it.title || it.query); d.onclick = () => openSearch(it.query); return d; }
      if (it.type === 'folder') { const d = el('div', { class: 'link-item' }, OR.icon('folder'), it.title || it.path); d.onclick = () => { setTab('files'); revealInTree(it.path + '/'); }; return d; }
      if (it.type === 'graph') { const d = el('div', { class: 'link-item' }, OR.icon('graph'), it.title || 'Graph'); d.onclick = showGraph; return d; }
      const p = it.path && app.vault.resolve(it.path);
      const sub = (it.subpath || '').replace(/^#/, '');
      const d = el('div', { class: 'link-item' + (p ? '' : ' missing'), title: it.path || '' }, OR.icon(p ? OR.fileIcon(app.vault.files.get(p).kind) : 'file'), (it.title || (p ? tabLabel(p) : it.path || '?')) + (sub && !it.title ? ' › ' + sub : ''));
      if (p) d.onclick = e => (e.ctrlKey || e.metaKey ? openTab : go)(p, sub);
      return d;
    });
    const items = build(app.vault.bookmarks);
    box.replaceChildren(...(items.length ? items : [el('p', { class: 'muted', text: 'Keine Lesezeichen im Vault gefunden. Lesezeichen, die du in Obsidian setzt (.obsidian/bookmarks.json), erscheinen hier.' })]));
  }

  const acts = {
    files: () => { setTab('files'); $('#app').classList.remove('hide-left'); },
    bookmarks: () => { setTab('bookmarks'); $('#app').classList.remove('hide-left'); },
    search: () => openSearch(),
    switcher: openSwitcher,
    graph: showGraph,
    open: openPicker,
    reload,
    theme: () => { const order = ['dark', 'light', 'auto']; setTheme(order[(order.indexOf(OR.store.get('theme', 'dark')) + 1) % 3]); shareSettings(); },
    about: openAbout
  };
  $$('#ribbon button').forEach(b => b.onclick = () => acts[b.dataset.act]());
  $('#st-version').textContent = 'v' + OR_BUILD.version;
  $('#st-version').onclick = () => checkUpdate(false);
  $('#btn-open').onclick = openPicker;
  $('#dir-input').onchange = e => {
    const files = [...e.target.files];
    e.target.value = ''; // Chromium: Formularzustand mit (Umlaut-)Pfaden bei Hash-Navigation vermeiden
    if (files.length) loading('Kompatibilitätsmodus', (started, done) => { OR.log.add(`Browser meldet ${files.length} Dateien`); const v = OR.Vault.fromFileList(files); v.attempt = ++latest; return finish(v, done); });
  };
  $('#btn-back').onclick = () => history.back();
  $('#btn-fwd').onclick = () => history.forward();
  $('#toggle-left').onclick = () => $('#app').classList.toggle('hide-left');
  $('#toggle-right').onclick = () => $('#app').classList.toggle('hide-right');
  $('#collapse-all').onclick = () => { app.folderOpen.clear(); $$('.tree-folder.open').forEach(f => f.classList.remove('open')); rememberFolders(true); };
  $$('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m || e.target.hasAttribute('data-close')) m.hidden = true; }));

  document.addEventListener('keydown', e => {
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape') $$('.modal').forEach(m => m.hidden = true);
    else if (mod && (k === 'o' || k === 'k' || k === 'p')) { e.preventDefault(); openSwitcher(); }
    else if (mod && e.shiftKey && k === 'f') { e.preventDefault(); openSearch(); }
    else if (mod && k === 'g') { e.preventDefault(); showGraph(); }
    else if (e.altKey && /^[1-9]$/.test(e.key)) { e.preventDefault(); activateTab(e.key === '9' ? app.tabs.length - 1 : +e.key - 1); }
    else if (e.altKey && k === 'w') { e.preventDefault(); closeTab(app.tab); }
  });

  // Ordner per Drag & Drop
  document.addEventListener('dragover', e => e.preventDefault());
  document.addEventListener('drop', async e => {
    e.preventDefault();
    const item = [...e.dataTransfer.items].find(i => i.kind === 'file');
    if (item?.getAsFileSystemHandle) { const h = await item.getAsFileSystemHandle(); if (h?.kind === 'directory') loadHandle(h); }
  });

  /* Theme: dunkel → hell → automatisch (folgt Windows-Einstellung) */
  const mq = window.matchMedia('(prefers-color-scheme: light)');
  function setTheme(mode) {
    OR.store.set('theme', mode);
    document.documentElement.dataset.theme = mode === 'auto' ? (mq.matches ? 'light' : 'dark') : mode;
    $('#ribbon [data-act=theme]').title = 'Darstellung: ' + { dark: 'Dunkel', light: 'Hell', auto: 'Automatisch (wie System)' }[mode] + ' – klicken zum Wechseln';
    lg?.draw();
  }
  mq.addEventListener('change', () => { if (OR.store.get('theme', 'dark') === 'auto') setTheme('auto'); });
  setTheme(OR.store.get('theme', 'dark'));
  if (!window.showDirectoryPicker) $('#btn-open').textContent = 'Vault-Ordner auswählen';
  openRecent();
})();
