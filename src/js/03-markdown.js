/* Markdown → sicheres DOM (marked + Obsidian-Erweiterungen + DOMPurify) */
OR.md = (() => {
  const esc = OR.esc;
  const isExternal = h => /^[a-z][a-z0-9+.-]*:/i.test(h);
  const decode = h => { try { return decodeURIComponent(h); } catch { return h; } };

  /* Block-Erweiterungen nur am Zeilenanfang starten lassen (sonst würden Absätze zerschnitten) */
  const lineStart = (s, tok) => { if (s.startsWith(tok)) return 0; const i = s.indexOf('\n' + tok); return i < 0 ? undefined : i + 1; };

  const ext = [
    { // %%Kommentar%% (Block)
      name: 'obsCommentBlock', level: 'block',
      start: s => lineStart(s, '%%'),
      tokenizer(s) { const m = /^%%[\s\S]*?%%[ \t]*(?:\n|$)/.exec(s); if (m) return { type: 'obsCommentBlock', raw: m[0] }; },
      renderer: () => ''
    },
    { // %%Kommentar%% (inline)
      name: 'obsComment', level: 'inline',
      start: s => { const i = s.indexOf('%%'); return i < 0 ? undefined : i; },
      tokenizer(s) { const m = /^%%[\s\S]*?%%/.exec(s); if (m) return { type: 'obsComment', raw: m[0] }; },
      renderer: () => ''
    },
    { // $$ Formel $$ (Block)
      name: 'mathBlock', level: 'block',
      start: s => lineStart(s, '$$'),
      tokenizer(s) { const m = /^\$\$([\s\S]+?)\$\$[ \t]*(?:\n|$)/.exec(s); if (m) return { type: 'mathBlock', raw: m[0], tex: m[1].trim() }; },
      renderer: ({ tex }) => `<div class="math math-block" data-tex="${esc(tex)}"></div>`
    },
    { // $ Formel $ (inline) – kein Leerzeichen innen an den Rändern, keine Ziffer direkt danach
      name: 'mathInline', level: 'inline',
      start: s => { const i = s.indexOf('$'); return i < 0 ? undefined : i; },
      tokenizer(s) {
        const m = /^\$\$([^$]+?)\$\$/.exec(s) || /^\$(?![\s$])((?:\\\$|[^$\n])+?)(?<!\s)\$(?!\d)/.exec(s);
        if (m) return { type: 'mathInline', raw: m[0], tex: m[1].trim(), display: m[0].startsWith('$$') };
      },
      renderer: ({ tex, display }) => `<span class="math${display ? ' math-block' : ''}" data-tex="${esc(tex)}"></span>`
    },
    { // ![[Embed]]
      name: 'wikiEmbed', level: 'inline',
      start: s => { const i = s.indexOf('![['); return i < 0 ? undefined : i; },
      tokenizer(s) { const m = /^!\[\[([^\]\n]+?)\]\]/.exec(s); if (m) return { type: 'wikiEmbed', raw: m[0], t: OR.parseTarget(m[1]) }; },
      renderer: ({ t }) => `<span class="embed-ph" data-embed="${esc(t.path)}" data-sub="${esc(t.sub)}" data-alias="${esc(t.alias)}"></span>`
    },
    { // [[Link]]
      name: 'wikiLink', level: 'inline',
      start: s => { const i = s.indexOf('[['); return i < 0 ? undefined : i; },
      tokenizer(s) { const m = /^\[\[([^\]\n]+?)\]\]/.exec(s); if (m) return { type: 'wikiLink', raw: m[0], t: OR.parseTarget(m[1]) }; },
      renderer({ t }) {
        const label = t.alias || (t.path ? t.path + (t.sub ? ' > ' + t.sub : '') : t.sub);
        return `<a class="internal-link" href="#" data-href="${esc(t.path)}" data-sub="${esc(t.sub)}">${esc(label)}</a>`;
      }
    },
    { // ==Highlight==
      name: 'highlight', level: 'inline',
      start: s => { const i = s.indexOf('=='); return i < 0 ? undefined : i; },
      tokenizer(s) { const m = /^==(?=\S)([\s\S]*?\S)==/.exec(s); if (m) return { type: 'highlight', raw: m[0], tokens: this.lexer.inlineTokens(m[1]) }; },
      renderer(t) { return `<mark>${this.parser.parseInline(t.tokens)}</mark>`; }
    }
  ];

  const renderer = {
    heading({ tokens, depth, text }) {
      return `<h${depth} id="${esc(OR.slug(text))}" data-heading="${esc(text)}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
    },
    link({ href, title, tokens }) {
      const inner = this.parser.parseInline(tokens);
      const t = title ? ` title="${esc(title)}"` : '';
      if (isExternal(href)) return `<a class="external-link" href="${esc(href)}"${t}>${inner}</a>`;
      if (href.startsWith('#')) return `<a class="internal-link" href="#" data-href="" data-sub="${esc(decode(href.slice(1)))}"${t}>${inner}</a>`;
      const d = decode(href); const hi = d.indexOf('#');
      return `<a class="internal-link" href="#" data-href="${esc(hi < 0 ? d : d.slice(0, hi))}" data-sub="${esc(hi < 0 ? '' : d.slice(hi + 1))}"${t}>${inner}</a>`;
    },
    image({ href, title, text }) {
      if (isExternal(href) && !href.startsWith('data:')) {
        return `<a class="external-link blocked-image" href="${esc(href)}" title="Externes Bild – aus Datenschutzgründen nicht geladen">Externes Bild blockiert: ${esc(text || href)}</a>`;
      }
      const size = /\|(\d+)(?:x(\d+))?$/.exec(text || '');
      const alt = size ? text.slice(0, size.index) : text;
      return `<img data-vault-src="${esc(decode(href))}" alt="${esc(alt)}"${size ? ` width="${size[1]}"` : ''}${title ? ` title="${esc(title)}"` : ''}>`;
    }
  };

  marked.use({ gfm: true, breaks: true, extensions: ext, renderer });
  marked.use(markedFootnote({ description: 'Fußnoten', prefixId: 'fn-' }));

  // DOMPurify: Bild-Quellen nie direkt laden, externe Links isolieren
  DOMPurify.addHook('afterSanitizeAttributes', node => {
    if (node.tagName === 'IMG' && node.hasAttribute('src')) {
      const s = node.getAttribute('src');
      node.removeAttribute('src');
      if (!/^data:image\//i.test(s)) node.setAttribute('data-vault-src', s);
      else node.setAttribute('src', s);
    }
    if (node.tagName === 'A' && node.classList.contains('external-link') === false && /^[a-z][a-z0-9+.-]*:/i.test(node.getAttribute('href') || '')) {
      node.classList.add('external-link');
    }
    if (node.tagName === 'A' && node.classList.contains('external-link')) {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }
    if (node.tagName === 'INPUT') node.setAttribute('disabled', '');
  });

  const PURIFY = {
    RETURN_DOM_FRAGMENT: true,
    FORBID_TAGS: ['style', 'iframe', 'frame', 'object', 'embed', 'form', 'base', 'meta', 'link', 'script', 'svg', 'math', 'button', 'textarea', 'select'],
    FORBID_ATTR: ['srcset', 'action', 'formaction', 'ping'],
    ADD_ATTR: ['target']
  };

  return {
    render(markdown) {
      const html = marked.parse(markdown);
      return DOMPurify.sanitize(html, PURIFY);
    },
    /* Abschnitt ab Überschrift bis zur nächsten gleich-/höherrangigen Überschrift */
    section(body, heading) {
      if (heading.startsWith('^')) return this.block(body, heading.slice(1));
      const want = OR.norm(heading.trim());
      const lines = body.split(/\r?\n/);
      let start = -1, level = 0, fence = false;
      for (let i = 0; i < lines.length; i++) {
        if (/^(```|~~~)/.test(lines[i])) fence = !fence;
        if (fence) continue;
        const m = /^(#{1,6})[ \t]+(.+?)[ \t#]*$/.exec(lines[i]);
        if (!m) continue;
        if (start < 0) { if (OR.norm(m[2]) === want) { start = i; level = m[1].length; } }
        else if (m[1].length <= level) return lines.slice(start, i).join('\n');
      }
      return start < 0 ? null : lines.slice(start).join('\n');
    },
    /* Block-Referenz ^id: Absatz bzw. Listenpunkt mit dieser ID */
    block(body, id) {
      const lines = body.split(/\r?\n/);
      const re = new RegExp('[ \\t]\\^' + id.replace(/[^\w-]/g, '') + '[ \\t]*$');
      const i = lines.findIndex(l => re.test(l));
      if (i < 0) return null;
      if (/^\s*([-*+]|\d+\.)\s/.test(lines[i])) return lines[i].replace(/^\s+/, '');
      let a = i, b = i;
      while (a > 0 && lines[a - 1].trim()) a--;
      while (b < lines.length - 1 && lines[b + 1].trim()) b++;
      return lines.slice(a, b + 1).join('\n');
    }
  };
})();
