/* QHack project page: synthesis charts and the layer-by-layer circuit replay.
   Replay data is the accepted Gold compiler's exported circuit, multiplied out in NumPy. */
(() => {
  const source = document.querySelector('[data-qhack-results]');
  if (!source) return;
  const data = JSON.parse(source.textContent);
  const $ = (s, r = document) => r.querySelector(s);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = (tag, attrs = {}, text) => {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const int = v => Math.round(v).toLocaleString('en-US');
  // QHack rounds savings down to one decimal (61.06 is shown as 61.0).
  const pct = v => (Math.floor(v * 10 + 1e-9) / 10).toFixed(1) + '%';
  const press = (node, fn) => {
    node.addEventListener('click', fn);
    node.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } });
  };
  // Redraw only when the width changes, so setting a height cannot loop.
  const onWidth = (node, fn) => {
    let w = 0;
    new ResizeObserver(() => { if (node.clientWidth !== w) { w = node.clientWidth; fn(); } }).observe(node);
  };

  /* Three levels: one tile per 44 units of cost -------------------------- */
  const levels = $('[data-levels]');
  if (levels) {
    const row = $('[data-levels-row]', levels), sizes = $('[data-levels-size]', levels), goalKey = $('[data-levels-goal]', levels);
    const ink = { bronze: '#e08a58', silver: '#b4c3da', gold: '#f0b93f' };
    const find = (tier, n) => data.results.find(r => r.n === n && r.tier === tier) || data.results.find(r => r.n === n && r.tier === 'silver');
    let n = 5, k = calm ? 1 : 0, raf;
    const tanks = data.tiers.map(t => {
      const box = document.createElement('div');
      box.className = 'qh-tank is-' + t.id;
      box.innerHTML = `<canvas role="img"></canvas><div><h3><i></i>${t.name}</h3><p class="qh-tank-save"><b></b> saved</p><p class="qh-tank-num"></p><p class="qh-tank-idea"></p></div>`;
      row.append(box);
      return { t, box, canvas: $('canvas', box), save: $('.qh-tank-save b', box), num: $('.qh-tank-num', box), idea: $('.qh-tank-idea', box) };
    });
    function paint(tank) {
      const { canvas, t } = tank, r = find(t.id, n), ctx = canvas.getContext('2d');
      const S = canvas.clientWidth, dpr = Math.min(devicePixelRatio || 1, 2);
      if (!S) return;
      if (canvas.width !== Math.round(S * dpr)) canvas.width = canvas.height = Math.round(S * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, S, S);
      const total = data.reference[n] / 44, cols = Math.ceil(Math.sqrt(total)), rows = Math.ceil(total / cols);
      const c = S / cols, top = S - rows * c, gap = Math.min(3, Math.max(1, c * .16)), side = c - gap;
      const rot = r.rot, used = r.rot + r.t / 44, level = total + (used - total) * k;
      // Tiles fill from the bottom row up, so the surface falls as cost is removed.
      for (let i = 0; i < total; i++) {
        const x = i % cols * c + gap / 2, y = top + (rows - 1 - Math.floor(i / cols)) * c + gap / 2, a = Math.max(0, Math.min(1, level - i));
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffffff12';
        ctx.beginPath(); ctx.roundRect(x, y, side, side, side * .2); ctx.fill();
        if (!a) continue;
        ctx.fillStyle = ink[t.id];
        // While draining, tiles past the rotations turn from squares into T-gate dots.
        const dot = i >= rot && r.t ? k : 0;
        ctx.globalAlpha = a * (1 - .12 * ((i * 7919 % 13) / 13));
        const q = side * (1 - .34 * dot);
        ctx.beginPath(); ctx.roundRect(x + (side - q) / 2, y + (side - q) / 2, q, q, q * (.2 + .3 * dot)); ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (n === 5) {
        const y = top + rows * c * t.threshold / 100;
        ctx.strokeStyle = '#0f1b33'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke();
      }
      const saving = (1 - r.cost / data.reference[n]) * 100;
      tank.save.textContent = pct(saving * k);
      tank.idea.textContent = r.tier === t.id ? t.idea : 'Uses the Silver circuit at this size.';
      tank.num.innerHTML = `<b>${int(r.cost)}</b> of ${int(data.reference[n])}<span>${int(r.rot)} rotations${r.t ? ` + ${int(r.t)} T gates` : ''}</span>`;
      canvas.setAttribute('aria-label', `${t.name} at ${n} qubits: cost ${int(r.cost)} against a reference of ${int(data.reference[n])}, a saving of ${pct(saving)}.`);
    }
    const all = () => tanks.forEach(paint);
    function drain() {
      cancelAnimationFrame(raf);
      if (calm) { k = 1; return all(); }
      let t0;
      const tick = now => {
        t0 ??= now;
        const f = Math.min(1, (now - t0) / 1700);
        k = 1 - (1 - f) ** 3; all();
        if (f < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }
    for (const q of [2, 3, 4, 5]) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = q === 5 ? '5 qubits' : q; b.setAttribute('aria-label', q + ' qubits'); b.setAttribute('aria-pressed', q === n);
      b.onclick = () => { n = q; [...sizes.children].forEach(x => x.setAttribute('aria-pressed', x === b)); goalKey.style.visibility = n === 5 ? '' : 'hidden'; drain(); };
      sizes.append(b);
    }
    onWidth(tanks[0].canvas, all);
    if (!calm) {
      const seen = new IntersectionObserver(([e]) => { if (e.isIntersecting) { seen.disconnect(); drain(); } }, { threshold: .3 });
      seen.observe(row);
    }
  }

  /* Selectable rows, shared by the attempts and the follow-up ------------- */
  function rowList(box, rows, start, build, describe) {
    const items = rows.map((r, i) => {
      const b = document.createElement('button');
      b.type = 'button'; build(b, r, i);
      b.addEventListener('click', () => select(i));
      box.append(b);
      return b;
    });
    function select(i) { items.forEach((b, j) => b.setAttribute('aria-pressed', i === j)); describe(rows[i], i); }
    select(start);
  }
  const routes = $('[data-routes]');
  if (routes) {
    const box = $('[data-routes-rows]', routes), panel = $('[data-routes-detail]', routes), max = 100000;
    const b = data.ceiling / max * 100;
    box.style.setProperty('--b', b + '%');
    box.innerHTML = '<div class="qh-rowhead" aria-hidden="true"><span>Attempt</span><span class="mark"><span>Gold budget</span></span><span></span></div>';
    const icon = { pass: '✓', fail: '✕', open: '–' };
    rowList(box, data.routes, data.routes.length - 1, (n, r) => {
      n.className = 'qh-row is-' + r.status;
      n.innerHTML = `<span>${r.name}<small>${icon[r.status]} ${r.verdict}</small></span><span class="qh-track" style="--x:${r.cost / max * 100}%"><u></u><i></i><em></em></span><b>${int(r.cost)}</b>`;
    }, r => {
      const gap = r.cost - data.ceiling;
      panel.innerHTML = `<span class="qh-verdict is-${r.status}">${icon[r.status]} ${r.verdict}</span><h3>${r.name}</h3><dl>
        <div><dt>Cost</dt><dd>${int(r.cost)}</dd></div><div><dt>Saving</dt><dd>${r.cost > data.reference[5] ? 'None' : pct((1 - r.cost / data.reference[5]) * 100)}</dd></div>
        <div class="is-wide"><dt>Against the Gold budget</dt><dd>${int(Math.abs(gap))} ${gap > 0 ? 'over' : 'under'}</dd></div></dl><p>${r.why}</p><p>Measured on ${r.scope.replace('website mean', 'the website, mean of two matrices').replace('mean of two matrices', 'two matrices (mean)').replace('the website, two matrices (mean)', 'the website (mean of two matrices)')}.</p>`;
    });
  }
  const follow = $('[data-followup]');
  if (follow) {
    const box = $('[data-follow-rows]', follow), panel = $('[data-follow-detail]', follow);
    const lo = 19400, hi = 20600, pos = v => (v - lo) / (hi - lo) * 100;
    box.innerHTML = '<div class="qh-rowhead" aria-hidden="true"><span>Circuit</span><span>Cost</span><span></span><span>Error limit used</span></div>';
    rowList(box, data.followup, 2, (n, r, i) => {
      const from = i && i < 3 ? data.followup[i - 1].cost : r.cost;
      n.className = 'qh-row' + (i > 2 ? ' is-new' : '');
      n.innerHTML = `<span>${r.name}<small>${r.target}</small></span><span class="qh-track" style="--x:${pos(r.cost)}%;--d:${pos(from) - pos(r.cost)}%"><i></i><em></em></span><b>${int(r.cost)}</b>${r.error ? `<span class="qh-budget" style="--e:${r.error * 10}%"><i></i></span>` : '<span></span>'}`;
    }, (r, i) => {
      const saved = i && i < 3 ? data.followup[i - 1].cost - r.cost : 0;
      panel.innerHTML = `<p class="qh-kicker">${r.target}</p><h3>${r.name}</h3><dl>
        <div><dt>Cost</dt><dd>${int(r.cost)}</dd></div><div><dt>Saving</dt><dd>${((1 - r.cost / data.reference[5]) * 100).toFixed(1)}%</dd></div>
        <div><dt>T gates</dt><dd>${int(r.t)}</dd></div>${saved ? `<div><dt>This step</dt><dd>−${int(saved)}</dd></div>` : `<div><dt>Rotations</dt><dd>31</dd></div>`}
        ${r.error ? `<div class="is-wide"><dt>Largest error</dt><dd>${r.error.toFixed(2)} × 10⁻⁹</dd></div>` : ''}</dl><p>${r.why}</p>`;
    });
  }

  /* One T gate, two branches ---------------------------------------------- */
  const share = $('[data-share]');
  if (share) share.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    const one = b.dataset.x === '1';
    share.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
    share.classList.toggle('is-on', one);
    $('[data-share-x]', share).textContent = b.dataset.x;
    $('[data-share-text]', share).innerHTML = one ? 'Both CNOTs flip the lower qubit. It gets <b>X T X</b>, a different gate at the same price.' : 'The CNOTs do nothing. The lower qubit gets <b>T</b>.';
  }));

  /* Replay ---------------------------------------------------------------- */
  const replay = $('[data-replay]');
  if (!replay) return;
  const N = 32;
  fetch(replay.dataset.src).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(d => {
    const raw = Uint8Array.from(atob(d.frames), c => c.charCodeAt(0));
    const frames = d.layers.map((_, f) => {
      const re = new Float32Array(N * N), im = new Float32Array(N * N), o = f * N * N * 2;
      for (let i = 0; i < N * N; i++) {
        const r = raw[o + i] / 255, a = raw[o + N * N + i] / 256 * 2 * Math.PI;
        re[i] = r * Math.cos(a); im[i] = r * Math.sin(a);
      }
      return { re, im };
    });
    const last = frames.length - 1;
    const dark = () => document.documentElement.dataset.theme === 'dark';
    const wheel = L => Array.from({ length: 72 }, (_, i) => `oklch(${L} .14 ${i * 5 + 25})`);
    const hues = { light: wheel(.68), dark: wheel(.75) };

    // glow: light dots on the navy stage. grow (0–1) sweeps the dots in from the top left.
    function painter(canvas, glow = false) {
      const ctx = canvas.getContext('2d');
      return (t, grow = 1) => {
        const size = canvas.clientWidth, dpr = Math.min(devicePixelRatio || 1, 2) * (glow ? 1.5 : 1);
        if (!size) return;
        if (canvas.width !== Math.round(size * dpr)) canvas.width = canvas.height = Math.round(size * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, size, size);
        const a = Math.min(last, Math.floor(t)), b = Math.min(last, a + 1), k = t - a, A = frames[a], B = frames[b];
        const cell = size / N, col = glow || dark() ? hues.dark : hues.light;
        ctx.fillStyle = glow ? '#33456a' : dark() ? '#2f3946' : '#e3e7eb';
        for (let i = 0; i < N * N; i++) ctx.fillRect((i % N + .5) * cell - .6, ((i / N | 0) + .5) * cell - .6, 1.2, 1.2);
        for (let i = 0; i < N * N; i++) {
          const x = A.re[i] * (1 - k) + B.re[i] * k, y = A.im[i] * (1 - k) + B.im[i] * k, r = Math.hypot(x, y);
          if (r < .008) continue;
          ctx.fillStyle = col[Math.floor(((Math.atan2(y, x) / (2 * Math.PI) + 1) % 1) * 72) % 72];
          const cx = (i % N + .5) * cell, cy = ((i / N | 0) + .5) * cell;
          const pop = Math.max(0, Math.min(1, grow * 3 - (i % N + (i / N | 0)) / (2 * N - 2) * 2));
          const rad = Math.min(1, Math.sqrt(r / .42)) * cell * .49 * pop;
          if (glow) { ctx.globalAlpha = .2; ctx.beginPath(); ctx.arc(cx, cy, rad * 1.9, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
          ctx.beginPath(); ctx.arc(cx, cy, rad, 0, 7); ctx.fill();
        }
      };
    }
    // Plays from one layer to another; returns a stop function.
    function run(from, to, perLayer, step, done) {
      let id, t0;
      const tick = now => {
        t0 ??= now;
        const raw = Math.min(to, from + (now - t0) / perLayer), base = Math.floor(raw), f = raw - base;
        step(base + f * f * (3 - 2 * f));
        if (raw < to) id = requestAnimationFrame(tick); else done?.();
      };
      id = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(id);
    }

    const canvas = $('canvas', replay), paint = painter(canvas), panel = $('[data-replay-detail]', replay);
    const slider = $('[data-step]', replay), play = $('[data-play]', replay), score = $('.qh-score svg', replay);
    let t = last, shown = -1, stop = null, marks = [];
    const block = f => f < 2 ? 1 : f < 3 ? 2 : f < 5 ? 4 : f < 9 ? 8 : f < 17 ? 16 : 32;
    function describe(f) {
      if (f === shown) return;
      shown = f;
      const l = d.layers[f], s = block(f);
      const name = f === 0 ? 'Before any gates' : f === 1 ? 'Input phases' : `Layer ${f - 1} of 31`;
      const text = f === 0 ? 'The identity matrix. Every input state is left alone.'
        : f === 1 ? 'All the phases left over by the layers are collected here, in 31 rotations.'
        : s < 32 ? `The matrix is made of ${32 / s} separate ${s} × ${s} blocks.`
        : f === 17 ? 'This layer acts on qubit 0 and joins the two halves. Every entry can now be nonzero.'
        : f === last ? 'All layers are in place, and the result matches the target matrix.'
        : 'The matrix is full. The remaining layers steer it to the target.';
      panel.innerHTML = `<p class="qh-kicker">${f > 1 ? `Acts on qubit ${l.wire}` : 'Start'}</p><h3>${name}</h3><dl>
        <div class="is-wide"><dt>Cost so far</dt><dd class="is-big">${int(l.cum)}</dd></div>
        <div><dt>Gates so far</dt><dd>${int(l.cumGates)}</dd></div><div><dt>Block size</dt><dd>${s} × ${s}</dd></div>
        <div><dt>T gates added</dt><dd>${int(l.t)}</dd></div><div><dt>Rotations added</dt><dd>${l.rot}</dd></div></dl><p>${text}</p>`;
      slider.setAttribute('aria-valuetext', name);
      marks.forEach((m, i) => { m.classList.toggle('is-done', i + 2 < f); m.classList.toggle('is-now', i + 2 === f); });
    }
    const show = v => { t = v; paint(v); slider.value = Math.round(v); describe(Math.round(v)); };
    const halt = () => { stop?.(); stop = null; play.textContent = 'Play ▸'; };
    const go = f => { halt(); if (calm || Math.abs(f - t) > 1.01) show(f); else if (f !== t) { const a = t; stop = run(0, 1, 260, k => show(a + (f - a) * k), () => { stop = null; }); } };
    slider.addEventListener('input', () => { halt(); show(+slider.value); });
    play.addEventListener('click', () => {
      if (stop) { halt(); show(Math.round(t)); return; }
      const from = t >= last ? 0 : Math.floor(t);
      play.textContent = 'Pause ❚❚';
      stop = run(from, last, calm ? 900 : 430, calm ? v => show(Math.floor(v)) : show, halt);
    });
    const stack = $('[data-stack]');
    const planes = [...stack.querySelectorAll('a')].map(a => {
      const c = $('canvas', a), f = +a.dataset.frame, p = { draw: painter(c, true), f, grow: calm ? 1 : 0 };
      onWidth(c, () => p.draw(f, p.grow));
      a.addEventListener('click', () => { halt(); show(f); });
      return p;
    });
    if (!calm) {
      const seen = new IntersectionObserver(([e]) => {
        if (!e.isIntersecting) return;
        seen.disconnect();
        let t0;
        const tick = now => {
          t0 ??= now;
          planes.forEach((p, i) => { const g = Math.max(0, Math.min(1, (now - t0 - i * 380) / 1100)); if (g !== p.grow) { p.grow = g; p.draw(p.f, g); } });
          if (planes.at(-1).grow < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }, { threshold: .35 });
      seen.observe(stack);
    }
    function drawScore() {
      score.replaceChildren();
      const W = score.clientWidth, H = score.clientHeight, left = 30, row = H / 5, cw = (W - left) / 31;
      score.setAttribute('viewBox', `0 0 ${W} ${H}`);
      for (let q = 0; q < 5; q++) {
        score.append(el('text', { x: 0, y: row * (q + .5) + 4, class: 'q-tick' }, 'q' + q), el('line', { x1: left, x2: W, y1: row * (q + .5), y2: row * (q + .5), class: 'q-wire' }));
      }
      marks = d.layers.slice(2).map((l, i) => {
        const g = el('g', { class: 'q-layer', role: 'button', tabindex: 0, 'aria-label': `Layer ${i + 1}, qubit ${l.wire}` });
        const w = Math.max(5, cw - 3);
        g.append(el('rect', { x: left + i * cw, y: 0, width: cw, height: H, fill: 'transparent' }),
          el('rect', { x: left + i * cw + (cw - w) / 2, y: row * l.wire + 3, width: w, height: row - 6, rx: 2, class: 'box' }));
        press(g, () => go(i + 2));
        score.append(g);
        return g;
      });
      shown = -1; describe(Math.round(t));
    }
    onWidth(canvas, () => paint(t));
    onWidth(score, drawScore);
    new MutationObserver(() => { paint(t); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    /* Error in every entry */
    const hist = $('[data-errors] svg');
    onWidth(hist, () => {
      hist.replaceChildren();
      const W = hist.clientWidth, H = hist.clientHeight, m = { l: 34, r: 10, t: 22, b: 28 }, bins = Array(40).fill(0);
      d.errors.forEach(e => bins[Math.min(39, Math.floor(e * 4))]++);
      hist.setAttribute('viewBox', `0 0 ${W} ${H}`);
      const top = 100, x = v => m.l + v / 10.6 * (W - m.l - m.r), y = v => H - m.b - v / top * (H - m.t - m.b);
      for (const v of [0, 50, 100]) hist.append(el('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), class: v ? 'q-grid' : 'q-axis' }), el('text', { x: m.l - 8, y: y(v) + 4, 'text-anchor': 'end', class: 'q-tick' }, v));
      bins.forEach((c, i) => {
        if (!c) return;
        const r = el('rect', { x: x(i / 4) + 1, y: y(c), width: Math.max(1, x(.25) - x(0) - 2), height: y(0) - y(c), rx: 1.5, class: 'q-bar' });
        r.append(el('title', {}, `${i / 4}–${(i + 1) / 4} × 10⁻⁹: ${c} entries`));
        hist.append(r);
      });
      for (const v of [0, 2, 4, 6, 8, 10]) hist.append(el('text', { x: x(v), y: H - 8, 'text-anchor': 'middle', class: 'q-tick' }, v));
      hist.append(el('line', { x1: x(10), x2: x(10), y1: m.t - 8, y2: y(0), class: 'q-limit' }), el('text', { x: x(10) - 8, y: m.t + 2, 'text-anchor': 'end', class: 'q-name' }, 'Limit'));
    });
  }).catch(() => {
    $('[data-replay-detail]', replay).textContent = 'The replay data could not be loaded. Please reload the page to try again.';
  });
})();
