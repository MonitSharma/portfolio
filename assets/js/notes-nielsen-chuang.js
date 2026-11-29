/* Nielsen & Chuang Solutions page: a turning Bloch sphere on the cover, the chapter
   coverage chart, and the Exercise 4.2 rotation demo. Plain SVG, no libraries. */
(function () {
  var NS = 'http://www.w3.org/2000/svg';
  var still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function el(name, attrs, parent, text) {
    var n = document.createElementNS(NS, name);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }
  function f(x, d) { return x.toFixed(d == null ? 1 : d); }

  /* ---------- Cover: Bloch sphere visiting the Pauli eigenvectors ---------- */
  var bloch = document.getElementById('nc-bloch');
  if (bloch) {
    var C = 160, R = 108, elev = 0.32, az = 0.75;
    var poles = [
      { v: [0, 0, 1], label: '|0⟩', name: '|0⟩, the +1 eigenvector of Z' },
      { v: [1, 0, 0], label: '|+⟩', name: '|+⟩, the +1 eigenvector of X' },
      { v: [0, 1, 0], label: '|+i⟩', name: '|+i⟩, the +1 eigenvector of Y' },
      { v: [0, 0, -1], label: '|1⟩', name: '|1⟩, the −1 eigenvector of Z' },
      { v: [-1, 0, 0], label: '|−⟩', name: '|−⟩, the −1 eigenvector of X' },
      { v: [0, -1, 0], label: '|−i⟩', name: '|−i⟩, the −1 eigenvector of Y' }
    ];
    var stateName = document.getElementById('nc-bloch-state');
    // view: rotate about z by az, then tilt by elev; returns [sx, sy, depth]
    function proj(p) {
      var x = p[0] * Math.cos(az) - p[1] * Math.sin(az);
      var y = p[0] * Math.sin(az) + p[1] * Math.cos(az);
      var up = p[2] * Math.cos(elev) - x * Math.sin(elev);
      var depth = x * Math.cos(elev) + p[2] * Math.sin(elev);
      return [C + R * y, C - R * up, depth];
    }
    function ring(fn) {
      var front = '', back = '', prev = null;
      for (var i = 0; i <= 96; i++) {
        var q = proj(fn(i / 96 * Math.PI * 2));
        if (prev) {
          var seg = 'M' + f(prev[0]) + ' ' + f(prev[1]) + 'L' + f(q[0]) + ' ' + f(q[1]);
          if ((prev[2] + q[2]) / 2 >= 0) front += seg; else back += seg;
        }
        prev = q;
      }
      return [front, back];
    }
    el('circle', { cx: C, cy: C, r: R, class: 'nt-svg-sphere' }, bloch);
    var gBack = el('g', {}, bloch), gAxes = el('g', {}, bloch), gFront = el('g', {}, bloch), gState = el('g', {}, bloch), gLabels = el('g', {}, bloch);
    var trail = [], from = poles[0].v, to = poles[0].v, idx = 0, t0 = 0, cur = poles[0].v;
    function slerp(a, b, t) {
      var dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
      var th = Math.acos(dot);
      if (th < 1e-6) return a.slice();
      var s = Math.sin(th), wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
      return [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb];
    }
    function draw() {
      [gBack, gAxes, gFront, gState, gLabels].forEach(function (g) { while (g.firstChild) g.removeChild(g.firstChild); });
      var rings = [
        ring(function (t) { return [Math.cos(t), Math.sin(t), 0]; }),
        ring(function (t) { return [Math.sin(t), 0, Math.cos(t)]; }),
        ring(function (t) { return [0, Math.sin(t), Math.cos(t)]; })
      ];
      rings.forEach(function (r) {
        el('path', { d: r[1], class: 'nt-svg-back' }, gBack);
        el('path', { d: r[0], class: 'nt-svg-line' }, gFront);
      });
      poles.forEach(function (p) {
        var a = proj(p.v), o = proj([0, 0, 0]), l = proj([p.v[0] * 1.24, p.v[1] * 1.24, p.v[2] * 1.24]);
        el('line', { x1: f(o[0]), y1: f(o[1]), x2: f(a[0]), y2: f(a[1]), class: 'nt-svg-axis', opacity: a[2] < 0 ? 0.45 : 1 }, gAxes);
        el('circle', { cx: f(a[0]), cy: f(a[1]), r: 2.6, class: 'nt-svg-dot', opacity: a[2] < 0 ? 0.35 : 0.8 }, gAxes);
        el('text', { x: f(l[0]), y: f(l[1] + 4), 'text-anchor': 'middle', class: 'nt-svg-label' + (p.v === to ? ' is-on' : '') }, gLabels, p.label);
      });
      if (trail.length > 1) {
        var d = trail.map(function (p, i) { var q = proj(p); return (i ? 'L' : 'M') + f(q[0]) + ' ' + f(q[1]); }).join('');
        el('path', { d: d, class: 'nt-svg-trail' }, gState);
      }
      var o = proj([0, 0, 0]), s = proj(cur);
      el('line', { x1: f(o[0]), y1: f(o[1]), x2: f(s[0]), y2: f(s[1]), class: 'nt-svg-state' }, gState);
      el('circle', { cx: f(s[0]), cy: f(s[1]), r: 5.5, class: 'nt-svg-dot' }, gState);
    }
    var MOVE = 1100, HOLD = 1300;
    function tick(now) {
      if (!t0) t0 = now;
      var dt = now - t0;
      if (dt < MOVE) {
        var e = dt / MOVE; e = e < 0.5 ? 2 * e * e : 1 - Math.pow(-2 * e + 2, 2) / 2;
        cur = slerp(from, to, e);
        trail.push(cur); if (trail.length > 70) trail.shift();
      } else if (dt > MOVE + HOLD) {
        idx = (idx + 1) % poles.length;
        from = to; to = poles[idx].v; t0 = now; trail = [];
        if (stateName) stateName.textContent = poles[idx].name;
      } else {
        cur = to;
      }
      if (!dragging) az += 0.0035;
      draw();
      requestAnimationFrame(tick);
    }
    var dragging = false, lastX = 0;
    bloch.addEventListener('pointerdown', function (e) { dragging = true; lastX = e.clientX; bloch.setPointerCapture(e.pointerId); });
    bloch.addEventListener('pointermove', function (e) { if (!dragging) return; az -= (e.clientX - lastX) * 0.012; lastX = e.clientX; if (still) draw(); });
    ['pointerup', 'pointercancel'].forEach(function (t) { bloch.addEventListener(t, function () { dragging = false; }); });
    if (stateName) stateName.textContent = poles[0].name;
    if (still) { cur = poles[0].v; draw(); } else { to = poles[0].v; requestAnimationFrame(tick); }
  }

  /* ---------- Coverage by chapter ---------- */
  var dataEl = document.getElementById('nc-data'), bars = document.getElementById('nc-bars'), detail = document.getElementById('nc-detail');
  if (dataEl && bars && detail) {
    var chapters = JSON.parse(dataEl.textContent);
    var max = Math.max.apply(null, chapters.map(function (c) { return c.ex.length; }));
    function show(c) {
      detail.innerHTML = '';
      var h = document.createElement('h3');
      h.textContent = 'Chapter ' + c.n + ' · ' + c.title;
      detail.appendChild(h);
      if (!c.ex.length) { detail.appendChild(document.createTextNode('No solutions yet.')); return; }
      var chips = document.createElement('div'); chips.className = 'nt-chips';
      c.ex.forEach(function (n) { var s = document.createElement('span'); s.textContent = c.n + '.' + n; chips.appendChild(s); });
      detail.appendChild(chips);
    }
    chapters.forEach(function (c, i) {
      var li = document.createElement('li'), b = document.createElement('button');
      b.type = 'button'; b.setAttribute('aria-pressed', 'false');
      if (!c.ex.length) b.className = 'is-empty';
      b.innerHTML = '<span class="n"></span><span class="t"></span><span class="bar"><i></i></span><span class="v"></span>';
      b.querySelector('.n').textContent = c.n;
      b.querySelector('.t').textContent = c.title;
      b.querySelector('.v').textContent = c.ex.length;
      b.querySelector('i').style.setProperty('--w', '0%');
      b.title = 'Chapter ' + c.n + ': ' + c.ex.length + ' solved';
      b.addEventListener('click', function () {
        bars.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        show(c);
      });
      li.appendChild(b); bars.appendChild(li);
      setTimeout(function () { b.querySelector('i').style.setProperty('--w', (c.ex.length / max * 100) + '%'); }, still ? 0 : 120 + i * 40);
    });
    var first = bars.querySelectorAll('button')[3];
    first.setAttribute('aria-pressed', 'true'); show(chapters[3]);
  }

  /* ---------- Exercise 4.2: exp(iXx)|0> ---------- */
  var rot = document.getElementById('nc-rot'), curve = document.getElementById('nc-curve'), slider = document.getElementById('nc-x');
  if (rot && curve && slider) {
    var c = 110, r = 80;
    el('circle', { cx: c, cy: c, r: r, class: 'nt-svg-sphere' }, rot);
    el('line', { x1: c - r - 12, y1: c, x2: c + r + 12, y2: c, class: 'nt-svg-axis' }, rot);
    el('line', { x1: c, y1: c - r - 12, x2: c, y2: c + r + 12, class: 'nt-svg-axis' }, rot);
    el('text', { x: c + 6, y: c - r - 16, class: 'nt-svg-label' }, rot, '|0⟩  z');
    el('text', { x: c + 6, y: c + r + 24, class: 'nt-svg-label' }, rot, '|1⟩');
    el('text', { x: c + r + 14, y: c + 4, class: 'nt-svg-label' }, rot, 'y');
    var arc = el('path', { class: 'nt-svg-warm' }, rot);
    var vec = el('line', { x1: c, y1: c, class: 'nt-svg-state' }, rot);
    var tip = el('circle', { r: 5.5, class: 'nt-svg-dot' }, rot);
    var angleLabel = el('text', { class: 'nt-svg-tick' }, rot);

    var W = 440, H = 136, L = 34, B = 110, T = 22, RR = 430;
    var sx = function (x) { return L + x / Math.PI * (RR - L); }, sy = function (p) { return B - p * (B - T); };
    [0, 0.5, 1].forEach(function (p) {
      el('line', { x1: L, x2: RR, y1: sy(p), y2: sy(p), class: 'nt-svg-grid' }, curve);
      el('text', { x: L - 6, y: sy(p) + 4, 'text-anchor': 'end', class: 'nt-svg-tick' }, curve, p);
    });
    [[0, '0'], [Math.PI / 2, 'π/2'], [Math.PI, 'π']].forEach(function (t) {
      el('text', { x: sx(t[0]), y: H - 4, 'text-anchor': 'middle', class: 'nt-svg-tick' }, curve, t[1]);
    });
    var d0 = '', d1 = '';
    for (var i = 0; i <= 120; i++) {
      var x = i / 120 * Math.PI;
      d0 += (i ? 'L' : 'M') + f(sx(x)) + ' ' + f(sy(Math.cos(x) * Math.cos(x)));
      d1 += (i ? 'L' : 'M') + f(sx(x)) + ' ' + f(sy(Math.sin(x) * Math.sin(x)));
    }
    el('path', { d: d0, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2 }, curve);
    el('path', { d: d1, class: 'nt-svg-warm' }, curve);
    el('rect', { x: L, y: 0, width: 10, height: 3, fill: 'var(--accent)' }, curve);
    el('text', { x: L + 15, y: 5, class: 'nt-svg-tick' }, curve, 'P(0) = cos²x');
    el('rect', { x: L + 120, y: 0, width: 10, height: 3, fill: 'var(--nt-warm)' }, curve);
    el('text', { x: L + 135, y: 5, class: 'nt-svg-tick' }, curve, 'P(1) = sin²x');
    var marker = el('line', { y1: T, y2: B, stroke: 'var(--ink)', 'stroke-width': 1, 'stroke-dasharray': '2 3' }, curve);
    var m0 = el('circle', { r: 4, fill: 'var(--accent)' }, curve), m1 = el('circle', { r: 4, fill: 'var(--nt-warm)' }, curve);

    var out = {
      xv: document.getElementById('nc-xv'), a0: document.getElementById('nc-a0'), a1: document.getElementById('nc-a1'),
      p0: document.getElementById('nc-p0'), p1: document.getElementById('nc-p1'), p0v: document.getElementById('nc-p0v'), p1v: document.getElementById('nc-p1v')
    };
    function update(x) {
      var th = 2 * x, py = Math.sin(th), pz = Math.cos(th);
      var tx = c + r * py, ty = c - r * pz;
      vec.setAttribute('x2', f(tx)); vec.setAttribute('y2', f(ty));
      tip.setAttribute('cx', f(tx)); tip.setAttribute('cy', f(ty));
      var ar = 26, large = th > Math.PI ? 1 : 0;
      arc.setAttribute('d', th < 0.01 ? '' : 'M' + c + ' ' + (c - ar) + 'A' + ar + ' ' + ar + ' 0 ' + large + ' 1 ' + f(c + ar * Math.sin(th)) + ' ' + f(c - ar * Math.cos(th)));
      angleLabel.setAttribute('x', f(c + 34 * Math.sin(th / 2) + 4)); angleLabel.setAttribute('y', f(c - 34 * Math.cos(th / 2) + 4));
      angleLabel.textContent = th < 0.2 ? '' : '2x';
      var cx = Math.cos(x), sn = Math.sin(x);
      out.xv.textContent = f(x, 2) + ' rad';
      out.a0.textContent = f(cx, 3);
      out.a1.textContent = f(sn, 3) + ' i';
      out.p0.style.width = (cx * cx * 100) + '%'; out.p1.style.width = (sn * sn * 100) + '%';
      out.p0v.textContent = f(cx * cx, 3); out.p1v.textContent = f(sn * sn, 3);
      marker.setAttribute('x1', f(sx(x))); marker.setAttribute('x2', f(sx(x)));
      m0.setAttribute('cx', f(sx(x))); m0.setAttribute('cy', f(sy(cx * cx)));
      m1.setAttribute('cx', f(sx(x))); m1.setAttribute('cy', f(sy(sn * sn)));
    }
    slider.addEventListener('input', function () { stop(); update(+slider.value); });
    var play = document.getElementById('nc-play'), running = false, last = 0;
    function stop() { running = false; play.setAttribute('aria-pressed', 'false'); play.textContent = 'Play'; }
    function step(now) {
      if (!running) return;
      if (last) { var v = +slider.value + (now - last) / 1000 * 0.6; if (v > Math.PI) v -= Math.PI; slider.value = v; update(v); }
      last = now; requestAnimationFrame(step);
    }
    play.addEventListener('click', function () {
      if (running) { stop(); return; }
      running = true; last = 0; play.setAttribute('aria-pressed', 'true'); play.textContent = 'Pause';
      requestAnimationFrame(step);
    });
    slider.value = 0.6; update(0.6);
  }
})();
