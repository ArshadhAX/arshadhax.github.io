/* Interactive skill map: responsive radial layout, drag with spring physics, click to highlight.
   Data comes from the JSON block in index.html. No libraries. */
(() => {
  'use strict';
  const root = document.getElementById('skillmap');
  const dataEl = document.getElementById('skillmap-data');
  const infoEl = document.getElementById('skillmap-info');
  if (!root || !dataEl || !window.SVGElement) return;

  const D = JSON.parse(dataEl.textContent);
  const NS = 'http://www.w3.org/2000/svg';
  const reduceMq = window.matchMedia('(prefers-reduced-motion: reduce)');
  const DEFAULT_INFO = infoEl ? infoEl.textContent : '';
  const order = D.branches.map((b) => b.id);
  const rad = (a) => (a * Math.PI) / 180;

  const mk = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };

  /* Angles: each place gets a sector sized by how many skills it has. Shared skills sit on the boundary. */
  function sectorAngles() {
    const weight = {};
    for (const id of order) {
      const own = D.leaves.filter((l) => l.owners === id).length;
      const shared = D.leaves.filter((l) => l.owners.length === 2 && l.owners.includes(id)).length;
      weight[id] = own + 0.5 * shared + 2;
    }
    const total = order.reduce((s, id) => s + weight[id], 0);
    const unit = 360 / total;
    const sec = {};
    let a = 0;
    for (const id of order) {
      sec[id] = [a, a + weight[id] * unit];
      a += weight[id] * unit;
    }
    const offset = 218 - (sec[order[0]][0] + sec[order[0]][1]) / 2;
    const leafAng = {};
    for (const id of order) {
      const [s, e] = sec[id];
      const own = D.leaves.filter((l) => l.owners === id);
      own.forEach((l, j) => {
        leafAng[l.id] = s + 4 + ((j + 0.5) * (e - s - 8)) / own.length + offset;
      });
    }
    order.slice(0, -1).forEach((id, i) => {
      const sh = D.leaves.filter((l) => l.owners === id + order[i + 1]);
      const bnd = sec[id][1] + offset;
      sh.forEach((l, j) => {
        leafAng[l.id] = bnd + (j - (sh.length - 1) / 2) * 10;
      });
    });
    const branchAng = {};
    for (const id of order) branchAng[id] = (sec[id][0] + sec[id][1]) / 2 + offset;
    return { leafAng, branchAng };
  }
  const ANG = sectorAngles();

  let S = null; // current scene
  let raf = 0;
  let visible = true;
  let lastW = 0;
  let resizeTimer = 0;

  let curMobile = false;
  const MOBILE_INFO = 'Tap a company to see the skills it added.';

  function build(w) {
    curMobile = w < 760;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    root.textContent = '';
    clearInfo();

    const mobile = w < 760;
    const h = Math.round(mobile ? w * 1.12 : w * 0.97);
    const k = mobile ? w / 360 : w / 940;
    const cx = w / 2;
    const cy = h / 2;
    const rBranch = mobile ? w * 0.2 : 175 * k;
    const rLeaf = mobile ? w * 0.4 : 255 * k;
    const fsLeaf = Math.max(11.5, 14 * Math.min(k, 1.05));
    const fsBranch = mobile ? 7.5 : Math.max(10.5, 13 * Math.min(k, 1.05));

    const svg = mk('svg', {
      viewBox: `0 0 ${w} ${h}`,
      class: 'skillmap' + (mobile ? ' mobile' : ''),
      role: 'group',
      'aria-label': 'Interactive skill map. Select a node to see how it connects. Drag a node to move it.',
    }, root);

    const nodes = [];
    const byId = {};
    const add = (n) => {
      n.x = n.hx;
      n.y = n.hy;
      n.vx = n.vy = n.fx = n.fy = 0;
      nodes.push(n);
      byId[n.id] = n;
      return n;
    };
    const hub = add({ id: '_hub', type: 'hub', label: 'Arshadh', r: mobile ? 24 : 46 * k, hx: cx, hy: cy });
    D.branches.forEach((b) => {
      const a = rad(ANG.branchAng[b.id]);
      add({
        id: b.id, type: 'branch', b, label: b.name,
        r: Math.max(5, b.rad * (mobile ? 0.55 : k)),
        hx: cx + rBranch * Math.cos(a), hy: cy + rBranch * Math.sin(a),
      });
    });
    D.leaves.forEach((l) => {
      const a = rad(ANG.leafAng[l.id]);
      add({
        id: l.id, type: 'leaf', l, label: l.label, cat: l.cat,
        r: mobile ? 5 : 7 * Math.max(0.8, Math.min(k, 1)),
        hx: cx + rLeaf * Math.cos(a), hy: cy + rLeaf * Math.sin(a),
      });
    });

    const links = [];
    const adj = {};
    const addAdj = (a, b) => {
      (adj[a] = adj[a] || new Set()).add(b);
      (adj[b] = adj[b] || new Set()).add(a);
    };
    const link = (a, b) => {
      const A = byId[a];
      const B = byId[b];
      links.push({ a: A, b: B, len: Math.hypot(A.hx - B.hx, A.hy - B.hy), spine: a === '_hub' });
      addAdj(a, b);
    };
    D.branches.forEach((b) => link('_hub', b.id));
    D.leaves.forEach((l) => [...l.owners].forEach((o) => link(o, l.id)));

    const chords = [];
    const cadj = {};
    D.chords.forEach(([a, b, kind]) => {
      chords.push({ a: byId[a], b: byId[b], kind });
      (cadj[a] = cadj[a] || []).push({ id: b, kind });
      (cadj[b] = cadj[b] || []).push({ id: a, kind });
    });

    const gEdges = mk('g', { class: 'm-edges' }, svg);
    const gChords = mk('g', {}, svg);
    const gNodes = mk('g', {}, svg);
    links.forEach((l) => { l.el = mk('path', { 'stroke-width': l.spine ? 3 : 1.5 }, gEdges); });
    chords.forEach((c) => { c.el = mk('path', { class: 'chord-' + c.kind }, gChords); });

    const catName = D.cats;
    const buildOrder = [...nodes.filter((n) => n.type === 'leaf'), ...nodes.filter((n) => n.type === 'branch'), hub];
    buildOrder.forEach((n) => {
      const aria = n.type === 'leaf'
        ? `${n.label}, ${catName[n.cat]}`
        : n.type === 'branch' ? `${n.label}, ${n.b.role}` : 'Arshadh, centre of the map';
      const inert = mobile && n.type !== 'branch';
      const g = inert
        ? mk('g', { class: 'node ' + n.type + ' inert', 'aria-hidden': 'true' }, gNodes)
        : mk('g', { class: 'node ' + n.type, tabindex: 0, role: 'button', 'aria-label': aria }, gNodes);
      n.g = g;
      mk('circle', { r: Math.max(n.r + 8, mobile ? 18 : 14), class: 'hit' }, g);
      n.c = mk('circle', {
        r: n.r,
        class: n.type === 'leaf' ? 'leaf c-' + n.cat : n.type === 'hub' ? 'hub' : 'branch' + (n.id === 'B' ? ' b-build' : ''),
      }, g);
      n.t = [];
      if (n.type === 'leaf') {
        const t = mk('text', { class: 'm-leaf', dy: '.35em', style: `font-size:${fsLeaf}px` }, g);
        t.textContent = n.label;
        n.t.push(t);
      } else if (n.type === 'branch') {
        const lines = [n.b.l1, n.b.l2];
        lines.forEach((txt) => {
          const t = mk('text', { class: 'm-branch', 'text-anchor': 'middle', style: `font-size:${fsBranch}px` }, g);
          t.textContent = txt;
          n.t.push(t);
        });
      } else {
        const t = mk('text', { class: 'm-hub', 'text-anchor': 'middle', dy: '.35em', style: `font-size:${mobile ? 9 : Math.max(10, 13 * Math.min(k, 1.05))}px` }, g);
        t.textContent = 'ARSHADH';
        n.t.push(t);
      }
    });

    S = { w, h, k, mobile, svg, nodes, byId, links, chords, adj, cadj, hub, fsLeaf, repR: mobile ? 24 : 46 * k, dragging: null, selected: null };
    bindEvents();
    draw();
  }

  function draw() {
    const { links, chords, nodes, hub, mobile, k } = S;
    for (const l of links) {
      l.el.setAttribute('d', `M${l.a.x.toFixed(1)} ${l.a.y.toFixed(1)}L${l.b.x.toFixed(1)} ${l.b.y.toFixed(1)}`);
    }
    for (const c of chords) {
      const mx = (c.a.x + c.b.x) / 2;
      const my = (c.a.y + c.b.y) / 2;
      const qx = hub.x + (mx - hub.x) * 0.6;
      const qy = hub.y + (my - hub.y) * 0.6;
      c.el.setAttribute('d', `M${c.a.x.toFixed(1)} ${c.a.y.toFixed(1)}Q${qx.toFixed(1)} ${qy.toFixed(1)} ${c.b.x.toFixed(1)} ${c.b.y.toFixed(1)}`);
    }
    for (const n of nodes) {
      n.g.setAttribute('transform', `translate(${n.x.toFixed(1)} ${n.y.toFixed(1)})`);
      if (n.type === 'hub') continue;
      let dx = n.x - hub.x;
      let dy = n.y - hub.y;
      const d = Math.hypot(dx, dy) || 1;
      dx /= d;
      dy /= d;
      const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (n.type === 'leaf') {
        const flip = dx < 0;
        const off = n.r + 9;
        n.t[0].setAttribute('text-anchor', flip ? 'end' : 'start');
        n.t[0].setAttribute('transform', `translate(${(dx * off).toFixed(1)} ${(dy * off).toFixed(1)}) rotate(${(flip ? ang + 180 : ang).toFixed(1)})`);
      } else if (mobile) {
        const up = hub.hy - n.hy > S.w * 0.18;
        n.t[0].setAttribute('transform', `translate(0 ${(up ? -(n.r + 19) : n.r + 10).toFixed(1)})`);
        n.t[1].setAttribute('transform', `translate(0 ${(up ? -(n.r + 10) : n.r + 19).toFixed(1)})`);
      } else {
        const back = n.r + 26 * k;
        const tx = -dx * back;
        const ty = -dy * back;
        n.t[0].setAttribute('transform', `translate(${tx.toFixed(1)} ${(ty - 7).toFixed(1)})`);
        n.t[1].setAttribute('transform', `translate(${tx.toFixed(1)} ${(ty + 9).toFixed(1)})`);
      }
    }
  }

  function tick() {
    raf = 0;
    if (!S) return;
    const { nodes, links } = S;
    const reduce = reduceMq.matches;
    let energy = 0;
    if (reduce) {
      for (const n of nodes) if (n !== S.dragging) { n.x = n.hx; n.y = n.hy; }
    } else {
      for (const n of nodes) { n.fx = (n.hx - n.x) * 0.04; n.fy = (n.hy - n.y) * 0.04; }
      for (const l of links) {
        const dx = l.b.x - l.a.x;
        const dy = l.b.y - l.a.y;
        const d = Math.hypot(dx, dy) || 1;
        const f = (d - l.len) * 0.08;
        const fx = (dx / d) * f;
        const fy = (dy / d) * f;
        l.a.fx += fx; l.a.fy += fy; l.b.fx -= fx; l.b.fy -= fy;
      }
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy) || 0.01;
          if (d < S.repR) {
            const f = ((S.repR - d) / S.repR) * 0.7;
            const fx = (dx / d) * f;
            const fy = (dy / d) * f;
            a.fx -= fx; a.fy -= fy; b.fx += fx; b.fy += fy;
          }
        }
      }
      for (const n of nodes) {
        if (n === S.dragging) { n.vx = n.vy = 0; continue; }
        n.vx = (n.vx + n.fx) * 0.8;
        n.vy = (n.vy + n.fy) * 0.8;
        n.x += n.vx;
        n.y += n.vy;
        energy += Math.abs(n.vx) + Math.abs(n.vy) + (Math.abs(n.hx - n.x) + Math.abs(n.hy - n.y)) * 0.02;
      }
    }
    draw();
    if (S.dragging || (!reduce && energy > 0.3)) {
      if (visible) raf = requestAnimationFrame(tick);
    } else {
      for (const n of nodes) { n.x = n.hx; n.y = n.hy; }
      draw();
    }
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };

  /* ---------- selection and info card ---------- */
  function setInfo(title, lines, items) {
    if (!infoEl) return;
    infoEl.textContent = '';
    const s = document.createElement('strong');
    s.textContent = title;
    infoEl.appendChild(s);
    lines.forEach((ln) => {
      infoEl.appendChild(document.createElement('br'));
      infoEl.appendChild(document.createTextNode(ln));
    });
    if (items && items.length) {
      const ul = document.createElement('ul');
      items.forEach((it) => {
        const li = document.createElement('li');
        li.textContent = it;
        ul.appendChild(li);
      });
      infoEl.appendChild(ul);
    }
  }
  function clearInfo() {
    if (infoEl) infoEl.textContent = curMobile ? MOBILE_INFO : DEFAULT_INFO;
  }

  function describe(n) {
    const names = (owners) => [...owners].map((o) => D.branches.find((b) => b.id === o).name).join(', ');
    if (n.type === 'hub') {
      setInfo('Arshadh Haroon', [`${D.branches.length} places and ${D.leaves.length} skills. Select any node to see how it connects.`]);
    } else if (n.type === 'branch') {
      const sk = D.leaves.filter((l) => l.owners.includes(n.id)).map((l) => l.label);
      if (S.mobile) setInfo(n.b.name, [n.b.role], sk);
      else setInfo(n.b.name, [n.b.role, 'Skills: ' + sk.join(', ')]);
    } else {
      const lines = ['Specialization: ' + D.cats[n.cat], 'Where: ' + names(n.l.owners)];
      const partners = (S.cadj[n.id] || []).map((c) => ({ ...c, node: S.byId[c.id] }));
      const carried = partners.filter((p) => p.kind === 'build' && n.cat !== 'build').map((p) => p.node.label);
      const grew = partners.filter((p) => p.kind === 'build' && n.cat === 'build').map((p) => p.node.label);
      const related = partners.filter((p) => p.kind === 'green').map((p) => p.node.label);
      if (carried.length) lines.push('Became something I build: ' + carried.join(', '));
      if (grew.length) lines.push('Grew from: ' + grew.join(', '));
      if (related.length) lines.push('Related: ' + related.join(', '));
      setInfo(n.label, lines);
    }
  }

  function select(id) {
    if (S.selected === id) { clearSelection(); return; }
    S.selected = id;
    const n = S.byId[id];
    const act = new Set([id, '_hub']);
    (S.adj[id] || []).forEach((x) => act.add(x));
    (S.cadj[id] || []).forEach((c) => act.add(c.id));
    if (n.type === 'leaf') [...n.l.owners].forEach((o) => act.add(o));
    S.nodes.forEach((m) => {
      m.g.classList.toggle('dim', !act.has(m.id));
      m.g.classList.toggle('show', m.type === 'leaf' && act.has(m.id));
    });
    S.links.forEach((l) => l.el.classList.toggle('dim', !(act.has(l.a.id) && act.has(l.b.id))));
    S.chords.forEach((c) => c.el.classList.toggle('dim', !(act.has(c.a.id) && act.has(c.b.id))));
    S.svg.classList.add('has-selection');
    describe(n);
  }
  function clearSelection() {
    if (!S) return;
    S.selected = null;
    S.nodes.forEach((m) => { m.g.classList.remove('dim', 'show'); });
    S.links.forEach((l) => l.el.classList.remove('dim'));
    S.chords.forEach((c) => c.el.classList.remove('dim'));
    S.svg.classList.remove('has-selection');
    clearInfo();
  }

  /* ---------- pointer interaction ---------- */
  function bindEvents() {
    const { svg, nodes } = S;
    const local = (e) => {
      const r = svg.getBoundingClientRect();
      return { x: ((e.clientX - r.left) * S.w) / r.width, y: ((e.clientY - r.top) * S.h) / r.height };
    };
    nodes.forEach((n) => {
      if (S.mobile && n.type !== 'branch') return;
      let start = null;
      n.g.addEventListener('pointerdown', (e) => {
        if (e.button) return;
        n.g.setPointerCapture(e.pointerId);
        start = { x: e.clientX, y: e.clientY, moved: false };
        S.dragging = n;
        n.g.classList.add('dragging');
        kick();
      });
      n.g.addEventListener('pointermove', (e) => {
        if (!start) return;
        if (!start.moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5) return;
        start.moved = true;
        const p = local(e);
        n.x = Math.min(S.w - n.r, Math.max(n.r, p.x));
        n.y = Math.min(S.h - n.r, Math.max(n.r, p.y));
        kick();
      });
      const end = (e) => {
        if (!start) return;
        const moved = start.moved;
        start = null;
        S.dragging = null;
        n.g.classList.remove('dragging');
        if (n.g.hasPointerCapture && n.g.hasPointerCapture(e.pointerId)) n.g.releasePointerCapture(e.pointerId);
        if (!moved && e.type === 'pointerup') select(n.id);
        kick();
      };
      n.g.addEventListener('pointerup', end);
      n.g.addEventListener('pointercancel', end);
      n.g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(n.id); }
        if (e.key === 'Escape') clearSelection();
      });
    });
    svg.addEventListener('click', (e) => { if (!e.target.closest('.node')) clearSelection(); });
  }

  /* ---------- lifecycle ---------- */
  const start = () => {
    const w = Math.round(root.clientWidth);
    if (!w) return;
    lastW = w;
    build(w);
  };

  if ('ResizeObserver' in window) {
    new ResizeObserver(() => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        const w = Math.round(root.clientWidth);
        if (w && Math.abs(w - lastW) > 4) start();
      }, 120);
    }).observe(root);
  } else {
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(start, 150);
    });
  }

  /* Pause the physics and clear any selection once the map scrolls out of view. */
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      const en = entries[0];
      visible = en.isIntersecting;
      if (S && en.intersectionRatio < 0.15 && S.selected) clearSelection();
      if (visible && S) kick();
    }, { threshold: [0, 0.15, 0.5] }).observe(root);
  }

  start();
})();
