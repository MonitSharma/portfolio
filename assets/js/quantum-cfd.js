/* Interactive figures for the Quantum CFD project page.
   Results (_data/quantum_cfd.json) are inlined in the page. The matrices, spectra and
   shots are in assets/data/quantum-cfd/quantum-cfd.json. Both files come from
   scripts/build_quantum_cfd_data.py, which reads the research repository. */
(() => {
  const home = document.querySelector('[data-cf-fields]');
  if (!home) return;
  const $ = (s, node = document) => node.querySelector(s), $$ = (s, node = document) => [...node.querySelectorAll(s)];
  const R = JSON.parse($('[data-cf-results]').textContent);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs = {}, text) => {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const int = v => Math.round(v).toLocaleString('en-US');
  const pct = v => { const p = 100 * v; return p > 0 && p < 1e-5 ? 'under 0.00001%' : `${p >= 9.95 ? p.toFixed(0) : p >= .995 ? p.toFixed(1) : p >= .0095 ? p.toFixed(2) : p.toPrecision(1)}%`; };
  const signed = v => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(2)}`;

  /* helpers: size, visibility, time, buttons */
  const onWidth = (node, draw) => {
    let last = 0;
    new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width);
      if (w && w !== last) { last = w; draw(w); }
    }).observe(node);
  };
  const onSight = (node, fn, margin = '0px') => new IntersectionObserver(entries => entries.forEach(e => fn(e.isIntersecting)), { rootMargin: margin }).observe(node);
  const tween = (ms, step, done) => {
    let id, start;
    const tick = now => {
      start ??= now;
      const t = Math.min(1, (now - start) / ms);
      step(t);
      if (t < 1) id = requestAnimationFrame(tick); else done?.();
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  };
  const ease = t => t < .5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
  const segmented = (box, key, fn) => {
    const buttons = $$(`button[data-${key}]`, box);
    const pick = value => buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset[key] === String(value))));
    buttons.forEach(b => b.addEventListener('click', () => { pick(b.dataset[key]); fn(b.dataset[key]); }));
    return pick;
  };

  /* tooltip */
  const tip = document.createElement('div');
  tip.className = 'cf-tip'; tip.hidden = true;
  document.body.append(tip);
  let words = null;
  const showTip = (x, y, html) => {
    words = typeof html === 'function' ? html : null;
    tip.innerHTML = words ? words() : html; tip.hidden = false;
    const box = tip.getBoundingClientRect();
    if (x + 16 + box.width > innerWidth - 8) x -= box.width + 32;
    tip.style.transform = `translate(${Math.max(8, x + 16)}px,${clamp(y + 14, 8, innerHeight - box.height - 8)}px)`;
  };
  const hideTip = () => { tip.hidden = true; };
  const renewTip = () => { if (words && !tip.hidden) tip.innerHTML = words(); };   // the figure below the note has changed
  addEventListener('scroll', hideTip, { passive: true });

  /* numbers packed as base64 */
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const floats = s => new Float32Array(bytes(s).buffer);

  /* The walk solver. It applies the circuit's polynomial to the published matrix with ordinary
     matrix products, so frame k is what the noise-free circuit returns after 2k matrix calls. */
  function solver({ mesh: n, gap, right, up }) {
    const E = floats(right), T = floats(up), N = n * n, faces = E.length + T.length;
    const red = new Uint32Array(faces), black = new Uint32Array(faces), w = new Float64Array(faces), root = new Float64Array(N);
    const isRed = i => (i % n + (i / n | 0)) % 2 === 0;
    let f = 0;
    const face = (i, j, value) => { root[i] += value; root[j] += value; w[f] = value; red[f] = isRed(i) ? i : j; black[f++] = isRed(i) ? j : i; };
    for (let y = 0; y < n; y++) for (let x = 0; x < n - 1; x++) face(y * n + x, y * n + x + 1, E[y * (n - 1) + x]);
    for (let i = 0; i < T.length; i++) face(i, i + n, T[i]);
    for (let i = 0; i < N; i++) root[i] = Math.sqrt(root[i]);
    for (let k = 0; k < faces; k++) w[k] /= root[red[k]] * root[black[k]];
    const move = (from, to, v) => { const out = new Float64Array(N); for (let k = 0; k < faces; k++) out[to[k]] += w[k] * v[from[k]]; return out; };
    const centre = (1 + gap) / 2, half = (1 - gap) / 2, shift = centre / half;
    return (b, terms) => {
      const s = Float64Array.from(b, (v, i) => v / root[i]), r = move(black, red, s), x = new Float64Array(N), out = [];
      for (let i = 0; i < N; i++) r[i] = isRed(i) ? r[i] + s[i] : 0;
      let rho = 1 / shift;
      const step = r.map(v => v / centre);
      for (let k = 0; k < terms; k++) {
        for (let i = 0; i < N; i++) x[i] += step[i];
        const p = move(red, black, x);
        let mean = 0;
        for (let i = 0; i < N; i++) { p[i] = (isRed(i) ? x[i] : s[i] + p[i]) / root[i]; mean += p[i] / N; }
        out.push(Float32Array.from(p, v => v - mean));
        const back = move(black, red, move(red, black, step)), next = 1 / (2 * shift - rho);
        for (let i = 0; i < N; i++) { r[i] += back[i] - step[i]; step[i] = next * (rho * step[i] + 2 / half * r[i]); }
        rho = next;
      }
      return out;
    };
  }
  const largest = v => v.reduce((m, x) => Math.max(m, Math.abs(x)), 0) || 1;
  const blend = (frames, t) => {
    const i = Math.min(Math.floor(t), frames.length - 1), a = frames[i], b = frames[Math.min(i + 1, frames.length - 1)], k = t - i;
    return k ? a.map((v, j) => v + k * (b[j] - v)) : a;
  };

  /* colour: low is blue, high is orange, zero is dark petrol; mixed as light, stored as sRGB */
  const RAMP = [[150, 246, 255], [34, 184, 218], [14, 92, 121], [24, 51, 65], [84, 52, 46], [236, 104, 44], [255, 222, 176]].map(c => c.map(v => (v / 255) ** 2.2));
  const colour = v => {
    const a = Math.abs(v), s = clamp(a / .42, 0, 1), t = clamp(3 + 3 * Math.sign(v) * a * s * s * (3 - 2 * s), 0, 5.9999), i = Math.floor(t), k = t - i;
    return RAMP[i].map((c, j) => Math.round(255 * (c + k * (RAMP[i + 1][j] - c)) ** (1 / 2.2)));
  };
  const LUT = Uint32Array.from({ length: 1024 }, (_, i) => { const [r, g, b] = colour(i / 511.5 - 1); return (0xff000000 | b << 16 | g << 8 | r) >>> 0; });

  /* flat maps on a canvas: raw cells, or a smooth field with lines of equal value */
  const stencils = new Map();
  const stencil = (n, W) => {
    const key = `${n}/${W}`;
    if (!stencils.has(key)) {
      const at = new Uint16Array(4 * W), wt = new Float32Array(4 * W);
      for (let p = 0; p < W; p++) {
        const u = (p + .5) / W * n - .5, i = Math.floor(u), t = u - i;
        const c = [((2 - t) * t - 1) * t, (3 * t - 5) * t * t + 2, ((4 - 3 * t) * t + 1) * t, (t - 1) * t * t];
        for (let k = 0; k < 4; k++) { at[4 * p + k] = clamp(i - 1 + k, 0, n - 1); wt[4 * p + k] = c[k] / 2; }
      }
      stencils.set(key, [at, wt]);
    }
    return stencils.get(key);
  };
  function paint(canvas, field, n, { smooth = true, levels = 7 } = {}) {
    const W = smooth ? clamp(Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2)), 64, 720) : n;
    if (canvas.width !== W) canvas.width = canvas.height = W;
    canvas.style.imageRendering = smooth ? '' : 'pixelated';
    const ctx = canvas.getContext('2d'), image = ctx.createImageData(W, W), px = new Uint32Array(image.data.buffer);
    if (!smooth) {
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) px[(n - 1 - y) * n + x] = LUT[clamp(Math.round((field[y * n + x] + 1) * 511.5), 0, 1023)];
      return ctx.putImageData(image, 0, 0);
    }
    const [at, wt] = stencil(n, W), rows = new Float32Array(n * W);
    for (let y = 0; y < n; y++) for (let p = 0, k = 0; p < W; p++, k += 4) rows[y * W + p] = wt[k] * field[y * n + at[k]] + wt[k + 1] * field[y * n + at[k + 1]] + wt[k + 2] * field[y * n + at[k + 2]] + wt[k + 3] * field[y * n + at[k + 3]];
    let above = new Float32Array(W), line = new Float32Array(W);
    for (let q = 0; q < W; q++) {
      const k = 4 * (W - 1 - q), [a, b, c, d] = [at[k] * W, at[k + 1] * W, at[k + 2] * W, at[k + 3] * W];
      for (let p = 0; p < W; p++) line[p] = wt[k] * rows[a + p] + wt[k + 1] * rows[b + p] + wt[k + 2] * rows[c + p] + wt[k + 3] * rows[d + p];
      for (let p = 0; p < W; p++) {
        const v = line[p], slope = Math.hypot(v - line[p ? p - 1 : 1], q ? v - above[p] : 0) * levels + 1e-6;
        const s = v * levels, away = Math.abs(s - Math.floor(s) - .5) / slope;
        const base = LUT[clamp(Math.round((v + 1) * 511.5), 0, 1023)];
        const mix = clamp(1.3 - away, 0, 1) * .42;
        if (mix > .01) {
          const r = base & 255, g = base >> 8 & 255, bl = base >> 16 & 255;
          px[q * W + p] = 0xff000000 | (bl + mix * (255 - bl)) << 16 | (g + mix * (252 - g)) << 8 | (r + mix * (244 - r));
        } else px[q * W + p] = base;
      }
      [above, line] = [line, above];
    }
    ctx.putImageData(image, 0, 0);
  }

  /* a relief that can be turned by hand; without WebGL a flat map takes its place */
  function relief(canvas, options) {
    const view = new window.CfdRelief(canvas, { lut: LUT, ...options });
    if (!view.ok) {
      const flat = canvas.cloneNode();
      flat.removeAttribute('tabindex'); $('.cf-overlay', canvas.parentElement).remove(); canvas.remove(); view.focus.append(flat);
      view.canvas = flat; view.request = () => paint(flat, view.field, view.n);
      onWidth(flat, view.request);
      return view;
    }
    let from = null;
    canvas.addEventListener('pointerdown', e => { if (e.button) return; from = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); canvas.classList.add('is-turning'); });
    canvas.addEventListener('pointermove', e => {
      if (!from) return;
      view.turn((e.clientX - from[0]) * .0075, (e.clientY - from[1]) * .006);
      from = [e.clientX, e.clientY];
    });
    for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { from = null; canvas.classList.remove('is-turning'); });
    canvas.addEventListener('keydown', e => {
      const step = { ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, -.08], ArrowDown: [0, .08] }[e.key];
      if (step) { e.preventDefault(); view.turn(...step); }
    });
    return view;
  }
  /* the fluid that a pressure field pushes through the faces of the mesh, averaged per cell */
  function fluid({ mesh: n, right, up }) {
    const E = floats(right), T = floats(up);
    return p => {
      const u = new Float32Array(n * n), v = new Float32Array(n * n);
      for (let y = 0; y < n; y++) for (let x = 0; x < n - 1; x++) { const i = y * n + x, f = E[y * (n - 1) + x] * (p[i] - p[i + 1]) / 2; u[i] += f; u[i + 1] += f; }
      for (let i = 0; i < T.length; i++) { const f = T[i] * (p[i] - p[i + n]) / 2; v[i] += f; v[i + n] += f; }
      return { n, u, v, top: u.reduce((m, a, i) => Math.max(m, Math.hypot(a, v[i])), 1e-30) };
    };
  }

  /* cover: the solve, from no matrix call to 150 */
  const SURFACE = { yaw: -.6, pitch: .57, lift: .41, zoom: 4.5, raise: 0, plain: 0 }, MAP = { yaw: 0, pitch: 1.5708, lift: .002, zoom: 5.15, raise: -.02, plain: 1 };
  function cover(F) {
    const box = $('[data-cf-cover]'), canvas = $('canvas', box), layer = $('.cf-overlay', box), play = $('[data-play]', box), slider = $('[data-frame]', box);
    const n = F.cover.mesh, errors = F.cover.error, last = errors.length - 1;
    const frames = solver(F.cover)(floats(F.cover.b), last + 1).map(f => f.map(v => v / F.cover.peak));
    const end = frames[last], cell = i => [(i % n + .5) / n, ((i / n | 0) + .5) / n];
    const high = end.indexOf(Math.max(...end));
    let at = calm ? last : 0, stop = null, field = frames[at], flat = 0;
    const pushed = fluid(F.cover), sparks = new window.CfdRelief.Sparks({ count: innerWidth < 700 ? 200 : 360, sources: floats(F.cover.b) });
    const view = relief(canvas, { n, focus: $('.cf-relief', box), sparks, lid: .27, distance: 3.4, base: -.22, heart: [0, .02, 0], ...SURFACE });
    if (!view.ok) {
      $('.cf-segmented', box).remove(); $('[data-turn]').remove();
      view.canvas.setAttribute('aria-label', 'Map of the pressure correction on a 64 by 64 mesh. It builds up as the circuit makes more matrix calls.');
    }

    const lidText = el('text', { class: 'cf-overlay-text', 'text-anchor': 'middle' }, 'the lid slides this way');
    const label = (cls, ...words) => {
      const line = el('path', { class: `cf-overlay-line ${cls}` }), text = el('text', { class: `cf-overlay-text ${cls}`, 'text-anchor': 'middle' }), half = 7.2 * Math.max(...words.map(w => w.length)) / 2 + 8;
      words.forEach((w, i) => text.append(el('tspan', { dy: i ? 16 : 0 }, w)));
      layer.append(line, text);
      return (x, y, rise, strength) => {
        const top = Math.max(view.area()[1] + 26, y - rise - 8 - 16 * (words.length - 1)), foot = top + 16 * (words.length - 1) + 8;
        line.setAttribute('d', foot < y ? `M${x} ${y}V${foot}` : ''); text.setAttribute('transform', `translate(${clamp(x, half, view.lens().w - half)},${top})`);
        for (const span of text.children) span.setAttribute('x', 0);
        for (const node of [line, text]) node.style.opacity = strength;
      };
    };
    const up = label('is-high', 'pressure', 'goes up'), down = label('is-low', 'pressure', 'goes down');
    layer.append(lidText);
    const lowest = [...end.keys()].sort((a, b) => end[a] - end[b]).slice(0, 500);
    let spot = null, open = 1;
    view.onDraw = () => {
      const over = view.lid, slim = view.lens().w < 700, a = view.project(slim ? .0 : .2, 1.15, over), b = view.project(slim ? .5 : .64, 1.15, over), strength = clamp((at - 26) / 22, 0, 1);
      /* the name of the lid slides along the belt when the picture ends, and goes when there is no room above it */
      const tilt = Math.atan2(b[1] - a[1], b[0] - a[0]), half = 68 * Math.abs(Math.cos(tilt)) + 8, middle = (a[0] + b[0]) / 2, x0 = clamp(middle, half, view.lens().w - half), y0 = (a[1] + b[1]) / 2 + (x0 - middle) * Math.tan(tilt), room = y0 - 14 - 68 * Math.abs(Math.sin(tilt)) - view.area()[1];
      lidText.setAttribute('transform', `translate(${x0},${y0}) rotate(${tilt * 180 / Math.PI}) translate(0,-9)`);
      lidText.style.opacity = Math.cos(view.yaw) > .35 ? (1 - flat) * clamp(room / 10, 0, 1) : 0;
      up(...view.project(...cell(high), field[high] * view.lift), 22, strength);
      /* the lowest cell that the camera can see, followed gently */
      const see = lowest.find(i => view.seen(...cell(i))), follow = view.live ? .15 : 1, there = see !== undefined;
      if (there) { const [x, y] = view.project(...cell(see), field[see] * view.lift); spot = spot && Math.hypot(spot[0] - x, spot[1] - y) < 60 ? [spot[0] + follow * (x - spot[0]), spot[1] + follow * (y - spot[1])] : [x, y]; }
      open += follow * (there - open);
      down(...(spot ?? [0, 0]), 44, spot ? strength * open : 0);
    };

    const chart = $('.cf-scrub svg', box), calls = $('[data-calls]', box), error = $('[data-error]', box);
    const done = el('path', { fill: 'none', stroke: '#6fd3ec', 'stroke-width': 2 }), rest = el('path', { fill: 'none', stroke: '#ffffff40', 'stroke-width': 1.5 });
    chart.append(rest, done);
    const yOf = e => 32 * Math.log(errors[0] / e) / Math.log(errors[0] / errors[last]) + 1;
    let W = 1;
    const curve = (from, to) => { let d = ''; for (let i = from; i <= to; i++) d += `${d ? 'L' : 'M'}${(W * i / last).toFixed(1)} ${yOf(errors[i]).toFixed(1)}`; return d; };
    onWidth(chart, w => { W = w; chart.setAttribute('viewBox', `0 0 ${w} 34`); rest.setAttribute('d', curve(0, last)); set(at); });
    /* early on the peak is taller than at the end: look up and step back */
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const stand = () => {
      const tall = (Math.max(1, largest(field)) - 1) * (1 - flat);
      view.close = 1 / (1 + .16 * tall); view.heart = [0, .02 + .17 * tall, 0];
      if (!flat) view.fit([...corners.map(c => [...c, view.base]), ...corners.map(c => [...c, view.value(...c) * view.lift]), [...cell(high), field[high] * view.lift, 54], [.06, 1.1, view.lid], [.94, 1.1, view.lid]]);
    };
    function set(t) {
      at = t;
      const k = Math.round(t);
      field = blend(frames, t);
      view.flow = pushed(field); view.gain = clamp((t - 6) / 40, 0, 1);
      view.show(field); stand();
      calls.textContent = 2 * k; error.textContent = pct(errors[k]);
      done.setAttribute('d', k ? curve(0, k) : ''); slider.value = k; slider.style.setProperty('--at', k / last);
      slider.setAttribute('aria-valuetext', `${2 * k} matrix calls, error ${pct(errors[k])}`);
    }
    /* a still picture needs sparks that have already travelled */
    const stir = () => { for (let i = 0; i < 150; i++) sparks.step(.03, view.flow); view.request(); };
    const halt = () => { stop?.(); stop = null; play.textContent = at >= last ? 'Replay' : 'Play'; };
    const run = () => {
      const from = at >= last ? 0 : at;
      play.textContent = 'Pause';
      stop = tween(7600 * (1 - from / last), t => set(from + t * (last - from)), () => { stop = null; play.textContent = 'Replay'; if (!view.live) stir(); });
    };
    play.addEventListener('click', () => stop ? halt() : run());
    slider.addEventListener('input', () => { const value = +slider.value; stop?.(); stop = null; set(value); halt(); });
    let turnBack = null;
    const pick = segmented(box, 'view', mode => {
      const map = mode === 'map', keys = Object.keys(SURFACE), from = keys.map(k => view[k]), to = keys.map(k => (map ? MAP : SURFACE)[k]);
      if (stop) halt();
      turnBack?.();
      const go = t => { keys.forEach((k, i) => { view[k] = from[i] + t * (to[i] - from[i]); }); flat = view.plain; stand(); view.request(); };
      if (calm) go(1); else turnBack = tween(900, t => go(ease(t)));
    });
    view.onTurn = () => { if (flat) { flat = 0; Object.assign(view, { lift: SURFACE.lift, zoom: SURFACE.zoom, raise: SURFACE.raise, plain: 0 }); stand(); pick('surface'); } };
    view.onTurned = stand;
    let aim = 0;
    const lose = () => { aim = 0; hideTip(); if (!view.live) { view.probe = [view.probe[0], 0]; view.request(); } };
    view.canvas.addEventListener('pointermove', e => {
      if (!view.ok || e.buttons || e.pointerType === 'touch') return lose();
      const r = view.canvas.getBoundingClientRect(), hit = view.touch(e.clientX - r.left, e.clientY - r.top);
      if (!hit) return lose();
      const v = view.value(hit.u, hit.v);
      aim = 1; view.probe = [v, view.live ? view.probe[1] : 1];
      showTip(e.clientX, e.clientY, `<b>${signed(v)}</b> of the highest pressure`);
      if (!view.live) view.request();
    });
    view.canvas.addEventListener('pointerleave', lose);
    /* a slow sway, and a little parallax with the pointer */
    let lean = [0, 0], want = [0, 0], come = calm ? 0 : 1;
    const pose = () => { view.sway = [(1 - flat) * (.05 * Math.sin(view.time * .29) - .10 * lean[0] + .62 * come), (1 - flat) * (.018 * Math.sin(view.time * .21) + .06 * lean[1] - .16 * come)]; };
    box.addEventListener('pointermove', e => { const r = box.getBoundingClientRect(); want = [(e.clientX - r.left) / r.width - .5, (e.clientY - r.top) / r.height - .5]; });
    box.addEventListener('pointerleave', () => { want = [0, 0]; });
    view.onTick = dt => {
      const k = 1 - Math.exp(-dt * 3);
      lean = lean.map((v, i) => v + k * (want[i] - v)); come = 1 - ease(Math.min(1, view.time / 7)); pose();
      view.probe = [view.probe[0], view.probe[1] + (1 - Math.exp(-dt * 9)) * (aim - view.probe[1])];
    };
    /* a computer that cannot keep up: finish the camera move and rest there */
    view.onRest = () => { const from = come; stir(); tween(900, t => { come = from * (1 - ease(t)); lean = [0, 0]; pose(); view.request(); }); };
    set(at);
    if (calm) { play.textContent = 'Replay'; stir(); }
    else { let started = false; onSight(box, seen => { view.play(seen); if (seen && !started) { started = true; if (!stop) run(); } }); }
  }

  /* 01: the published imbalance, or one cell */
  function response(F) {
    const box = $('[data-cf-response]'), input = $('[data-in]', box), output = $('[data-out]', box), cross = $('[data-cross]', box), status = $('[data-status]', box);
    const n = F.cover.mesh, N = n * n, solve = solver(F.cover), published = floats(F.cover.b);
    let source, frames, peak, stop = null;
    /* the raw imbalance has a few very large cells: show it on a square-root scale */
    const shown = b => { const m = largest(b); return b.map(v => Math.sign(v) * Math.sqrt(Math.abs(v) / m)); };
    const pick = segmented(box, 'source', kind => kind === 'cell' ? touch(20, 40) : load(published));
    const frame = t => paint(output, blend(frames, t).map(v => clamp(v / peak, -1, 1)), n);
    const redraw = () => { paint(input, source === published ? shown(source) : source.map(v => v > 0 ? 1 : v * 60), n, { smooth: false }); frame(frames.length - 1); };
    function load(b, animate = true) {
      stop?.(); source = b; frames = solve(b, 76); peak = largest(frames[75]) * (b === published ? 1 : .55);
      if (b === published) { cross.hidden = true; status.innerHTML = '<b>The published system</b>, 64 × 64 cells, iteration 100'; }
      redraw();
      if (animate && !calm) stop = tween(1700, t => frame(ease(t) * 75));
    }
    function touch(x, y) {
      const b = new Float32Array(N).fill(-1 / N);
      b[y * n + x] += 1;
      cross.hidden = false; cross.style.left = `${100 * (x + .5) / n}%`; cross.style.top = `${100 * (1 - (y + .5) / n)}%`;
      status.innerHTML = `Fluid added in <b>one cell</b>, column ${x + 1}, row ${y + 1}. The pressure changes everywhere.`;
      pick('cell'); load(b);
    }
    input.addEventListener('click', e => {
      const r = input.getBoundingClientRect();
      touch(clamp(Math.floor((e.clientX - r.left) / r.width * n), 0, n - 1), clamp(Math.floor((1 - (e.clientY - r.top) / r.height) * n), 0, n - 1));
    });
    load(published, false);
    onWidth(output, redraw);
  }

  /* 02: the slowest pattern, moving at its true relative speed */
  function pin(F) {
    const box = $('[data-cf-pin]'), n = F.pin.mesh, layer = $('.cf-overlay', box), kappa = $('[data-kappa]', box), calls = $('[data-calls]', box), caption = $('[data-caption]', box);
    const row = R.scaling.find(r => r.cells === n * n), slow = F.pin.pinned[0], quick = F.pin.free[0];
    const shape = s => Float32Array.from(new Int16Array(bytes(s).buffer), v => v / 32767), shapes = { pinned: shape(F.pin.mode), free: shape(F.pin.wave) };
    const soft = Uint32Array.from({ length: 1024 }, (_, i) => LUT[Math.round(511.5 + .5 * (i - 511.5))]);
    const view = relief($('canvas', box), { n, lut: soft, sheet: true, focus: $('.cf-relief', box), yaw: .74, pitch: .42, lift: .27, base: -.36, zoom: 5.5, distance: 3.7, raise: .08, levels: 5, mesh: .3, fire: .13, shine: .3 });
    let kind = 'pinned', time = 0;
    const label = el('text', { class: 'cf-overlay-text is-high' }, 'the pinned cell');
    layer.append(label);
    /* the level at rest as a dashed square, and the nail through the pinned cell */
    const rod = (a, b, wide, tone) => [...a, wide, ...b, ...tone], corner = [.5 / n - .5, 0, .5 - .5 / n], rest = [];
    for (let i = 0; i < 26; i++) for (const side of [t => [t, .5], t => [t, -.5], t => [.5, t], t => [-.5, t]]) { const [p, q] = [i, i + .45].map(k => side(k / 26 - .5)); rest.push(...rod([p[0], 0, p[1]], [q[0], 0, q[1]], .55, [.20, .34, .40])); }
    const nail = [...rod([corner[0], view.base, corner[2]], corner, 1.5, [1.9, .62, .20]), ...rod([corner[0], 0, corner[2]], [corner[0], .085, corner[2]], 1.5, [2.4, 1.3, .8]), ...rod([corner[0] - .016, .087, corner[2] - .016], [corner[0] + .016, .087, corner[2] + .016], 2.6, [2.6, .95, .36])];
    const both = Float32Array.from([...rest, ...nail]), alone = Float32Array.from(rest);
    view.onDraw = () => {
      const behind = Math.sin(view.yaw) + Math.cos(view.yaw) < -.35, [x, y] = view.project(.5 / n, .5 / n, behind ? .09 : view.base);   // seen from behind, the sheet hides the foot of the nail
      label.style.opacity = +(kind === 'pinned'); label.setAttribute('x', x + 12); label.setAttribute('y', y - (behind ? 4 : 14));
    };
    view.onTurned = () => { view.close = 1; view.fit([[1, 0], [1, 1], [0, 1]].flatMap(c => [[...c, view.lift], [...c, -view.lift]]).concat([[0, 0, .09], [0, 0, 0]])); };
    view.rods = both;
    const draw = () => {
      const swing = calm ? 1 : Math.cos(time * 2 * Math.PI / (kind === 'pinned' ? 12 : 12 * Math.sqrt(slow / quick)));
      view.show(shapes[kind].map(v => v * swing));
    };
    view.onTick = dt => { time += dt; draw(); };
    view.onRest = () => { time = 0; draw(); };
    segmented(box, 'matrix', value => {
      kind = value; time = 0; view.rods = kind === 'pinned' ? both : alone;
      const pinned = kind === 'pinned';
      kappa.textContent = int(row.kappa[pinned ? 0 : 1]);
      calls.textContent = int(pinned ? row.around : row.walk);
      caption.textContent = pinned ? 'The slowest pattern of the pinned matrix with 1,024 cells. The nail holds one corner and the rest drifts.'
        : 'The slowest pattern once the equation is back: a gentle wave that swings five times faster. With the walk of the next section, 74 calls are enough.';
      draw();
    });
    draw();
    if (!calm) onSight(box, seen => view.play(seen));
  }

  function spectrum(F) {
    const svg = $('[data-cf-spectrum] svg'), { kappa: [pinned, free] } = R.scaling.find(r => r.cells === F.pin.mesh ** 2);
    onWidth(svg, w => {
      svg.setAttribute('viewBox', `0 0 ${w} 196`); svg.replaceChildren();
      const small = w < 620, x0 = 4, x1 = w - 4, X = v => x0 + (x1 - x0) * (Math.log10(v) + 5) / 5;
      [['Pinned, as published', F.pin.pinned, 'is-pin', 30, pinned], ['Equation restored', F.pin.free, 'is-walk', 104, free]].forEach(([name, values, cls, y, kappa]) => {
        const g = el('g', { class: cls });
        svg.append(g);
        g.append(el('path', { d: values.map(v => `M${X(v).toFixed(2)} ${y}v34`).join(''), stroke: 'var(--c)', 'stroke-width': 1, opacity: .34 }));
        g.append(el('path', { d: `M${X(values[0])} ${y - 5}v44`, stroke: 'var(--c)', 'stroke-width': 3 }));
        g.append(el('path', { d: `M${X(values[0]) + 7} ${y + 17}H${X(values[1]) - 5}`, stroke: 'var(--c)', 'stroke-width': cls === 'is-pin' ? 1 : 0, 'stroke-dasharray': '3 4' }));
        g.append(el('text', { class: 'c-name', x: x0, y: y - 13 }, name));
        g.append(el('text', { class: 'c-title', x: cls === 'is-pin' ? X(values[0]) + 12 : X(values[0]) - 10, y: cls === 'is-pin' ? y + 11 : y + 22, 'text-anchor': cls === 'is-pin' ? 'start' : 'end' }, `κ = ${int(kappa)}`));
      });
      svg.append(el('line', { class: 'c-axis', x1: x0, x2: x1, y1: 156, y2: 156 }));
      [-5, -4, -3, -2, -1, 0].forEach(e => {
        svg.append(el('line', { class: 'c-axis', x1: X(10 ** e), x2: X(10 ** e), y1: 156, y2: 161 }));
        svg.append(el('text', { class: 'c-tick', x: X(10 ** e), y: 177, 'text-anchor': e === -5 ? 'start' : e ? 'middle' : 'end' }, !e ? '1' : small ? `10${'⁰¹²³⁴⁵'[-e].padStart(2, '⁻')}` : `0.${'0'.repeat(-e - 1)}1`));
      });
      svg.append(el('text', { class: 'c-title', x: x1, y: 194, 'text-anchor': 'end' }, small ? 'eigenvalue' : 'eigenvalue of the scaled matrix'));
    });
  }

  /* 03: one matrix call, one step */
  function walk(F) {
    const box = $('[data-cf-walk]'), svg = $('svg', box), caption = $('[data-caption]', box), play = $('[data-play]', box), n = F.walk.mesh, N = n * n;
    const weight = Array.from({ length: N }, () => []);
    F.walk.right.forEach((w, k) => { const i = (k / (n - 1) | 0) * n + k % (n - 1); weight[i].push([i + 1, w]); weight[i + 1].push([i, w]); });
    F.walk.up.forEach((w, i) => { weight[i].push([i + n, w]); weight[i + n].push([i, w]); });
    const chance = weight.map(list => { const sum = list.reduce((s, [, w]) => s + w, 0); return list.map(([j, w]) => [j, w / sum]); });
    svg.setAttribute('viewBox', `0 0 ${n} ${n}`);
    let start = 3 * n + 3, steps = 0, p, timer = 0;
    const name = i => `column ${i % n + 1}, row ${(i / n | 0) + 1}`, isRed = i => (i % n + (i / n | 0)) % 2 === 0;
    const dots = [], halos = [], home = el('circle', { class: 'home', r: .45 });
    svg.innerHTML = '<defs><radialGradient id="cf-halo"><stop stop-color="#5fe0ff" stop-opacity=".62"/><stop offset=".45" stop-color="#39c6ec" stop-opacity=".26"/><stop offset="1" stop-color="#1fa6d0" stop-opacity="0"/></radialGradient></defs>';
    for (let i = 0; i < N; i++) {
      const x = i % n, y = n - 1 - (i / n | 0), g = el('g', { class: `cell ${isRed(i) ? 'is-red' : 'is-black'}`, tabindex: -1, role: 'button', 'aria-label': `Start in ${name(i)}` });
      g.append(el('rect', { x: x + .015, y: y + .015, width: .97, height: .97, rx: .04 }));
      halos[i] = el('circle', { class: 'cf-halo', cx: x + .5, cy: y + .5, r: 0 }); dots[i] = el('circle', { cx: x + .5, cy: y + .5, r: 0 });
      g.addEventListener('click', () => { start = i; reset(); });
      g.addEventListener('pointermove', e => showTip(e.clientX, e.clientY, () => `<b>${pct(p[i])}</b> chance to be here`));
      g.addEventListener('pointerleave', hideTip);
      g.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); start = i; return reset(); }
        const to = { ArrowLeft: x ? i - 1 : i, ArrowRight: x < n - 1 ? i + 1 : i, ArrowUp: i + n < N ? i + n : i, ArrowDown: i >= n ? i - n : i }[e.key];
        if (to !== undefined) { e.preventDefault(); svg.querySelectorAll('.cell')[to].focus(); }
      });
      svg.append(g);
    }
    svg.querySelector('.cell').setAttribute('tabindex', 0);
    svg.append(...halos, ...dots, home);
    const draw = () => {
      const top = Math.max(...p);
      p.forEach((v, i) => { const r = v ? Math.max(.045, .34 * Math.sqrt(v / top)) : 0; dots[i].setAttribute('r', r); halos[i].setAttribute('r', 2.4 * r); });
      home.setAttribute('cx', start % n + .5); home.setAttribute('cy', n - .5 - (start / n | 0));
      const live = p.filter(v => v > 0).length, red = isRed(start) === (steps % 2 === 0);
      caption.innerHTML = steps ? `<b>${steps} ${steps === 1 ? 'call' : 'calls'}.</b> The walker is on a ${red ? 'red' : 'black'} square for certain, up to ${steps} ${steps === 1 ? 'cell' : 'cells'} from the start. A larger dot means a higher chance. It can be in ${live} of 64 cells.`
        : '<b>Before the first call,</b> the walker is in the circled cell. Take a step, or select another cell to start from.';
      renewTip();
    };
    const step = () => { const q = new Float64Array(N); p.forEach((v, i) => { if (v) for (const [j, c] of chance[i]) q[j] += v * c; }); p = q; steps++; draw(); };
    const halt = () => { clearInterval(timer); timer = 0; play.textContent = 'Play'; };
    function reset() { halt(); steps = 0; p = new Float64Array(N); p[start] = 1; draw(); }
    $('[data-step]', box).addEventListener('click', () => { halt(); step(); });
    $('[data-reset]', box).addEventListener('click', reset);
    play.addEventListener('click', () => { if (timer) return halt(); if (steps >= 14) reset(); play.textContent = 'Pause'; timer = setInterval(() => { step(); if (steps >= 14) halt(); }, 750); });
    reset(); step(); step(); step();
  }

  /* line charts with a logarithmic vertical axis, names at the line ends and a crosshair */
  function chart(svg, legend, o) {
    const w = svg.clientWidth, h = svg.clientHeight, names = w > 560 && o.series.length > 1;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.replaceChildren();
    if (legend) {
      legend.innerHTML = o.series.map(s => `<span class="${s.cls}${s.dashed ? ' is-dashed' : ''}${s.bandOnly ? ' is-band' : ''}">${s.name}</span>`).join('');
      legend.classList.toggle('is-on', !names);
    }
    const m = { l: o.left ?? 50, r: names ? o.right ?? 158 : 14, t: 10, b: 46 }, last = o.count - 1;
    const X = i => m.l + (w - m.l - m.r) * i / last, Y = v => m.t + (h - m.t - m.b) * Math.log(o.top / clamp(v, o.bottom, o.top)) / Math.log(o.top / o.bottom);
    for (const [v, text] of o.ticks) svg.append(el('line', { class: 'c-grid', x1: m.l, x2: w - m.r, y1: Y(v), y2: Y(v) }), el('text', { class: 'c-tick', x: m.l - 10, y: Y(v) + 4, 'text-anchor': 'end' }, text));
    svg.append(el('line', { class: 'c-axis', x1: m.l, x2: w - m.r, y1: h - m.b, y2: h - m.b }));
    o.marks.forEach(([i, text]) => svg.append(el('text', { class: 'c-tick', x: X(i), y: h - m.b + 20, 'text-anchor': 'middle' }, text)));
    svg.append(el('text', { class: 'c-title', x: (m.l + w - m.r) / 2, y: h - 6, 'text-anchor': 'middle' }, o.title));
    const cross = el('line', { class: 'c-cross', y1: m.t, y2: h - m.b }), layers = [];
    svg.append(cross);
    for (const s of o.series) {
      const g = el('g', { class: s.cls }), start = s.from ?? 0;
      if (s.high) g.append(el('path', { class: 'c-band', d: `M${s.high.map((v, i) => `${X(i + start)},${Y(v)}`).join('L')}L${s.low.map((v, i) => `${X(i + start)},${Y(v)}`).reverse().join('L')}Z` }));
      if (!s.bandOnly) g.append(el('path', { class: `c-line${s.strong ? ' is-strong' : ''}${s.dashed ? ' is-dashed' : ''}`, d: `M${s.values.map((v, i) => `${X(i + start)},${Y(v)}`).join('L')}` }));
      if (s.dots) s.values.forEach((v, i) => g.append(el('circle', { class: 'c-dot', cx: X(i + start), cy: Y(v), r: s.strong ? 5.5 : 4.5 })));
      layers.push(g); svg.append(g);
    }
    if (names) {
      const items = o.series.map(s => ({ s, at: Y((s.bandOnly ? s.high.map((v, i) => Math.sqrt(v * s.low[i])) : s.values).at(-1)) }))
        .sort((a, b) => a.at - b.at);
      items.forEach((item, i) => { item.y = Math.max(item.at, i ? items[i - 1].y + 19 : m.t + 4); });
      for (let i = items.length - 1, floor = h - m.b; i >= 0; i--, floor -= 19) items[i].y = Math.min(items[i].y, floor);
      for (const { s, y, at } of items) {
        const g = el('g', { class: s.cls }), x = w - m.r;
        g.append(el('path', { class: 'c-swatch', d: `M${x + 5} ${at}L${x + 15} ${y}h5`, style: 'fill:none;stroke-width:1.25' }), el('text', { class: 'c-name', x: x + 25, y: y + 4 }, s.name));
        svg.append(g);
      }
    }
    const select = i => { cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i)); };
    const hit = el('rect', { x: m.l - 14, y: 0, width: w - m.l - m.r + 28, height: h - m.b + 24, fill: 'transparent' });
    const nearest = e => clamp(Math.round((e.clientX - svg.getBoundingClientRect().left - m.l) / (w - m.l - m.r) * last), 0, last);
    hit.addEventListener('pointermove', e => { const i = nearest(e); select(i); const html = o.tip(i); if (html) showTip(e.clientX, e.clientY, html); if (e.pointerType === 'mouse' && o.hover) o.hover(i); });
    hit.addEventListener('pointerleave', () => { hideTip(); select(o.selected); o.hover?.(o.selected); });
    const choose = i => { o.selected = i; select(i); o.pick?.(i); };
    hit.addEventListener('click', e => choose(nearest(e)));
    if (o.keys) {
      svg.setAttribute('tabindex', 0);
      svg.onkeydown = e => {
        const to = { ArrowLeft: o.selected - 1, ArrowRight: o.selected + 1, Home: 0, End: last }[e.key];
        if (to !== undefined) { e.preventDefault(); hideTip(); choose(clamp(to, 0, last)); }
      };
    }
    svg.append(hit); select(o.selected);
  }
  const line = (cls, name, value) => `<div class="${cls}"><i></i>${name}<b>${value}</b></div>`;
  const item = (cls, name, value, main) => `<div class="${cls}${main ? ' is-main' : ''}"><i></i><dt>${name}</dt><dd>${value}</dd></div>`;
  const percents = (top, bottom) => [[1, '100%'], [.1, '10%'], [.01, '1%'], [.001, '0.1%'], [1e-4, '0.01%'], [1e-5, '0.001%'], [1e-6, '0.0001%'], [1e-7, '0.00001%']].filter(([v]) => v <= top * 1.01 && v >= bottom * .99);

  /* 04: calls against mesh size */
  function calls() {
    const box = $('[data-cf-calls]'), svg = $('.cf-plot svg', box), detail = $('[data-detail]', box), slider = $('[data-size]', box), mesh = $('[data-mesh]', box), S = R.scaling;
    const all = [['is-pin', 'Pinned, standard', 'pinned', { dashed: true }], ['is-pin', 'Pinned, built around it', 'around'], ['is-alt', 'No pin, 1/x', 'free', { dashed: true }], ['is-walk', 'Walk', 'walk', { strong: true, dots: true }], ['is-cg', 'Conjugate gradients', 'cg']];
    const side = i => int(Math.sqrt(S[i].cells)), panel = i => {
      const r = S[i];
      mesh.textContent = `${side(i)} × ${side(i)}`;
      detail.innerHTML = `<h3>${int(r.cells)} cells</h3><p class="cf-verdict">matrix calls for one solve</p><dl>${item('is-walk', 'Walk', int(r.walk), true)}${item('is-cg', 'Conjugate gradients', int(r.cg))}${item('is-alt is-dashed', 'No pin, 1/x', int(r.free))}${item('is-pin', 'Pinned, built around it', int(r.around))}${item('is-pin is-dashed', 'Pinned, standard', int(r.pinned))}</dl>`
        + `<p>Simulated walk circuit: ${r.qubits} qubits, ${pct(r.error)} pressure error.</p><p>Loading the matrix takes ${int(r.callCx)} two-qubit gates in <strong>every</strong> call.</p>`;
    };
    const o = { series: all.map(([cls, name, key, extra]) => ({ cls, name, values: S.map(r => r[key]), ...extra })), count: S.length, selected: S.length - 1, left: 82, right: 176, top: 1e9, bottom: 1,
      ticks: [[1, '1'], [100, '100'], [1e4, '10,000'], [1e6, '1 million'], [1e8, '100 million']], title: 'cells in the mesh', tip: () => '',
      hover: i => panel(i), pick: i => { slider.value = i; panel(i); } };
    const draw = w => { o.marks = S.map((r, i) => [i, r.cells >= 1e6 ? '1M' : r.cells >= 1e4 ? `${Math.round(r.cells / 1000)}k` : int(r.cells)]).filter(([i]) => w > 520 || i % 2 === 0); chart(svg, $('[data-legend]', box), o); };
    slider.addEventListener('input', () => { o.selected = +slider.value; panel(o.selected); draw(svg.clientWidth); });
    panel(o.selected);
    onWidth(svg, draw);
  }

  /* 05: the run on ibm_kingston */
  function run(F) {
    const box = $('[data-cf-run]'), play = $('[data-play]', box), status = $('[data-status]', box), M = R.ibm, now = { step: 3 };
    /* the processor: rows of 16 qubits, joined by four link qubits between rows */
    const chip = $('[data-chip]', box), place = q => {
      const r = Math.floor(q / 20), c = q % 20;
      return c < 16 ? [8 + 20 * c, 10 + 36 * r] : [8 + 20 * ((r % 2 ? 1 : 3) + 4 * (c - 16)), 28 + 36 * r];
    };
    chip.setAttribute('viewBox', '0 0 316 272');
    const used = new Set(M.used), linked = new Set(M.edges.map(e => e.join()));
    const wires = [];
    for (let q = 0; q < M.chip; q++) {
      const r = Math.floor(q / 20), c = q % 20;
      if (c < 15) wires.push([q, q + 1]);
      if (c >= 16) { const col = (r % 2 ? 1 : 3) + 4 * (c - 16); wires.push([20 * r + col, q], [q, 20 * (r + 1) + col]); }
    }
    for (const on of [false, true]) for (const [a, b] of wires) if ((linked.has(`${a},${b}`) || linked.has(`${b},${a}`)) === on) {
      const [x1, y1] = place(a), [x2, y2] = place(b);
      chip.append(el('line', { class: `cf-chip-line${on ? ' is-used' : ''}`, x1, y1, x2, y2 }));
    }
    for (let q = 0; q < M.chip; q++) {
      const [cx, cy] = place(q), on = used.has(q);
      if (on) chip.append(el('circle', { class: 'cf-halo', cx, cy, r: 17 }));
      chip.append(el('circle', { class: `cf-chip-dot${on ? ' is-used' : ''}`, cx, cy, r: on ? 5.6 : 3.4 }));
    }
    /* 64 outcomes: the check bits choose the row, the red cell chooses the column */
    const shots = $('[data-shots]', box), dots = [], S = 30, top = 30;
    shots.setAttribute('viewBox', `0 0 ${8 * S + 62} ${8 * S + top}`);
    shots.append(el('text', { class: 'cf-svg-text', x: 62 + 4 * S, y: 12, 'text-anchor': 'middle' }, 'the eight red cells'), el('rect', { class: 'cf-shot-row', x: 62, y: top - 3, width: 8 * S, height: S, rx: 4 }),
      el('text', { class: 'cf-svg-text is-on', x: 0, y: top + S / 2 + 1 }, 'kept'), el('text', { class: 'cf-svg-text', x: 0, y: top + 4.6 * S }, 'thrown'), el('text', { class: 'cf-svg-text', x: 0, y: top + 4.6 * S + 16 }, 'away'));
    const halos = Array.from({ length: 8 }, (_, i) => el('circle', { class: 'cf-halo', cx: 62 + S * (i + .5), cy: top - 3 + S * .5, r: 0 }));
    shots.append(...halos);
    for (let i = 0; i < 64; i++) {
      const dot = el('circle', { class: `cf-shot${i < 8 ? ' is-kept' : ''}`, cx: 62 + S * (i % 8 + .5), cy: top - 3 + S * ((i / 8 | 0) + .5), r: 0 });
      dot.addEventListener('pointermove', e => showTip(e.clientX, e.clientY, () => `<b>${int(F.ibm.shots[now.step][i])}</b> shots, ${i < 8 ? 'kept' : 'thrown away'}`));
      dot.addEventListener('pointerleave', hideTip);
      dots.push(dot); shots.append(dot);
    }
    const largestShot = Math.max(...F.ibm.shots.flat());
    /* 4 x 4 pressure maps */
    const board = (svg, title) => {
      svg.setAttribute('viewBox', '0 0 160 184');
      svg.append(el('text', { class: 'cf-svg-text is-on', x: 0, y: 12 }, title));
      return Array.from({ length: 16 }, (_, i) => {
        const x = 40 * (i % 4), y = 24 + 40 * (3 - (i / 4 | 0)), rect = el('rect', { class: 'cf-cell', x: x + .75, y: y + .75, width: 38.5, height: 38.5, rx: 2 }), text = el('text', { class: 'cf-cell-value', x: x + 20, y: y + 20.5 });
        svg.append(rect, text);
        return v => { rect.setAttribute('fill', `rgb(${colour(v)})`); text.textContent = signed(v); text.style.fill = Math.abs(v) > .62 ? '#0b1c26' : ''; };
      });
    };
    const field = board($('[data-field]', box), 'measured'), exact = board($('[data-exact]', box), 'exact');
    F.ibm.exact.forEach((v, i) => exact[i](v));
    const pick = segmented(box, 'step', value => { halt(); set(+value); });
    function set(k) {
      now.step = k;
      const s = M.steps[k];
      pick(k);
      F.ibm.shots[k].forEach((v, i) => { const r = v ? Math.max(1, 14.5 * Math.sqrt(v / largestShot)) : 0; dots[i].setAttribute('r', r); halos[i]?.setAttribute('r', 2.4 * r); });
      F.ibm.after[k].forEach((v, i) => field[i](v));
      status.innerHTML = `<b>Correction ${k + 1} of 4</b> on ibm_kingston`;
      $('[data-shots-note]', box).innerHTML = `<b>${int(s.firstKept)}</b> of 4,000 shots pass here, and <b>${int(s.kept)}</b> of 16,000 in the whole correction.`;
      $('[data-field-note]', box).innerHTML = `<b>${pct(s.error)}</b> pressure error${k < 3 ? ', so another round follows.' : ' after the last correction.'}`;
      renewTip();
    }
    let timer = 0;
    const halt = () => { clearInterval(timer); timer = 0; play.textContent = 'Play the run'; };
    play.addEventListener('click', () => {
      if (timer) return halt();
      play.textContent = 'Pause'; set(0);
      timer = setInterval(() => { if (now.step < 3) set(now.step + 1); if (now.step >= 3) halt(); }, 1900);
    });
    set(3);
  }

  function errors() {
    const box = $('[data-cf-errors]'), svg = $('.cf-plot svg', box), detail = $('[data-detail]', box), caption = $('[data-caption]', box), M = R.ibm, H = R.refine['16'];
    const steps = key => [1, ...M.steps.map(s => s[key])], from1 = v => [1, ...v];
    const views = {
      ibm: { count: 5, selected: 4, top: 1, bottom: 1e-4, quantum: steps('error'), plain: steps('plain'), cg: steps('cg'), label: 'IBM machine',
        band: { cls: 'is-walk', name: 'Predicted range', values: M.steps.map(s => s.predicted), low: M.steps.map(s => s.best), high: M.steps.map(s => s.worst), from: 1, bandOnly: true },
        caption: 'Hardware, one run. The shaded range is what 10 emulated runs with that day’s calibration data predicted. The machine did worse than predicted, and I do not know which effect is responsible.' },
      helios: { count: 9, selected: 3, top: 1, bottom: 1e-7, quantum: from1(H.median), plain: from1(H.plain), cg: from1(H.cg), label: 'Quantum loop, emulated',
        caption: `Emulated, median of ${H.seeds} runs, with noise fitted to Quantinuum’s Helios-1E-lite emulator: ${H.qubits} qubits, ${H.cx} two-qubit gates, ${int(H.shots)} shots per circuit. No pressure solve has run on Quantinuum hardware.` } };
    let kind = 'ibm';
    const panel = i => {
      const v = views[kind], [q, plain, cg] = [v.quantum[i], v.plain[i], v.cg[i]];
      if (!i) { detail.innerHTML = '<h3>Before the first correction</h3><p>The loop starts from zero pressure everywhere, so the error is 100%.</p>'; return; }
      const words = kind === 'ibm' ? (i < 4 ? '<p>So far the machine is <strong>behind</strong> the same loop without the quantum step.</p>' : `<p>Only the fourth correction puts the machine <strong>ahead</strong> of the loop without the quantum step. If I redraw only the shots of that correction at random, it stays ahead in ${Math.round(100 * M.redrawn.ahead)}% of the draws. A second run could still end differently.</p><p>Conjugate gradients, the usual classical choice, is far ahead of both.</p>`)
        : `<p>The quantum loop is below conjugate gradients in ${H.beatsCg[i - 1] || 'none'} of ${H.seeds} runs.</p><p>An ordinary computer solves 16 cells at once, so this measures the circuit and is not a race.</p>`;
      detail.innerHTML = `<h3>Correction ${i}</h3><p class="cf-verdict">pressure error</p><dl>${item('is-walk', v.label, pct(q), true)}${item('is-plain', 'No quantum step', pct(plain))}${item('is-cg', 'Conjugate gradients', pct(cg))}</dl>${words}`;
    };
    const draw = () => {
      const v = views[kind];
      caption.textContent = v.caption;
      const o = v.chart ??= { count: v.count, selected: v.selected, top: v.top, bottom: v.bottom, ticks: percents(v.top, v.bottom), keys: true, left: kind === 'ibm' ? 58 : 76, right: 172, title: 'corrections',
        marks: Array.from({ length: v.count }, (_, i) => [i, i]), series: [...(v.band ? [v.band] : []), { cls: 'is-plain', name: 'No quantum step', values: v.plain }, { cls: 'is-cg', name: 'Conjugate gradients', values: v.cg }, { cls: 'is-walk', name: v.label, values: v.quantum, strong: true, dots: true }],
        tip: i => i ? `<b>Correction ${i}</b>${line('is-walk', v.label, pct(v.quantum[i]))}${v.band ? line('is-walk', 'Predicted median', pct(v.band.values[i - 1])) : ''}${line('is-plain', 'No quantum step', pct(v.plain[i]))}${line('is-cg', 'Conjugate gradients', pct(v.cg[i]))}` : '<b>Start</b><br>Error 100%',
        pick: panel };
      chart(svg, $('[data-legend]', box), o); panel(o.selected);
    };
    segmented(box, 'machine', value => { kind = value; draw(); });
    onWidth(svg, draw);
  }

  /* 06: 64 cells with the exact and the shortened circuits */
  function sixtyfour() {
    const box = $('[data-cf-sixtyfour]'), svg = $('.cf-plot svg', box), detail = $('[data-detail]', box), C = R.compression;
    const from1 = v => [1, ...v], variants = [['exact', 'Exact, 243 gates', 'is-walk is-dashed'], ['bnd_fitted', 'Per wall type, 127', 'is-alt'], ['wht_0.030', 'Walsh terms, 91', 'is-walk']];
    let noise = 'helios_1e_fit';
    const charts = {};
    const draw = () => {
      const N = C.noise[noise], value = (id, i) => from1(N[id].median)[i];
      const panel = i => {
        if (!i) { detail.innerHTML = '<h3>Before the first correction</h3><p>The loop starts from zero pressure, so the error is 100%.</p>'; return; }
        const end = noise === 'helios_1e_fit' ? `<p>After eight corrections the short circuits end below the loop without a quantum step in all ${C.seeds} runs. The exact circuit does so in ${N.exact.ahead}.</p>` : `<p>With harsher noise only the shortest circuit keeps up. It ends below the loop without a quantum step in ${N['wht_0.030'].ahead} of ${C.seeds} runs.</p>`;
        detail.innerHTML = `<h3>Correction ${i}</h3><p class="cf-verdict">median pressure error</p><dl>${variants.toReversed().map(([id, name, cls], k) => item(cls, name, pct(value(id, i)), !k)).join('')}${item('is-plain', 'No quantum step', pct(C.plain[i - 1]))}${item('is-cg', 'Conjugate gradients', pct(C.cg[i - 1]))}</dl>${end}`;
      };
      const o = charts[noise] ??= { count: 9, selected: 8, keys: true, top: 1, bottom: .003, ticks: [[1, '100%'], [.3, '30%'], [.1, '10%'], [.03, '3%'], [.01, '1%'], [.003, '0.3%']], left: 52, right: 162, title: 'corrections', marks: Array.from({ length: 9 }, (_, i) => [i, i]),
        series: [{ cls: 'is-plain', name: 'No quantum step', values: from1(C.plain) }, { cls: 'is-cg', name: 'Conjugate gradients', values: from1(C.cg) }, ...variants.map(([id, name, cls]) => ({ cls, name, values: from1(N[id].median), dashed: id === 'exact', strong: id === 'wht_0.030', dots: id === 'wht_0.030' }))],
        tip: i => i ? `<b>Correction ${i}</b>${variants.map(([id, name, cls]) => line(cls, name, pct(value(id, i)))).join('')}${line('is-plain', 'No quantum step', pct(C.plain[i - 1]))}${line('is-cg', 'Conjugate gradients', pct(C.cg[i - 1]))}` : '<b>Start</b><br>Error 100%', pick: panel };
      chart(svg, $('[data-legend]', box), o); panel(o.selected);
    };
    segmented(box, 'noise', value => { noise = value; draw(); });
    onWidth(svg, draw);
  }

  /* 07: the flow solver, and the single number with its interval */
  function loop() {
    const box = $('[data-cf-loop]'), svg = $('svg', box);
    let inner = '1';
    const draw = () => {
      const D = R.loop.inner[inner], names = [['is-plain', 'No quantum step', 'plain'], ['is-cg', 'Direct solve', 'exact'], ['is-walk', 'Noisy quantum step', 'helios']], text = v => v.toExponential(1).replace('e', ' × 10^').replace(/\^(-?)(\d+)/, (_, s, d) => (s ? '⁻' : '') + [...d].map(c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]).join(''));
      chart(svg, null, { count: 40, selected: 39, top: .2, bottom: 1e-6, left: 44, right: 10, title: 'flow steps', marks: [[0, 1], [9, 10], [19, 20], [29, 30], [39, 40]], ticks: [[.01, '10⁻²'], [1e-4, '10⁻⁴'], [1e-6, '10⁻⁶']],
        series: names.map(([cls, name, key]) => ({ cls, name, values: D[key], strong: key === 'plain', dashed: key === 'exact' })),
        tip: i => `<b>Flow step ${i + 1}</b>${names.toReversed().map(([cls, name, key]) => line(cls, name, text(D[key][i]))).join('')}` });
      svg.querySelectorAll('.c-name,.c-swatch').forEach(node => node.remove());
      $('[data-legend]', box).innerHTML = names.toReversed().map(([cls, name, key]) => `<span class="${cls}${key === 'exact' ? ' is-dashed' : ''}">${name}</span>`).join('');
    };
    segmented(box, 'inner', value => { inner = value; draw(); });
    onWidth(svg, draw);
  }
  function brackets() {
    const box = $('[data-cf-brackets]'), svg = $('svg', box), rows = R.moments;
    onWidth(svg, w => {
      const h = svg.clientHeight, bottom = h - 44, X = v => 6 + (w - 16) * Math.log(v / .6) / Math.log(15 / .6), gap = (bottom - 26) / rows.length;
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.replaceChildren();
      [[1, '1'], [2, '2'], [5, '5'], [10, '10']].forEach(([v, t]) => svg.append(el('line', { class: 'c-grid', x1: X(v), x2: X(v), y1: 20, y2: bottom }), el('text', { class: 'c-tick', x: X(v), y: bottom + 18, 'text-anchor': 'middle' }, t)));
      svg.append(el('line', { class: 'c-axis', x1: X(1), x2: X(1), y1: 16, y2: bottom, 'stroke-width': 1.5 }), el('text', { class: 'c-name', x: X(1), y: 10, 'text-anchor': 'middle' }, 'exact'), el('text', { class: 'c-title', x: w / 2, y: h - 6, 'text-anchor': 'middle' }, 'estimate ÷ exact value'));
      rows.forEach((r, i) => {
        const y = 24 + gap * (i + .5), now = r.group.startsWith('Version 3'), g = el('g', { class: now ? 'is-walk' : 'is-pin' });
        g.append(el('line', { class: 'c-range', x1: X(r.low), x2: X(r.high), y1: y, y2: y }), el('circle', { class: 'c-dot', cx: X(r.estimate), cy: y, r: 5.5 }), el('rect', { x: 0, y: y - gap / 2, width: w, height: gap, fill: 'transparent' }));
        g.addEventListener('pointermove', e => showTip(e.clientX, e.clientY, `<b>${now ? 'Walk version' : 'First version'}</b><br>${r.label}<br>estimate <b>${r.estimate.toFixed(2)}</b>, interval ${r.low.toFixed(2)} to ${r.high.toFixed(1 + (r.high < 2))}`));
        g.addEventListener('pointerleave', hideTip);
        svg.append(g);
      });
    });
  }

  for (const figure of [calls, errors, sixtyfour, loop, brackets]) figure();
  /* the page itself keeps the clicks that come before a figure works (script at its top): make them now */
  const ready = names => {
    const boxes = names.map(name => $(`[data-cf-${name}]`));
    boxes.forEach(box => box.setAttribute('data-ready', ''));
    window.cfEarly?.filter(button => boxes.some(box => box.contains(button))).forEach(button => button.click());
  };
  ready(['errors', 'sixtyfour', 'loop']);
  fetch(home.dataset.cfFields).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(F => { for (const figure of [cover, response, pin, spectrum, walk, run]) figure(F); ready(['cover', 'response', 'pin', 'walk', 'run']); })
    .catch(e => { console.error('Quantum CFD figures:', e); document.documentElement.classList.add('cf-offline'); });
})();
