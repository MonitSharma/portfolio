/* Figures for the notes & code pages (/writing/<repo>/). Each mount is
   <div data-fig="type" data-config='{...}'>. Plain SVG/canvas, no libraries.
   Animations run only while the figure is on screen, and render one still
   frame when the reader prefers reduced motion. */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function el(name, attrs, parent, text) {
    var n = document.createElementNS(NS, name);
    if (attrs) for (var k in attrs) if (attrs[k] != null) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }
  function h(tag, cls, parent, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }
  function svg(mount, w, hgt, label) {
    var s = el('svg', { viewBox: '0 0 ' + w + ' ' + hgt, role: 'img', 'aria-label': label || mount.getAttribute('aria-label') || '' }, mount);
    return s;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function f(x, d) { return (+x).toFixed(d == null ? 1 : d); }
  function css(node, name) { return getComputedStyle(node).getPropertyValue(name).trim(); }
  function rng(seed) { var s = seed >>> 0 || 1; return function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1e6) / 1e6; }; }
  function gauss(r) { var u = r() || 1e-6, v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function ease(e) { return e < 0.5 ? 2 * e * e : 1 - Math.pow(-2 * e + 2, 2) / 2; }

  // Run frame(t) on animation frames while the mount is visible.
  function animate(mount, frame) {
    if (still) { frame(0, 0); return; }
    var visible = false, start = 0, raf = 0, last = 0;
    function loop(now) {
      if (!visible) { raf = 0; return; }
      if (!start) start = now;
      frame(now - start, last ? now - last : 16);
      last = now;
      raf = requestAnimationFrame(loop);
    }
    frame(0, 0);
    if (!('IntersectionObserver' in window)) { visible = true; raf = requestAnimationFrame(loop); return; }
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      if (visible && !raf) { last = 0; raf = requestAnimationFrame(loop); }
    }, { rootMargin: '80px' }).observe(mount);
  }
  function slider(parent, label, min, max, step, value, fmt, onInput) {
    var row = h('div', 'nt-controls', parent);
    var id = 'nt-s-' + Math.random().toString(36).slice(2, 8);
    var l = h('label', null, row, label); l.htmlFor = id;
    var input = h('input', null, row); input.type = 'range'; input.id = id; input.min = min; input.max = max; input.step = step; input.value = value;
    var out = h('output', null, row); out.htmlFor = id;
    function upd() { out.textContent = fmt(+input.value); onInput(+input.value); }
    input.addEventListener('input', upd);
    upd();
    return input;
  }
  function buttons(parent, items, current, onPick) {
    var box = h('div', 'nt-toggles', parent);
    items.forEach(function (it) {
      var b = h('button', null, box, it.label); b.type = 'button';
      b.setAttribute('aria-pressed', String(it.key === current));
      b.addEventListener('click', function () {
        box.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        onPick(it.key);
      });
    });
    return box;
  }

  var R = {};

  /* ---------- Bars with a detail panel (counts per category) ---------- */
  R.bars = function (mount, c) {
    var list = h('ul', 'nt-bars', mount), detail = h('div', 'nt-detail', mount);
    detail.setAttribute('aria-live', 'polite');
    var max = Math.max.apply(null, c.rows.map(function (r) { return r.value; }));
    function show(r) {
      clear(detail);
      h('h3', null, detail, r.label + (r.sub ? ' · ' + r.sub : ''));
      if (r.text) h('p', null, detail, r.text);
      if (r.items && r.items.length) {
        var chips = h('div', 'nt-chips', detail);
        r.items.forEach(function (it) { h('span', null, chips, it); });
      }
    }
    c.rows.forEach(function (r, i) {
      var li = h('li', null, list), b = h('button', r.value ? '' : 'is-empty', li);
      b.type = 'button'; b.setAttribute('aria-pressed', 'false');
      h('span', 'n', b, r.n != null ? r.n : i + 1);
      h('span', 't', b, r.label);
      var bar = h('span', 'bar', b), fill = h('i', null, bar);
      h('span', 'v', b, r.value);
      fill.style.setProperty('--w', '0%');
      b.addEventListener('click', function () {
        list.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        show(r);
      });
      setTimeout(function () { fill.style.setProperty('--w', (r.value / max * 100) + '%'); }, still ? 0 : 120 + i * 40);
    });
    var first = c.open || 0;
    list.querySelectorAll('button')[first].setAttribute('aria-pressed', 'true');
    show(c.rows[first]);
  };

  /* ---------- Quantum circuit with a sweeping time slice ---------- */
  function drawCircuit(s, c, x0, y0, colW, rowH) {
    var cols = 0;
    c.gates.forEach(function (g) { cols = Math.max(cols, g.col + 1); });
    var x1 = x0 + 28 + cols * colW + 18;
    var nodes = [];
    c.qubits.forEach(function (q, i) {
      var y = y0 + i * rowH;
      el('text', { x: x0 - 8, y: y + 4, 'text-anchor': 'end', class: 'nt-svg-label' }, s, q);
      el('line', { x1: x0, x2: x1, y1: y, y2: y, class: 'nt-svg-line', 'stroke-width': 1.2 }, s);
    });
    c.gates.forEach(function (g) {
      var x = x0 + 28 + g.col * colW + colW / 2, grp = el('g', { class: 'nt-gate' }, s);
      if (g.c != null) {
        var yc = y0 + g.c * rowH, yt = y0 + g.t * rowH;
        el('line', { x1: x, x2: x, y1: yc, y2: yt, stroke: 'var(--ink)', 'stroke-width': 1.4 }, grp);
        el('circle', { cx: x, cy: yc, r: 4.5, fill: 'var(--ink)' }, grp);
        if (g.k === 'CZ') el('circle', { cx: x, cy: yt, r: 4.5, fill: 'var(--ink)' }, grp);
        else {
          el('circle', { cx: x, cy: yt, r: 10, fill: 'var(--paper)', stroke: 'var(--ink)', 'stroke-width': 1.4 }, grp);
          el('path', { d: 'M' + (x - 10) + ' ' + yt + 'H' + (x + 10) + 'M' + x + ' ' + (yt - 10) + 'V' + (yt + 10), stroke: 'var(--ink)', 'stroke-width': 1.4 }, grp);
        }
      } else if (g.k === 'M') {
        var y = y0 + g.q * rowH;
        el('rect', { x: x - 13, y: y - 13, width: 26, height: 26, fill: 'var(--paper)', stroke: 'var(--ink)', 'stroke-width': 1.3 }, grp);
        el('path', { d: 'M' + (x - 8) + ' ' + (y + 5) + 'A9 9 0 0 1 ' + (x + 8) + ' ' + (y + 5) + 'M' + x + ' ' + (y + 5) + 'L' + (x + 6) + ' ' + (y - 6), fill: 'none', stroke: 'var(--ink)', 'stroke-width': 1.2 }, grp);
      } else {
        var yy = y0 + g.q * rowH, w = Math.max(26, 9 * g.k.length + 10);
        el('rect', { x: x - w / 2, y: yy - 13, width: w, height: 26, fill: g.warm ? 'var(--nt-warm)' : 'var(--accent)' }, grp);
        el('text', { x: x, y: yy + 4.5, 'text-anchor': 'middle', fill: 'var(--paper)', style: 'font:600 12px var(--mono)' }, grp, g.k);
      }
      nodes.push({ x: x, g: grp });
    });
    return { x0: x0 + 20, x1: x1, nodes: nodes };
  }
  R.circuit = function (mount, c) {
    var rowH = c.rowH || 46, colW = c.colW || 44, cols = 0;
    c.gates.forEach(function (g) { cols = Math.max(cols, g.col + 1); });
    var W = 60 + 28 + cols * colW + 30, H = 30 + (c.qubits.length - 1) * rowH + 30;
    var s = svg(mount, W, H);
    var sweep = el('rect', { y: 6, height: H - 12, width: 3, fill: 'var(--nt-warm)', opacity: 0.55 }, s);
    var d = drawCircuit(s, c, 56, 30, colW, rowH);
    var period = 4200;
    animate(mount, function (t) {
      var p = still ? 0.62 : (t % period) / period;
      var x = d.x0 + p * (d.x1 - d.x0);
      sweep.setAttribute('x', f(x));
      d.nodes.forEach(function (n) { n.g.style.opacity = x + 6 >= n.x ? 1 : 0.35; });
    });
  };

  /* ---------- Bloch sphere tracing a path through given states ---------- */
  R.bloch = function (mount, c) {
    var S = svg(mount, 320, 320), C = 160, Rr = 108, elev = 0.32, az = 0.7;
    var pts = c.states.map(function (st) { return { v: st.v, label: st.label }; });
    function proj(p) {
      var x = p[0] * Math.cos(az) - p[1] * Math.sin(az), y = p[0] * Math.sin(az) + p[1] * Math.cos(az);
      return [C + Rr * y, C - Rr * (p[2] * Math.cos(elev) - x * Math.sin(elev)), x * Math.cos(elev) + p[2] * Math.sin(elev)];
    }
    el('circle', { cx: C, cy: C, r: Rr, class: 'nt-svg-sphere' }, S);
    var g = el('g', null, S);
    function slerp(a, b, t) {
      var dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])), th = Math.acos(dot);
      if (th < 1e-6) return a.slice();
      var sn = Math.sin(th), wa = Math.sin((1 - t) * th) / sn, wb = Math.sin(t * th) / sn;
      return [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb];
    }
    animate(mount, function (t) {
      az = 0.7 + t * 0.00022; clear(g);
      [[1, 0, 0, 0, 1, 0], [1, 0, 0, 0, 0, 1], [0, 1, 0, 0, 0, 1]].forEach(function (b) {
        var fr = '', bk = '', prev = null;
        for (var i = 0; i <= 72; i++) {
          var a = i / 72 * Math.PI * 2, q = proj([b[0] * Math.cos(a) + b[3] * Math.sin(a), b[1] * Math.cos(a) + b[4] * Math.sin(a), b[2] * Math.cos(a) + b[5] * Math.sin(a)]);
          if (prev) { var sg = 'M' + f(prev[0]) + ' ' + f(prev[1]) + 'L' + f(q[0]) + ' ' + f(q[1]); if (prev[2] + q[2] >= 0) fr += sg; else bk += sg; }
          prev = q;
        }
        el('path', { d: bk, class: 'nt-svg-back' }, g); el('path', { d: fr, class: 'nt-svg-line' }, g);
      });
      var step = 2400, i = Math.floor(t / step) % pts.length, e = ease(Math.min(1, (t % step) / 1100));
      var cur = still ? pts[0].v : slerp(pts[i].v, pts[(i + 1) % pts.length].v, e);
      pts.forEach(function (p) {
        var q = proj(p.v);
        el('circle', { cx: f(q[0]), cy: f(q[1]), r: 2.6, class: 'nt-svg-dot', opacity: q[2] < 0 ? 0.35 : 0.85 }, g);
        var l = proj([p.v[0] * 1.24, p.v[1] * 1.24, p.v[2] * 1.24]);
        el('text', { x: f(l[0]), y: f(l[1] + 4), 'text-anchor': 'middle', class: 'nt-svg-label' }, g, p.label);
      });
      var o = proj([0, 0, 0]), s2 = proj(cur);
      el('line', { x1: f(o[0]), y1: f(o[1]), x2: f(s2[0]), y2: f(s2[1]), class: 'nt-svg-state' }, g);
      el('circle', { cx: f(s2[0]), cy: f(s2[1]), r: 5.5, class: 'nt-svg-dot' }, g);
    });
  };

  /* ---------- Constellation: sources sized by a count ---------- */
  R.constellation = function (mount, c) {
    var W = 340, H = 320, s = svg(mount, W, H), cx = W / 2, cy = H / 2;
    var max = Math.max.apply(null, c.nodes.map(function (n) { return n.n; }));
    var total = c.nodes.reduce(function (a, n) { return a + n.n; }, 0);
    var g = el('g', null, s);
    el('circle', { cx: cx, cy: cy, r: 30, fill: 'var(--ink)' }, s);
    el('text', { x: cx, y: cy - 1, 'text-anchor': 'middle', fill: 'var(--paper)', style: 'font:600 17px var(--sans)' }, s, total);
    el('text', { x: cx, y: cy + 13, 'text-anchor': 'middle', fill: 'var(--paper)', style: 'font:10px var(--sans)' }, s, 'links');
    var nodes = c.nodes.map(function (n, i) {
      var L = c.nodes.length, slot = (i * 5) % L; return { n: n, a: slot / L * Math.PI * 2, rr: 100 + (i % 2) * 24, r: 5 + Math.sqrt(n.n / max) * 18 };
    });
    animate(mount, function (t) {
      clear(g);
      nodes.forEach(function (o, i) {
        var a = o.a + t * 0.00006 * (i % 2 ? 1 : -0.7), x = cx + Math.cos(a) * o.rr, y = cy + Math.sin(a) * o.rr * 0.82;
        el('line', { x1: cx, y1: cy, x2: f(x), y2: f(y), class: 'nt-svg-grid' }, g);
        el('circle', { cx: f(x), cy: f(y), r: f(o.r), fill: i < 3 ? 'var(--accent)' : 'var(--soft)', stroke: 'var(--accent)', 'stroke-width': 1.2 }, g);
        el('text', { x: f(x), y: f(y + o.r + 12), 'text-anchor': 'middle', class: 'nt-svg-tick' }, g, o.n.label);
      });
    });
  };

  /* ---------- Bernstein–Vazirani: pick a secret, read it back in one query ---------- */
  R.bv = function (mount, c) {
    var n = 4, secret = [1, 0, 1, 1];
    var box = h('div', null, mount);
    var host = h('div', 'nt-fig-mount', mount), out = h('p', 'nt-small', mount);
    function draw() {
      clear(host);
      var gates = [], col = 0;
      for (var i = 0; i < n; i++) gates.push({ k: 'H', q: i, col: 0 });
      gates.push({ k: 'H', q: n, col: 0 });
      col = 1;
      secret.forEach(function (b, i) { if (b) gates.push({ k: 'CX', c: i, t: n, col: col++ }); });
      if (col === 1) col = 2;
      for (var j = 0; j < n; j++) { gates.push({ k: 'H', q: j, col: col }); gates.push({ k: 'M', q: j, col: col + 1 }); }
      var qs = []; for (var q = 0; q < n; q++) qs.push('q' + q); qs.push('anc');
      var W = 60 + 28 + (col + 2) * 40 + 30, H = 30 + n * 38 + 30, s = svg(host, W, H, 'Bernstein–Vazirani circuit for the chosen secret');
      drawCircuit(s, { qubits: qs, gates: gates }, 56, 30, 40, 38);
      out.textContent = 'One run of this circuit measures q0…q3 = ' + secret.join('') + ': the secret, in a single query. A classical algorithm needs ' + n + ' queries, one per bit.';
    }
    var tg = h('div', 'nt-toggles', box);
    secret.forEach(function (b, i) {
      var btn = h('button', null, tg, 's' + i + ' = ' + b); btn.type = 'button'; btn.setAttribute('aria-pressed', String(!!b));
      btn.addEventListener('click', function () { secret[i] = 1 - secret[i]; btn.textContent = 's' + i + ' = ' + secret[i]; btn.setAttribute('aria-pressed', String(!!secret[i])); draw(); });
    });
    draw();
  };

  /* ---------- Grover: amplitudes on N states, marked one grows ---------- */
  R.grover = function (mount, c) {
    var N = c.n || 8, marked = c.marked || 5, W = 340, H = 260, s = svg(mount, W, H);
    var base = 170, bw = 30, gap = 8, x0 = (W - (N * bw + (N - 1) * gap)) / 2, scale = 140;
    el('line', { x1: 10, x2: W - 10, y1: base, y2: base, class: 'nt-svg-axis' }, s);
    var mean = el('line', { x1: 10, x2: W - 10, stroke: 'var(--nt-warm)', 'stroke-dasharray': '4 4' }, s);
    var bars = [], labels = [];
    for (var i = 0; i < N; i++) {
      bars.push(el('rect', { x: x0 + i * (bw + gap), width: bw, fill: i === marked ? 'var(--accent)' : 'var(--line-strong)' }, s));
      el('text', { x: x0 + i * (bw + gap) + bw / 2, y: base + 50, 'text-anchor': 'middle', class: 'nt-svg-tick' }, s, '|' + i.toString(2).padStart(3, '0') + '⟩');
    }
    var stage = el('text', { x: W / 2, y: 18, 'text-anchor': 'middle', class: 'nt-svg-label' }, s);
    var probT = el('text', { x: W / 2, y: H - 6, 'text-anchor': 'middle', class: 'nt-svg-tick' }, s);
    // sequence of amplitude vectors: start, oracle, diffuse, oracle, diffuse
    var seq = [], a = []; for (i = 0; i < N; i++) a.push(1 / Math.sqrt(N));
    seq.push({ a: a.slice(), t: 'Equal superposition' });
    for (var k = 1; k <= 2; k++) {
      a[marked] = -a[marked]; seq.push({ a: a.slice(), t: 'Oracle flips the marked state · step ' + k });
      var m = a.reduce(function (x, y) { return x + y; }, 0) / N;
      a = a.map(function (v) { return 2 * m - v; }); seq.push({ a: a.slice(), t: 'Reflect about the mean · step ' + k });
    }
    function set(vec, label) {
      vec.forEach(function (v, j) { var hgt = Math.abs(v) * scale; bars[j].setAttribute('y', f(v >= 0 ? base - hgt : base)); bars[j].setAttribute('height', f(hgt)); });
      var m = vec.reduce(function (x, y) { return x + y; }, 0) / N;
      mean.setAttribute('y1', f(base - m * scale)); mean.setAttribute('y2', f(base - m * scale));
      stage.textContent = label;
      probT.textContent = 'P(marked) = ' + f(vec[marked] * vec[marked], 3);
    }
    var step = 1700;
    animate(mount, function (t) {
      if (still) { set(seq[seq.length - 1].a, seq[seq.length - 1].t); return; }
      var i2 = Math.floor(t / step) % seq.length, nx = (i2 + 1) % seq.length, e = ease(Math.min(1, (t % step) / 700));
      if (nx === 0) e = 0;
      var v = seq[i2].a.map(function (x, j) { return x + (seq[nx].a[j] - x) * e; });
      set(v, e > 0.5 ? seq[nx].t : seq[i2].t);
    });
  };
  R['grover-sim'] = function (mount, c) {
    var W = 440, H = 200, s = svg(mount, W, H, 'Success probability of Grover search against the number of iterations');
    var L = 40, B = 170, T = 14, RR = 430, curve = el('path', { fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2 }, s);
    var dots = el('g', null, s), opt = el('line', { y1: T, y2: B, stroke: 'var(--nt-warm)', 'stroke-dasharray': '3 3' }, s);
    var lab = el('text', { y: T + 10, class: 'nt-svg-tick' }, s);
    [0, 0.5, 1].forEach(function (p) {
      el('line', { x1: L, x2: RR, y1: B - p * (B - T), y2: B - p * (B - T), class: 'nt-svg-grid' }, s);
      el('text', { x: L - 6, y: B - p * (B - T) + 4, 'text-anchor': 'end', class: 'nt-svg-tick' }, s, p);
    });
    var xl = el('text', { x: RR, y: H - 6, 'text-anchor': 'end', class: 'nt-svg-tick' }, s);
    var note = h('p', 'nt-small', mount);
    slider(mount, 'qubits', 2, 12, 1, 6, function (v) { return v + ' qubits'; }, function (n) {
      var N = Math.pow(2, n), th = Math.asin(1 / Math.sqrt(N)), kmax = Math.max(4, Math.ceil(2.4 * Math.PI / (4 * th)));
      var sx = function (k) { return L + k / kmax * (RR - L); }, sy = function (p) { return B - p * (B - T); };
      var d = ''; for (var i = 0; i <= 200; i++) { var k = i / 200 * kmax, p = Math.pow(Math.sin((2 * k + 1) * th), 2); d += (i ? 'L' : 'M') + f(sx(k)) + ' ' + f(sy(p)); }
      curve.setAttribute('d', d); clear(dots);
      if (kmax <= 60) for (var j = 0; j <= kmax; j++) el('circle', { cx: f(sx(j)), cy: f(sy(Math.pow(Math.sin((2 * j + 1) * th), 2))), r: 2.6, fill: 'var(--accent)' }, dots);
      var kopt = Math.floor(Math.PI / (4 * th));
      opt.setAttribute('x1', f(sx(kopt))); opt.setAttribute('x2', f(sx(kopt)));
      lab.setAttribute('x', f(sx(kopt) + 5)); lab.textContent = 'best: ' + kopt + ' iterations';
      xl.textContent = 'iterations (0–' + kmax + ')';
      note.textContent = 'Searching ' + N.toLocaleString() + ' items: ' + kopt + ' Grover iterations reach P = ' + f(Math.pow(Math.sin((2 * kopt + 1) * th), 2), 3) + '. A classical search needs about ' + Math.round(N / 2).toLocaleString() + ' guesses on average. Iterating past the best point makes it worse.';
    });
  };

  /* ---------- Timeline: events by year ---------- */
  R.timeline = function (mount, c) {
    var years = c.years, lanes = c.lanes, W = 440, H = 70 + lanes.length * 70, s = svg(mount, W, H);
    var L = 30, RR = 420, sx = function (y) { return L + (y - years[0]) / (years[years.length - 1] - years[0]) * (RR - L); };
    years.forEach(function (y) {
      el('line', { x1: sx(y), x2: sx(y), y1: 20, y2: H - 30, class: 'nt-svg-grid' }, s);
      el('text', { x: sx(y), y: H - 10, 'text-anchor': 'middle', class: 'nt-svg-tick' }, s, y);
    });
    var detail = h('div', 'nt-detail', mount); detail.setAttribute('aria-live', 'polite');
    var max = Math.max.apply(null, c.events.map(function (e) { return e.n; }));
    var dots = [];
    lanes.forEach(function (ln, i) {
      var y = 50 + i * 70;
      el('text', { x: 6, y: y - 22, class: 'nt-svg-label' }, s, ln);
      el('line', { x1: 6, x2: RR + 14, y1: y, y2: y, class: 'nt-svg-line' }, s);
      var row = c.events.filter(function (e) { return e.lane === i; });
      row.forEach(function (e, j) {
        var x = sx(e.year + (e.offset || 0)), g = el('g', { tabindex: 0, role: 'button', 'aria-label': e.label, style: 'cursor:pointer' }, s);
        var r = 6 + Math.sqrt(e.n / max) * 9;
        var dot = el('circle', { cx: f(x), cy: y, r: f(r), fill: i ? 'var(--nt-warm)' : 'var(--accent)', 'fill-opacity': 0.85 }, g);
        el('text', { x: f(x), y: y + 4, 'text-anchor': 'middle', fill: 'var(--paper)', style: 'font:600 10px var(--mono)' }, g, e.n);
        function pick() {
          dots.forEach(function (d) { d.setAttribute('stroke', 'none'); });
          dot.setAttribute('stroke', 'var(--ink)'); dot.setAttribute('stroke-width', 2);
          clear(detail); h('h3', null, detail, e.label); h('p', null, detail, e.n + ' notebooks' + (e.text ? ' · ' + e.text : ''));
        }
        g.addEventListener('click', pick); g.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(); } });
        dots.push(dot);
        if (e.open) pick();
      });
    });
    if (!detail.firstChild) dots[0].parentNode.dispatchEvent(new Event('click'));
  };

  /* ---------- Zero-noise extrapolation ---------- */
  function zne(s, gamma, opts) {
    var W = opts.W, H = opts.H, L = 44, B = H - 30, T = 18, RR = W - 12, E0 = 1;
    var sx = function (l) { return L + l / 3.4 * (RR - L); }, sy = function (v) { return B - v * (B - T); };
    clear(s);
    [0, 0.5, 1].forEach(function (p) {
      el('line', { x1: L, x2: RR, y1: sy(p), y2: sy(p), class: 'nt-svg-grid' }, s);
      el('text', { x: L - 6, y: sy(p) + 4, 'text-anchor': 'end', class: 'nt-svg-tick' }, s, p);
    });
    [0, 1, 2, 3].forEach(function (l) { el('text', { x: sx(l), y: H - 8, 'text-anchor': 'middle', class: 'nt-svg-tick' }, s, l === 0 ? '0' : '×' + l); });
    var d = ''; for (var i = 0; i <= 60; i++) { var l = i / 60 * 3.4; d += (i ? 'L' : 'M') + f(sx(l)) + ' ' + f(sy(E0 * Math.exp(-gamma * l))); }
    el('path', { d: d, class: 'nt-svg-back' }, s);
    var ls = [1, 2, 3], vs = ls.map(function (l) { return E0 * Math.exp(-gamma * l); });
    // linear fit through the three points
    var mx = 2, my = (vs[0] + vs[1] + vs[2]) / 3, slope = ((1 - mx) * (vs[0] - my) + (3 - mx) * (vs[2] - my)) / 2, lin0 = my - slope * mx;
    // Richardson (quadratic through three points) at 0
    var rich = 3 * vs[0] - 3 * vs[1] + vs[2];
    el('line', { x1: sx(0), y1: f(sy(lin0)), x2: sx(3.2), y2: f(sy(lin0 + slope * 3.2)), stroke: 'var(--nt-warm)', 'stroke-width': 1.6, 'stroke-dasharray': '5 4' }, s);
    var q = ''; for (i = 0; i <= 40; i++) {
      var x = i / 40 * 3.2, v = vs[0] * (x - 2) * (x - 3) / 2 - vs[1] * (x - 1) * (x - 3) + vs[2] * (x - 1) * (x - 2) / 2;
      q += (i ? 'L' : 'M') + f(sx(x)) + ' ' + f(sy(v));
    }
    el('path', { d: q, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 1.8 }, s);
    ls.forEach(function (l, j) { el('circle', { cx: f(sx(l)), cy: f(sy(vs[j])), r: 5, fill: 'var(--ink)' }, s); });
    el('circle', { cx: sx(0), cy: f(sy(E0)), r: 6, fill: 'none', stroke: 'var(--nt-good)', 'stroke-width': 2 }, s);
    el('circle', { cx: sx(0), cy: f(sy(rich)), r: 4, fill: 'var(--accent)' }, s);
    el('circle', { cx: sx(0), cy: f(sy(lin0)), r: 4, fill: 'var(--nt-warm)' }, s);
    return { measured: vs[0], linear: lin0, rich: rich };
  }
  R.zne = function (mount, c) {
    var W = c.small ? 330 : 440, H = c.small ? 260 : 230, s = svg(mount, W, H, 'Zero-noise extrapolation: measured values at noise ×1, ×2, ×3 and fits extrapolated to zero noise');
    if (c.interactive) {
      var lg = h('div', 'nt-legend', mount);
      lg.innerHTML = '<span><i style="background:var(--ink);border-radius:50%"></i>measured</span><span><i style="background:var(--nt-warm)"></i>linear fit</span><span><i style="background:var(--accent)"></i>Richardson</span><span><i style="border:2px solid var(--nt-good);border-radius:50%"></i>true value</span>';
      var note = h('p', 'nt-small', mount);
      slider(mount, 'noise', 0.05, 0.6, 0.01, 0.25, function (v) { return 'γ = ' + f(v, 2); }, function (g) {
        var r = zne(s, g, { W: W, H: H });
        note.textContent = 'Error in the raw ×1 measurement: ' + f(Math.abs(1 - r.measured) * 100, 1) + '%. After linear extrapolation: ' + f(Math.abs(1 - r.linear) * 100, 1) + '%. After Richardson: ' + f(Math.abs(1 - r.rich) * 100, 1) + '%.';
      });
      return;
    }
    animate(mount, function (t) { zne(s, 0.32 + 0.2 * Math.sin(t / 2200), { W: W, H: H }); });
  };

  /* ---------- Linear map of the unit circle, with eigen/singular axes ---------- */
  R.matrix = function (mount, c) {
    var W = 330, H = 320, s = svg(mount, W, H), C = [W / 2, H / 2 - 6], sc = 62;
    s.style.overflow = 'hidden';
    var mats = c.mats || [[1.6, 0.6, 0.6, 0.9], [1.2, -0.8, 0.4, 1.1], [0.5, 1.4, 1.1, 0.3], [1.8, 0.2, -0.3, 0.6]];
    var g = el('g', null, s), lab = el('text', { x: W / 2, y: H - 6, 'text-anchor': 'middle', class: 'nt-svg-label' }, s);
    function P(x, y) { return [C[0] + x * sc, C[1] - y * sc]; }
    function draw(m) {
      clear(g);
      for (var k = -2; k <= 2; k++) {
        var a = P(m[0] * k + m[1] * -2.4, m[2] * k + m[3] * -2.4), b = P(m[0] * k + m[1] * 2.4, m[2] * k + m[3] * 2.4);
        el('line', { x1: f(a[0]), y1: f(a[1]), x2: f(b[0]), y2: f(b[1]), class: 'nt-svg-grid' }, g);
        a = P(m[0] * -2.4 + m[1] * k, m[2] * -2.4 + m[3] * k); b = P(m[0] * 2.4 + m[1] * k, m[2] * 2.4 + m[3] * k);
        el('line', { x1: f(a[0]), y1: f(a[1]), x2: f(b[0]), y2: f(b[1]), class: 'nt-svg-grid' }, g);
      }
      var d0 = '', d1 = '';
      for (var i = 0; i <= 80; i++) {
        var t = i / 80 * Math.PI * 2, x = Math.cos(t), y = Math.sin(t), p = P(x, y), q = P(m[0] * x + m[1] * y, m[2] * x + m[3] * y);
        d0 += (i ? 'L' : 'M') + f(p[0]) + ' ' + f(p[1]); d1 += (i ? 'L' : 'M') + f(q[0]) + ' ' + f(q[1]);
      }
      el('path', { d: d0, class: 'nt-svg-back' }, g);
      el('path', { d: d1, fill: 'var(--soft)', 'fill-opacity': 0.6, stroke: 'var(--accent)', 'stroke-width': 1.8 }, g);
      // real eigenvectors
      var tr = m[0] + m[3], det = m[0] * m[3] - m[1] * m[2], disc = tr * tr / 4 - det, txt = 'complex eigenvalues: a rotation';
      if (disc >= 0) {
        var ls = [tr / 2 + Math.sqrt(disc), tr / 2 - Math.sqrt(disc)];
        ls.forEach(function (l) {
          var vx = m[1], vy = l - m[0]; if (Math.abs(vx) + Math.abs(vy) < 1e-9) { vx = l - m[3]; vy = m[2]; }
          var n = Math.hypot(vx, vy) || 1; vx /= n; vy /= n;
          var a = P(-vx * 2.2, -vy * 2.2), b = P(vx * 2.2, vy * 2.2), e = P(vx * l, vy * l);
          el('line', { x1: f(a[0]), y1: f(a[1]), x2: f(b[0]), y2: f(b[1]), stroke: 'var(--nt-warm)', 'stroke-width': 1.2, 'stroke-dasharray': '4 3' }, g);
          el('line', { x1: C[0], y1: C[1], x2: f(e[0]), y2: f(e[1]), stroke: 'var(--nt-warm)', 'stroke-width': 2.6, 'stroke-linecap': 'round' }, g);
        });
        txt = 'eigenvalues ' + f(ls[0], 2) + ' and ' + f(ls[1], 2);
      }
      [[1, 0], [0, 1]].forEach(function (v, j) {
        var e = P(m[0] * v[0] + m[1] * v[1], m[2] * v[0] + m[3] * v[1]);
        el('line', { x1: C[0], y1: C[1], x2: f(e[0]), y2: f(e[1]), class: 'nt-svg-state' }, g);
        el('text', { x: f(e[0] + 6), y: f(e[1] - 4), class: 'nt-svg-label is-on' }, g, j ? 'Ae₂' : 'Ae₁');
      });
      lab.textContent = txt;
    }
    var step = 3600;
    animate(mount, function (t) {
      if (still) { draw(mats[0]); return; }
      var i = Math.floor(t / step) % mats.length, j = (i + 1) % mats.length, e = ease(Math.max(0, Math.min(1, ((t % step) - 2200) / 1400)));
      draw(mats[i].map(function (v, k) { return v + (mats[j][k] - v) * e; }));
    });
  };

  /* ---------- PageRank by power iteration ---------- */
  R.pagerank = function (mount, c) {
    var nodes = c.nodes, links = c.links, n = nodes.length, d = 0.85;
    var W = 440, H = 260, s = svg(mount, W, H, 'A small link graph; node size shows PageRank after each power-iteration step');
    var pos = nodes.map(function (_, i) { var a = i / n * Math.PI * 2 - Math.PI / 2; return [W / 2 + Math.cos(a) * 150, H / 2 + Math.sin(a) * 95]; });
    var outdeg = nodes.map(function (_, i) { return links.filter(function (l) { return l[0] === i; }).length; });
    links.forEach(function (l) {
      var a = pos[l[0]], b = pos[l[1]], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
      var x2 = b[0] - ux * 22, y2 = b[1] - uy * 22;
      el('line', { x1: f(a[0] + ux * 18), y1: f(a[1] + uy * 18), x2: f(x2), y2: f(y2), class: 'nt-svg-line', 'stroke-width': 1.2 }, s);
      el('path', { d: 'M' + f(x2) + ' ' + f(y2) + 'l' + f(-ux * 8 - uy * 4) + ' ' + f(-uy * 8 + ux * 4) + 'l' + f(uy * 8) + ' ' + f(-ux * 8) + 'z', fill: 'var(--line-strong)' }, s);
    });
    var circles = nodes.map(function (name, i) {
      var g = el('g', null, s), ci = el('circle', { cx: pos[i][0], cy: pos[i][1], r: 12, fill: 'var(--accent)', 'fill-opacity': 0.85 }, g);
      el('text', { x: pos[i][0], y: pos[i][1] + 4, 'text-anchor': 'middle', fill: 'var(--paper)', style: 'font:600 11px var(--mono)' }, g, name);
      return ci;
    });
    var r = nodes.map(function () { return 1 / n; }), it = 0;
    var info = h('p', 'nt-small', mount), row = h('div', 'nt-controls', mount);
    var stepB = h('button', 'nt-play', row, 'One step'), runB = h('button', 'nt-play', row, 'Run to convergence'), resetB = h('button', 'nt-play', row, 'Reset');
    [stepB, runB, resetB].forEach(function (b) { b.type = 'button'; });
    function render() {
      var mx = Math.max.apply(null, r);
      circles.forEach(function (ci, i) { ci.setAttribute('r', f(10 + 26 * Math.sqrt(r[i] / mx))); });
      var order = r.map(function (v, i) { return [v, nodes[i]]; }).sort(function (a, b) { return b[0] - a[0]; });
      info.textContent = 'Step ' + it + ': ' + order.map(function (o) { return o[1] + ' ' + f(o[0], 3); }).join(' · ');
    }
    function step() {
      var nr = nodes.map(function () { return (1 - d) / n; });
      links.forEach(function (l) { nr[l[1]] += d * r[l[0]] / outdeg[l[0]]; });
      var delta = nr.reduce(function (a, v, i) { return a + Math.abs(v - r[i]); }, 0);
      r = nr; it++; render(); return delta;
    }
    stepB.addEventListener('click', step);
    runB.addEventListener('click', function () { var k = 0; (function go() { if (step() > 1e-4 && ++k < 60) setTimeout(go, still ? 0 : 120); })(); });
    resetB.addEventListener('click', function () { r = nodes.map(function () { return 1 / n; }); it = 0; render(); });
    render();
  };

  /* ---------- 2D Ising model, Metropolis ---------- */
  function isingSim(N, seed) {
    var r = rng(seed), spin = new Int8Array(N * N);
    for (var i = 0; i < N * N; i++) spin[i] = r() < 0.5 ? 1 : -1;
    return {
      spin: spin,
      sweep: function (T) {
        for (var k = 0; k < N * N; k++) {
          var x = (r() * N) | 0, y = (r() * N) | 0, i2 = y * N + x;
          var nb = spin[y * N + (x + 1) % N] + spin[y * N + (x + N - 1) % N] + spin[((y + 1) % N) * N + x] + spin[((y + N - 1) % N) * N + x];
          var dE = 2 * spin[i2] * nb;
          if (dE <= 0 || r() < Math.exp(-dE / T)) spin[i2] = -spin[i2];
        }
      },
      m: function () { var s2 = 0; for (var i3 = 0; i3 < N * N; i3++) s2 += spin[i3]; return s2 / (N * N); }
    };
  }
  R.ising = function (mount, c) {
    var N = c.n || 64, cv = h('canvas', null, mount); cv.width = N; cv.height = N;
    cv.setAttribute('aria-label', mount.getAttribute('aria-label') || 'Ising model spins');
    var ctx = cv.getContext('2d'), img = ctx.createImageData(N, N), sim = isingSim(N, 7);
    function hex(cs) { var m = /^#?([0-9a-f]{6})$/i.exec(cs); var v = m ? parseInt(m[1], 16) : 0x2f5d8a; return [v >> 16 & 255, v >> 8 & 255, v & 255]; }
    var up, dn;
    function paint() {
      up = hex(css(mount, '--accent')); dn = hex(css(mount, '--soft'));
      for (var i = 0; i < N * N; i++) { var col = sim.spin[i] > 0 ? up : dn; img.data[i * 4] = col[0]; img.data[i * 4 + 1] = col[1]; img.data[i * 4 + 2] = col[2]; img.data[i * 4 + 3] = 255; }
      ctx.putImageData(img, 0, 0);
    }
    var T = c.T || 2.27, out = null;
    if (c.interactive) {
      out = h('p', 'nt-small', mount);
      slider(mount, 'temperature', 1.0, 4.0, 0.01, 2.27, function (v) { return 'T = ' + f(v, 2); }, function (v) { T = v; });
    }
    if (still) { for (var k = 0; k < 40; k++) sim.sweep(T); paint(); return; }
    animate(mount, function (t) {
      var Tn = c.interactive ? T : 2.27 + 0.9 * Math.sin(t / 5000);
      sim.sweep(Tn); paint();
      if (out) out.textContent = '|magnetization| = ' + f(Math.abs(sim.m()), 2) + (T < 2.27 ? ' · below the critical temperature 2.269: domains grow and one sign wins' : ' · above 2.269: thermal noise breaks up the order');
    });
  };

  /* ---------- Euler vs RK4 on a pendulum ---------- */
  R.ode = function (mount, c) {
    var W = 440, H = 260, s = svg(mount, W, H, 'Phase portrait of a pendulum integrated with Euler and fourth-order Runge–Kutta');
    var cx = W / 2, cy = H / 2, sx = 60, sy = 48;
    el('line', { x1: 20, x2: W - 20, y1: cy, y2: cy, class: 'nt-svg-axis' }, s);
    el('line', { x1: cx, x2: cx, y1: 10, y2: H - 10, class: 'nt-svg-axis' }, s);
    el('text', { x: W - 20, y: cy - 6, 'text-anchor': 'end', class: 'nt-svg-tick' }, s, 'angle θ');
    el('text', { x: cx + 6, y: 20, class: 'nt-svg-tick' }, s, 'velocity ω');
    var pe = el('path', { fill: 'none', stroke: 'var(--nt-warm)', 'stroke-width': 1.4 }, s);
    var pr = el('path', { fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2 }, s);
    var lg = h('div', 'nt-legend', mount); lg.innerHTML = '<span><i style="background:var(--nt-warm)"></i>Euler</span><span><i style="background:var(--accent)"></i>Runge–Kutta 4</span>';
    var note = h('p', 'nt-small', mount);
    function acc(th) { return -Math.sin(th); }
    function energy(th, w) { return 0.5 * w * w + 1 - Math.cos(th); }
    function run(dt) {
      var steps = Math.min(4000, Math.round(30 / dt)), th = 1.2, w = 0, d1 = '', th2 = 1.2, w2 = 0, d2 = '', over = -1;
      for (var i = 0; i <= steps; i++) {
        if (over < 0) d1 += (i ? 'L' : 'M') + f(cx + th * sx) + ' ' + f(cy - w * sy);
        d2 += (i ? 'L' : 'M') + f(cx + th2 * sx) + ' ' + f(cy - w2 * sy);
        if (over < 0) { var nth = th + dt * w, nw = w + dt * acc(th); th = nth; w = nw; if (Math.abs(th) > Math.PI) over = i * dt; }
        var k1t = w2, k1w = acc(th2), k2t = w2 + dt / 2 * k1w, k2w = acc(th2 + dt / 2 * k1t), k3t = w2 + dt / 2 * k2w, k3w = acc(th2 + dt / 2 * k2t), k4t = w2 + dt * k3w, k4w = acc(th2 + dt * k3t);
        th2 += dt / 6 * (k1t + 2 * k2t + 2 * k3t + k4t); w2 += dt / 6 * (k1w + 2 * k2w + 2 * k3w + k4w);
      }
      pe.setAttribute('d', d1); pr.setAttribute('d', d2);
      var E0 = energy(1.2, 0);
      var rk = f((energy(th2, w2) - E0) / E0 * 100, 4) + '%';
      note.textContent = over >= 0
        ? 'Euler gains so much energy that its pendulum swings over the top after ' + f(over, 1) + ' time units. Runge–Kutta 4’s energy has drifted by ' + rk + ' after 30.'
        : 'After 30 time units Euler’s energy has grown by ' + f((energy(th, w) - E0) / E0 * 100, 0) + '%, Runge–Kutta 4’s has drifted by ' + rk + '.';
    }
    slider(mount, 'step size', 0.01, 0.3, 0.01, 0.05, function (v) { return 'Δt = ' + f(v, 2); }, run);
  };

  /* ---------- Charged tracks in a detector ---------- */
  R.tracks = function (mount, c) {
    var W = 330, H = 330, s = svg(mount, W, H), C = W / 2;
    [40, 70, 100, 130, 152].forEach(function (r, i) { el('circle', { cx: C, cy: C, r: r, fill: 'none', stroke: i === 4 ? 'var(--line-strong)' : 'var(--nt-grid)', 'stroke-width': i === 4 ? 1.4 : 1 }, s); });
    for (var k = 0; k < 24; k++) { var a = k / 24 * Math.PI * 2; el('line', { x1: C + Math.cos(a) * 100, y1: C + Math.sin(a) * 100, x2: C + Math.cos(a) * 152, y2: C + Math.sin(a) * 152, class: 'nt-svg-grid' }, s); }
    var g = el('g', null, s), r = rng(11), ev = null, evStart = -1e9, period = 2600;
    function newEvent() {
      var n = 6 + ((r() * 8) | 0), tracks = [];
      for (var i = 0; i < n; i++) {
        var q = r() < 0.5 ? 1 : -1, pt = 0.6 + r() * 4, phi = r() * Math.PI * 2, R0 = 60 * pt, hot = i < 2;
        tracks.push({ q: q, phi: phi, R0: R0, hot: hot, len: hot ? 152 : 100 + r() * 52 });
      }
      return tracks;
    }
    function arc(tr, frac) {
      var d = '', steps = 40, rmax = tr.len * frac;
      for (var i = 0; i <= steps; i++) {
        var sArc = i / steps * rmax * 1.3, ang = sArc / tr.R0;
        var x = tr.R0 * Math.sin(ang), y = tr.q * tr.R0 * (1 - Math.cos(ang));
        if (Math.hypot(x, y) > rmax) break;
        var X = C + x * Math.cos(tr.phi) - y * Math.sin(tr.phi), Y = C + x * Math.sin(tr.phi) + y * Math.cos(tr.phi);
        d += (i ? 'L' : 'M') + f(X) + ' ' + f(Y);
      }
      return d;
    }
    animate(mount, function (t) {
      if (t - evStart > period || !ev) { ev = newEvent(); evStart = t; }
      var frac = still ? 1 : Math.min(1, (t - evStart) / 700), fade = still ? 1 : Math.max(0.15, 1 - Math.max(0, t - evStart - 1800) / 800);
      clear(g);
      ev.forEach(function (tr) {
        el('path', { d: arc(tr, frac), fill: 'none', stroke: tr.hot ? 'var(--nt-warm)' : 'var(--accent)', 'stroke-width': tr.hot ? 2.2 : 1.5, opacity: fade }, g);
      });
      if (frac >= 1) ev.filter(function (tr) { return tr.hot; }).forEach(function (tr) {
        el('circle', { cx: f(C + Math.cos(tr.phi + tr.q * 0.2) * 140), cy: f(C + Math.sin(tr.phi + tr.q * 0.2) * 140), r: 6, fill: 'var(--nt-warm)', opacity: 0.35 * fade }, g);
      });
      el('circle', { cx: C, cy: C, r: 3, fill: 'var(--ink)' }, g);
    });
  };

  /* ---------- QCD phase diagram (schematic) ---------- */
  R.phase = function (mount, c) {
    var W = 440, H = 260, s = svg(mount, W, H, 'Schematic QCD phase diagram: temperature against baryon chemical potential, with a crossover, a critical point and a first-order line');
    var L = 46, B = 220, T = 16, RR = 430;
    el('line', { x1: L, x2: RR, y1: B, y2: B, class: 'nt-svg-axis' }, s);
    el('line', { x1: L, x2: L, y1: T, y2: B, class: 'nt-svg-axis' }, s);
    el('text', { x: RR, y: B + 18, 'text-anchor': 'end', class: 'nt-svg-tick' }, s, 'baryon chemical potential μB →');
    el('text', { x: L - 10, y: T + 4, 'text-anchor': 'end', class: 'nt-svg-tick' }, s, 'T');
    el('path', { d: 'M' + L + ' 70 C 140 72, 200 84, 250 104', fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2, 'stroke-dasharray': '6 5' }, s);
    el('path', { d: 'M250 104 C 300 126, 350 168, 380 ' + B, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 3 }, s);
    el('circle', { cx: 250, cy: 104, r: 7, fill: 'var(--nt-warm)' }, s);
    el('text', { x: 262, y: 98, class: 'nt-svg-label' }, s, 'critical point');
    el('text', { x: 120, y: 48, class: 'nt-svg-label' }, s, 'quark–gluon plasma');
    el('text', { x: 90, y: 160, class: 'nt-svg-label' }, s, 'hadron gas');
    el('text', { x: 120, y: 100, class: 'nt-svg-tick' }, s, 'crossover (lattice QCD)');
    el('text', { x: 318, y: 150, class: 'nt-svg-tick' }, s, 'first order');
  };

  /* ---------- Monte Carlo stock paths ---------- */
  R.gbm = function (mount, c) {
    var W = 340, H = 280, s = svg(mount, W, H), L = 34, B = 240, T = 16, RR = 326;
    var S0 = 100, K = c.strike || 110, mu = 0.06, sig = 0.28, steps = 60, n = 26, r = rng(5);
    var paths = []; for (var i = 0; i < n; i++) { var p = [S0]; for (var k = 1; k <= steps; k++) p.push(p[k - 1] * Math.exp((mu - sig * sig / 2) / steps + sig * Math.sqrt(1 / steps) * gauss(r))); paths.push(p); }
    var lo = 50, hi = 180, sx = function (k) { return L + k / steps * (RR - L); }, sy = function (v) { return B - (v - lo) / (hi - lo) * (B - T); };
    [60, 100, 140, 180].forEach(function (v) { el('line', { x1: L, x2: RR, y1: f(sy(v)), y2: f(sy(v)), class: 'nt-svg-grid' }, s); el('text', { x: L - 5, y: f(sy(v) + 4), 'text-anchor': 'end', class: 'nt-svg-tick' }, s, v); });
    el('line', { x1: L, x2: RR, y1: f(sy(K)), y2: f(sy(K)), stroke: 'var(--nt-warm)', 'stroke-dasharray': '5 4' }, s);
    el('text', { x: RR, y: f(sy(K) - 5), 'text-anchor': 'end', class: 'nt-svg-tick' }, s, 'strike ' + K);
    var g = el('g', null, s), lab = el('text', { x: L, y: H - 8, class: 'nt-svg-tick' }, s);
    var period = 5200;
    animate(mount, function (t) {
      var frac = still ? 1 : Math.min(1, (t % period) / 3200), upto = Math.round(frac * steps), payoff = 0, inm = 0;
      clear(g);
      paths.forEach(function (p) {
        var d = ''; for (var k = 0; k <= upto; k++) d += (k ? 'L' : 'M') + f(sx(k)) + ' ' + f(sy(Math.max(lo, Math.min(hi, p[k]))));
        var end = p[steps], win = end > K;
        el('path', { d: d, fill: 'none', stroke: win && frac >= 1 ? 'var(--accent)' : 'var(--line-strong)', 'stroke-width': win && frac >= 1 ? 1.6 : 1, opacity: 0.9 }, g);
        payoff += Math.max(0, end - K); if (win) inm++;
      });
      lab.textContent = frac >= 1 ? inm + ' of ' + n + ' paths end above the strike · mean payoff ' + f(payoff / n, 1) : 'simulating ' + n + ' price paths…';
    });
  };
  R.qae = function (mount, c) {
    var W = 440, H = 230, s = svg(mount, W, H, 'Estimation error against number of samples, classical Monte Carlo versus quantum amplitude estimation, log–log');
    var L = 50, B = 196, T = 14, RR = 430, lx = function (n) { return L + (Math.log10(n)) / 8 * (RR - L); }, ly = function (e) { return T + (-Math.log10(e)) / 5 * (B - T); };
    [1, 100, 1e4, 1e6, 1e8].forEach(function (n) { el('line', { x1: f(lx(n)), x2: f(lx(n)), y1: T, y2: B, class: 'nt-svg-grid' }, s); el('text', { x: f(lx(n)), y: B + 16, 'text-anchor': 'middle', class: 'nt-svg-tick' }, s, n >= 1e4 ? '10^' + Math.log10(n) : n); });
    [1, 0.01, 1e-4].forEach(function (e) { el('line', { x1: L, x2: RR, y1: f(ly(e)), y2: f(ly(e)), class: 'nt-svg-grid' }, s); el('text', { x: L - 6, y: f(ly(e) + 4), 'text-anchor': 'end', class: 'nt-svg-tick' }, s, e >= 0.01 ? e : '10^-4'); });
    el('path', { d: 'M' + f(lx(1)) + ' ' + f(ly(1)) + 'L' + f(lx(1e8)) + ' ' + f(ly(1e-4)), stroke: 'var(--nt-warm)', 'stroke-width': 2, fill: 'none' }, s);
    el('path', { d: 'M' + f(lx(1)) + ' ' + f(ly(1)) + 'L' + f(lx(1e5)) + ' ' + f(ly(1e-5)), stroke: 'var(--accent)', 'stroke-width': 2, fill: 'none' }, s);
    el('text', { x: f(lx(1e5)), y: f(ly(Math.pow(10, -2.5)) - 12), 'text-anchor': 'middle', class: 'nt-svg-tick' }, s, 'Monte Carlo: ε ∝ 1/√N');
    el('text', { x: f(lx(1.4)), y: f(ly(Math.pow(10, -2.4))), class: 'nt-svg-tick' }, s, 'amplitude estimation: ε ∝ 1/N');
    var mk = el('line', { x1: L, x2: RR, stroke: 'var(--ink)', 'stroke-dasharray': '2 3' }, s);
    var note = h('p', 'nt-small', mount);
    slider(mount, 'target error', 1, 4, 0.05, 2, function (v) { return 'ε = 10^-' + f(v, 1); }, function (v) {
      var e = Math.pow(10, -v); mk.setAttribute('y1', f(ly(e))); mk.setAttribute('y2', f(ly(e)));
      note.textContent = 'To reach ε = ' + e.toExponential(1) + ': about ' + Math.round(1 / (e * e)).toLocaleString() + ' Monte Carlo samples, versus about ' + Math.round(1 / e).toLocaleString() + ' oracle calls for amplitude estimation (constants omitted).';
    });
  };

  /* ---------- Annealing: landscape morphs from easy to the problem ---------- */
  R.anneal = function (mount, c) {
    var W = c.wide ? 440 : 330, H = c.wide ? 230 : 280, s = svg(mount, W, H), L = 16, RR = W - 16, B = H - 40, T = 30;
    function prob(x) { return 0.55 * Math.cos(3.2 * x) + 0.35 * Math.cos(7.1 * x + 1) + 0.9 * Math.pow(x - 0.35, 2) + 0.25 * x; }
    var xs = []; for (var i = 0; i <= 160; i++) xs.push(-2 + i / 160 * 4);
    var land = el('path', { fill: 'var(--soft)', stroke: 'var(--ink)', 'stroke-width': 1.6 }, s), dens = el('path', { fill: 'var(--accent)', 'fill-opacity': 0.35, stroke: 'var(--accent)', 'stroke-width': 1.2 }, s);
    var lab = el('text', { x: W / 2, y: 18, 'text-anchor': 'middle', class: 'nt-svg-label' }, s);
    var sched = c.wide ? null : null;
    function draw(sv) {
      var V = xs.map(function (x) { return (1 - sv) * 0.45 * x * x + sv * prob(x); });
      var mn = Math.min.apply(null, V), mx = Math.max.apply(null, V);
      var sx = function (x) { return L + (x + 2) / 4 * (RR - L); }, sy = function (v) { return B - (v - mn) / (mx - mn + 1e-9) * (B - T - 40) - 4; };
      var d = 'M' + L + ' ' + B; xs.forEach(function (x, i) { d += 'L' + f(sx(x)) + ' ' + f(sy(V[i])); }); d += 'L' + RR + ' ' + B + 'Z';
      land.setAttribute('d', d);
      var temp = 0.5 * (1 - sv) + 0.035, w = V.map(function (v) { return Math.exp(-(v - mn) / temp); }), wm = Math.max.apply(null, w);
      var dd = 'M' + L + ' ' + B; xs.forEach(function (x, i) { dd += 'L' + f(sx(x)) + ' ' + f(B - w[i] / wm * 60); }); dd += 'L' + RR + ' ' + B + 'Z';
      dens.setAttribute('d', dd);
      lab.textContent = 's = ' + f(sv, 2) + (sv < 0.15 ? ' · one wide valley' : sv > 0.9 ? ' · lowest valley found' : ' · problem fades in');
    }
    if (c.interactive) { slider(mount, 'schedule', 0, 1, 0.01, 0.5, function (v) { return 's = ' + f(v, 2); }, draw); return; }
    animate(mount, function (t) { var p = (t % 7000) / 7000; draw(still ? 1 : Math.min(1, p * 1.25)); });
  };

  /* ---------- Fourier series fit: a quantum model with L encoding layers ---------- */
  R.fourier = function (mount, c) {
    var W = 440, H = 220, s = svg(mount, W, H, 'Target function and its best Fourier-series fit of degree L'), L0 = 30, B = 190, T = 14, RR = 430;
    function target(x) { return Math.sign(Math.sin(x)) * 0.8 + 0.15 * Math.cos(3 * x); }
    var pts = []; for (var i = 0; i < 64; i++) { var x = -Math.PI + i / 64 * 2 * Math.PI; pts.push([x, target(x)]); }
    var sx = function (x) { return L0 + (x + Math.PI) / (2 * Math.PI) * (RR - L0); }, sy = function (v) { return (B + T) / 2 - v * (B - T) / 2.4; };
    el('line', { x1: L0, x2: RR, y1: sy(0), y2: sy(0), class: 'nt-svg-grid' }, s);
    pts.forEach(function (p) { el('circle', { cx: f(sx(p[0])), cy: f(sy(p[1])), r: 2.2, fill: 'var(--ink)', opacity: 0.55 }, s); });
    var fit = el('path', { fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2.2 }, s);
    var note = h('p', 'nt-small', mount);
    function solve(A, b) { var n = b.length; for (var i = 0; i < n; i++) { var p = i; for (var r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; var t = A[i]; A[i] = A[p]; A[p] = t; var tb = b[i]; b[i] = b[p]; b[p] = tb; for (r = i + 1; r < n; r++) { var m = A[r][i] / A[i][i]; for (var k = i; k < n; k++) A[r][k] -= m * A[i][k]; b[r] -= m * b[i]; } } var xv = new Array(n); for (i = n - 1; i >= 0; i--) { var sum = b[i]; for (k = i + 1; k < n; k++) sum -= A[i][k] * xv[k]; xv[i] = sum / A[i][i]; } return xv; }
    function basis(x, Ld) { var v = [1]; for (var k = 1; k <= Ld; k++) { v.push(Math.cos(k * x)); v.push(Math.sin(k * x)); } return v; }
    slider(mount, 'encoding layers', 1, 7, 1, 1, function (v) { return 'L = ' + v; }, function (Ld) {
      var m = 2 * Ld + 1, A = [], b = []; for (var i = 0; i < m; i++) { A.push(new Array(m).fill(0)); b.push(0); }
      pts.forEach(function (p) { var v = basis(p[0], Ld); for (var i = 0; i < m; i++) { b[i] += v[i] * p[1]; for (var j = 0; j < m; j++) A[i][j] += v[i] * v[j]; } });
      var w = solve(A, b), d = '', err = 0;
      for (var i2 = 0; i2 <= 200; i2++) { var x = -Math.PI + i2 / 200 * 2 * Math.PI, v = basis(x, Ld), y = 0; for (var j = 0; j < m; j++) y += w[j] * v[j]; d += (i2 ? 'L' : 'M') + f(sx(x)) + ' ' + f(sy(y)); }
      pts.forEach(function (p) { var v = basis(p[0], Ld), y = 0; for (var j = 0; j < m; j++) y += w[j] * v[j]; err += (y - p[1]) * (y - p[1]); });
      fit.setAttribute('d', d);
      note.textContent = 'With L = ' + Ld + ' the model can only express frequencies up to ' + Ld + ' (' + m + ' coefficients). Mean squared error ' + f(err / pts.length, 4) + '.';
    });
  };

  /* ---------- Quanvolution: a 2×2 filter sliding over an image ---------- */
  R.quanv = function (mount, c) {
    var N = 14, cell = 11, W = 2 * N * cell + 60, H = N * cell + 40, s = svg(mount, W, H);
    var img = []; for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) {
      var dx = x - N / 2 + 0.5, dy = y - N / 2 + 0.5, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
      img.push(Math.max(0, Math.min(1, Math.exp(-r * r / 18) + 0.55 * Math.exp(-r / 4) * Math.pow(Math.cos(2 * a - r * 0.9), 2))));
    }
    var x0 = 10, y0 = 24, x1 = x0 + N * cell + 40, M = N / 2;
    el('text', { x: x0, y: 14, class: 'nt-svg-tick' }, s, 'image');
    el('text', { x: x1, y: 14, class: 'nt-svg-tick' }, s, 'feature map');
    img.forEach(function (v, i) { el('rect', { x: x0 + (i % N) * cell, y: y0 + ((i / N) | 0) * cell, width: cell - 1, height: cell - 1, fill: 'var(--accent)', 'fill-opacity': f(0.08 + v * 0.9, 2) }, s); });
    var outCells = []; for (var j = 0; j < M * M; j++) outCells.push(el('rect', { x: x1 + (j % M) * cell * 2, y: y0 + ((j / M) | 0) * cell * 2, width: cell * 2 - 1, height: cell * 2 - 1, fill: 'var(--nt-warm)', 'fill-opacity': 0 }, s));
    var win = el('rect', { width: cell * 2, height: cell * 2, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2 }, s);
    var link = el('line', { stroke: 'var(--ink)', 'stroke-dasharray': '2 3' }, s);
    var vals = []; for (j = 0; j < M * M; j++) { var bx = (j % M) * 2, by = ((j / M) | 0) * 2, q = [img[by * N + bx], img[by * N + bx + 1], img[(by + 1) * N + bx], img[(by + 1) * N + bx + 1]]; vals.push(0.5 - 0.5 * Math.cos(Math.PI * (q[0] + q[1] + q[2] + q[3]) / 2.2)); }
    animate(mount, function (t) {
      var k = still ? M * M - 1 : Math.floor(t / 70) % (M * M + 20);
      outCells.forEach(function (o, j) { o.setAttribute('fill-opacity', j <= k ? f(0.1 + vals[j] * 0.85, 2) : 0); });
      var kk = Math.min(k, M * M - 1), bx = (kk % M) * 2, by = ((kk / M) | 0) * 2;
      win.setAttribute('x', x0 + bx * cell - 0.5); win.setAttribute('y', y0 + by * cell - 0.5);
      link.setAttribute('x1', x0 + bx * cell + cell * 2); link.setAttribute('y1', y0 + by * cell + cell);
      link.setAttribute('x2', x1 + (kk % M) * cell * 2); link.setAttribute('y2', y0 + ((kk / M) | 0) * cell * 2 + cell);
    });
  };

  /* ---------- Tiled matrix multiplication ---------- */
  R.tiles = function (mount, c) {
    var W = 340, H = 300, s = svg(mount, W, H);
    var big = 8, u = 22, g = el('g', null, s);
    var lab = el('text', { x: W / 2, y: H - 8, 'text-anchor': 'middle', class: 'nt-svg-label' }, s);
    var period = 1100;
    animate(mount, function (t) {
      clear(g);
      var bi = 1, bj = 2, step = still ? 1 : Math.floor(t / period) % (big / 4 + 2), tIdx = Math.min(step, big / 4 - 1);
      function mat(ox, oy, label, hl) {
        el('text', { x: ox, y: oy - 6, class: 'nt-svg-tick' }, g, label);
        for (var i = 0; i < big; i++) for (var j = 0; j < big; j++) {
          var on = hl(i, j);
          el('rect', { x: ox + j * (u / 2), y: oy + i * (u / 2), width: u / 2 - 1, height: u / 2 - 1, fill: on === 2 ? 'var(--nt-warm)' : on ? 'var(--accent)' : 'var(--nt-grid)', 'fill-opacity': on === 1 ? 0.45 : 1 }, g);
        }
      }
      var T4 = 4;
      mat(20, 140, 'A (rows)', function (i, j) { return Math.floor(i / T4) === bi ? (Math.floor(j / T4) === tIdx ? 2 : 1) : 0; });
      mat(140, 20, 'B (columns)', function (i, j) { return Math.floor(j / T4) === bj - 1 ? (Math.floor(i / T4) === tIdx ? 2 : 1) : 0; });
      mat(140, 140, 'C = A × B', function (i, j) { return Math.floor(i / T4) === bi && Math.floor(j / T4) === bj - 1 ? (step >= 1 ? 2 : 1) : 0; });
      lab.textContent = step < big / 4 ? 'step ' + (tIdx + 1) + ' of ' + big / 4 + ': load tiles, multiply, add' : 'output tile done';
    });
  };

  /* ---------- Mosaic: one square per item, coloured by category ---------- */
  R.mosaic = function (mount, c) {
    var items = c.items, cols = c.cols || 24, cell = 13, rows = Math.ceil(items.length / cols), W = cols * cell, H = rows * cell + 22, s = svg(mount, W, H);
    var colors = { Easy: 'var(--nt-good)', Medium: 'var(--accent)', Hard: 'var(--nt-warm)', Unknown: 'var(--line-strong)' };
    var rects = items.map(function (it, i) { return el('rect', { x: (i % cols) * cell, y: ((i / cols) | 0) * cell, width: cell - 2, height: cell - 2, rx: 1.5, fill: colors[it[1]] || colors.Unknown }, s); });
    var lab = el('text', { x: 0, y: H - 4, class: 'nt-svg-tick' }, s);
    animate(mount, function (t) {
      var k = still ? -1 : Math.floor(t / 28) % (items.length + 40);
      rects.forEach(function (r, i) { r.setAttribute('opacity', k < 0 || i <= k ? 1 : 0.18); });
      var it = items[Math.min(Math.max(k, 0), items.length - 1)];
      lab.textContent = k < 0 ? items.length + ' problems' : '#' + it[0] + ' · ' + (it[1] === 'Unknown' ? 'difficulty not tagged' : it[1]) + ' · ' + it[2].join(', ');
    });
  };

  /* ---------- Discrete time crystal: spins flip every period ---------- */
  R.spins = function (mount, c) {
    var n = 10, W = 340, H = 280, s = svg(mount, W, H), r = rng(3), eps = 0.08, cols = 8;
    var dis = []; for (var i = 0; i < n; i++) dis.push((r() - 0.5) * 0.5);
    el('text', { x: 10, y: 16, class: 'nt-svg-tick' }, s, 'spin');
    el('text', { x: W - 10, y: H - 6, 'text-anchor': 'end', class: 'nt-svg-tick' }, s, 'drive period →');
    var g = el('g', null, s);
    animate(mount, function (t) {
      clear(g);
      var period = 900, ph = (still ? 0 : t / period) + cols + 1, base = Math.floor(ph), frac = ph - base;
      for (var col = 0; col < cols; col++) {
        var k = base - cols + 1 + col; if (k < 0) continue;
        for (var i2 = 0; i2 < n; i2++) {
          var up = (k % 2 === 0) ? 1 : -1, a = (up > 0 ? 0 : Math.PI) + dis[i2] * Math.sin(k * 1.3 + i2) * 0.6;
          if (col === cols - 1 && !still) a += frac > 0.6 ? 0 : 0;
          var cx = 34 + col * 38, cy = 34 + i2 * 23, len = 9, o = col === cols - 1 ? 1 : 0.35 + col * 0.08;
          el('line', { x1: f(cx - Math.sin(a) * len), y1: f(cy + Math.cos(a) * len), x2: f(cx + Math.sin(a) * len), y2: f(cy - Math.cos(a) * len), stroke: up > 0 ? 'var(--accent)' : 'var(--nt-warm)', 'stroke-width': 2.2, opacity: o }, g);
          el('circle', { cx: f(cx + Math.sin(a) * len), cy: f(cy - Math.cos(a) * len), r: 2.8, fill: up > 0 ? 'var(--accent)' : 'var(--nt-warm)', opacity: o }, g);
        }
      }
    });
  };

  /* ---------- Graph with a greedy maximum independent set ---------- */
  R.mis = function (mount, c) {
    var n = 12, W = 330, H = 300, s = svg(mount, W, H), r = rng(21);
    var pos = []; for (var i = 0; i < n; i++) { var a = i / n * Math.PI * 2; pos.push([W / 2 + Math.cos(a) * (110 + (r() - 0.5) * 30), H / 2 - 8 + Math.sin(a) * (105 + (r() - 0.5) * 30)]); }
    var edges = []; for (i = 0; i < n; i++) for (var j = i + 1; j < n; j++) { var d = Math.min(j - i, n - j + i); if (d === 1 || (d <= 4 && r() < 0.28)) edges.push([i, j]); }
    var lines = edges.map(function (e) { return el('line', { x1: pos[e[0]][0], y1: pos[e[0]][1], x2: pos[e[1]][0], y2: pos[e[1]][1], class: 'nt-svg-line', 'stroke-width': 1.2 }, s); });
    var dots = pos.map(function (p) { return el('circle', { cx: f(p[0]), cy: f(p[1]), r: 11, fill: 'var(--paper)', stroke: 'var(--ink)', 'stroke-width': 1.4 }, s); });
    var lab = el('text', { x: W / 2, y: H - 6, 'text-anchor': 'middle', class: 'nt-svg-label' }, s);
    var deg = pos.map(function (_, i) { return edges.filter(function (e) { return e[0] === i || e[1] === i; }).length; });
    var order = pos.map(function (_, i) { return i; }).sort(function (a, b) { return deg[a] - deg[b]; });
    var steps = [], chosen = {}, blocked = {};
    order.forEach(function (v) { if (blocked[v]) return; chosen[v] = 1; edges.forEach(function (e) { if (e[0] === v) blocked[e[1]] = 1; if (e[1] === v) blocked[e[0]] = 1; }); steps.push({ c: Object.assign({}, chosen), b: Object.assign({}, blocked) }); });
    animate(mount, function (t) {
      var k = still ? steps.length - 1 : Math.floor(t / 700) % (steps.length + 3), st = steps[Math.min(k, steps.length - 1)];
      dots.forEach(function (d, i) { d.setAttribute('fill', st.c[i] ? 'var(--accent)' : st.b[i] ? 'var(--nt-grid)' : 'var(--paper)'); });
      lines.forEach(function (l, i) { var e = edges[i]; l.setAttribute('opacity', st.c[e[0]] || st.c[e[1]] ? 0.25 : 1); });
      lab.textContent = 'independent set: ' + Object.keys(st.c).length + ' of ' + n + ' nodes, no two adjacent';
    });
  };

  /* ---------- Gate cards (bilingual) ---------- */
  R.gatecards = function (mount, c) {
    var W = 330, H = 300, s = svg(mount, W, H), cards = c.cards;
    var box = el('rect', { x: 95, y: 30, width: 140, height: 120, fill: 'var(--accent)' }, s);
    var sym = el('text', { x: 165, y: 108, 'text-anchor': 'middle', fill: 'var(--paper)', style: 'font:600 54px var(--mono)' }, s);
    var mat = el('text', { x: 165, y: 186, 'text-anchor': 'middle', class: 'nt-svg-label', style: 'font:15px var(--mono)' }, s);
    var hi = el('text', { x: 165, y: 236, 'text-anchor': 'middle', fill: 'var(--ink)', style: 'font:500 19px var(--serif)' }, s);
    var en = el('text', { x: 165, y: 262, 'text-anchor': 'middle', class: 'nt-svg-tick', style: 'font:13px var(--sans)' }, s);
    animate(mount, function (t) {
      var i = still ? 0 : Math.floor(t / 2600) % cards.length, k = cards[i], e = still ? 1 : Math.min(1, (t % 2600) / 400);
      sym.textContent = k.sym; mat.textContent = k.mat; hi.textContent = k.hi; en.textContent = k.en;
      [sym, mat, hi, en, box].forEach(function (n) { n.style.opacity = e; });
    });
  };

  document.querySelectorAll('[data-fig]').forEach(function (mount) {
    var type = mount.getAttribute('data-fig'), fn = R[type];
    if (!fn) return;
    var cfg = {};
    try { cfg = JSON.parse(mount.getAttribute('data-config') || '{}') || {}; } catch (e) { cfg = {}; }
    try { fn(mount, cfg); } catch (e) { if (window.console) console.error('notes figure ' + type, e); }
  });
})();
