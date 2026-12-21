/* Suche: Volltext mit Operatoren, Umlaut-/Tippfehlertoleranz, Fuzzy-Schnellwechsler */
OR.Search = class {
  constructor(vault) {
    this.vault = vault;
    this.docs = [];
    const vocab = new Set();
    for (const n of vault.notes.values()) {
      const plain = n.body.replace(/%%[\s\S]*?%%/g, '')
        .replace(/!?\[\[([^\]|#]*)(#[^\]|]*)?(?:\|([^\]]*))?\]\]/g, (_, p, h, al) => al || p || (h || '').slice(1))   // [[Ziel#X|Alias]] → Alias/Ziel
        .replace(/\[\^[^\]]+\]:?/g, '')
        .replace(/^#{1,6}\s+/gm, '').replace(/\*\*|__|==|~~/g, '').replace(/[ \t]\^[\w-]+$/gm, '');
      const d = {
        path: n.path, note: n, plain,
        title: OR.norm(n.title), pathN: OR.norm(n.path),
        aliases: n.aliases.map(OR.norm), tags: n.tags.map(t => OR.norm(t)),
        heads: OR.norm(n.headings.map(h => h.text).join('\n')),
        body: OR.norm(plain)
      };
      this.docs.push(d);
      for (const w of d.body.split(/[^\p{L}\p{N}]+/u)) if (w.length >= 3 && w.length <= 40) vocab.add(w);
      for (const w of d.title.split(/[^\p{L}\p{N}]+/u)) if (w.length >= 3) vocab.add(w);
    }
    this.vocab = [...vocab];
  }

  static parse(q) {
    const out = { terms: [], tags: [], paths: [], files: [] };
    for (const m of q.matchAll(/(-?)(?:(tag|path|file):)?(?:"([^"]+)"|(\S+))/gi)) {
      const neg = !!m[1], op = (m[2] || '').toLowerCase(), val = OR.norm((m[3] ?? m[4] ?? '').trim());
      if (!val) continue;
      if (op === 'tag') out.tags.push({ v: val.replace(/^#/, ''), neg });
      else if (op === 'path') out.paths.push({ v: val, neg });
      else if (op === 'file') out.files.push({ v: val, neg });
      else if (!m[3] && val.startsWith('#') && val.length > 1) out.tags.push({ v: val.slice(1), neg });
      else out.terms.push({ v: val, neg, phrase: !!m[3] });
    }
    return out;
  }

  static lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i]; let rowMin = i;
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < rowMin) rowMin = cur[j];
      }
      if (rowMin > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }

  /* Ähnliche Wörter aus dem Vokabular (Tippfehler) */
  expand(term) {
    if (term.phrase || term.v.length < 4 || /\s/.test(term.v)) return [];
    const max = term.v.length >= 8 ? 2 : 1;
    const out = [];
    for (const w of this.vocab) {
      if (w === term.v || w.includes(term.v)) continue;
      if (OR.Search.lev(term.v, w, max) <= max) { out.push(w); if (out.length >= 12) break; }
    }
    return out;
  }

  static count(hay, needle, cap = 20) {
    let n = 0, i = hay.indexOf(needle);
    while (i >= 0 && n < cap) { n++; i = hay.indexOf(needle, i + needle.length); }
    return n;
  }

  search(q, limit = 300) {
    const p = OR.Search.parse(q);
    const pos = p.terms.filter(t => !t.neg);
    if (!pos.length && !p.tags.some(t => !t.neg) && !p.paths.length && !p.files.length) return { results: [], fuzzy: [] };
    const variants = pos.map(t => ({ t, words: [t.v], fuzzy: [] }));
    const results = [];
    const usedFuzzy = new Set();
    const tagOk = (d, tg) => d.tags.some(x => x === tg.v || x.startsWith(tg.v + '/'));
    for (const d of this.docs) {
      if (p.tags.some(tg => tagOk(d, tg) === tg.neg)) continue;
      if (p.paths.some(x => d.pathN.includes(x.v) === x.neg)) continue;
      if (p.files.some(x => d.title.includes(x.v) === x.neg)) continue;
      if (p.terms.some(t => t.neg && (d.body.includes(t.v) || d.title.includes(t.v)))) continue;
      let score = 0, ok = true;
      const hits = [];
      for (const vr of variants) {
        const s = this.scoreWord(d, vr.t.v);
        if (s > 0) { score += s; hits.push(vr.t.v); continue; }
        if (!vr.fuzzyDone) { vr.fuzzy = this.expand(vr.t); vr.fuzzyDone = true; }
        let best = 0, bw = null;
        for (const w of vr.fuzzy) { const fs = this.scoreWord(d, w) * 0.5; if (fs > best) { best = fs; bw = w; } }
        if (best > 0) { score += best; hits.push(bw); usedFuzzy.add(bw); } else { ok = false; break; }
      }
      if (!ok) continue;
      if (!pos.length) score = 1;
      if (pos.length && pos.every(t => d.title.includes(t.v))) score += 15;
      results.push({ path: d.path, score, hits, doc: d });
    }
    results.sort((a, b) => b.score - a.score || OR.collator.compare(a.path, b.path));
    return { results: results.slice(0, limit), fuzzy: [...usedFuzzy], total: results.length };
  }

  scoreWord(d, w) {
    let s = 0;
    if (d.title === w) s += 30; else if (d.title.includes(w)) s += 12;
    if (d.aliases.some(a => a.includes(w))) s += 8;
    if (d.tags.some(t => t.includes(w))) s += 6;
    if (d.heads.includes(w)) s += 5;
    const c = OR.Search.count(d.body, w);
    if (c) s += 1 + Math.log2(1 + c);
    if (!s && d.pathN.includes(w)) s += 2;
    return s;
  }

  snippets(doc, words, max = 3, radius = 60) {
    const out = [];
    let from = 0;
    const lw = words.filter(Boolean);
    if (!lw.length) return out;
    while (out.length < max) {
      let best = -1, bw = '';
      for (const w of lw) { const i = doc.body.indexOf(w, from); if (i >= 0 && (best < 0 || i < best)) { best = i; bw = w; } }
      if (best < 0) break;
      const a = Math.max(0, best - radius), b = Math.min(doc.plain.length, best + bw.length + radius);
      out.push({ text: doc.plain.slice(a, b).replace(/\s+/g, ' '), norm: doc.body.slice(a, b).replace(/\s+/g, ' '), pre: a > 0, post: b < doc.plain.length });
      from = b;
    }
    return out;
  }

  /* Fuzzy-Subsequenz für den Schnellwechsler */
  quick(q, limit = 50) {
    const qn = OR.norm(q.trim());
    const all = [...this.vault.files.values()];
    if (!qn) return all.filter(f => f.kind === 'note').slice(0, limit).map(f => ({ path: f.path, score: 0 }));
    const res = [];
    for (const f of all) {
      const n = this.vault.notes.get(f.path);
      const names = [OR.norm(f.kind === 'note' ? OR.stem(f.path) : f.name), ...(n ? n.aliases.map(OR.norm) : [])];
      let best = -1, alias = null;
      names.forEach((name, i) => { const s = OR.Search.fuzzy(qn, name); if (s > best) { best = s; alias = i ? n.aliases[i - 1] : null; } });
      const ps = OR.Search.fuzzy(qn, OR.norm(f.path)) * 0.6;
      const score = Math.max(best, ps) + (f.kind === 'note' ? 2 : 0);
      if (Math.max(best, ps) > 0) res.push({ path: f.path, score, alias });
    }
    res.sort((a, b) => b.score - a.score || a.path.length - b.path.length);
    return res.slice(0, limit);
  }

  static fuzzy(q, s) {
    if (s.includes(q)) return 100 - s.indexOf(q) + (s.startsWith(q) ? 20 : 0) - s.length * 0.1;
    let si = 0, score = 0, streak = 0;
    for (const c of q) {
      if (c === ' ') continue;
      const i = s.indexOf(c, si);
      if (i < 0) return -1;
      streak = i === si ? streak + 1 : 0;
      score += 1 + streak * 2 + (i === 0 || /[\s\-_/.]/.test(s[i - 1]) ? 3 : 0);
      si = i + 1;
    }
    return score - s.length * 0.05;
  }
};
