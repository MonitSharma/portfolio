/* Interactive figures for the fidelity-wall research log.
   Data: assets/data/fidelity-wall/fidelity-wall.json, built by
   scripts/build_fidelity_wall_data.py from the benchmark repository's archived artifacts. */
(async () => {
  const root = document.querySelector('[data-fw-src]');
  if (!root) return;
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs = {}, text) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const $ = (s, r = root) => r.querySelector(s);
  const $$ = (s, r = root) => [...r.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = v => Math.round(v).toLocaleString('en-US');
  const SUP = d => String(d).replace(/-/g, '⁻').replace(/\d/g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]);
  // Number from its log10, as HTML (10<sup>−k</sup>) or plain text (10⁻ᵏ).
  const pow = (lg, html = true, digits = 1) => {
    const e = Math.floor(lg), m = 10 ** (lg - e);
    const ex = html ? `10<sup>${e < 0 ? '−' : ''}${Math.abs(e)}</sup>` : `10${SUP(e)}`;
    return m.toFixed(digits) === (1).toFixed(digits) ? ex : `${m.toFixed(digits)} × ${ex}`;
  };
  const fmtF = (lg, html = true) => (lg > -2 ? (10 ** lg).toFixed(lg > -1 ? 2 : 3) : pow(lg, html));
  const press = (btns, on, attr = 'aria-pressed') => btns.forEach(b => b.setAttribute(attr, String(b === on)));
  const median = a => {
    if (!a.length) return null;
    const s = [...a].sort((x, y) => x - y), h = s.length >> 1;
    return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
  };
  const family = m => (/QAOA/.test(m) ? 'qaoa' : /VQE/.test(m) ? 'vqe' : 'qe');
  const NAMES = { MDKP: 'Knapsack', MIS: 'Independent set', QAP: 'Assignment', MSP: 'Market share' };
  const tickLabel = v => (v >= 1e6 ? `${v / 1e6}M` : v >= 1000 ? `${v / 1000}k` : String(v));
  const decades = (lo, hi) => Array.from({ length: hi - lo + 1 }, (_, i) => 10 ** (lo + i));
  const observe = (node, fn) => { fn(); new ResizeObserver(() => fn()).observe(node); };

  let data;
  try {
    data = await (await fetch(root.dataset.fwSrc)).json();
  } catch (e) {
    root.classList.add('is-offline');
    return;
  }
  const WALL = data.wall.gates;
  const EPS0 = 3e-3;
  // The paper's wall is 770 gates at the median Heron r2 error; scale it for other errors.
  const wallAt = eps => (eps === EPS0 ? WALL : WALL * Math.log(1 - EPS0) / Math.log(1 - eps));
  const lgF = (n, eps = EPS0) => n * Math.log10(1 - eps);
  const shareText = lg => (lg >= -2 ? `${(10 ** lg * 100).toFixed(lg >= -1 ? 0 : 1)}%` : `1 in ${lg > -6 ? num(10 ** -lg) : pow(-lg)}`);

  /* Tooltip */
  const tip = document.createElement('div');
  tip.className = 'fw-tip';
  tip.hidden = true;
  document.body.append(tip);
  const show = (e, html) => {
    tip.innerHTML = html;
    tip.hidden = false;
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX || r.left + r.width / 2, y = e.clientY || r.top;
    const w = tip.offsetWidth;
    tip.style.transform = `translate(${Math.min(Math.max(8, x - w / 2), innerWidth - w - 8)}px, ${Math.max(8, y - tip.offsetHeight - 14)}px)`;
  };
  const hide = () => { tip.hidden = true; };

  /* 00 Signal into noise ------------------------------------------------------- */
  const scope = $('[data-fw-scope]');
  if (scope) {
    const grid = $('[data-shots]', scope);
    // A fixed, irregular shuffle: cell k turns on when F exceeds its rank.
    let seed = 20261218;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
    const order = Array.from({ length: 400 }, (_, i) => [rnd(), i]).sort((a, b) => a[0] - b[0]).map(p => p[1]);
    const rank = new Array(400);
    order.forEach((cell, k) => { rank[cell] = (k + 0.5) / 400; });
    const cells = rank.map(r => {
      const c = document.createElement('i');
      c.dataset.rank = r;
      grid.append(c);
      return c;
    });
    const range = $('[data-gates]', scope);
    const svg = $('[data-strip]', scope);
    const note = $('[data-scope-note]', scope);
    const R = { gates: $('[data-r-gates]', scope), f: $('[data-r-f]', scope), share: $('[data-r-share]', scope), runs: $('[data-r-runs]', scope) };
    const MIN = Number(range.min), MAX = Number(range.max);
    let eps = EPS0;
    const roundN = n => (n < 100 ? Math.round(n) : Number(n.toPrecision(2)));
    const drawStrip = () => {
      svg.replaceChildren();
      const W = svg.clientWidth || 800, P = 8;
      const x = lg => P + ((lg - MIN) / (MAX - MIN)) * (W - 2 * P);
      const n = 10 ** Number(range.value);
      const rows = ['MDKP', 'MIS', 'QAP', 'MSP'];
      svg.append(el('line', { class: 's-axis', x1: P, x2: W - P, y1: 46, y2: 46 }));
      decades(1, 5).forEach(v => {
        svg.append(el('line', { class: 's-axis', x1: x(Math.log10(v)), x2: x(Math.log10(v)), y1: 46, y2: 50 }));
        svg.append(el('text', { class: 's-label', x: x(Math.log10(v)), y: 61, 'text-anchor': 'middle' }, tickLabel(v)));
      });
      data.runs.forEach(r => {
        const y0 = 4 + rows.indexOf(r.p) * 10;
        svg.append(el('line', { class: `s-tick p-${r.p}${r.g < n ? ' is-dim' : ''}`, x1: x(Math.log10(r.g)), x2: x(Math.log10(r.g)), y1: y0, y2: y0 + 7 }));
      });
      const xw = x(Math.log10(Math.min(wallAt(eps), 10 ** MAX)));
      svg.append(el('line', { class: 's-wall', x1: xw, x2: xw, y1: -6, y2: 50 }));
      svg.append(el('text', { class: 's-wall-label', x: xw + 5, y: -1, 'text-anchor': xw > W - 110 ? 'end' : 'start', dx: xw > W - 110 ? -10 : 0 }, `wall ≈ ${num(roundN(wallAt(eps)))}`));
      const xc = x(Number(range.value));
      svg.append(el('line', { class: 's-cursor', x1: xc, x2: xc, y1: 0, y2: 46 }));
    };
    const update = () => {
      const n = 10 ** Number(range.value);
      const lg = lgF(n, eps), F = 10 ** lg, past = n > wallAt(eps);
      cells.forEach(c => c.classList.toggle('on', Number(c.dataset.rank) < F));
      R.gates.textContent = num(roundN(n));
      R.f.innerHTML = fmtF(lg);
      R.f.className = past ? 'is-past' : 'is-ok';
      R.share.innerHTML = shareText(lg);
      R.runs.textContent = `${data.runs.filter(r => r.g >= n).length} / ${data.runs.length}`;
      const onCells = Math.round(F * 400);
      const key = '<span style="color:#7ea3f2">knapsack</span>, <span style="color:#e3a43b">independent set</span>, <span style="color:#ff7347">assignment</span>, <span style="color:#a68cf0">market share</span>';
      note.innerHTML = (past
        ? (onCells >= 1 ? `<b>Past the wall.</b> About ${onCells} of 400 shots still come from the circuit; the rest is noise a coin could produce.` : '<b>Past the wall.</b> Fewer than one shot in 400 carries anything from the circuit.')
        : `<b>Inside the wall.</b> About ${onCells} of 400 shots come from the circuit.`) +
        ` Drag along the strip; each tick is an archived run (${key}). Toy model: a shot is either from the ideal circuit, with probability F = (1 − ε)<sup>n</sup>, or uniform noise.`;
      drawStrip();
    };
    $$('[data-eps]', scope).forEach(b => b.addEventListener('click', () => {
      eps = Number(b.dataset.eps);
      press($$('[data-eps]', scope), b);
      update();
    }));
    range.addEventListener('input', update);
    observe(svg, update);
  }

  /* 01 Every run, against the wall -------------------------------------------- */
  const runsFig = $('[data-fw-runs]');
  if (runsFig) {
    const METHODS = ['VQE', 'CVaR-VQE', 'QAOA', 'MA-QAOA', 'WS-QAOA', 'PCE', 'QRAO'];
    const on = new Set(METHODS);
    const RAND = { MDKP: 22.7, MIS: 33.3 };
    const svg = $('svg', runsFig), note = $('[data-runs-note]', runsFig), card = $('[data-run-card]', runsFig);
    const methodsBox = $('[data-methods]', runsFig);
    let problem = 'MDKP', pinned = null;
    methodsBox.innerHTML = METHODS.map(m => `<button type="button" aria-pressed="true" data-m="${m}" style="--c:var(--${family(m)})"><i></i>${m}</button>`).join('');
    const renderCard = r => {
      if (!r) { card.innerHTML = '<p class="k">Click a dot</p><p>Pick any run to see its details.</p>'; return; }
      const lg = lgF(r.g), past = r.g > WALL;
      const outcome = r.ok ? (r.gap != null ? `gap ${r.gap}%` : 'feasible') : 'no feasible answer';
      card.innerHTML = `<p class="k">${esc(NAMES[r.p])} · ${esc(r.i)}</p><h3>${esc(r.m)}</h3>
        <dl><div><dt>Backend</dt><dd>ibm_${esc(r.b)}</dd></div><div><dt>Two-qubit gates</dt><dd>${num(r.g)}</dd></div>
        <div><dt>F<sub>est</sub></dt><dd>${fmtF(lg)}</dd></div><div><dt>Shots with signal</dt><dd>${shareText(lg)}</dd></div>
        <div><dt>Hardware result</dt><dd>${outcome}</dd></div></dl>
        <p class="fw-dist${past ? '' : ' is-in'}">${past
          ? `<b>${num(r.g - WALL)}</b> gates past the wall. Cutting <b>${(100 * (1 - WALL / r.g)).toFixed(r.g < 1e4 ? 1 : 2)}%</b> of them would bring it back.`
          : `Inside the wall with <b>${num(WALL - r.g)}</b> gates to spare.`}</p>`;
    };
    const draw = () => {
      svg.replaceChildren();
      const W = Math.max(300, svg.clientWidth || 700), H = Math.max(280, svg.clientHeight || 360);
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      const narrow = W < 520;
      const all = data.runs.filter(r => r.p === problem);
      const runs = all.filter(r => on.has(r.m));
      const L = narrow ? 34 : 44, R = W - 8, T = 24, LANE = 30, B = H - 30;
      const lo = Math.floor(Math.log10(Math.min(...all.map(r => r.g)))), hi = Math.ceil(Math.log10(Math.max(...all.map(r => r.g))));
      const x = g => L + ((Math.log10(g) - lo) / (hi - lo)) * (R - L);
      const gaps = all.filter(r => r.ok && r.gap != null).map(r => r.gap);
      const yMax = gaps.length ? Math.max(40, Math.ceil(Math.max(...gaps, RAND[problem] || 0) / 10) * 10) : 50;
      const plotB = B - LANE - 8;
      const y = v => plotB - (v / yMax) * (plotB - T);
      const xw = x(WALL);
      svg.append(el('rect', { class: 'c-zone', x: L, y: T, width: Math.max(0, xw - L), height: B - T }));
      for (let v = 0; v <= yMax; v += yMax > 60 ? 20 : 10) {
        svg.append(el('line', { class: 'c-grid', x1: L, x2: R, y1: y(v), y2: y(v) }));
        svg.append(el('text', { class: 'c-tick', x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }, `${v}%`));
      }
      svg.append(el('rect', { class: 'c-lane', x: L, y: B - LANE, width: R - L, height: LANE }));
      svg.append(el('line', { class: 'c-grid', x1: L, x2: R, y1: B - LANE, y2: B - LANE }));
      svg.append(el('text', { class: 'c-tick', x: R - 4, y: B - LANE + 12, 'text-anchor': 'end' }, 'no feasible answer'));
      decades(lo, hi).forEach(v => {
        svg.append(el('line', { class: 'c-grid', x1: x(v), x2: x(v), y1: T, y2: B }));
        svg.append(el('text', { class: 'c-tick', x: x(v), y: B + 15, 'text-anchor': 'middle' }, tickLabel(v)));
      });
      svg.append(el('text', { class: 'c-tick', x: L, y: T - 8 }, 'optimality gap'));
      svg.append(el('text', { class: 'c-tick', x: R, y: B + 28, 'text-anchor': 'end' }, 'two-qubit gates (log)'));
      if (RAND[problem]) {
        svg.append(el('line', { class: 'c-rand', x1: L, x2: R, y1: y(RAND[problem]), y2: y(RAND[problem]) }));
        svg.append(el('text', { class: 'c-rand-label', x: xw + 8, y: y(RAND[problem]) - 5 }, 'uniform random'));
      }
      svg.append(el('line', { class: 'c-wall', x1: xw, x2: xw, y1: T - 4, y2: B }));
      svg.append(el('text', { class: 'c-wall-label', x: xw + 5, y: T + 10 }, 'wall'));
      if (!gaps.length) {
        svg.append(el('text', { class: 'c-axis', x: (xw + R) / 2, y: (T + plotB) / 2, 'text-anchor': 'middle' }, 'No feasible assignment, ever'));
      }
      runs.forEach((r, k) => {
        const inf = !(r.ok && r.gap != null);
        const cy = inf ? B - LANE / 2 + 4 + ((k * 31) % 9) - 4 : y(r.gap);
        const d = el('circle', { class: `c-dot f-${family(r.m)}${inf ? ' is-inf' : ''}${r === pinned ? ' is-pinned' : ''}`, cx: x(r.g), cy, r: narrow ? 4.5 : 5.5, tabindex: 0, role: 'button', 'aria-label': `${r.i} ${r.m}, ${r.g} gates` });
        const html = `<strong>${esc(r.i)} · ${esc(r.m)}</strong><br>${num(r.g)} gates · ${r.ok && r.gap != null ? `gap ${r.gap}%` : 'no feasible answer'}`;
        d.addEventListener('pointerenter', e => show(e, html));
        d.addEventListener('pointerleave', hide);
        const pin = () => { pinned = r; renderCard(r); draw(); };
        d.addEventListener('click', pin);
        d.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pin(); } });
        svg.append(d);
      });
      const ok = a => a.filter(r => r.ok && r.gap != null);
      const inside = runs.filter(r => r.g <= WALL), past = runs.filter(r => r.g > WALL);
      const med = a => { const m = median(ok(a).map(r => r.gap)); return m == null ? '' : ` (median gap ${m.toFixed(1)}%)`; };
      note.innerHTML = `<b>${runs.length} of ${all.length} runs shown.</b> Inside the wall, ${ok(inside).length} of ${inside.length} were feasible${med(inside)}. Past it, ${ok(past).length} of ${past.length}${med(past)}.` +
        (RAND[problem] ? ' The dashed line is the median of a matched uniform-random control for the QAOA runs.' : '');
    };
    const pickDefault = () => {
      const all = data.runs.filter(r => r.p === problem && on.has(r.m));
      const past = all.filter(r => r.g > WALL).sort((a, b) => a.g - b.g);
      pinned = past[0] || all[0] || null;
      renderCard(pinned);
    };
    $$('[data-problem]', runsFig).forEach(b => b.addEventListener('click', () => {
      problem = b.dataset.problem;
      press($$('[data-problem]', runsFig), b);
      hide(); pickDefault(); draw();
    }));
    $$('[data-m]', methodsBox).forEach(b => b.addEventListener('click', () => {
      const m = b.dataset.m;
      if (on.has(m) && on.size > 1) on.delete(m); else on.add(m);
      b.setAttribute('aria-pressed', String(on.has(m)));
      if (pinned && !on.has(pinned.m)) pickDefault();
      draw();
    }));
    pickDefault();
    observe(svg, draw);
  }

  /* 02 Where the gates go ----------------------------------------------------- */
  const anat = $('[data-fw-anatomy]');
  const ORDER = ['MIS', 'MDKP', 'MSP', 'QAP'];
  const rowsA = ORDER.map(p => (data.anatomy || []).find(a => a.p === p)).filter(Boolean);
  if (anat && rowsA.length) {
    let cur = rowsA[0], comp = 'hist', removed = 0;
    const tabs = $('[data-a-problem]', anat);
    tabs.innerHTML = rowsA.map((a, i) => `<button type="button" data-ap="${a.p}" aria-pressed="${i === 0}">${NAMES[a.p]}</button>`).join('');
    const bar = $('[data-a-bar]', anat), scale = $('[data-a-scale]', anat);
    const route = $('[data-a-route]', anat), routeOut = $('[data-a-route-out]', anat);
    const verdict = $('[data-a-verdict]', anat);
    const update = () => {
      const c = cur.c[comp];
      const prob = c.k * cur.logical, routeG = (c.g - prob) * (1 - removed), total = prob + routeG; // c.g - prob = 3 × SWAPs, ±1
      const max = Math.max(...Object.values(cur.c).map(v => v.g)) * 1.04;
      $('.seg-problem', bar).style.width = `${(prob / max) * 100}%`;
      $('.seg-route', bar).style.width = `${(routeG / max) * 100}%`;
      $('.fw-bar-wall', bar).style.left = `${(WALL / max) * 100}%`;
      scale.innerHTML = `<span style="left:0">0</span><span style="left:50%">${num(max / 2)}</span><span style="left:100%">${num(max)}</span>`;
      routeOut.textContent = `${Math.round(removed * 100)}%`;
      $('[data-a-prob]', anat).textContent = num(prob);
      $('[data-a-route-g]', anat).textContent = num(routeG);
      $('[data-a-total]', anat).textContent = num(total);
      $('[data-a-f]', anat).innerHTML = fmtF(lgF(total));
      const share = Math.round(((c.g - prob) / c.g) * 100);
      const need = (c.g - WALL) / (c.g - prob);
      let html, ok = false;
      if (total <= WALL) {
        ok = true;
        html = `<b>Under the wall.</b> ${num(total)} gates leaves an estimated fidelity of ${fmtF(lgF(total))}. For this circuit, better routing alone would get it across.`;
      } else if (prob <= WALL) {
        html = `<b>A compiler problem.</b> ${share}% of the gates are routing. Removing about <b>${Math.ceil(need * 100)}%</b> of the SWAPs would bring this circuit under the wall. The pilot did not get there: its best compile was ${num(Math.min(...data.pilot.filter(t => t.i === cur.i).map(t => Math.min(t.sabre, t.ai))))} gates (section 05).`;
      } else {
        html = `<b>A formulation problem.</b> Even with every SWAP gone, the problem itself needs <b>${num(prob)}</b> gates, ${(prob / WALL).toFixed(1)}× the wall${c.k === 2 ? ` (${num(cur.logical)} with native ZZ gates)` : ''}. No compiler can fix that. It needs fewer interactions or fewer variables: phase 3.`;
      }
      verdict.innerHTML = `${NAMES[cur.p]} ${esc(cur.i)}, ${cur.q} qubits, QAOA depth ${cur.depth}. ` + html;
      verdict.classList.toggle('is-ok', ok);
    };
    $$('[data-ap]', anat).forEach(b => b.addEventListener('click', () => {
      cur = rowsA.find(a => a.p === b.dataset.ap);
      press($$('[data-ap]', anat), b);
      update();
    }));
    $$('[data-comp]', anat).forEach(b => b.addEventListener('click', () => {
      comp = b.dataset.comp;
      press($$('[data-comp]', anat), b);
      update();
    }));
    route.addEventListener('input', () => { removed = Number(route.value) / 100; update(); });
    update();

    // The floor ladder
    const ladder = $('[data-fw-ladder] svg');
    if (ladder) {
      const draw = () => {
        ladder.replaceChildren();
        const W = Math.max(300, ladder.clientWidth || 700), RH = 40, T = 22;
        const H = T + rowsA.length * RH + 34;
        ladder.setAttribute('viewBox', `0 0 ${W} ${H}`);
        const narrow = W < 520;
        const L = narrow ? 84 : 190, R = W - 16, lo = 2, hi = 5;
        const x = g => L + ((Math.log10(g) - lo) / (hi - lo)) * (R - L);
        const B = T + rowsA.length * RH;
        ladder.append(el('rect', { class: 'c-zone', x: L, y: T - 6, width: x(WALL) - L, height: B - T + 6 }));
        decades(lo, hi).forEach(v => {
          ladder.append(el('line', { class: 'c-grid', x1: x(v), x2: x(v), y1: T - 6, y2: B }));
          ladder.append(el('text', { class: 'c-tick', x: x(v), y: B + 16, 'text-anchor': 'middle' }, tickLabel(v)));
        });
        ladder.append(el('line', { class: 'c-wall', x1: x(WALL), x2: x(WALL), y1: T - 16, y2: B }));
        ladder.append(el('text', { class: 'c-wall-label', x: x(WALL) + 5, y: T - 8 }, 'wall'));
        rowsA.forEach((a, i) => {
          const cy = T + i * RH + RH / 2 + 4, floor = a.logical, run = a.c.hist.g, okk = floor <= WALL;
          ladder.append(el('text', { class: 'l-row', x: 0, y: cy + 4 }, narrow ? NAMES[a.p].replace('Independent set', 'Indep. set').replace('Market share', 'Market') : `${NAMES[a.p]} · ${a.q} qubits`));
          ladder.append(el('line', { class: 'l-line', x1: x(floor), x2: x(run), y1: cy, y2: cy }));
          ladder.append(el('circle', { class: 'l-asrun', cx: x(run), cy, r: 5 }));
          ladder.append(el('circle', { class: `l-floor ${okk ? 'is-ok' : 'is-past'}`, cx: x(floor), cy, r: 6 }));
          const label = `${num(floor)}${okk ? '' : ` · ${(floor / WALL).toFixed(1)}×`}`;
          ladder.append(el('text', { class: 'l-val', x: x(floor), y: cy - 11, 'text-anchor': 'middle', fill: okk ? 'var(--signal)' : 'var(--wall)' }, label));
        });
        ladder.append(el('text', { class: 'c-tick', x: R, y: B + 31, 'text-anchor': 'end' }, narrow ? 'filled: floor · ring: as run' : 'filled: floor, one gate per interaction · ring: as run'));
      };
      observe(ladder, draw);
    }
  }

  /* 03 Why assignment never came back feasible -------------------------------- */
  const qap = $('[data-fw-qap]');
  if (qap) {
    const board = $('[data-board]', qap), status = $('[data-board-status]', qap);
    const nIn = $('[data-n]', qap), oddsSvg = $('[data-odds] svg', qap);
    const SAMPLES = 5e4;
    let n = 10, draws = 0, valid = 0;
    const lgFact = k => { let s = 0; for (let i = 2; i <= k; i++) s += Math.log10(i); return s; };
    const randBits = () => Array.from({ length: n * n }, () => Math.random() < 0.5);
    const check = bits => {
      const badR = [], badC = [];
      for (let i = 0; i < n; i++) {
        let r = 0, c = 0;
        for (let j = 0; j < n; j++) { r += bits[i * n + j]; c += bits[j * n + i]; }
        if (r !== 1) badR.push(i);
        if (c !== 1) badC.push(i);
      }
      return { ok: !badR.length && !badC.length, badR, badC };
    };
    const paint = (bits, cls = 'on', chk = null) => {
      board.style.gridTemplateColumns = `repeat(${n},1fr)`;
      board.replaceChildren(...bits.map((b, k) => {
        const c = document.createElement('i');
        if (b) c.className = chk && !chk.ok && (chk.badR.includes(Math.floor(k / n)) || chk.badC.includes(k % n)) ? 'bad' : cls;
        return c;
      }));
    };
    const showValid = () => {
      const perm = Array.from({ length: n }, (_, i) => i);
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
      const bits = Array(n * n).fill(false);
      perm.forEach((j, i) => { bits[i * n + j] = true; });
      paint(bits, 'hint');
      status.innerHTML = `A valid answer: one 1 in every row and every column. There are ${num(Math.round(10 ** lgFact(n)))} of them among 2<sup>${n * n}</sup> bitstrings.`;
    };
    const tally = () => `<br>So far: <b>${num(valid)}</b> valid out of <b>${num(draws)}</b> random draws.`;
    $('[data-draw]', qap).addEventListener('click', () => {
      const bits = randBits(), chk = check(bits);
      draws++; if (chk.ok) valid++;
      paint(bits, 'on', chk);
      status.innerHTML = (chk.ok ? '<b>Valid!</b> A real assignment.' : `<b>Not valid:</b> ${chk.badR.length} of ${n} rows and ${chk.badC.length} of ${n} columns break the one-per-line rule.`) + tally();
    });
    $('[data-draw-many]', qap).addEventListener('click', () => {
      let last, chk;
      for (let t = 0; t < 10000; t++) { last = randBits(); chk = check(last); draws++; if (chk.ok) valid++; }
      paint(last, 'on', chk);
      status.innerHTML = 'The last of 10,000 draws is shown.' + tally();
    });
    const drawOdds = () => {
      const lgFrac = lgFact(n) - n * n * Math.log10(2);
      oddsSvg.replaceChildren();
      const W = oddsSvg.clientWidth || 500, MAXL = 36, x = l => (l / MAXL) * W;
      const need = -lgFrac, okk = need <= Math.log10(SAMPLES);
      oddsSvg.append(el('rect', { class: 'o-track', x: 0, y: 14, width: W, height: 20, rx: 3 }));
      oddsSvg.append(el('rect', { class: `o-need${okk ? ' is-ok' : ''}`, x: 0, y: 14, width: Math.max(2, x(need)), height: 20, rx: 3 }));
      const end = x(need) > W - 120;
      oddsSvg.append(el('text', { class: 'o-label', x: end ? x(need) : x(need) + 6, y: 9, 'text-anchor': end ? 'end' : 'start' }, `≈ ${pow(need, false, 0)} draws`));
      const xh = x(Math.log10(SAMPLES));
      oddsSvg.append(el('line', { class: 'o-have', x1: xh, x2: xh, y1: 10, y2: 40 }));
      oddsSvg.append(el('text', { class: 'o-tick', x: xh, y: 52, 'text-anchor': 'middle' }, 'one run'));
      [0, 12, 24, 36].forEach(l => oddsSvg.append(el('text', { class: 'o-tick', x: x(l), y: 68, 'text-anchor': l === 0 ? 'start' : l === 36 ? 'end' : 'middle' }, l === 0 ? '1' : `10${SUP(l)}`)));
    };
    const update = () => {
      n = Number(nIn.value);
      draws = 0; valid = 0;
      $('[data-n-out]', qap).textContent = n;
      const lgValid = lgFact(n), lgFrac = lgValid - n * n * Math.log10(2);
      $('[data-q-qubits]', qap).textContent = n * n;
      $('[data-q-valid]', qap).innerHTML = lgValid < 9 ? num(Math.round(10 ** lgValid)) : pow(lgValid);
      $('[data-q-frac]', qap).innerHTML = lgFrac > -3 ? `${(10 ** lgFrac * 100).toFixed(1)}%` : `1 in ${pow(-lgFrac)}`;
      const m = Math.ceil(lgValid / Math.log10(2));
      const denseValid = 10 ** (lgValid - m * Math.log10(2));
      $('[data-q-note]', qap).innerHTML = `The benchmark’s assignment instances have n = 10 and 12, so a random sampler, and a noisy circuit close to one, essentially never lands on a valid answer. A denser encoding that numbers the permutations directly needs only <b>${m} qubits</b> instead of ${n * n}, and ${(denseValid * 100).toFixed(0)}% of its bitstrings are valid. The catch is that its cost function picks up many-body terms, which cost gates of their own. Section 10 avoids that catch by decoding each shot classically instead of writing the cost as a circuit.`;
      drawOdds();
      showValid();
    };
    nIn.addEventListener('input', update);
    update();
    new ResizeObserver(drawOdds).observe(oddsSvg);
  }

  /* 04 Roadmap ---------------------------------------------------------------- */
  const road = $('[data-fw-road]');
  if (road) {
    const PHASES = [
      { k: 'Phase 1 · done', t: 'Baseline', p: 'The archived hardware runs from the benchmark, scored with one fidelity proxy and a matched random control. Everything later is measured against this.', d: [['Goal', 'A fixed scoreboard'], ['Scored by', 'Two-qubit gates, F<sub>est</sub>, feasibility and optimality gap'], ['Status', 'Done: 252 runs, published in QST 2026']] },
      { k: 'Phase 2 · done', t: 'AI at the circuit level', p: 'Learned routing and synthesis, starting with IBM’s reinforcement-learning transpiler passes, on circuits whose problem gates already fit under the wall. The savings were real but small: one of six circuits crossed the wall by compilation alone.', d: [['Goal', 'Move circuits from just past the wall to just inside it'], ['Scored by', 'Two-qubit gates and F<sub>est</sub> on the same backend'], ['Status', 'Done on six circuits, section 05']] },
      { k: 'Phase 3 · first pass done', t: 'AI at the formulation level', p: 'Dropping slack qubits took two knapsack circuits under the wall. A language model then proposed 13 penalty formulas over three rounds, with evolution tuning each one. The best cut the average gap from 8.4% to 1.4%, but evolution on a generic formula did about as well.', d: [['Goal', 'Lower the floor: fewer interactions, fewer variables'], ['Scored by', 'Exact solves of each QUBO on sealed test instances'], ['Status', 'Knapsack and assignment done, sections 05, 06, 08 and 10. Hardware check in section 09']] },
      { k: 'Phase 4 · first estimates', t: 'Fault-tolerant extension', p: 'Estimated what the same circuits cost on error-corrected machines. The smaller circuits stay cheaper there, but even one QAOA layer is beyond the logical gates demonstrated so far.', d: [['Goal', 'Know which instances become runnable with error correction'], ['Scored by', 'T gates, physical qubits and time per shot'], ['Status', 'Estimates done, section 11. No search for lower T-counts yet']] },
      { k: 'Phase 5 · two problems done', t: 'More problems', p: 'Assignment and independent set now use decoders that turn any bitstring into a valid answer. That fixes feasibility. It has not shown a reason to use a quantum circuit.', d: [['Goal', 'Check that the methods generalise'], ['Scored by', 'Gap to the best known answer, against random bits through the same decoder'], ['Status', 'Done for assignment and independent set, section 10. Market share still to do']] },
    ];
    const panel = $('[data-phase-panel]', road);
    const btns = $$('[data-phase]', road);
    const select = i => {
      const ph = PHASES[i];
      press(btns, btns[i], 'aria-selected');
      panel.innerHTML = `<div><p class="k">${ph.k}</p><h3>${ph.t}</h3><p>${ph.p}</p></div><dl>${ph.d.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>`;
    };
    btns.forEach((b, i) => {
      b.addEventListener('click', () => select(i));
      b.addEventListener('keydown', e => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          const j = (i + (e.key === 'ArrowRight' ? 1 : btns.length - 1)) % btns.length;
          btns[j].focus(); select(j);
        }
      });
    });
    select(4);
  }

  /* 05 What moved the wall ----------------------------------------------------- */
  const LABEL = t => `${NAMES[t.p]} ${t.i}`;
  const pilotFig = $('[data-fw-pilot]');
  if (pilotFig && data.pilot.length) {
    const svg = $('svg', pilotFig);
    const draw = () => {
      svg.replaceChildren();
      const W = Math.max(300, svg.clientWidth || 800), narrow = W < 620, RH = narrow ? 58 : 48, T = 24;
      const L = narrow ? 8 : 210, R = W - 22, B = T + data.pilot.length * RH, lo = Math.log10(40), hi = Math.log10(6000);
      svg.setAttribute('viewBox', `0 0 ${W} ${B + 36}`);
      const x = g => L + ((Math.log10(g) - lo) / (hi - lo)) * (R - L);
      svg.append(el('rect', { class: 'c-zone', x: L, y: T - 6, width: x(WALL) - L, height: B - T + 6 }));
      [100, 1000].forEach(v => {
        svg.append(el('line', { class: 'c-grid', x1: x(v), x2: x(v), y1: T - 6, y2: B }));
        svg.append(el('text', { class: 'c-tick', x: x(v), y: B + 16, 'text-anchor': 'middle' }, tickLabel(v)));
      });
      svg.append(el('line', { class: 'c-wall', x1: x(WALL), x2: x(WALL), y1: T - 16, y2: B }));
      svg.append(el('text', { class: 'c-wall-label', x: x(WALL) + 5, y: T - 9 }, 'wall'));
      svg.append(el('text', { class: 'c-tick', x: R, y: B + 31, 'text-anchor': 'end' }, 'two-qubit gates (log)'));
      data.pilot.forEach((t, i) => {
        const cy = T + i * RH + RH / 2 + (narrow ? 10 : 2);
        svg.append(el('text', { class: 'l-row', x: narrow ? L : 0, y: narrow ? cy - 20 : cy - 1 }, LABEL(t)));
        svg.append(el('text', { class: 'c-tick', x: narrow ? R : 0, y: narrow ? cy - 20 : cy + 14, 'text-anchor': narrow ? 'end' : 'start' }, `${t.m}, ${t.q} qubits`));
        const pts = [['paper', t.paper, 'As run in the paper'], ['sabre', t.sabre, 'Best of 6 SABRE seeds'], ['ai', t.ai, 'IBM’s AI transpiler'], ['design', t.design, t.slackfree ? 'No slack qubits' : 'Gates reordered']].filter(p => p[1]);
        const gs = pts.map(p => p[1]);
        svg.append(el('line', { class: 'l-line', x1: x(Math.min(...gs)), x2: x(Math.max(...gs)), y1: cy, y2: cy }));
        pts.forEach(([k, g, name]) => {
          // Compilers often land within a few gates of each other: SABRE sits above the line, AI below.
          const px = x(g), shape = k === 'sabre'
            ? el('rect', { class: `m-${k}`, x: px - 5, y: cy - 13, width: 10, height: 10 })
            : k === 'ai' ? el('path', { class: `m-${k}`, d: `M${px} ${cy + 1}L${px + 7} ${cy + 8}L${px} ${cy + 15}L${px - 7} ${cy + 8}Z` })
            : el('circle', { class: `m-${k}`, cx: px, cy, r: k === 'design' ? 7 : 5.5 });
          shape.setAttribute('tabindex', 0);
          shape.setAttribute('aria-label', `${LABEL(t)}, ${name}: ${g} gates`);
          const on = e => show(e, `<strong>${esc(LABEL(t))}</strong><br>${name}: ${num(g)} gates · F<sub>est</sub> ${fmtF(lgF(g))}`);
          ['pointerenter', 'focus'].forEach(ev => shape.addEventListener(ev, on));
          ['pointerleave', 'blur'].forEach(ev => shape.addEventListener(ev, hide));
          svg.append(shape);
        });
        if (t.slackfree) svg.append(el('text', { class: 'l-val', x: x(t.design) + 13, y: cy + (narrow ? 17 : -8), fill: 'var(--signal)' }, `${num(t.design)} gates`));
      });
    };
    observe(svg, draw);
    $('[data-pilot-table]').innerHTML = '<thead><tr><th scope="col">Circuit</th><th scope="col">Paper</th><th scope="col">Default compile</th><th scope="col">SABRE, best of 6</th><th scope="col">AI transpiler</th><th scope="col">Changed circuit</th></tr></thead><tbody>' +
      data.pilot.map(t => `<tr><th scope="row">${esc(LABEL(t))} · ${esc(t.m)}</th>${[t.paper, t.preset, t.sabre, t.ai, t.design].map(g => `<td${g && g <= WALL ? ' class="is-in"' : ''}>${g ? num(g) : '–'}</td>`).join('')}</tr>`).join('') + '</tbody>';
  }

  /* 06 What dropping slack costs ----------------------------------------------- */
  const blindFig = $('[data-fw-blind]');
  if (blindFig && data.blind.length) {
    const rows = [...data.blind].sort((a, b) => a.n - b.n), box = $('[data-blind-rows]', blindFig);
    const maxQ = Math.max(...rows.map(r => r.slack)), maxG = 10;
    const draw = key => {
      box.innerHTML = rows.map(r => `<div role="listitem"><b>${esc(r.i)}</b>
        <span class="b-q"><i class="q-need" style="width:${(r.n / maxQ) * 100}%"></i><i class="q-slack" style="width:${((r.slack - r.n) / maxQ) * 100}%"></i></span><span class="b-n">${r.slack} → ${r.n}</span>
        <span class="b-g"><i style="width:${(r[key] / maxG) * 100}%"></i></span><span class="b-n">${r[key] === 0 ? 'exact' : `${r[key].toFixed(1)}%`}</span></div>`).join('');
      const g = rows.map(r => r[key]), exact = g.filter(v => v === 0).length;
      $('[data-blind-note]', blindFig).innerHTML = `<b>Median gap ${median(g).toFixed(1)}%, worst ${Math.max(...g).toFixed(1)}%.</b> ` +
        (key === 'five' ? `${exact} of ${g.length} instances are solved exactly, with weights that never saw them.` : 'A single frozen setting is not enough. Trying five and keeping the best feasible answer is what makes it work.');
      $('[data-blind-note]', blindFig).classList.toggle('is-ok', key === 'five');
    };
    $$('[data-set]', blindFig).forEach(b => b.addEventListener('click', () => { press($$('[data-set]', blindFig), b); draw(b.dataset.set); }));
    draw('five');
  }

  /* 07 Does the circuit earn its keep? ------------------------------------------ */
  const bars = (box, rows, max, fmt) => {
    box.innerHTML = rows.map(([name, v, cls]) => `<div class="${cls}"><span>${name}</span><b>${fmt(v)}</b><i><u style="width:${(v / max) * 100}%"></u></i></div>`).join('');
  };
  const trainFig = $('[data-fw-training]');
  if (trainFig) {
    const t = data.training;
    bars($('[data-train-rows]', trainFig), [
      ['Untrained, 160 parameters', t.su2_none, 'is-ref'],
      ['160 parameters, COBYLA', t.su2_cobyla, 'is-quantum'], ['160 parameters, SPSA', t.su2_spsa, 'is-quantum'],
      ['20 parameters, COBYLA', t.product_cobyla, 'is-classical'], ['20 parameters, SPSA', t.product_spsa, 'is-classical'],
    ], 1, v => `${Math.round(v * 100)}%`);
  }
  const sampFig = $('[data-fw-samplers]');
  if (sampFig) {
    const S = { cz: ['Entangled circuit', 'is-quantum'], markov1: ['Classical, correlated bits (A)', 'is-classical'], markov2: ['Classical, correlated bits (B)', 'is-classical'], indep: ['Independent bits', 'is-classical'], indep2: ['Independent bits, equal size', 'is-classical'] };
    const draw = key => {
      const get = k => data.samplers.rows.find(r => r.k === k)[key];
      bars($('[data-sampler-rows]', sampFig), [...Object.entries(S).map(([k, [n, c]]) => [n, get(k), c]), ['Uniform random', data.samplers.uniform, 'is-ref']], 12, v => `${v.toFixed(1)}%`);
      $('[data-sampler-note]', sampFig).innerHTML = key === 'superpos'
        ? 'The entangled circuit and classical sampler A differ by 0.13 points, within the uncertainty (95% interval: 0.36 better to 0.10 worse).'
        : 'From random starts the entangled circuit is clearly ahead, but every sampler does worse than it would from superposition.';
    };
    $$('[data-start]', sampFig).forEach(b => b.addEventListener('click', () => { press($$('[data-start]', sampFig), b); draw(b.dataset.start); }));
    draw('superpos');
  }

  /* 08 Searching for a better formulation --------------------------------------- */
  const searchFig = $('[data-fw-search]');
  if (searchFig) {
    const N = { retuned: ['Pilot formula, retuned', 'is-ref'], greedy: ['Classical greedy', 'is-ref'], evolved: ['Evolution alone', 'is-classical'], agent: ['Language model + evolution', 'is-agent'] };
    const NOTE = {
      test: 'Language model against evolution alone: 0.26 points better, 95% interval 0.63 better to 0.10 worse. Too close to call.',
      tight: '20 of the 180, the kind of instance the pilot failed on: ten constraints, each with room for a quarter of the items’ total weight.',
      real: 'A small, secondary check. Evolution alone found no feasible answer for pb4, which alone adds 8.3 points to its mean; the language model’s formula beat it on 10 of 12.',
    };
    const draw = key => {
      const S = data.search[key], ks = Object.keys(N);
      bars($('[data-search-rows]', searchFig), ks.map(k => [N[k][0] + (S[k].bad ? ` <small>${S[k].bad} with no feasible answer</small>` : ''), S[k].gap, N[k][1]]), Math.max(...ks.map(k => S[k].gap)), v => `${v.toFixed(1)}%`);
      $('[data-search-note]', searchFig).textContent = NOTE[key];
    };
    $$('[data-split]', searchFig).forEach(b => b.addEventListener('click', () => { press($$('[data-split]', searchFig), b); draw(b.dataset.split); }));
    draw('test');
  }

  /* 09 On the hardware ----------------------------------------------------------- */
  const mirrorFig = $('[data-fw-mirror]');
  if (mirrorFig) {
    const M = data.hardware.mirror, pc = v => (v ? `${(v * 100).toFixed(0)}%` : `0 of ${num(data.hardware.shots)}`), s = v => v / data.hardware.shots;
    bars($('[data-mirror-rows]', mirrorFig), [
      ['116 qubits, with slack: nothing run', s(M.slack116.readout), 'is-ref'], ['116 qubits, with slack: circuit and inverse', s(M.slack116.circuit), 'is-wall'],
      ['20 qubits, no slack: nothing run', s(M.noslack20.readout), 'is-ref'], ['20 qubits, no slack: circuit and inverse', s(M.noslack20.circuit), 'is-agent'],
    ], 1, pc);
  }
  const hwFig = $('[data-fw-hw]');
  if (hwFig) {
    const draw = key => {
      const H = data.hardware.samplers[key];
      bars($('[data-hw-rows]', hwFig), [['Uniform random', H.uniform, 'is-ref'], ['57 two-qubit gates', H.g57, 'is-quantum'], ['19 two-qubit gates', H.g19, 'is-quantum'], ['No two-qubit gates', H.g0, 'is-classical']], 8, v => `${v.toFixed(1)}%`);
    };
    $$('[data-hw]', hwFig).forEach(b => b.addEventListener('click', () => { press($$('[data-hw]', hwFig), b); draw(b.dataset.hw); }));
    draw('pb5');
  }

  /* 10 Assignment, always valid --------------------------------------------------- */
  const asgFig = $('[data-fw-assign]');
  if (asgFig) {
    const A = data.assignment, avg = k => A.reduce((s, r) => s + r[k], 0) / A.length;
    bars($('[data-assign-rows]', asgFig), [['Random bits, same decoder', avg('uniform'), 'is-ref'], ['Trained, entangled', avg('cz'), 'is-quantum'], ['Trained, no entanglement', avg('product'), 'is-classical']], 40, v => `${v.toFixed(0)}%`);
    $('[data-assign-table]').innerHTML = '<thead><tr><th scope="col">Instance</th><th scope="col">Random bits</th><th scope="col">Entangled</th><th scope="col">No entanglement</th></tr></thead><tbody>' +
      A.map(r => `<tr><th scope="row">${esc(r.i)}</th>${['uniform', 'cz', 'product'].map(k => `<td>${r[k].toFixed(1)}%</td>`).join('')}</tr>`).join('') + '</tbody>';
  }

  /* 11 On error-corrected machines ------------------------------------------------- */
  const ftFig = $('[data-fw-ft]');
  if (ftFig) {
    const svg = $('svg', ftFig), rows = [...data.ft].sort((a, b) => b.slack.e3[0] - a.slack.e3[0]);
    const kq = v => `${num(v / 1000)}k`, sec = v => `${v < 1 ? v.toFixed(2) : v.toFixed(1)} s`;
    let rate = 'e3';
    const draw = () => {
      svg.replaceChildren();
      const W = Math.max(280, svg.clientWidth || 800), RH = 30, T = 8, L = 52, R = W - 48, B = T + rows.length * RH;
      const lo = Math.log10(3000), hi = Math.log10(400000), x = v => L + ((Math.log10(v) - lo) / (hi - lo)) * (R - L);
      svg.setAttribute('viewBox', `0 0 ${W} ${B + 38}`);
      [10000, 100000].forEach(v => {
        svg.append(el('line', { class: 'c-grid', x1: x(v), x2: x(v), y1: T, y2: B }));
        svg.append(el('text', { class: 'c-tick', x: x(v), y: B + 16, 'text-anchor': 'middle' }, tickLabel(v)));
      });
      svg.append(el('text', { class: 'c-tick', x: R, y: B + 33, 'text-anchor': 'end' }, 'physical qubits (log)'));
      rows.forEach((r, i) => {
        const cy = T + i * RH + RH / 2, a = r.slack[rate], b = r.none[rate];
        svg.append(el('text', { class: 'l-row', x: 0, y: cy + 4 }, r.i));
        svg.append(el('line', { class: 'l-line', x1: x(b[0]), x2: x(a[0]), y1: cy, y2: cy }));
        [['m-paper', a, r.slack.t, 'With slack'], ['m-design', b, r.none.t, 'No slack']].forEach(([cls, v, tg, name]) => {
          const c = el('circle', { class: cls, cx: x(v[0]), cy, r: 6, tabindex: 0, 'aria-label': `${r.i}, ${name}: ${num(v[0])} physical qubits` });
          const on = e => show(e, `<strong>${esc(r.i)} · ${name}</strong><br>${num(v[0])} physical qubits<br>${num(tg)} T gates · ${sec(v[1])} per shot`);
          ['pointerenter', 'focus'].forEach(ev => c.addEventListener(ev, on));
          ['pointerleave', 'blur'].forEach(ev => c.addEventListener(ev, hide));
          svg.append(c);
        });
        svg.append(el('text', { class: 'c-tick', x: x(b[0]) - 11, y: cy + 4, 'text-anchor': 'end' }, kq(b[0])));
        svg.append(el('text', { class: 'c-tick', x: x(a[0]) + 11, y: cy + 4 }, kq(a[0])));
      });
    };
    $$('[data-rate]', ftFig).forEach(b => b.addEventListener('click', () => { press($$('[data-rate]', ftFig), b); rate = b.dataset.rate; draw(); }));
    observe(svg, draw);
    $('[data-ft-table]').innerHTML = '<thead><tr><th scope="col">Instance</th><th scope="col">T gates, slack</th><th scope="col">No slack</th><th scope="col">Qubits, slack</th><th scope="col">No slack</th><th scope="col">Time per shot, slack</th><th scope="col">No slack</th></tr></thead><tbody>' +
      rows.map(r => `<tr><th scope="row">${esc(r.i)}</th>${[num(r.slack.t), num(r.none.t), num(r.slack.e3[0]), num(r.none.e3[0]), sec(r.slack.e3[1]), sec(r.none.e3[1])].map(v => `<td>${v}</td>`).join('')}</tr>`).join('') + '</tbody>';
  }
})();
