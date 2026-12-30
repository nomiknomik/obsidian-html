/* Mermaid-Diagramme: die Bibliothek liegt als inaktiver Block in der Seite und wird erst beim ersten Diagramm ausgeführt */
OR.mermaid = (() => {
  const { $$, el } = OR;
  let count = 0, queue = Promise.resolve();

  function lib() {
    if (!window.mermaid) {
      // Der Inhalt ist per SHA-256 in der CSP freigegeben
      const s = el('script', { text: document.getElementById('mermaid-src').textContent });
      document.head.append(s);
    }
    return window.mermaid;
  }

  const theme = () => document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';

  async function draw(box) {
    const mode = theme();
    try {
      const m = lib();
      m.initialize({
        startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true,
        theme: mode === 'light' ? 'default' : 'dark',
        fontFamily: getComputedStyle(document.body).fontFamily,
        gantt: { useWidth: 720, axisFormat: '%d.%m.' }
      });
      const { svg } = await m.render('mermaid-' + ++count, box.mermaidCode);
      box.innerHTML = svg;
      // Diagramme aus dem Vault führen nirgendwohin: Links und externe Verweise entfernen
      for (const n of $$('a, image, img', box)) for (const a of ['href', 'xlink:href', 'src']) {
        if (n.hasAttribute(a) && !/^(#|data:)/.test(n.getAttribute(a))) n.removeAttribute(a);
      }
      // Breite Diagramme höchstens auf 75 % verkleinern, danach seitlich rollen
      const s = box.querySelector('svg'), natural = parseFloat(s.style.maxWidth);
      if (natural) s.style.minWidth = Math.round(natural * 0.75) + 'px';
      box.classList.remove('mermaid-error');
    } catch (err) {
      console.warn('Mermaid:', err.message);
      box.classList.add('mermaid-error');
      box.replaceChildren(el('div', { class: 'mermaid-hint' }, OR.icon('warning'), 'Diagramm konnte nicht dargestellt werden (Fehler in der Mermaid-Syntax?).'),
        el('pre', {}, el('code', { text: box.mermaidCode })));
    }
    box.dataset.drawn = mode;
  }

  // nacheinander zeichnen: Mermaid hat eine globale Konfiguration
  const enqueue = boxes => queue = queue.then(async () => { for (const b of boxes) if (b.isConnected && b.dataset.drawn !== theme()) await draw(b); });

  // Designwechsel: offene Diagramme neu zeichnen
  new MutationObserver(() => enqueue($$('.mermaid-box'))).observe(document.documentElement, { attributeFilter: ['data-theme'] });

  return {
    render(root) {
      const boxes = $$('pre > code.language-mermaid', root).map(code => {
        const box = el('div', { class: 'mermaid-box' });
        box.mermaidCode = code.textContent;
        code.parentElement.replaceWith(box);
        return box;
      });
      return boxes.length ? enqueue(boxes) : null;
    }
  };
})();
