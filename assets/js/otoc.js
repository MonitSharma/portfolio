/* Interactive figures for the OTOC project page.
   Data: assets/data/otoc/otoc-results.json, built by scripts/build_otoc_results.py
   from the research repository's raw results. */
(async () => {
  const body = document.querySelector('[data-otoc-src]');
  if (!body) return;
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs = {}, text) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const fmt = (v, d = 3) => (v < 0 ? '−' : '') + Math.abs(v).toFixed(d);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  let data;
  try {
    data = await (await fetch(body.dataset.otocSrc)).json();
  } catch (e) {
    body.classList.add('is-offline');
    return;
  }

  /* Tooltip */
  const tip = document.createElement('div');
  tip.className = 'otoc-tip';
  tip.hidden = true;
  document.body.append(tip);
  const show = (e, html) => {
    tip.innerHTML = html; tip.hidden = false;
    const r = tip.getBoundingClientRect();
    let x, y;
    if (e.type === 'focus') { const b = e.target.getBoundingClientRect(); x = b.right + 8; y = b.top - 4; }
    else { x = e.clientX + 14; y = e.clientY + 14; }
    if (x + r.width > innerWidth - 8) x = Math.max(8, x - r.width - 28);
    if (y + r.height > innerHeight - 8) y = Math.max(8, y - r.height - 28);
    tip.style.transform = `translate(${x}px,${y}px)`;
  };
  const hide = () => { tip.hidden = true; };
  const hover = (node, html) => {
    node.addEventListener('pointermove', e => show(e, html()));
    node.addEventListener('pointerleave', hide);
    node.addEventListener('focus', e => show(e, html()));
    node.addEventListener('blur', hide);
  };
  addEventListener('scroll', hide, { passive: true });

  function toggle(group, attr, onChange) {
    const buttons = [...group.querySelectorAll('button')];
    buttons.forEach(b => b.addEventListener('click', () => {
      buttons.forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      onChange(b.dataset[attr]);
    }));
  }
  const size = svg => {
    const w = Math.max(300, svg.clientWidth || 700), h = Math.max(220, svg.clientHeight || 320);
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.replaceChildren();
    return [w, h];
  };

  const sci = v => { const [m, e] = v.toExponential(1).split('e'); return `${m} × 10${String(+e).replace('-', '⁻').replace(/\d/g, d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d])}`; };
  const niceStep = span => { const p = 10 ** Math.floor(Math.log10(span / 4)); return [1, 2, 5, 10].map(k => k * p).find(k => span / k <= 5); };

  /* Hero: which 20 of 30 qubits each rule keeps ----------------------------- */
  const hero = document.querySelector('[data-otoc-cores]');
  if (hero) {
    const svg = hero.querySelector('svg');
    const caption = hero.querySelector('[data-cores-caption]');
    const BUTTERFLY = 16;
    const pos = s => { const r = Math.floor(s / 6), c = s % 6; return [30 + (r % 2 === 0 ? c : 5 - c) * 60, 30 + r * 60]; };
    const names = { influence: 'Influence score', distance: 'Nearest to the probe', random: 'Random choice' };
    let rule = 'influence', probe = 9;
    for (let r = 0; r < 5; r++) svg.append(el('line', { x1: 30, x2: 330, y1: 30 + r * 60, y2: 30 + r * 60, class: 'g-bond' }));
    for (let c = 0; c < 6; c++) svg.append(el('line', { x1: 30 + c * 60, x2: 30 + c * 60, y1: 30, y2: 270, class: 'g-bond' }));
    const nodes = [];
    for (let q = 0; q < 30; q++) {
      const [x, y] = pos(q);
      const g = el('g', { class: 'g-node', tabindex: 0, role: 'button', transform: `translate(${x} ${y})` });
      g.append(el('circle', { r: 19, class: 'g-dot' }), el('text', { y: 4, 'text-anchor': 'middle', class: 'g-label' }, q));
      const pick = () => { probe = q; paint(); };
      g.addEventListener('click', pick);
      g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
      svg.append(g); nodes.push(g);
    }
    function paint() {
      const set = data.cores[rule], run = set.circuits[probe], kept = new Set(run.core);
      nodes.forEach((g, q) => {
        const role = q === probe ? 'probe' : q === BUTTERFLY ? 'butterfly' : kept.has(q) ? 'core' : 'bath';
        g.setAttribute('class', `g-node is-${role}`);
        g.setAttribute('aria-label', `Qubit ${q}: ${{ probe: 'probe', butterfly: 'butterfly', core: 'kept quantum', bath: 'classical bath' }[role]}. Make it the probe.`);
      });
      caption.innerHTML = `<b>${names[rule]}: corr² ${set.corr2.toFixed(2)}</b> over all 30 probes. Probe ${probe}: exact ${fmt(data.p4_exact[probe], 4)}, estimate ${fmt(run.v, 4)}. Select a qubit to move the probe.`;
    }
    toggle(hero.querySelector('.otoc-toggle'), 'rule', r => { rule = r; paint(); });
    paint();
  }

  /* 40-qubit Willow circuits -------------------------------------------------- */
  const willow = document.querySelector('[data-otoc-willow]');
  if (willow) {
    const svg = willow.querySelector('svg');
    const note = willow.querySelector('[data-willow-note]');
    const text = {
      first: d => `<b>First order, 29-qubit core: SNR ${d.snr.toFixed(2)}</b> over ${d.n} circuits. The reference is exact.`,
      second: d => `<b>Second order, off-diagonal, 29-qubit core: SNR ${d.snr.toFixed(2)}</b> over ${d.n} circuits; the paper reports 8.20. The reference is Google’s classical estimate. Predictions are about 8% too large, which SNR does not see.`,
    };
    let order = 'second';
    const draw = () => {
      const d = data.willow[order], pts = d.points;
      const [W, H] = size(svg);
      const m = { l: 46, r: 12, t: 22, b: 36 };
      const vals = pts.flatMap(p => p[2] === null ? [p[1]] : [p[1], p[2]]).map(v => v * 1e3);
      let lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
      const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
      const cw = (W - m.l - m.r) / pts.length;
      const px = i => m.l + (i + 0.5) * cw;
      const py = v => m.t + (hi - v * 1e3) / (hi - lo) * (H - m.t - m.b);
      const step = niceStep(hi - lo);
      for (let k = Math.ceil(lo / step); k * step <= hi; k++) {
        const y = py(k * step / 1e3);
        svg.append(el('line', { x1: m.l, x2: W - m.r, y1: y, y2: y, class: k === 0 ? 'c-zero' : 'c-grid' }));
        svg.append(el('text', { x: m.l - 8, y: y + 4, 'text-anchor': 'end', class: 'c-tick' }, fmt(k * step, 0)));
      }
      svg.append(el('text', { x: 4, y: 11, class: 'c-axis' }, 'OTOC (×10⁻³)'));
      svg.append(el('path', { d: pts.map((p, i) => `${i ? 'L' : 'M'}${px(p[0]).toFixed(1)} ${py(p[1]).toFixed(1)}`).join(''), class: 'w-ref' }));
      for (const [i, ref, est] of pts) {
        const g = el('g', { class: 'w-col', tabindex: 0 });
        g.append(el('rect', { x: px(i) - cw / 2, y: m.t, width: cw, height: H - m.t - m.b, class: 'c-hit' }));
        g.append(el('circle', { cx: px(i), cy: py(ref), r: 2.2, class: 'w-refdot' }));
        if (est !== null) g.append(el('circle', { cx: px(i), cy: py(est), r: W < 480 ? 3.6 : 5, class: 'w-dot' }));
        hover(g, () => `<strong>Circuit ${i}</strong><br>Reference ${fmt(ref * 1e3, 2)} × 10⁻³<br>${est === null ? 'Not run yet' : `This work ${fmt(est * 1e3, 2)} × 10⁻³`}`);
        if (i % 10 === 0) svg.append(el('text', { x: px(i), y: H - m.b + 16, 'text-anchor': 'middle', class: 'c-tick' }, i));
        svg.append(g);
      }
      svg.append(el('text', { x: (m.l + W - m.r) / 2, y: H - 3, 'text-anchor': 'middle', class: 'c-axis' }, 'circuit'));
      note.innerHTML = text[order](d);
    };
    toggle(willow.querySelector('.otoc-toggle'), 'order', o => { order = o; draw(); });
    draw();
    new ResizeObserver(draw).observe(svg);
  }

  /* Square estimate-versus-exact plot, shared by the two figures below -------- */
  function parity(svg, pts, { kind, scale = 1, unit = '', range, label }) {
    const [W, H] = size(svg);
    const m = { l: 50, r: 12, t: 12, b: 38 };
    let [lo, hi] = range || [Math.min(0, ...pts.flatMap(p => [p[1], p[2]])) * scale, Math.max(0, ...pts.flatMap(p => [p[1], p[2]])) * scale];
    const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    const side = Math.min(W - m.l - m.r, H - m.t - m.b);
    const ox = m.l + (W - m.l - m.r - side) / 2;
    const px = v => ox + (v - lo) / (hi - lo) * side;
    const py = v => m.t + side - (v - lo) / (hi - lo) * side;
    const step = niceStep(hi - lo), dec = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
    svg.append(el('rect', { x: ox, y: m.t, width: side, height: side, class: 'p-frame' }));
    for (let k = Math.ceil(lo / step); k * step <= hi; k++) {
      const t = k * step;
      svg.append(el('line', { x1: px(t), x2: px(t), y1: m.t, y2: m.t + side, class: 'c-grid' }));
      svg.append(el('line', { x1: ox, x2: ox + side, y1: py(t), y2: py(t), class: 'c-grid' }));
      svg.append(el('text', { x: px(t), y: m.t + side + 15, 'text-anchor': 'middle', class: 'c-tick' }, fmt(t, dec)));
      svg.append(el('text', { x: ox - 6, y: py(t) + 4, 'text-anchor': 'end', class: 'c-tick' }, fmt(t, dec)));
    }
    svg.append(el('line', { x1: px(lo), y1: py(lo), x2: px(hi), y2: py(hi), class: 'p-diag' }));
    svg.append(el('text', { x: ox + side / 2, y: m.t + side + 32, 'text-anchor': 'middle', class: 'c-axis' }, `exact OTOC${unit}`));
    svg.append(el('text', { x: ox - 40, y: m.t + side / 2, 'text-anchor': 'middle', class: 'c-axis', transform: `rotate(-90 ${ox - 40} ${m.t + side / 2})` }, 'estimate'));
    for (const [i, x, y] of pts) {
      const dot = el('circle', { cx: px(x * scale), cy: py(y * scale), r: 5.5, class: `p-dot is-${kind}`, tabindex: 0 });
      hover(dot, () => `<strong>${label} ${i}</strong><br>Exact ${fmt(x * scale, scale > 1 ? 2 : 4)}${unit && ' × 10⁻³'}<br>Estimate ${fmt(y * scale, scale > 1 ? 2 : 4)}${unit && ' × 10⁻³'}`);
      svg.append(dot);
    }
  }

  /* Core-selection rule ------------------------------------------------------- */
  const ruleFig = document.querySelector('[data-otoc-rule]');
  if (ruleFig) {
    const svg = ruleFig.querySelector('svg');
    const note = ruleFig.querySelector('[data-rule-note]');
    const all = Object.values(data.core_rule).flatMap(d => d.points.flatMap(p => [p[1], p[2]])).map(v => v * 1e3);
    const range = [Math.min(...all), Math.max(...all)];
    let rule = 'sum';
    const draw = () => {
      const d = data.core_rule[rule];
      parity(svg, d.points, { kind: rule === 'sum' ? 'ccs' : 'mps', scale: 1e3, unit: ' (×10⁻³)', range, label: 'Circuit' });
      note.innerHTML = `<b>${rule === 'sum' ? 'Sum over all paths' : 'Strongest single path'}: SNR ${d.snr.toFixed(1)}, RMSE ${sci(d.rmse)}</b>. First order, 40 qubits, 28-qubit core. The same ${d.n} circuits for both rules; ten of them were used to choose the rule.`;
    };
    toggle(ruleFig.querySelector('.otoc-toggle'), 'rule', r => { rule = r; draw(); });
    draw();
    new ResizeObserver(draw).observe(svg);
  }

  /* Methods on circuits with known answers ------------------------------------ */
  const cal = document.querySelector('[data-otoc-cal]');
  if (cal) {
    const list = cal.querySelector('[data-cal-list]');
    const svg = cal.querySelector('[data-parity]');
    const note = cal.querySelector('[data-parity-note]');
    const rows = data.calibration;
    let current = 0;
    const draw = () => {
      const r = rows[current];
      parity(svg, r.points, { kind: r.kind, label: 'Probe qubit' });
      note.innerHTML = `<b>${esc(r.method)}</b> on the ${esc(r.circuit)}: corr² ${r.corr2.toFixed(2)}, slope ${r.slope.toFixed(2)}, over ${r.n} circuits. A slope below 1 means the values were shrunk.`;
    };
    list.innerHTML = rows.map((r, i) => `<button type="button" class="cal-row" data-i="${i}">
        <span class="cal-label"><b>${esc(r.method)}</b><small>${esc(r.circuit)} · ${r.n} circuits</small></span>
        <span class="cal-track"><i class="is-${r.kind}" style="width:${(r.corr2 * 100).toFixed(1)}%"></i></span>
        <span class="cal-value">${r.corr2.toFixed(2)}</span></button>`).join('') +
      '<p class="cal-scale">corr² against exact values · select a row to plot it</p>';
    const buttons = [...list.querySelectorAll('button')];
    const select = i => {
      current = i;
      buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
      draw();
    };
    buttons.forEach((b, i) => b.addEventListener('click', () => select(i)));
    select(0);
    new ResizeObserver(draw).observe(svg);
  }
})();
