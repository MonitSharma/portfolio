/* Interactive figures for the Shor project page: equal-budget comparison,
   construction path, matched ablations and architecture runtimes.
   Values come from the revised paper’s Tables 5–8 and Section 6. */
(() => {
  const source = document.querySelector('[data-shor-results]');
  if (!source) return;
  const data = JSON.parse(source.textContent);
  const scSource = document.querySelector('[data-shor-cuts]');
  const scData = scSource ? JSON.parse(scSource.textContent) : null;
  const NS = 'http://www.w3.org/2000/svg';

  /* 0. Cover hero stats toggle (Paper vs + Shor Cuts) -------------------- */
  const coverMode = document.querySelector('[data-cover-mode]');
  if (coverMode) {
    const btns = [...coverMode.querySelectorAll('button')];
    const panels = [...document.querySelectorAll('[data-cover-stats]')];
    const findings = [...document.querySelectorAll('[data-cover-finding]')];
    btns.forEach(b => b.addEventListener('click', () => {
      const mode = b.dataset.mode;
      btns.forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      panels.forEach(p => { p.hidden = p.dataset.coverStats !== mode; });
      findings.forEach(f => { f.hidden = f.dataset.coverFinding !== mode; });
    }));
  }

  const el = (tag, attrs = {}, text) => {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const html = (tag, attrs = {}, text) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const billions = v => `${(v / 1e9).toFixed(2)}B`;
  const pct = v => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v).toFixed(1)}%`;
  const int = v => Math.round(v).toLocaleString('en-US');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* One shared tooltip ---------------------------------------------------- */
  const tip = html('div', { class: 'shor-tip', role: 'status', 'aria-live': 'polite' });
  tip.hidden = true;
  document.body.append(tip);
  function showTip(event, content) {
    tip.innerHTML = content;
    tip.hidden = false;
    const r = tip.getBoundingClientRect();
    const pt = event.touches ? event.touches[0] : event;
    let x = (pt.clientX ?? 0) + 14;
    let y = (pt.clientY ?? 0) + 14;
    if (event.type === 'focus') {
      const b = event.target.getBoundingClientRect();
      x = b.right + 8; y = b.top;
    }
    if (x + r.width > innerWidth - 8) x = Math.max(8, x - r.width - 28);
    if (y + r.height > innerHeight - 8) y = Math.max(8, y - r.height - 28);
    tip.style.transform = `translate(${x}px, ${y}px)`;
  }
  const hideTip = () => { tip.hidden = true; };
  function hover(node, content) {
    node.addEventListener('pointermove', e => showTip(e, content()));
    node.addEventListener('pointerleave', hideTip);
    node.addEventListener('focus', e => showTip(e, content()));
    node.addEventListener('blur', hideTip);
  }
  addEventListener('scroll', hideTip, { passive: true });

  function segmented(container, options, initial, onChange) {
    container.replaceChildren();
    const buttons = options.map(([value, label]) => {
      const b = html('button', { type: 'button', 'aria-pressed': String(value === initial) }, label);
      b.dataset.value = value;
      b.addEventListener('click', () => {
        buttons.forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        onChange(value);
      });
      container.append(b);
      return b;
    });
    return buttons;
  }

  /* 1. Equal-budget comparison ------------------------------------------- */
  const budget = document.querySelector('[data-budget-chart]');
  if (budget) {
    const svg = budget.querySelector('svg');
    const detail = budget.querySelector('[data-budget-detail]');
    const showPath = budget.querySelector('[data-show-path]');
    const showSC = budget.querySelector('[data-show-shor-cuts]');
    const scRegimeBox = budget.querySelector('[data-sc-regime]');
    const scLegendItems = [...budget.querySelectorAll('[data-sc-legend]')];
    const comparators = {
      best: { label: 'Retuned serial reference', note: 'Each qubit cap gets the cheapest serial setting with applicable arithmetic refinements.' },
      strict: { label: 'Expanded serial model', note: 'The paper reports this sensitivity check at 1,450, 2,050 and 2,998 qubits.' },
      published: { label: 'Published configuration', note: 'Gidney’s published parameters counted by our benchmark at 1,435 qubits. This is a fixed starting point.' },
    };
    const rows = data.equal_budget;
    const featured = rows.filter(r => r.label);
    const published = data.published;
    let comparator = 'best';
    let scRegime = 'fips';
    let selected = featured.at(-1);
    let selectedSC = null;

    const circuitName = row => row.name || (row.k === 1 ? 'Single-prime circuit' : row.k + '-prime sharing');
    const parameters = row => 's = ' + row.s + ', k = ' + row.k;
    const refFor = row => {
      if (comparator === 'published') return [published.benchmark.tfact, (row.tfact / published.benchmark.tfact - 1) * 100];
      if (comparator === 'strict') return [row.strict_ref, row.change_strict];
      return [row.ref, row.change_best];
    };

    segmented(budget.querySelector('[data-comparator]'), Object.entries(comparators).map(([k, v]) => [k, v.label]), comparator, value => {
      comparator = value;
      draw();
    });
    showPath.addEventListener('change', () => {
      if (!showPath.checked && !selected.label) selected = featured.at(-1);
      draw();
    });
    if (showSC && scData) {
      showSC.addEventListener('change', () => {
        const on = showSC.checked;
        if (scRegimeBox) scRegimeBox.hidden = !on;
        scLegendItems.forEach(el => { el.hidden = !on; });
        if (!on) selectedSC = null;
        draw();
      });
      if (scRegimeBox) {
        scRegimeBox.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
          scRegime = b.dataset.regime;
          scRegimeBox.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
          selectedSC = null;
          draw();
        }));
      }
    }

    function describeSC(row) {
      const regLabel = scRegime === 'fips' ? 'FIPS 186-5 (m = 1016)' : 'General RSA-2048 (m = 1024)';
      const origGain = row.orig_tfact ? pct((row.tfact / row.orig_tfact - 1) * 100) : 'New re-optimized';
      detail.innerHTML = `
        <p class="shor-detail-kicker is-sc-kicker">+ Shor Cuts (Dec 2026) · ${esc(regLabel)}</p>
        <h4>${esc(row.kind === 'reoptimized' ? 'Re-optimized ' : '')}${row.k}-prime sharing <span>s = ${row.s}, k = ${row.k} · ${row.shots.toFixed(2)} shots</span></h4>
        <dl>
          <div><dt>Logical qubits</dt><dd>${int(row.qubits)}</dd></div>
          <div><dt>Toffolis / factoring</dt><dd>${(row.tfact / 1e9).toFixed(4)}B</dd></div>
          <div><dt>Surface Code</dt><dd>${row.sc_days < 1 ? (row.sc_days * 24).toFixed(1) + ' h' : row.sc_days.toFixed(2) + ' d'}</dd></div>
          <div><dt>vs. Nov paper</dt><dd class="is-sc-better">${esc(origGain)}</dd></div>
        </dl>
        <p>N_PHI = 18 phase-gradient oracle + multilog post-processing. Surface Code footprint: ${int(row.sc_phys_q)} physical qubits · LDPC-Cat: ${row.cat_days < 1 ? (row.cat_days * 24).toFixed(1) + ' h' : row.cat_days.toFixed(2) + ' d'}.</p>`;
    }

    function describe(row) {
      const c = comparators[comparator];
      const [ref, change] = refFor(row);
      const noReference = comparator === 'best'
        ? 'No serial setting fits this qubit cap.'
        : 'The paper gives no expanded-model estimate at this cap.';
      detail.innerHTML = `
        <p class="shor-detail-kicker">${row.label ? 'Point ' + row.label + ' · ' : ''}Table 5 benchmark</p>
        <h4>${esc(circuitName(row))} <span>${parameters(row)}</span></h4>
        <dl>
          <div><dt>Logical qubits</dt><dd>${int(row.qubits)}</dd></div>
          <div><dt>Toffolis / factoring</dt><dd>${(row.tfact / 1e9).toFixed(4)}B</dd></div>
          <div><dt>95% CI half-width</dt><dd>±${(row.ci / 1e9).toFixed(4)}B</dd></div>
          <div><dt>${esc(c.label)}</dt><dd>${ref ? billions(ref) : '—'}</dd></div>
          <div><dt>Change</dt><dd class="${change > 0 ? 'is-worse' : 'is-better'}">${ref ? pct(change) : '—'}</dd></div>
        </dl>
        <p>${esc(ref ? c.note : noReference)} ${row.s + 1} nominal runs.</p>`;
    }

    function draw() {
      svg.replaceChildren();
      const W = Math.max(280, svg.clientWidth || 720);
      const H = Math.max(280, svg.clientHeight || 380);
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      const narrow = W < 520;
      const m = { l: narrow ? 39 : 52, r: 18, t: 16, b: 44 };
      const scOn = Boolean(showSC?.checked && scData);
      const x0 = scOn ? 1170 : 1230, x1 = 3090, y0 = scOn ? 0.50e9 : 0.72e9, y1 = scOn ? 26e9 : 13e9;
      const px = q => m.l + (q - x0) / (x1 - x0) * (W - m.l - m.r);
      const py = t => H - m.b - Math.log(t / y0) / Math.log(y1 / y0) * (H - m.t - m.b);

      const yTicks = scOn ? [0.6, 1, 2, 3, 5, 10, 20] : [0.8, 1, 1.5, 2, 3, 5, 8, 12];
      for (const t of yTicks) {
        const y = py(t * 1e9);
        svg.append(el('line', { x1: m.l, x2: W - m.r, y1: y, y2: y, class: 'viz-grid' }));
        svg.append(el('text', { x: m.l - 8, y: y + 4, 'text-anchor': 'end', class: 'viz-tick' }, t + 'B'));
      }
      for (const q of narrow ? [1500, 2000, 2500, 3000] : [1300, 1600, 1900, 2200, 2500, 2800, 3000]) {
        svg.append(el('text', { x: px(q), y: H - m.b + 18, 'text-anchor': 'middle', class: 'viz-tick' }, int(q)));
      }
      svg.append(el('line', { x1: m.l, x2: W - m.r, y1: py(y0), y2: py(y0), class: 'viz-axis' }));
      svg.append(el('text', { x: (m.l + W - m.r) / 2, y: H - 6, 'text-anchor': 'middle', class: 'viz-axis-title' }, 'Logical-qubit budget'));

      const marks = [];
      function drawCircuit(row) {
        const [ref, change] = refFor(row);
        const x = px(row.qubits), y = py(row.tfact);
        const g = el('g', { class: 'viz-row' + (row === selected ? ' is-selected' : ''), tabindex: 0, role: 'button', 'aria-label': circuitName(row) + ', ' + int(row.qubits) + ' qubits, ' + parameters(row) + ', ' + billions(row.tfact) + ' Toffolis' });
        marks.push([row, g]);
        if (row.label) {
          if (ref) {
            const refY = py(ref);
            const changeClass = change > 0 ? 'is-worse' : 'is-better';
            g.append(el('line', { x1: x, x2: x, y1: refY, y2: y, class: 'viz-gap ' + changeClass }));
            g.append(el('circle', { cx: x, cy: refY, r: 5.5, class: 'viz-ref' }));
            if (Math.abs(refY - y) > 15 && (!narrow || row.cover)) {
              const alignRight = row.qubits >= 2700;
              const labelY = (refY + y) / 2 + (narrow ? -6 : 4);
              g.append(el('text', { x: x + (alignRight ? -9 : 9), y: labelY, 'text-anchor': alignRight ? 'end' : 'start', class: 'viz-change ' + changeClass }, pct(change)));
            }
          }
          g.append(el('path', { d: `M${x} ${y - 8}L${x + 8} ${y}L${x} ${y + 8}L${x - 8} ${y}Z`, class: 'viz-ours' + (row.k === 1 ? ' is-ablation' : '') }));
          g.append(el('text', { x: x - 10, y: y + 4, 'text-anchor': 'end', class: 'viz-id' }, row.label));
        } else {
          g.append(el('circle', { cx: x, cy: y, r: 4, class: 'viz-ours viz-path-dot' }));
        }
        g.append(el('circle', { cx: x, cy: y, r: row.label ? 11 : 6, class: 'viz-hit' }));
        const select = () => {
          selected = row;
          selectedSC = null;
          describe(row);
          for (const [item, mark] of marks) mark.classList.toggle('is-selected', item === row);
        };
        g.addEventListener('click', select);
        g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(); } });
        hover(g, () => '<strong>' + esc(circuitName(row)) + '</strong><br>' + int(row.qubits) + ' qubits · ' + parameters(row) + '<br>' + billions(row.tfact) + ' Toffolis per factoring' + (ref ? ' · ' + pct(change) : ''));
        svg.append(g);
      }
      if (showPath.checked) rows.filter(row => !row.label).forEach(drawCircuit);

      const pm = published.model, pb = published.benchmark;
      const sq = el('rect', { x: px(pm.qubits) - 5, y: py(pm.tfact) - 5, width: 10, height: 10, class: 'viz-published', tabindex: 0 });
      hover(sq, () => `<strong>Published configuration</strong><br>Published model: ${int(pm.qubits)} qubits · ${billions(pm.tfact)}<br>Our benchmark: ${int(pb.qubits)} qubits · ${billions(pb.tfact)}`);
      svg.append(sq);
      svg.append(el('text', { x: px(pm.qubits) + 9, y: py(pm.tfact) - 8, class: 'viz-label' }, narrow ? 'Published' : 'Published configuration'));

      featured.forEach(drawCircuit);

      if (scOn) {
        // Draw Shor Cuts standalone (Chailloux et al. Table 6)
        const standPts = scData.standalone;
        svg.append(el('path', {
          d: 'M' + standPts.map(p => `${px(p.qubits).toFixed(1)} ${py(p.tfact).toFixed(1)}`).join('L'),
          class: 'viz-sc-standalone-line',
        }));
        for (const p of standPts) {
          const x = px(p.qubits), y = py(p.tfact);
          const g = el('g', { class: 'viz-row', tabindex: 0 });
          g.append(el('circle', { cx: x, cy: y, r: 4, class: 'viz-sc-standalone' }));
          g.append(el('circle', { cx: x, cy: y, r: 9, class: 'viz-hit' }));
          hover(g, () => `<strong>Shor Cuts standalone</strong><br>${int(p.qubits)} qubits · s = ${p.s} · ${p.shots} shots<br>${billions(p.tfact)} Toffolis per factoring`);
          svg.append(g);
        }

        // Draw combined Pareto frontier (FIPS or General)
        const scRows = scRegime === 'fips' ? scData.pareto_fips : scData.pareto_general;
        svg.append(el('path', {
          d: 'M' + scRows.map(p => `${px(p.qubits).toFixed(1)} ${py(p.tfact).toFixed(1)}`).join('L'),
          class: 'viz-sc-line',
        }));
        for (const r of scRows) {
          const x = px(r.qubits), y = py(r.tfact);
          const isReopt = r.kind === 'reoptimized';
          const g = el('g', { class: 'viz-row viz-sc-row' + (r === selectedSC ? ' is-selected' : ''), tabindex: 0, role: 'button' });
          marks.push([r, g]);
          g.append(el('circle', { cx: x, cy: y, r: isReopt ? 5 : 3.8, class: 'viz-sc-dot' + (isReopt ? ' is-reopt' : '') }));
          g.append(el('circle', { cx: x, cy: y, r: 8, class: 'viz-hit' }));
          const selectSC = () => {
            selectedSC = r;
            describeSC(r);
            for (const [item, mark] of marks) mark.classList.toggle('is-selected', item === r);
          };
          g.addEventListener('click', selectSC);
          g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectSC(); } });
          hover(g, () => `<strong>+ Shor Cuts (${isReopt ? 're-optimized' : 'drop-in'})</strong><br>${int(r.qubits)} qubits · s = ${r.s}, k = ${r.k} · ${r.shots.toFixed(2)} shots<br><b>${(r.tfact / 1e9).toFixed(4)}B</b> Toffolis · SC ${r.sc_days < 1 ? (r.sc_days * 24).toFixed(1) + ' h' : r.sc_days.toFixed(2) + ' d'}`);
          svg.append(g);
        }
      }

      if (selectedSC) describeSC(selectedSC);
      else describe(selected);
    }
    draw();
    new ResizeObserver(draw).observe(svg);
  }

  /* 2. Construction path -------------------------------------------------- */
  const pathBox = document.querySelector('[data-path-chart]');
  if (pathBox) {
    const list = pathBox.querySelector('[data-path-rows]');
    const panel = pathBox.querySelector('[data-path-detail]');
    const slider = pathBox.querySelector('[data-path-step]');
    const play = pathBox.querySelector('[data-path-play]');
    const steps = data.construction_path;
    let step = steps.length - 1;
    let timer = null;
    const maxT = 1.05e9;
    const qMin = 1200, qMax = 1900;

    function render() {
      slider.max = steps.length - 1;
      slider.value = step;
      list.replaceChildren();
      steps.forEach((s, i) => {
        const row = html('button', { type: 'button', class: `path-row is-${s.kind}${i === step ? ' is-current' : ''}${i > step ? ' is-ahead' : ''}`, 'aria-pressed': String(i === step) });
        row.innerHTML = `
          <span class="path-name">${esc(s.name)}</span>
          <span class="path-bar path-bar-t"><i style="width:${(s.tshot / maxT * 100).toFixed(2)}%"></i><b>${int(s.tshot / 1e6)}</b>${s.change ? `<em>${pct(s.change)}</em>` : ''}</span>
          <span class="path-bar path-bar-q"><i style="width:${((s.qubits - qMin) / (qMax - qMin) * 100).toFixed(2)}%"></i><b>${int(s.qubits)}</b></span>`;
        row.addEventListener('click', () => { stop(); step = i; render(); });
        list.append(row);
      });
      const s = steps[step], base = steps[0], prev = steps[Math.max(0, step - 1)];
      const stepDelta = step ? (s.tshot / prev.tshot - 1) * 100 : 0;
      panel.innerHTML = `
        <p class="shor-detail-kicker">Step ${step} of ${steps.length - 1} · single-prime path</p>
        <h4>${esc(s.name)}</h4>
        <p>${esc(s.why)}</p>
        <dl>
          <div><dt>Toffolis / execution</dt><dd>${int(s.tshot / 1e6)}M</dd></div>
          <div><dt>Logical qubits</dt><dd>${int(s.qubits)} <small>${s.qubits === base.qubits ? '' : `(${s.qubits > base.qubits ? '+' : '−'}${int(Math.abs(s.qubits - base.qubits))})`}</small></dd></div>
          <div><dt>This step</dt><dd class="is-better">${step ? pct(stepDelta) : '—'}</dd></div>
          <div><dt>Since published</dt><dd class="is-better">${s.change ? pct(s.change) : '—'}</dd></div>
        </dl>`;
    }
    slider.addEventListener('input', () => { stop(); step = Number(slider.value); render(); });
    function stop() { clearInterval(timer); timer = null; play.textContent = 'Play ▸'; play.setAttribute('aria-pressed', 'false'); }
    play.addEventListener('click', () => {
      if (timer) return stop();
      if (step >= steps.length - 1) step = 0;
      render();
      play.textContent = 'Pause ❚❚'; play.setAttribute('aria-pressed', 'true');
      timer = setInterval(() => {
        if (step >= steps.length - 1) return stop();
        step += 1; render();
      }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 2200 : 1300);
    });
    render();
  }

  /* 3. Matched ablations -------------------------------------------------- */
  const ablation = document.querySelector('[data-ablation-chart]');
  if (ablation) {
    const a = data.ablations;
    const find = (w1, k, c, lazy) => a.find(r => r.w1 === w1 && r.k === k && r.checkpoints === c && r.lazy === lazy);
    const contrasts = [
      { label: 'Keep all checkpoints', context: 'w₁ = 6, no sharing', from: find(6, 1, 0, false), to: find(6, 1, 4, false) },
      { label: 'Then lazy residues', context: 'w₁ = 6, no sharing', from: find(6, 1, 4, false), to: find(6, 1, 4, true) },
      { label: 'Share lookups across 3 primes', context: 'w₁ = 6, all checkpoints', from: find(6, 1, 4, false), to: find(6, 3, 4, false) },
      { label: 'Lazy residues with 6-prime sharing', context: 'w₁ = 8, all checkpoints', from: find(8, 6, 4, false), to: find(8, 6, 4, true) },
    ];
    const lo = 2e9, hi = 6e9;
    const pos = v => ((v - lo) / (hi - lo) * 100).toFixed(2);
    ablation.replaceChildren(...contrasts.map(c => {
      const change = (c.to.tfact / c.from.tfact - 1) * 100;
      const row = html('div', { class: 'ablation-row', tabindex: 0 });
      row.innerHTML = `
        <div class="ablation-label"><strong>${esc(c.label)}</strong><span>${esc(c.context)}</span></div>
        <div class="ablation-track" aria-hidden="true">
          <span class="ablation-line" style="left:${pos(c.to.tfact)}%; width:${(pos(c.from.tfact) - pos(c.to.tfact)).toFixed(2)}%"></span>
          <span class="ablation-from" style="left:${pos(c.from.tfact)}%"></span>
          <span class="ablation-to" style="left:${pos(c.to.tfact)}%"></span>
        </div>
        <div class="ablation-value">${pct(change)}</div>`;
      hover(row, () => `<strong>${esc(c.label)}</strong><br>${(c.from.tfact / 1e9).toFixed(3)}B → ${(c.to.tfact / 1e9).toFixed(3)}B Toffolis<br>${int(c.from.qubits)} → ${int(c.to.qubits)} qubits`);
      return row;
    }), (() => {
      const axis = html('div', { class: 'ablation-axis', 'aria-hidden': 'true' });
      axis.innerHTML = `<span></span><span class="ablation-scale">${[2, 3, 4, 5, 6].map(v => `<i style="left:${pos(v * 1e9)}%">${v}B</i>`).join('')}</span><span></span>`;
      return axis;
    })());
  }

  /* 4. Architecture runtimes ---------------------------------------------- */
  const arch = document.querySelector('[data-arch-chart]');
  if (arch) {
    const list = arch.querySelector('[data-arch-rows]');
    const summary = arch.querySelector('[data-arch-summary]');
    const sortBox = arch.querySelector('[data-arch-sort]');
    const eraBox = arch.querySelector('[data-arch-era]');
    let current = data.architectures[0].id;
    let era = eraBox ? 'shor-cuts' : 'paper';
    let sorted = false;
    const unitWord = (v, u) => {
      if (u === 'y') return `${v.toFixed(1)} years`;
      if (v < 1) return `${(v * 24).toFixed(1)} hours`;
      return `${v.toFixed(2)} days`;
    };

    const SC_RUNTIMES = [
      { name: '1,213 qubits · s = 18, k = 1 (re-opt)', fits: true, surface: 6.76, balanced: 69.3, compact: 173.4 },
      { name: '1,273 qubits · s = 14, k = 1', fits: true, surface: 4.40, balanced: 46.9, compact: 113.2 },
      { name: '1,425 qubits · s = 8, k = 2', fits: true, surface: 2.17, balanced: 23.8, compact: 83.3 },
      { name: '1,455 qubits · s = 8, k = 3 (re-opt, <1M Q)', fits: true, surface: 1.44, balanced: 13.7, compact: 81.4 },
      { name: '1,605 qubits · s = 8, k = 6', fits: false, surface: 1.20, balanced: 12.4, compact: 78.7 },
      { name: '1,892 qubits · s = 5, k = 11 (re-opt, <1B)', fits: false, surface: 1.28, balanced: 14.9, compact: 35.0 },
      { name: '1,923 qubits · s = 5, k = 12 (<1B)', fits: false, surface: 0.84, balanced: 8.5, compact: 36.1 },
      { name: '2,023 qubits · s = 4, k = 12', fits: false, surface: 0.74, balanced: 7.5, compact: 32.5 },
      { name: '2,523 qubits · s = 4, k = 25', fits: false, surface: 0.72, balanced: 7.6, compact: 11.9 },
      { name: '2,892 qubits · s = 3, k = 34 (fastest)', fits: false, surface: 0.46, balanced: 4.7, compact: 28.8 },
      { name: '2,965 qubits · s = 3, k = 37 (0.58B)', fits: false, surface: 0.75, balanced: 8.8, compact: 24.2 },
    ];

    segmented(arch.querySelector('[data-arch-choice]'), data.architectures.map(a => [a.id, a.name]), current, id => { current = id; render(); });
    sortBox.addEventListener('change', () => { sorted = sortBox.checked; render(); });
    if (eraBox) {
      eraBox.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
        era = b.dataset.era;
        eraBox.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        render();
      }));
    }

    function render() {
      const a = data.architectures.find(x => x.id === current);
      const sourceRows = era === 'shor-cuts' ? SC_RUNTIMES : data.runtimes;
      const rows = [...sourceRows];
      const byRuntime = (p, q) => p[current] - q[current];
      if (sorted) rows.sort(byRuntime);
      const maxRatio = 3;
      list.replaceChildren(...rows.map(r => {
        const time = r[current];
        const ratio = time / a.reference;
        const uncosted = !r.fits && current !== 'surface';
        const row = html('div', { class: `arch-row ${ratio > 1 ? 'is-slower' : 'is-faster'}${era === 'shor-cuts' ? ' is-sc-era' : ''}${uncosted ? ' is-uncosted' : ''}`, tabindex: 0 });
        row.innerHTML = `
          <span class="arch-name">${esc(r.name)}${uncosted ? ' <sup title="Extrapolated beyond the 1,480-qubit memory">†</sup>' : ''}</span>
          <span class="arch-track"><i style="width:${Math.min(ratio / maxRatio * 100, 100).toFixed(2)}%"></i><b class="arch-ref" style="left:${(1 / maxRatio * 100).toFixed(2)}%"></b></span>
          <span class="arch-value"><strong>${ratio.toFixed(2)}×</strong> ${unitWord(time, a.unit)}</span>`;
        hover(row, () => `<strong>${esc(r.name)}</strong>${data.architectures.map(x => `<br>${esc(x.name)}: ${unitWord(r[x.id], x.unit)} (${pct((r[x.id] / x.reference - 1) * 100)})${!r.fits && x.id !== 'surface' ? ' †' : ''}`).join('')}`);
        return row;
      }));
      const eligible = rows.filter(r => current === 'surface' || r.fits);
      const best = eligible.sort(byRuntime)[0];
      const capacity = current === 'surface' ? '' : ' within the published memory';
      const eraTag = era === 'shor-cuts' ? ' (+ Shor Cuts, Dec 2026)' : ' (Nov 2026 paper)';
      summary.innerHTML = `<strong>${esc(a.name)}${eraTag}</strong> · ${esc(a.source)}. Tuned reference: ${esc(a.reference_label)}. Fastest shown${capacity}: <em>${esc(best.name)}</em> at ${unitWord(best[current], a.unit)}.`;
    }
    render();
  }

  /* 5. Section 06: Shor Cuts waterfall, shot savings & milestone table ---- */
  if (scData) {
    const wfBars = document.querySelector('[data-wf-bars]');
    const wfChoice = document.querySelector('[data-wf-choice]');
    if (wfBars) {
      const WATERFALLS = {
        sub1m: {
          max: 6.0,
          steps: [
            { label: 'Gidney 2025 (published)', sub: '1,435 Q · s = 8 · 3.10 d SC', val: 5.884, kind: 'base' },
            { label: 'Our Nov 2026 paper', sub: '1,450 Q · s = 8, k = 2 · 2.66 d SC', val: 2.990, kind: 'paper', delta: '−49.2%' },
            { label: '+ Shor Cuts drop-in (App. B)', sub: '1,425 Q · s = 8, k = 2 · 2.17 d SC', val: 2.498, kind: 'sc-mid', delta: '−57.5%' },
            { label: '+ Re-invested k = 3 (Dec 2026)', sub: '1,455 Q · 999.6k phys Q · 1.44 d SC', val: 2.238, kind: 'sc', delta: '−62.0%' },
          ],
        },
        sub1b: {
          max: 6.0,
          steps: [
            { label: 'Gidney 2025 (published)', sub: '1,435 Q · s = 8', val: 5.884, kind: 'base' },
            { label: 'Serial reference (~1,900 Q)', sub: '1,889 Q · best serial setting', val: 3.014, kind: 'base', delta: '−48.8%' },
            { label: 'Our Nov 2026 paper', sub: '1,893 Q · s = 5, k = 10', val: 1.303, kind: 'paper', delta: '−77.9%' },
            { label: '+ Shor Cuts & re-opt k = 11', sub: '1,892 Q · s = 5, 5.00 shots · first <1B', val: 0.9925, kind: 'sc', delta: '−83.1%' },
          ],
        },
        minT: {
          max: 6.0,
          steps: [
            { label: 'Gidney 2025 (published)', sub: '1,435 Q · s = 8 · 3.10 d SC', val: 5.884, kind: 'base' },
            { label: 'Serial reference (~3,000 Q)', sub: '2,932 Q · best serial setting', val: 2.932, kind: 'base', delta: '−50.2%' },
            { label: 'Our Nov 2026 paper', sub: '2,998 Q · s = 3, k = 37 · 4 nominal runs', val: 0.8277, kind: 'paper', delta: '−85.9%' },
            { label: '+ Shor Cuts multilog (s = 3)', sub: '2,965 Q · 3.0003 shots · 0.5794B (k = 39: 0.5747B)', val: 0.5794, kind: 'sc', delta: '−90.2%' },
          ],
        },
      };
      const renderWF = key => {
        const wf = WATERFALLS[key];
        wfBars.innerHTML = wf.steps.map(st => `
          <div class="wf-row is-${st.kind}">
            <div class="wf-label"><strong>${esc(st.label)}</strong><span>${esc(st.sub)}</span></div>
            <div class="wf-track" aria-hidden="true"><i style="width:${(st.val / wf.max * 100).toFixed(1)}%"></i></div>
            <div class="wf-val"><strong>${st.val.toFixed(st.val < 1 ? 4 : 3)}B</strong>${st.delta ? `<em>${st.delta}</em>` : ''}</div>
          </div>`).join('');
      };
      renderWF('sub1m');
      if (wfChoice) {
        wfChoice.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
          wfChoice.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
          renderWF(b.dataset.wf);
        }));
      }
    }

    const shotBox = document.querySelector('[data-shot-savings-chart]');
    if (shotBox) {
      const maxSave = 26;
      shotBox.replaceChildren(...scData.post_processing.map(r => {
        const row = html('div', { class: `sc-shot-row${r.new_regime ? ' is-new' : ''}`, tabindex: 0 });
        row.innerHTML = `
          <div class="sc-shot-label"><strong>s = ${r.s}</strong><span>${r.nominal} → ${r.shots_1016.toFixed(2)} shots${r.new_regime ? ' · new' : ''}</span></div>
          <div class="sc-shot-track" aria-hidden="true"><i style="width:${(r.saving_pct / maxSave * 100).toFixed(1)}%"></i></div>
          <div class="sc-shot-val">−${r.saving_pct.toFixed(1)}%</div>`;
        hover(row, () => `<strong>s = ${r.s} (${r.new_regime ? 'newly simulated sub-billion regime' : 'validated against Table 1'})</strong><br>Nominal s + 1 = ${r.nominal} → <b>${r.shots_1016.toFixed(3)}</b> shots (m = 1016)${r.shots_1024 ? `<br>General m = 1024: ${r.shots_1024.toFixed(3)} shots` : ''}<br>Shot-count reduction alone: −${r.saving_pct.toFixed(1)}%`);
        return row;
      }));
    }

    const tableBody = document.querySelector('[data-sc-milestones-body]');
    const regimeCtrl = document.querySelector('[data-sc-table-regime]');
    if (tableBody) {
      const MILESTONES = {
        fips: [
          {
            label: 'Near 1,200 Q',
            sub: 's = 18 / 20 · re-optimized',
            prev: 'Shor Cuts standalone: 24.02B @ 1,200 Q',
            circuit: '1,213 Q (s = 18, k = 1)',
            tfact: '9.420B',
            note: '1,201 Q: ≥10.47B* · 1,241 Q: 6.625B (−37.9%)',
            scMain: '6.76 d', scSub: '911k phys Q',
            otherMain: '4.40 d Cat', otherSub: '18.9 d Pinnacle',
          },
          {
            label: 'Sub-1M physical Q & LP24',
            sub: 'Re-invested k = 2 → k = 3',
            prev: 'Nov paper: 2.990B (2.66 d) · App. B: 2.50B',
            circuit: '1,455 Q (s = 8, k = 3)',
            tfact: '2.238B',
            note: '999,552 phys Q · 13.67 yr Cain Bal (LP24)',
            scMain: '1.44 d', scSub: '999.6k phys Q',
            otherMain: '1.18 d Cat', otherSub: '4.46 d Pinnacle',
          },
          {
            label: 'First < 1B crossing',
            sub: '466 fewer logical qubits',
            prev: 'Nov paper: 0.9805B @ 2,358 Q',
            circuit: '1,892 Q (s = 5, k = 11)',
            tfact: '0.9925B',
            note: '1,923 Q (k = 12) hits 0.9748B',
            scMain: '1.28 d', scSub: '1.66M phys Q',
            otherMain: '0.67 d Cat', otherSub: '1.98 d Pinnacle',
          },
          {
            label: 'Sub-0.6B minimum (< 3k Q)',
            sub: '−30.0% vs. Nov paper',
            prev: 'Nov paper: 0.8277B @ 2,998 Q',
            circuit: '2,965 Q (s = 3, k = 37)',
            tfact: '0.5794B',
            note: '3,017 Q (k = 39) hits 0.5747B',
            scMain: '0.75 d', scSub: '3.23M phys Q',
            otherMain: '0.41 d Cat', otherSub: '1.16 d Pinnacle',
          },
          {
            label: 'Fastest cross-architecture',
            sub: 'Sub-12h SC & sub-10h Cat',
            prev: 'Nov paper: 16.2 h SC · 13.5 h Cat',
            circuit: '2,892 Q (s = 3, k = 34)',
            tfact: '0.5888B',
            note: '4.66 yr Cain Bal · sub-day Cat 0.96 d @ 29.9k Q',
            scMain: '11.1 h', scSub: '3.13M phys Q',
            otherMain: '9.4 h Cat', otherSub: '51.1k Q · 1.17 d Pin',
          },
        ],
        general: [
          {
            label: 'Minimum logical qubits',
            sub: 's = 14 · zero FIPS assumption',
            prev: 'Nov paper: 11.021B @ 1,271 Q',
            circuit: '1,255 Q (s = 14, k = 1)',
            tfact: '7.648B',
            note: '1,283 Q reaches 5.408B (−9.7%)',
            scMain: '5.52 d', scSub: '929k phys Q',
            otherMain: '3.56 d Cat', otherSub: '15.4 d Pinnacle',
          },
          {
            label: 'Near-1M physical Q & LP24',
            sub: 'Re-invested k = 2 → k = 3',
            prev: 'Nov paper: 2.990B @ 1,450 Q (2.66 d)',
            circuit: '1,465 Q (s = 8, k = 3)',
            tfact: '2.263B',
            note: '1,435 Q (k = 2) fits <1M Q at 2.527B (2.19 d)',
            scMain: '1.45 d', scSub: '1.02M phys Q',
            otherMain: '1.19 d Cat', otherSub: '4.51 d Pinnacle',
          },
          {
            label: 'First < 1B crossing',
            sub: '425 fewer logical qubits',
            prev: 'Nov paper: 0.9805B @ 2,358 Q',
            circuit: '1,933 Q (s = 5, k = 12)',
            tfact: '0.9850B',
            note: '1,902 Q (k = 11) is 1.002B',
            scMain: '0.85 d', scSub: '1.72M phys Q',
            otherMain: '0.64 d Cat', otherSub: '1.97 d Pinnacle',
          },
          {
            label: 'Sub-0.6B minimum (< 3k Q)',
            sub: '−28.9% vs. Nov paper',
            prev: 'Nov paper: 0.8277B @ 2,998 Q',
            circuit: '2,979 Q (s = 3, k = 37)',
            tfact: '0.5887B',
            note: '3,031 Q (k = 39) hits 0.5842B',
            scMain: '0.76 d', scSub: '3.25M phys Q',
            otherMain: '0.42 d Cat', otherSub: '1.18 d Pinnacle',
          },
          {
            label: 'Fastest cross-architecture',
            sub: 'Sub-12h SC & sub-10h Cat',
            prev: 'Nov paper: 16.2 h SC · 13.5 h Cat',
            circuit: '2,906 Q (s = 3, k = 34)',
            tfact: '0.5981B',
            note: '4.73 yr Cain Bal · zero FIPS assumption',
            scMain: '11.3 h', scSub: '3.15M phys Q',
            otherMain: '9.6 h Cat', otherSub: '51.4k Q · 1.19 d Pin',
          },
        ],
      };

      const renderMilestones = reg => {
        tableBody.innerHTML = MILESTONES[reg].map(m => `
          <tr>
            <th scope="row">${esc(m.label)}<span>${esc(m.sub)}</span></th>
            <td class="sc-col-prev">${esc(m.prev)}</td>
            <td class="sc-col-circ">${esc(m.circuit)}<span>${esc(m.note)}</span></td>
            <td class="sc-col-t">${esc(m.tfact)}</td>
            <td class="sc-col-hw"><strong>${esc(m.scMain)}</strong><span>${esc(m.scSub)}</span></td>
            <td class="sc-col-hw"><strong>${esc(m.otherMain)}</strong><span>${esc(m.otherSub)}</span></td>
          </tr>`).join('');
      };
      renderMilestones('fips');
      if (regimeCtrl) {
        regimeCtrl.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
          regimeCtrl.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
          renderMilestones(b.dataset.regime);
        }));
      }
    }
  }
})();
