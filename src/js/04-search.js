/* Suche im Obsidian-Stil:
 *   wort1 wort2 (UND) · wort1 OR wort2 · -ausschluss · "phrase" · (gruppen) · /regex/
 *   file: path: content: tag: line: block: section: task: task-todo: task-done: match-case: ignore-case:
 *   [eigenschaft] [eigenschaft:wert] · #tag (Kurzform für tag:)
 * Umlaut-/Akzent-tolerant, Tippfehler-Rückfall wenn exakt nichts gefunden wird. */
OR.Search = class {
  static OPS = ['file', 'path', 'content', 'tag', 'line', 'block', 'section', 'task', 'task-todo', 'task-done', 'match-case', 'ignore-case'];

  constructor(vault) {
    this.vault = vault;
    this._docs = null;
    this._vocab = null;
  }

  /* Index wird erst bei Bedarf gebaut (schneller Start) */
  get docs() {
    if (this._docs) return this._docs;
    this._docs = [];
    for (const n of this.vault.notes.values()) {
      const plain = n.body.replace(/%%[\s\S]*?%%/g, '')
        .replace(/!?\[\[([^\]|#]*)(#[^\]|]*)?(?:\|([^\]]*))?\]\]/g, (_, p, h, al) => al || p || (h || '').slice(1))
        .replace(/\[\^[^\]]+\]:?/g, '')
        .replace(/^#{1,6}\s+/gm, '').replace(/\*\*|__|==|~~/g, '').replace(/[ \t]\^[\w-]+$/gm, '');
      this._docs.push({
        path: n.path, note: n, plain, raw: n.body,
        title: OR.norm(n.title), pathN: OR.norm(n.path),
        aliases: n.aliases.map(OR.norm), tags: n.tags.map(t => OR.norm(t)),
        heads: OR.norm(n.headings.map(h => h.text).join('\n')),
        body: OR.norm(plain)
      });
    }
    return this._docs;
  }

  get vocab() {
    if (this._vocab) return this._vocab;
    const v = new Set();
    for (const d of this.docs) {
      for (const w of d.body.split(/[^\p{L}\p{N}]+/u)) if (w.length >= 3 && w.length <= 40) v.add(w);
      for (const w of d.title.split(/[^\p{L}\p{N}]+/u)) if (w.length >= 3) v.add(w);
    }
    return (this._vocab = [...v]);
  }

  /* ---------- Parser ---------- */
  static tokenize(q) {
    const out = [];
    const re = /\s*(?:(\()|(\))|("(?:[^"\\]|\\.)*"?)|(\/(?:[^/\\]|\\.)+\/)|(\[[^\]]*\]?)|(-)(?=\S)|([^\s()"]+))/gy;
    let m;
    while ((m = re.exec(q)) && m[0]) {
      if (m[1]) out.push({ k: '(' });
      else if (m[2]) out.push({ k: ')' });
      else if (m[3]) out.push({ k: 'phrase', v: m[3].replace(/^"|"$/g, '').replace(/\\"/g, '"') });
      else if (m[4]) out.push({ k: 'regex', v: m[4].slice(1, -1) });
      else if (m[5]) out.push({ k: 'prop', v: m[5].replace(/^\[|\]$/g, '') });
      else if (m[6]) out.push({ k: '-' });
      else out.push({ k: 'word', v: m[7] });
    }
    return out;
  }

  static parse(q) {
    const toks = OR.Search.tokenize(q);
    let i = 0;
    const peek = () => toks[i];
    const isOr = t => t?.k === 'word' && t.v === 'OR';
    const orExpr = () => {
      const c = [andExpr()];
      while (isOr(peek())) { i++; c.push(andExpr()); }
      const f = c.filter(Boolean);
      return f.length > 1 ? { t: 'or', c: f } : f[0] || null;
    };
    const andExpr = () => {
      const c = [];
      while (i < toks.length && peek().k !== ')' && !isOr(peek())) { const u = unary(); if (u) c.push(u); }
      return c.length > 1 ? { t: 'and', c } : c[0] || null;
    };
    const unary = () => {
      if (peek()?.k === '-') { i++; const u = unary(); return u ? { t: 'not', c: u } : null; }
      return primary();
    };
    const group = () => { i++; const e = orExpr(); if (peek()?.k === ')') i++; return e; };
    const opArg = () => {
      const tk = peek();
      if (!tk || tk.k === ')') return null;
      if (tk.k === '(') return group();
      i++;
      return leaf(tk);
    };
    const leaf = tk => {
      if (tk.k === 'phrase') return tk.v ? { t: 'text', v: tk.v, phrase: true } : null;
      if (tk.k === 'regex') { try { return { t: 'regex', re: new RegExp(tk.v, 'i') }; } catch { return { t: 'text', v: tk.v }; } }
      if (tk.k === 'prop') { const ci = tk.v.indexOf(':'); return { t: 'prop', key: (ci < 0 ? tk.v : tk.v.slice(0, ci)).trim(), val: ci < 0 ? null : tk.v.slice(ci + 1).trim().replace(/^"|"$/g, '') }; }
      if (tk.k !== 'word') return null;
      const m = /^([a-z-]+):(.*)$/i.exec(tk.v);
      if (m && OR.Search.OPS.includes(m[1].toLowerCase())) {
        const a = m[2] ? leaf({ k: 'word', v: m[2] }) : opArg(); // "file:abc" oder "file: (…)", "file:"…""
        return a ? { t: 'op', op: m[1].toLowerCase(), c: a } : null;
      }
      if (tk.v.startsWith('#') && tk.v.length > 1) return { t: 'op', op: 'tag', c: { t: 'text', v: tk.v.slice(1) } };
      return { t: 'text', v: tk.v };
    };
    const primary = () => {
      const tk = peek();
      if (tk.k === '(') return group();
      i++;
      return leaf(tk);
    };
    return toks.length ? orExpr() : null;
  }

  /* ---------- Auswertung ---------- */
  static units(raw, kind) {
    if (kind === 'line') return raw.split(/\r?\n/);
    if (kind === 'block') return raw.split(/\r?\n[ \t]*\r?\n/);
    if (kind === 'section') return raw.split(/\r?\n(?=#{1,6}[ \t])/);
    const tasks = raw.split(/\r?\n/).filter(l => /^\s*(?:[-*+]|\d+\.)\s+\[.\]/.test(l));
    if (kind === 'task-todo') return tasks.filter(l => /\[ \]/.test(l));
    if (kind === 'task-done') return tasks.filter(l => !/\[ \]/.test(l));
    return tasks;
  }

  /* scope = null: ganze Notiz (Titel/Alias/Tags/Überschriften/Text); sonst {raw, norm, cs} */
  ev(n, d, scope, ctx) {
    switch (n.t) {
      case 'and': return n.c.every(x => this.ev(x, d, scope, ctx));
      case 'or': { let ok = false; for (const x of n.c) if (this.ev(x, d, scope, ctx)) ok = true; return ok; }
      case 'not': return !this.ev(n.c, d, scope, { score: 0, hits: [], fuzzy: false, used: new Set() });
      case 'text': return this.text(n, d, scope, ctx);
      case 'regex': {
        const re = scope?.cs ? new RegExp(n.re.source) : n.re;
        const m = re.exec(scope ? scope.raw : d.note.title + '\n' + d.plain);
        if (m) { ctx.score += 3; if (m[0]) ctx.hits.push(OR.norm(m[0])); }
        return !!m;
      }
      case 'prop': {
        const fm = d.note.fm || {};
        const key = Object.keys(fm).find(k => k.toLowerCase() === n.key.toLowerCase());
        if (key == null) return false;
        if (!n.val) return true;
        const want = OR.norm(n.val);
        const ok = (Array.isArray(fm[key]) ? fm[key] : [fm[key]]).some(v => OR.norm(String(v)).includes(want));
        if (ok) ctx.score += 5;
        return ok;
      }
      case 'op': return this.op(n, d, scope, ctx);
    }
    return false;
  }

  op(n, d, scope, ctx) {
    const sub = (raw, cs) => ({ raw, norm: cs ? raw : OR.norm(raw), cs });
    switch (n.op) {
      case 'file': { const ok = this.ev(n.c, d, sub(OR.basename(d.path), scope?.cs), ctx); if (ok) ctx.score += 10; return ok; }
      case 'path': return this.ev(n.c, d, sub(d.path, scope?.cs), ctx);
      case 'content': return this.ev(n.c, d, sub(d.plain, scope?.cs), ctx);
      case 'tag': {
        const words = this.words(n.c).map(w => w.replace(/^#/, ''));
        const ok = words.length > 0 && words.every(w => d.tags.some(t => t === w || t.startsWith(w + '/')));
        if (ok) ctx.score += 6;
        return ok;
      }
      case 'match-case': return this.ev(n.c, d, sub(scope ? scope.raw : d.note.title + '\n' + d.plain, true), ctx);
      case 'ignore-case': return this.ev(n.c, d, scope ? sub(scope.raw) : null, ctx);
      default: { // line, block, section, task, task-todo, task-done: alle Bedingungen in derselben Einheit
        for (const u of OR.Search.units(scope ? scope.raw : d.raw, n.op)) {
          const tmp = { ...ctx, score: 0, hits: [] };
          if (this.ev(n.c, d, sub(u, scope?.cs), tmp)) { ctx.score += tmp.score + 2; ctx.hits.push(...tmp.hits); return true; }
        }
        return false;
      }
    }
  }

  words(n) {
    if (!n) return [];
    if (n.t === 'text') return [OR.norm(n.v)];
    if (n.t === 'and' || n.t === 'or') return n.c.flatMap(x => this.words(x));
    if (n.t === 'op' && n.op === 'tag') return this.words(n.c);
    return [];
  }

  text(n, d, scope, ctx) {
    if (scope) {
      const ok = scope.norm.includes(scope.cs ? n.v : OR.norm(n.v));
      if (ok) { ctx.score += 1; ctx.hits.push(OR.norm(n.v)); }
      return ok;
    }
    const w = OR.norm(n.v);
    const s = this.scoreWord(d, w);
    if (s > 0) { ctx.score += s; ctx.hits.push(w); return true; }
    if (!ctx.fuzzy || n.phrase) return false;
    let best = 0, bw = null;
    for (const f of this.expand(w)) { const fs = this.scoreWord(d, f) * 0.5; if (fs > best) { best = fs; bw = f; } }
    if (best > 0) { ctx.score += best; ctx.hits.push(bw); ctx.used.add(bw); return true; }
    return false;
  }

  /* Ähnliche Wörter aus dem Vokabular (Tippfehler), mit Cache */
  expand(w) {
    this._exp ||= new Map();
    if (this._exp.has(w)) return this._exp.get(w);
    const out = [];
    if (w.length >= 4 && !/\s/.test(w)) {
      const max = w.length >= 8 ? 2 : 1;
      for (const v of this.vocab) {
        if (v === w || v.includes(w)) continue;
        if (OR.Search.lev(w, v, max) <= max) { out.push(v); if (out.length >= 12) break; }
      }
    }
    this._exp.set(w, out);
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

  static count(hay, needle, cap = 20) {
    let n = 0, i = hay.indexOf(needle);
    while (i >= 0 && n < cap) { n++; i = hay.indexOf(needle, i + needle.length); }
    return n;
  }

  scoreWord(d, w) {
    let s = 0;
    if (d.title === w) s += 30; else if (d.title.includes(w)) s += 12;
    if (d.aliases.some(a => a.includes(w))) s += 8;
    if (d.tags.some(t => t.includes(w))) s += 6;
    if (d.heads.includes(w)) s += 5;
    const c = OR.Search.count(d.body, w);
    if (c) s += 1 + Math.log2(1 + c);
    return s;
  }

  search(q, limit = 300) {
    const ast = OR.Search.parse(q);
    if (!ast) return { results: [], fuzzy: [], total: 0 };
    const run = fuzzy => {
      const used = new Set(), res = [];
      for (const d of this.docs) {
        const ctx = { score: 0, hits: [], fuzzy, used };
        if (this.ev(ast, d, null, ctx)) res.push({ path: d.path, score: ctx.score || 1, hits: [...new Set(ctx.hits)], doc: d });
      }
      return { res, used };
    };
    let { res, used } = run(false);
    if (!res.length) ({ res, used } = run(true)); // Tippfehler-Rückfall nur, wenn exakt nichts passt
    res.sort((a, b) => b.score - a.score || OR.collator.compare(a.path, b.path));
    return { results: res.slice(0, limit), fuzzy: [...used], total: res.length };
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
