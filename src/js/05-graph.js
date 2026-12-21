/* Force-Graph auf Canvas (ohne Abhängigkeiten) */
OR.Graph = class {
  constructor(canvas, onOpen) {
    this.c = canvas; this.ctx = canvas.getContext('2d'); this.onOpen = onOpen;
    this.nodes = []; this.edges = []; this.view = { x: 0, y: 0, k: 1 };
    this.hover = null; this.drag = null; this.alpha = 0; this.raf = 0;
    const pt = e => { const r = this.c.getBoundingClientRect(); return { x: (e.clientX - r.left - this.w / 2 - this.view.x) / this.view.k, y: (e.clientY - r.top - this.h / 2 - this.view.y) / this.view.k }; };
    let pan = null, moved = false;
    canvas.addEventListener('pointerdown', e => {
      canvas.setPointerCapture(e.pointerId); moved = false;
      const n = this.hit(pt(e));
      if (n) { this.drag = n; n.fixed = true; } else pan = { x: e.clientX - this.view.x, y: e.clientY - this.view.y };
    });
    canvas.addEventListener('pointermove', e => {
      const p = pt(e);
      if (this.drag) { this.drag.x = p.x; this.drag.y = p.y; moved = true; this.kick(0.3); return; }
      if (pan) { this.autoFit = false; this.view.x = e.clientX - pan.x; this.view.y = e.clientY - pan.y; moved = true; this.draw(); return; }
      const h = this.hit(p);
      if (h !== this.hover) { this.hover = h; canvas.style.cursor = h ? 'pointer' : 'grab'; this.draw(); }
    });
    canvas.addEventListener('pointerup', () => {
      if (this.drag && !moved) this.onOpen(this.drag.id);
      if (this.drag) this.drag.fixed = this.drag.center;
      this.drag = null; pan = null;
    });
    canvas.addEventListener('pointerleave', () => { this.hover = null; this.draw(); });
    canvas.addEventListener('wheel', e => {
      e.preventDefault(); this.autoFit = false;
      const f = Math.exp(-e.deltaY * 0.0015), k = Math.min(4, Math.max(0.15, this.view.k * f));
      const r = this.c.getBoundingClientRect(), mx = e.clientX - r.left - this.w / 2, my = e.clientY - r.top - this.h / 2;
      this.view.x = mx - (mx - this.view.x) * (k / this.view.k); this.view.y = my - (my - this.view.y) * (k / this.view.k);
      this.view.k = k; this.draw();
    }, { passive: false });
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  resize() {
    const dpr = window.devicePixelRatio || 1, r = this.c.getBoundingClientRect();
    this.w = r.width; this.h = r.height;
    this.c.width = Math.max(1, r.width * dpr); this.c.height = Math.max(1, r.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  set(nodes, edges, center) {
    const old = new Map(this.nodes.map(n => [n.id, n]));
    const idx = new Map();
    this.nodes = nodes.map((n, i) => {
      const o = old.get(n.id), a = i * 2.39996;
      const node = { ...n, x: o ? o.x : Math.cos(a) * 40 * Math.sqrt(i + 1), y: o ? o.y : Math.sin(a) * 40 * Math.sqrt(i + 1), vx: 0, vy: 0, deg: 0, center: n.id === center };
      if (node.center) { node.x = node.y = 0; node.fixed = true; }
      idx.set(n.id, node); return node;
    });
    this.edges = edges.map(([a, b]) => [idx.get(a), idx.get(b)]).filter(e => e[0] && e[1]);
    for (const [a, b] of this.edges) { a.deg++; b.deg++; }
    this.center = center; this.view = { x: 0, y: 0, k: nodes.length > 60 ? 0.6 : 1 }; this.autoFit = true; this.ticks = 0;
    this.kick(1);
  }

  kick(a) { this.alpha = Math.max(this.alpha, a); if (!this.raf) this.raf = requestAnimationFrame(() => this.tick()); }

  tick() {
    this.raf = 0;
    const N = this.nodes, a = this.alpha;
    const rep = 900, spring = 0.04, len = 70;
    for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) {
      const p = N[i], q = N[j]; let dx = q.x - p.x, dy = q.y - p.y; let d2 = dx * dx + dy * dy || 0.01;
      if (d2 > 250000) continue;
      const f = rep / d2 * a, d = Math.sqrt(d2); dx /= d; dy /= d;
      p.vx -= dx * f; p.vy -= dy * f; q.vx += dx * f; q.vy += dy * f;
    }
    for (const [p, q] of this.edges) {
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.sqrt(dx * dx + dy * dy) || 0.01, f = (d - len) * spring * a;
      p.vx += dx / d * f; p.vy += dy / d * f; q.vx -= dx / d * f; q.vy -= dy / d * f;
    }
    for (const n of N) {
      n.vx -= n.x * 0.02 * a; n.vy -= n.y * 0.02 * a;
      if (n.fixed) { n.vx = n.vy = 0; continue; }
      n.vx *= 0.6; n.vy *= 0.6; n.x += n.vx; n.y += n.vy;
    }
    this.alpha *= 0.985;
    if (this.autoFit && (this.alpha < 0.05 || this.ticks++ % 20 === 0)) this.fit();
    this.draw();
    if (this.alpha > 0.02) this.raf = requestAnimationFrame(() => this.tick());
  }

  /* Ansicht so skalieren, dass alle Knoten sichtbar sind (bis Nutzer zoomt/verschiebt) */
  fit() {
    if (!this.w || !this.nodes.length) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of this.nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
    const pad = 40, k = Math.min(1.5, (this.w - pad * 2) / Math.max(1, x1 - x0), (this.h - pad * 2) / Math.max(1, y1 - y0));
    this.view = { k, x: -(x0 + x1) / 2 * k, y: -(y0 + y1) / 2 * k };
  }

  radius(n) { return (n.center ? 7 : 4) + Math.min(6, Math.sqrt(n.deg)); }

  hit(p) {
    for (let i = this.nodes.length - 1; i >= 0; i--) { const n = this.nodes[i], r = this.radius(n) + 3; if ((n.x - p.x) ** 2 + (n.y - p.y) ** 2 <= r * r) return n; }
    return null;
  }

  draw() {
    const ctx = this.ctx; if (!this.w) return;
    const css = getComputedStyle(this.c);
    const col = k => css.getPropertyValue(k).trim();
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.save(); ctx.translate(this.w / 2 + this.view.x, this.h / 2 + this.view.y); ctx.scale(this.view.k, this.view.k);
    const hv = this.hover, near = new Set();
    if (hv) for (const [a, b] of this.edges) { if (a === hv) near.add(b); if (b === hv) near.add(a); }
    ctx.lineWidth = 1 / this.view.k;
    for (const [a, b] of this.edges) {
      ctx.strokeStyle = hv && (a === hv || b === hv) ? col('--graph-hl') : col('--graph-line');
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    const fs = 11 / this.view.k; ctx.font = `${fs}px system-ui, sans-serif`; ctx.textAlign = 'center';
    for (const n of this.nodes) {
      const dim = hv && n !== hv && !near.has(n);
      ctx.globalAlpha = dim ? 0.3 : 1;
      ctx.fillStyle = n.center ? col('--accent') : n === hv ? col('--graph-hl') : n.missing ? col('--graph-missing') : col('--graph-node');
      const r = Math.max(this.radius(n), 3.5 / this.view.k);
      ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2); ctx.fill();
      if (this.view.k > 0.5 || n === hv || n.center || this.nodes.length < 40) {
        ctx.fillStyle = col('--text-muted'); ctx.fillText(n.label, n.x, n.y + r + fs);
      }
    }
    ctx.restore(); ctx.globalAlpha = 1;
  }
};
