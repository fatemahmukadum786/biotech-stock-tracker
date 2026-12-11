/* Biotech Bites: Valuation page. rNPV + DCF with live sliders, football field, sensitivity, comps, and a case builder. */
{
const $ = id => document.getElementById(id);
let V = null, cur = null, A = null; // A = working assumptions for the current stock
const LS = 'btVal.v1.';
const pct = (x, d = 0) => (x * 100).toFixed(d) + '%';
const money = (b, d = 1) => Math.abs(b) >= 1 ? `$${b.toFixed(d)}B` : `$${(b * 1000).toFixed(0)}M`;

function bt() { return window.BT; }
function esc(x) { return bt().esc(x); }
function fmt(n, d = 2) { return bt().fmt(n, d); }

/* ---------- model ---------- */
function assetCF(a, g, posm = 1, peakm = 1) {
  const by = V.defaults.base_year, pos = Math.min(1, a.pos * posm), rows = [];
  let npv = 0;
  for (let y = by + 1; y <= V.defaults.horizon; y++) {
    const t = y - by;
    let rev = 0;
    if (y >= a.launch) {
      const k = y - a.launch + 1;
      rev = a.peak_b * peakm * Math.min(1, k / a.years_to_peak);
      if (y >= a.loe) rev *= 0.4 ** (y - a.loe + 1);
    }
    const econ = a.econ === 'royalty' ? a.royalty : g.margin;
    let cf = rev * econ * pos;
    if (y < a.launch && a.dev_cost_b) cf -= a.dev_cost_b / Math.max(1, a.launch - by) * (1 + pos) / 2;
    const pv = cf / (1 + g.r) ** (t - 0.5);
    npv += pv;
    rows.push({ y, rev: rev * pos, pv });
  }
  return { npv, rows };
}
function dcf(d, wacc = d.wacc, tg = d.tg) {
  let ev = 0, rev = d.rev1, last = 0;
  const rows = [];
  for (let t = 1; t <= 10; t++) {
    if (t > 1) rev *= 1 + (t <= 5 ? d.g1 : d.g2);
    const m = d.margin_now + (d.margin_target - d.margin_now) * Math.min(1, (t - 1) / 4);
    const f = rev * m, pv = f / (1 + wacc) ** (t - 0.5);
    ev += pv; last = f;
    rows.push({ y: V.defaults.base_year + t, rev, fcf: f, pv });
  }
  const tv = wacc > tg ? last * (1 + tg) / (wacc - tg) : 0;
  const pvtv = tv / (1 + wacc) ** 10;
  return { ev: ev + pvtv, explicit: ev, pvtv, rows };
}
function value(opts = {}) {
  const s = V.stocks[cur], g = { r: opts.r ?? A.g.r, margin: A.g.margin };
  const shares = s.mcap / s.price, net = s.mcap - s.ev;
  const parts = A.assets.map((a, i) => ({ a, ...assetCF(i === 0 && opts.leadPos != null ? { ...a, pos: opts.leadPos } : a, g, opts.posm ?? 1, opts.peakm ?? 1) }));
  const pipe = parts.reduce((t, p) => t + p.npv, 0);
  const d = s.model === 'dcf' ? dcf(A.dcf, opts.wacc ?? A.dcf.wacc, opts.tg ?? A.dcf.tg) : null;
  const eq = (d ? d.ev : 0) + pipe + net;
  return { shares, net, parts, pipe, d, eq, price: eq / shares };
}
/* market-implied: scale peak sales (rNPV names) or solve WACC (DCF names) to hit the market price */
function implied() {
  const s = V.stocks[cur];
  if (s.model === 'dcf') {
    let lo = Math.max(A.dcf.tg + 0.005, 0.03), hi = 0.30;
    const f = w => value({ wacc: w }).price - s.price;
    if (f(lo) < 0) return { kind: 'wacc', text: `Even at a ${pct(lo, 1)} discount rate your DCF stays below the market price, so the market is paying for more growth or margin than you assume.` };
    if (f(hi) > 0) return { kind: 'wacc', text: `Your DCF stays above the market price even at a 30% discount rate.` };
    for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; f(m) > 0 ? lo = m : hi = m; }
    return { kind: 'wacc', v: lo, text: `The market price is what your cash flows are worth at a <b>${pct(lo, 1)}</b> discount rate (you use ${pct(A.dcf.wacc, 1)}). A higher implied rate means the market sees more risk than you; a lower one means it is more optimistic.` };
  }
  let lo = 0, hi = 20;
  const f = m => value({ peakm: m }).price - s.price;
  if (f(hi) < 0) return { kind: 'peak', text: 'Even 20x your peak sales would not reach the market price.' };
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; f(m) < 0 ? lo = m : hi = m; }
  const lead = A.assets[0];
  return { kind: 'peak', v: lo, text: `To justify $${fmt(s.price)}, peak sales across the pipeline need to be <b>${fmt(lo, 2)}x</b> your assumptions, at your probabilities. For the lead asset that is about <b>${money(lead.peak_b * lo)}</b> a year instead of ${money(lead.peak_b)}.` };
}

/* ---------- state ---------- */
function defaults(t) {
  const s = V.stocks[t];
  return { g: { r: V.defaults.discount_rnpv, margin: V.defaults.margin_own }, assets: structuredClone(s.assets), dcf: s.dcf ? structuredClone(s.dcf) : null, thesis: { why: '', kill: '' } };
}
function load(t) {
  try { const j = JSON.parse(localStorage.getItem(LS + t)); if (j && j.assets?.length === V.stocks[t].assets.length) { j.thesis ||= { why: '', kill: '' }; return j; } } catch {}
  return defaults(t);
}
function save() { try { localStorage.setItem(LS + cur, JSON.stringify(A)); } catch {} }

/* ---------- charts ---------- */
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const charts = [];
function fig(id, h, draw) {
  const box = $(id); if (!box) return;
  box.style.minHeight = h + 'px';
  const svg = box.querySelector('svg');
  const run = () => { const W = box.clientWidth, H = box.clientHeight; if (W) svg.innerHTML = draw(W, H); };
  const ro = new ResizeObserver(run); ro.observe(box); charts.push(ro); run();
}
function football(W, H) {
  const s = V.stocks[cur], v = value(), ink = css('--ink'), mute = css('--mute'), line = css('--line'), acc = css('--acc');
  const lo52 = bt().stocks().find(x => x.ticker === cur)?.low_52w, hi52 = bt().stocks().find(x => x.ticker === cur)?.high_52w;
  const sens = [value({ r: A.g.r + 0.02, ...(A.dcf ? { wacc: A.dcf.wacc + 0.02 } : {}) }).price, value({ r: Math.max(0.04, A.g.r - 0.02), ...(A.dcf ? { wacc: Math.max(A.dcf.tg + 0.01, A.dcf.wacc - 0.02) } : {}) }).price];
  const rowsD = [
    { l: '52-week range', a: lo52, b: hi52, c: mute },
    { l: `Analyst avg target (${s.target_n})`, a: s.target, b: s.target, c: mute, dot: true },
    { l: 'Your model, ±2% discount rate', a: Math.min(...sens), b: Math.max(...sens), c: acc, mid: v.price }
  ].filter(r => r.a != null && isFinite(r.a));
  const all = rowsD.flatMap(r => [r.a, r.b]).concat(s.price);
  let mn = Math.min(...all), mx = Math.max(...all); const pad = (mx - mn) * 0.12 || mx * 0.1; mn = Math.max(0, mn - pad); mx += pad;
  const L = W < 520 ? 110 : 190, R = 16, top = 14, rh = (H - top - 30) / rowsD.length;
  const x = p => L + (p - mn) / (mx - mn) * (W - L - R);
  let o = '';
  rowsD.forEach((r, i) => {
    const y = top + i * rh + rh / 2;
    o += `<text x="${L - 10}" y="${y + 4}" text-anchor="end" font-size="12" fill="${ink}">${esc(r.l)}</text>`;
    if (r.dot) o += `<circle cx="${x(r.a)}" cy="${y}" r="6" fill="${r.c}"/>`;
    else o += `<rect x="${x(r.a)}" y="${y - 9}" width="${Math.max(3, x(r.b) - x(r.a))}" height="18" rx="4" fill="${r.c}" opacity="${r.mid != null ? 0.35 : 0.3}"/>`;
    if (r.mid != null) o += `<rect x="${x(r.mid) - 2}" y="${y - 12}" width="4" height="24" rx="2" fill="${r.c}"/>`;
    const lab = r.dot ? `$${fmt(r.a, r.a > 100 ? 0 : 2)}` : r.mid != null ? `$${fmt(r.mid, r.mid > 100 ? 0 : 2)}` : `$${fmt(r.a, 0)}–$${fmt(r.b, 0)}`;
    const lx = r.dot ? x(r.a) + 10 : (r.mid != null ? x(r.mid) + 8 : x(r.b) + 6);
    o += `<text x="${Math.min(lx, W - 60)}" y="${y - 12}" font-size="12" font-weight="600" fill="${ink}">${lab}</text>`;
  });
  const px = x(s.price);
  o += `<line x1="${px}" x2="${px}" y1="${top - 6}" y2="${H - 26}" stroke="${ink}" stroke-width="2" stroke-dasharray="4 3"/><text x="${px}" y="${H - 10}" text-anchor="middle" font-size="12" font-weight="600" fill="${ink}">Market $${fmt(s.price, s.price > 100 ? 0 : 2)}</text>`;
  o += `<line x1="${L}" x2="${W - R}" y1="${H - 26}" y2="${H - 26}" stroke="${line}"/>`;
  return o;
}
function bridge(W, H) {
  const v = value(), ink = css('--ink'), up = css('--up'), dn = css('--dn'), acc = css('--acc'), line = css('--line');
  const items = [];
  if (v.d) items.push({ l: 'Current business (DCF)', v: v.d.ev });
  v.parts.forEach(p => items.push({ l: p.a.name.replace(/ \(.*\)$/, ''), v: p.npv }));
  items.push({ l: v.net >= 0 ? 'Net cash' : 'Net debt', v: v.net });
  const tot = v.eq;
  let run = 0; const steps = items.map(it => { const a = run; run += it.v; return { ...it, a, b: run }; });
  const vals = steps.flatMap(s => [s.a, s.b]).concat(0, tot);
  const mn = Math.min(...vals), mx = Math.max(...vals);
  const L = W < 520 ? 120 : 210, R = 70, rh = (H - 10) / (steps.length + 1);
  const x = p => L + (p - mn) / ((mx - mn) || 1) * (W - L - R);
  let o = `<line x1="${x(0)}" x2="${x(0)}" y1="0" y2="${H}" stroke="${line}"/>`;
  steps.concat([{ l: 'Equity value', a: 0, b: tot, v: tot, total: true }]).forEach((s, i) => {
    const y = 5 + i * rh, x1 = x(Math.min(s.a, s.b)), w = Math.max(2, Math.abs(x(s.b) - x(s.a)));
    const c = s.total ? acc : s.v >= 0 ? up : dn;
    const lbl = s.l.length > (W < 520 ? 16 : 30) ? s.l.slice(0, W < 520 ? 15 : 29) + '…' : s.l;
    o += `<text x="${L - 8}" y="${y + rh / 2 + 4}" text-anchor="end" font-size="12" fill="${ink}" ${s.total ? 'font-weight="700"' : ''}>${esc(lbl)}</text>`;
    o += `<rect x="${x1}" y="${y + rh * 0.18}" width="${w}" height="${rh * 0.64}" rx="3" fill="${c}" opacity="${s.total ? 1 : 0.75}"/>`;
    o += `<text x="${Math.max(x(s.a), x(s.b)) + 6}" y="${y + rh / 2 + 4}" font-size="12" fill="${ink}">${s.v < 0 ? '−' : ''}${money(Math.abs(s.v))}</text>`;
  });
  return o;
}
function revenue(W, H) {
  const v = value(), ink = css('--ink'), mute = css('--mute'), line = css('--line');
  const pal = ['#c96f12', '#2563eb', '#0f9d8a', '#9333ea', '#dc2626', '#64748b'];
  const years = [];
  const by = V.defaults.base_year;
  for (let y = by + 1; y <= Math.min(V.defaults.horizon, by + 20); y++) years.push(y);
  const series = [];
  if (v.d) series.push({ l: 'Current business', c: '#64748b', vals: years.map(y => v.d.rows.find(r => r.y === y)?.rev ?? (v.d.rows.at(-1).rev * (1 + A.dcf.tg) ** (y - v.d.rows.at(-1).y))) });
  v.parts.forEach((p, i) => series.push({ l: p.a.name.replace(/ \(.*\)$/, ''), c: pal[i % pal.length], vals: years.map(y => p.rows.find(r => r.y === y)?.rev || 0) }));
  const stack = years.map((_, i) => series.reduce((t, s) => t + s.vals[i], 0));
  const mx = Math.max(...stack) * 1.1 || 1, L = 46, B = 24, T = 8, R = 8;
  const x = i => L + i / (years.length - 1) * (W - L - R), y = val => T + (1 - val / mx) * (H - T - B);
  let o = '';
  for (let k = 0; k <= 4; k++) { const val = mx * k / 4; o += `<line x1="${L}" x2="${W - R}" y1="${y(val)}" y2="${y(val)}" stroke="${line}"/><text x="${L - 6}" y="${y(val) + 4}" text-anchor="end" font-size="11" fill="${mute}">${money(val, 0)}</text>`; }
  const base = years.map(() => 0);
  series.forEach(s => {
    const top = base.map((b, i) => b + s.vals[i]);
    const d = top.map((t, i) => `${i ? 'L' : 'M'}${x(i)},${y(t)}`).join('') + base.map((b, i) => `L${x(years.length - 1 - i)},${y(base[years.length - 1 - i])}`).join('') + 'Z';
    o += `<path d="${d}" fill="${s.c}" opacity="0.55"/>`;
    top.forEach((t, i) => base[i] = t);
  });
  const step = W < 520 ? 5 : 2;
  years.forEach((yy, i) => { if (i % step === 0) o += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="${mute}">${yy}</text>`; });
  return o;
}

/* ---------- render ---------- */
function slider(id, label, val, min, max, step, show) {
  return `<div class="sl"><label for="${id}">${label}</label><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${val}"><output id="${id}o">${show(val)}</output></div>`;
}
function readouts(t) {
  const c = bt().trials()[t]; if (!c) return '<p class="empty">No trial briefing yet.</p>';
  const r = c.programs.filter(p => p.latest_readout && /^\d{4}-\d{2}/.test(p.latest_readout.date)).sort((a, b) => String(b.latest_readout.date).localeCompare(a.latest_readout.date)).slice(0, 4);
  return r.map(p => { const x = p.latest_readout; return `<div class="thought"><div class="sm">${esc(x.date)} · ${esc(p.drug)}${x.sentiment ? ` <span class="sent ${esc(x.sentiment)}">${esc(x.sentiment)}</span>` : ''}</div><p>${esc(x.summary)}${/^https:\/\//.test(x.source || '') ? ` <a href="${esc(x.source)}" target="_blank" rel="noopener">Source</a>` : ''}</p></div>`; }).join('') || '<p class="empty" style="padding:14px">No recent readouts.</p>';
}
function render() {
  charts.splice(0).forEach(r => r.disconnect());
  const s = V.stocks[cur], st = bt().stocks().find(x => x.ticker === cur) || {}, v = value(), imp = implied();
  const up = v.price / s.price - 1, short = s.short != null ? `${fmt(s.short, 1)}%` : 'n/a';
  const runway = bt().trials()[cur]?.cash_runway || '';
  const fl = bt().flags(st);
  const holds = bt().holds().filter(h => h.issuer.startsWith(st.issuer || '~'));
  const ma = s.model === 'dcf';
  $('vpick').innerHTML = Object.keys(V.stocks).map(t => `<button data-vt="${esc(t)}" aria-pressed="${t === cur}">${esc(t)}</button>`).join('');
  $('vbody').innerHTML = `
  <div class="kpis">
    <div class="kpi"><span>Price (${esc(st.quote_date || V.as_of)})</span><b>$${fmt(s.price)}</b></div>
    <div class="kpi"><span>Market cap</span><b>${money(s.mcap)}</b></div>
    <div class="kpi"><span>${v.net >= 0 ? 'Net cash' : 'Net debt'}</span><b>${money(Math.abs(v.net))}</b></div>
    <div class="kpi"><span>Enterprise value</span><b>${money(s.ev)}</b></div>
    <div class="kpi"><span>Shares (approx.)</span><b>${fmt(v.shares * 1000, 0)}M</b></div>
    <div class="kpi"><span>EV / fwd sales</span><b>${s.fwd_rev > 0.05 ? fmt(s.ev / s.fwd_rev, 1) + 'x' : 'n/m'}</b></div>
    <div class="kpi"><span>Analyst avg target</span><b>$${fmt(s.target, s.target > 100 ? 0 : 2)}</b><span>${esc(s.rating)} · ${s.target_n} analysts · ${esc(s.target_date)}</span></div>
    <div class="kpi"><span>Short interest</span><b>${short}</b><span>of float${s.short_date ? ' · ' + esc(s.short_date) : ''}</span></div>
  </div>

  <section class="panel"><div class="ph"><h2>Market price vs your model</h2><button id="vreset">Reset to starting assumptions</button></div><div class="pb">
    <div class="verdict">
      <div><span class="sm">Market price</span><b>$${fmt(s.price)}</b></div>
      <div><span class="sm">Your model (${ma ? 'DCF + pipeline rNPV' : 'rNPV + net cash'})</span><b style="color:var(--acc)">$${fmt(v.price)}</b></div>
      <div><span class="sm">${up >= 0 ? 'Upside' : 'Downside'} to your model</span><b class="${up >= 0 ? 'up' : 'dn'}">${up >= 0 ? '+' : '−'}${fmt(Math.abs(up) * 100, 0)}%</b></div>
    </div>
    <p style="margin:12px 0">${imp.text}</p>
    <div class="fig" id="vff"><svg role="img" aria-label="Football field chart comparing the market price with the 52-week range, analyst target and your model"></svg></div>
    <p class="sm">A football-field chart stacks the different ways of valuing a stock against the market price (dashed line). The orange bar shows how much your answer moves if the discount rate is 2 points higher or lower.</p>
  </div></section>

  <div class="two2">
  <section class="panel"><div class="ph"><h2>What adds up to the equity value</h2></div><div class="pb">
    <div class="fig" id="vbr"><svg role="img" aria-label="Value bridge from each asset and net cash to equity value"></svg></div>
    <p class="sm">Equity value ÷ ${fmt(v.shares * 1000, 0)}M shares = <b>$${fmt(v.price)}</b> a share.</p>
  </div></section>
  <section class="panel"><div class="ph"><h2>Risk-adjusted revenue by year</h2></div><div class="pb">
    <div class="fig" id="vrev"><svg role="img" aria-label="Stacked area chart of risk-adjusted revenue by year"></svg></div>
    <p class="sm">Each drug's sales are multiplied by its chance of approval. That is the "risk-adjusted" in rNPV.</p>
  </div></section>
  </div>

  <section class="panel"><div class="ph"><h2>rNPV: pipeline assumptions</h2><span class="sm">Defaults are starting assumptions for learning, not forecasts</span></div><div class="pb">
    ${slider('g_r', 'Discount rate', A.g.r, 0.05, 0.20, 0.005, x => pct(x, 1))}
    ${slider('g_m', 'After-tax margin on own sales', A.g.margin, 0.15, 0.70, 0.01, x => pct(x))}
    ${A.assets.map((a, i) => `<div class="asset"><div class="ah"><h3>${esc(a.name)}${a.addon ? ' <span class="chip">pipeline add-on</span>' : ''}</h3><span class="sm">${esc(a.indication)} · ${esc(a.phase)} · ${a.econ === 'royalty' ? (a.royalty >= 1 ? 'milestone cash' : pct(a.royalty) + ' royalty/share') : 'owned'} · worth <b>${money(v.parts[i].npv)}</b> today</span></div>
      ${slider(`a${i}_pos`, `Chance of approval <span class="sm">(benchmark ${pct(a.pos_benchmark)})</span>`, a.pos, 0.02, 1, 0.01, x => pct(x))}
      ${slider(`a${i}_peak`, 'Peak annual sales', a.peak_b, 0.1, Math.max(20, a.peak_b * 2), 0.1, x => money(+x))}
      ${slider(`a${i}_launch`, 'Launch year', a.launch, V.defaults.base_year + 1, 2036, 1, x => x)}
      ${a.note ? `<p class="sm" style="margin:6px 0 0">${esc(a.note)}</p>` : ''}</div>`).join('')}
  </div></section>

  ${ma ? `<section class="panel"><div class="ph"><h2>DCF: the business that already sells</h2><span class="sm">${esc(A.dcf.note || '')}</span></div><div class="pb">
    ${slider('d_rev1', 'Next-year revenue', A.dcf.rev1, Math.max(0.05, s.dcf.rev1 * 0.5), s.dcf.rev1 * 1.5, s.dcf.rev1 / 100, x => money(+x, 2))}
    ${slider('d_g1', 'Growth, years 2-5', A.dcf.g1, -0.10, 0.60, 0.01, x => pct(x))}
    ${slider('d_g2', 'Growth, years 6-10', A.dcf.g2, -0.10, 0.25, 0.01, x => pct(x))}
    ${slider('d_m', 'Free-cash-flow margin by year 5', A.dcf.margin_target, -0.2, 0.6, 0.01, x => pct(x))}
    ${slider('d_w', 'Discount rate (WACC)', A.dcf.wacc, 0.05, 0.16, 0.005, x => pct(x, 1))}
    ${slider('d_tg', 'Growth after year 10', A.dcf.tg, -0.02, 0.04, 0.0025, x => pct(x, 2))}
    <p class="sm">Business value ${money(v.d.ev)}: ${money(v.d.explicit)} from the next 10 years and ${money(v.d.pvtv)} (${fmt(v.d.pvtv / v.d.ev * 100, 0)}%) from everything after. When most of the value sits after year 10, small changes to the long-run assumptions swing the answer a lot.</p>
  </div></section>` : `<section class="panel"><div class="ph"><h2>Why no DCF here</h2></div><div class="pb"><p style="margin:0">${esc(st.name)} has little or no product revenue yet, so a classic DCF would be guessing at sales that may never exist. rNPV does the same discounting, but first multiplies each drug's cash flows by its chance of approval. For a clinical-stage company, rNPV plus net cash is the standard approach.</p></div></section>`}

  <section class="panel"><div class="ph"><h2>Sensitivity: implied price per share</h2><span class="sm">Shaded green above the market price, red below</span></div><div class="scroll">${heat()}</div></section>

  <div class="two2">
  <section class="panel"><div class="ph"><h2>Recent clinical readouts</h2></div><div>${readouts(cur)}</div></section>
  <section class="panel"><div class="ph"><h2>Recent news</h2></div><div>${s.news.map(n => `<div class="thought"><div class="sm">${esc(n.date)}</div><p style="margin:4px 0">${esc(n.title)}${/^https:\/\//.test(n.url || '') ? ` <a href="${esc(n.url)}" target="_blank" rel="noopener">Read</a>` : ''}</p></div>`).join('')}</div></section>
  </div>

  <section class="panel"><div class="ph"><h2>Other public inputs</h2></div><div class="pb">
    <p style="margin:0 0 8px"><b>Cash and dilution.</b> ${esc(runway)}. ${v.net >= 0 ? `Net cash is ${fmt(v.net / s.mcap * 100, 0)}% of the market cap.` : 'The company carries net debt.'} Companies that will need cash before their drug sells usually issue new shares, which spreads the value over more shares.</p>
    <p style="margin:0 0 8px"><b>Short interest.</b> ${short} of the float is sold short${s.short_date ? ` (as of ${esc(s.short_date)})` : ''}. Above about 10% means many investors are betting against the stock, and good news can force them to buy back quickly.</p>
    <p style="margin:0 0 8px"><b>Funds and filings.</b> ${holds.length ? holds.map(h => `${esc(h.fund)} ${h.putcall ? esc(h.putcall.toLowerCase()) + 's' : 'shares'} ${h.sh_q2 == 0 ? '(new)' : h.sh_q3 > h.sh_q2 ? '(added)' : h.sh_q3 < h.sh_q2 ? '(cut)' : ''}`).join(', ') : 'None of the followed funds hold it.'}${fl.length ? '. Takeover tells: ' + fl.map(f => esc(f.t)).join('; ') : ''}.</p>
    <p style="margin:0"><b>Beta.</b> ${s.beta != null ? fmt(s.beta, 2) : 'n/a'}: how much the stock has moved with the market (1 = in step). Many biotechs move on their own news instead.</p>
  </div></section>

  <section class="panel"><div class="ph"><h2>Comparable companies</h2><span class="sm">EV ÷ forward 12-month consensus sales, where sales are meaningful</span></div><div class="pb"><div class="fig" id="vcomp"><svg role="img" aria-label="Bar chart of EV to forward sales for the watchlist"></svg></div>
    <p class="sm">A high multiple means the market expects much bigger sales later. Compare names at a similar stage: a launch-stage company always looks expensive next to big pharma.</p></div></section>

  <section class="panel"><div class="ph"><h2>Build your thesis</h2><span class="sm">Variant view, binary payoff, return hurdle, kill conditions</span></div><div class="pb">
    ${thesis(v, imp)}
    <h3 class="th3">5. Your write-up</h3>
    <pre id="vcase" style="white-space:pre-wrap;background:var(--soft);border:1px solid var(--line);border-radius:8px;padding:12px;font:inherit;font-size:14px;margin:0">${esc(caseText(v, imp))}</pre>
    <div class="row"><button id="vcopy">Copy</button><button id="vnote">Add to my private notes</button><span class="sm" id="vmsg"></span></div>
  </div></section>

  <section class="panel learn"><div class="ph"><h2>Learn: what goes into a biotech stock price</h2></div>${learn()}</section>
  <p class="sm"><b>Evidence key.</b> <span class="ev f">Fact</span> SEC filings, trial registries, company results. <span class="ev o">Opinion</span> analyst targets and ratings. <span class="ev e">Estimate</span> every slider on this page: your assumptions, not data.</p>
  <p class="sm">${esc(V.sources.market)} ${esc(V.sources.analysts)} ${esc(V.sources.pos)} ${esc(V.sources.assumptions)} Not investment advice.</p>`;
  fig('vff', 190, football); fig('vbr', 50 + 34 * (v.parts.length + (v.d ? 3 : 2)), bridge); fig('vrev', 240, revenue); fig('vcomp', 260, comps); fig('vpay', 150, payoff);
}
function heat() {
  const s = V.stocks[cur], ma = s.model === 'dcf';
  const rows = ma ? [-0.02, -0.01, 0, 0.01, 0.02].map(d => A.dcf.wacc + d) : [0.08, 0.10, 0.12, 0.14, 0.16];
  const cols = ma ? [-0.01, 0, 0.01, 0.02].map(d => A.dcf.tg + d) : [0.5, 0.75, 1, 1.25, 1.5];
  const cell = (r, c) => ma ? value({ wacc: r, tg: Math.min(c, r - 0.005) }).price : value({ r, posm: c }).price;
  return `<table class="heat"><thead><tr><th>${ma ? 'WACC ↓ / long-run growth →' : 'Discount rate ↓ / approval odds →'}</th>${cols.map(c => `<th>${ma ? pct(c, 1) : c + 'x'}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr><th>${pct(r, 1)}</th>${cols.map(c => { const p = cell(r, c), d = p / s.price - 1, a = Math.min(0.55, Math.abs(d) * 0.6); return `<td style="background:${d >= 0 ? `rgba(21,128,61,${a})` : `rgba(192,38,45,${a})`}">$${fmt(p, p > 100 ? 0 : 2)}</td>`; }).join('')}</tr>`).join('')}</tbody></table>`;
}
function comps(W, H) {
  const ink = css('--ink'), mute = css('--mute'), acc = css('--acc'), line = css('--line');
  const rows = Object.entries(V.stocks).filter(([, s]) => s.fwd_rev > 0.05).map(([t, s]) => ({ t, m: s.ev / s.fwd_rev })).sort((a, b) => b.m - a.m);
  const mx = Math.max(...rows.map(r => r.m)) * 1.1, L = 56, R = 50, rh = (H - 6) / rows.length;
  const x = v => L + Math.sqrt(v / mx) * (W - L - R);
  let o = '';
  rows.forEach((r, i) => { const y = 3 + i * rh; o += `<text x="${L - 8}" y="${y + rh / 2 + 4}" text-anchor="end" font-size="12" font-weight="${r.t === cur ? 700 : 400}" fill="${ink}">${esc(r.t)}</text><rect x="${L}" y="${y + rh * 0.2}" width="${x(r.m) - L}" height="${rh * 0.6}" rx="3" fill="${r.t === cur ? acc : mute}" opacity="${r.t === cur ? 1 : 0.45}"/><text x="${x(r.m) + 6}" y="${y + rh / 2 + 4}" font-size="12" fill="${ink}">${fmt(r.m, 1)}x</text>`; });
  o += `<text x="${W - R}" y="${H - 2}" text-anchor="end" font-size="10" fill="${mute}">bar length on a square-root scale</text>`;
  return o;
}
/* Thesis builder. Structure borrowed as ideas (not code) from jasonfdg/TickerToThesis:
   variant view, return hurdle, falsifiable kill conditions, several investing lenses, evidence labels. */
const HURDLE_LONG = 0.15, HURDLE_SHORT = 0.20;
function scen() {
  const s = V.stocks[cur], lead = A.assets[0], v = value();
  const win = value({ leadPos: 1 }).price, lose = value({ leadPos: 0 }).price;
  return { s, lead, v, win, lose, er: v.price / s.price - 1 };
}
const sgn = x => (x >= 0 ? '+' : '−') + fmt(Math.abs(x) * 100, 0) + '%';
function payoff(W, H) {
  const { s, lead, v, win, lose } = scen(), ink = css('--ink'), mute = css('--mute'), acc = css('--acc');
  const rows = [[`Works (${pct(lead.pos)} odds)`, win, '#15803d'], ['Your blended value', v.price, acc], [`Fails (${pct(1 - lead.pos)} odds)`, lose, '#c0262d']];
  const mx = Math.max(win, s.price, v.price) * 1.15, L = Math.min(150, W * 0.4), R = 60, rh = (H - 22) / 3, x = p => L + Math.max(0, p) / mx * (W - L - R);
  let o = '';
  rows.forEach(([t, p, c], i) => { const y = i * rh; o += `<text x="${L - 8}" y="${y + rh / 2 + 4}" text-anchor="end" font-size="12" fill="${ink}">${esc(t)}</text><rect x="${L}" y="${y + rh * 0.22}" width="${Math.max(1, x(p) - L)}" height="${rh * 0.56}" rx="3" fill="${c}" opacity=".85"/><text x="${x(p) + 6}" y="${y + rh / 2 + 4}" font-size="12" font-weight="600" fill="${ink}">$${fmt(p, p > 100 ? 0 : 2)}</text>`; });
  o += `<line x1="${x(s.price)}" x2="${x(s.price)}" y1="0" y2="${H - 16}" stroke="${ink}" stroke-dasharray="4 3"/><text x="${x(s.price)}" y="${H - 3}" text-anchor="middle" font-size="11" fill="${mute}">market $${fmt(s.price, s.price > 100 ? 0 : 2)}</text>`;
  return o;
}
function lenses(v) {
  const s = V.stocks[cur], st = bt().stocks().find(x => x.ticker === cur) || {}, c = bt().trials()[cur] || {};
  const cats = (c.programs || []).flatMap(p => (p.next_catalysts || []).map(x => `${p.drug}: ${x.event} (${x.timing})`));
  const pd = (c.regulatory || []).filter(r => r.status === 'upcoming');
  const cashPct = v.net / s.mcap, fl = bt().flags(st);
  const m = Object.values(V.stocks).filter(x => x.fwd_rev > 0.05).map(x => x.ev / x.fwd_rev).sort((a, b) => a - b), med = m[Math.floor(m.length / 2)];
  const mult = s.fwd_rev > 0.05 ? s.ev / s.fwd_rev : null;
  const L = [
    ['Event-driven', 'Is there a dated catalyst that forces the market to re-price?', pd.length > 0 || cats.length > 0, pd.length ? `PDUFA: ${pd.map(r => `${r.drug} ${r.date}`).join(', ')}` : cats[0] || 'No dated catalyst listed'],
    ['Deep value', 'How much of the price is cash you get for free?', cashPct > 0.3, v.net >= 0 ? `Net cash is ${pct(cashPct)} of the market cap` : `Net debt of ${money(-v.net)}`],
    ['Specialist money', 'Are the biotech-only funds buying?', fl.length > 0, fl.length ? fl.map(f => f.t).join('; ') : 'No takeover tells flagged'],
    ['Growth', 'Is the sales multiple cheap for what is coming?', mult != null && mult < med, mult != null ? `EV/fwd sales ${fmt(mult, 1)}x vs watchlist median ${fmt(med, 1)}x` : 'Pre-revenue: no sales multiple yet']
  ];
  return `<div class="lens">${L.map(([n, q, ok, d]) => `<div><b>${n}</b> <span class="chip${ok ? ' n' : ''}">${ok ? 'supports' : 'neutral'}</span><div class="sm">${q}</div><div style="margin-top:4px">${esc(d)}</div></div>`).join('')}</div>`;
}
function killSuggest() {
  const c = bt().trials()[cur] || {}, lead = A.assets[0];
  const k = (c.programs || []).flatMap(p => (p.next_catalysts || []).slice(0, 1).map(x => `${p.drug}: "${x.event}" slips past ${x.timing} or misses its primary endpoint`)).slice(0, 2);
  k.push(`${lead.name} launch moves later than ${lead.launch}`);
  k.push('A share sale bigger than 15% of the share count before the next readout');
  return k;
}
function hurdle(er) {
  return er >= HURDLE_LONG ? `clears the ${pct(HURDLE_LONG)} hurdle for a long` : er <= -HURDLE_SHORT ? `clears the ${pct(HURDLE_SHORT)} hurdle for a short` : `is in the no-trade zone (between −${pct(HURDLE_SHORT)} and +${pct(HURDLE_LONG)})`;
}
function payText() {
  const { s, lead, win, lose } = scen();
  return `Biotech stocks often hinge on one drug. If ${lead.name} is approved, the stock is worth about $${fmt(win)} on your numbers (${sgn(win / s.price - 1)}). If it fails, about $${fmt(lose)} (${sgn(lose / s.price - 1)}). Your blended value is the two weighted by your ${pct(lead.pos)} odds. Check that you could live with the downside before you look at the upside.`;
}
function hurText() { const { er } = scen(); return `Your expected return of ${sgn(er)} ${hurdle(er)}.`; }
function thesis(v, imp) {
  const { lead, er } = scen();
  return `
    <h3 class="th3">1. Variant view: where you disagree with the market</h3>
    <div class="vv"><div><span class="sm">The market believes</span><p>${imp.text}</p></div><div><span class="sm">Your model says</span><p><b>$${fmt(v.price)}</b> a share, ${sgn(er)} from today. Move the sliders until you believe every input, then explain the gap.</p></div></div>
    <label class="sm" for="t_why">Why is the market wrong? (saved in this browser only)</label>
    <textarea id="t_why" rows="3" placeholder="e.g. The market prices the lead drug like a me-too; the Phase 2 data are close to the standard of care, so peak sales should be higher.">${esc(A.thesis.why)}</textarea>

    <h3 class="th3">2. The binary bet on ${esc(lead.name)}</h3>
    <div class="fig" id="vpay"><svg role="img" aria-label="Value per share if the lead drug works, blended, and if it fails, against the market price"></svg></div>
    <p class="sm" id="vpayt">${esc(payText())}</p>

    <h3 class="th3">3. Return hurdle</h3>
    <p style="margin:0 0 6px"><b id="vhur">${esc(hurText())}</b></p>
    <p class="sm">Many funds want at least ${pct(HURDLE_LONG)} upside before buying and ${pct(HURDLE_SHORT)} downside before shorting, because models are often wrong and shorts carry extra risk. Inside that band the honest answer is "no trade".</p>

    <h3 class="th3">4. Four lenses on the same stock</h3>
    ${lenses(v)}
    <p class="sm">Different investors weigh different things. A thesis is stronger when more than one lens agrees.</p>
    <h3 class="th3">Kill conditions: what would change your mind</h3>
    <p class="sm">Make them specific and checkable, with a date or a number. Suggestions from the catalyst list: ${killSuggest().map(esc).join('; ')}. Leave the box empty to use these.</p>
    <textarea id="t_kill" rows="3" placeholder="One per line">${esc(A.thesis.kill)}</textarea>`;
}
function caseText(v, imp) {
  const s = V.stocks[cur], up = v.price / s.price - 1, lead = A.assets[0];
  const call = up > 0.15 ? 'UNDERVALUED' : up < -0.15 ? 'OVERVALUED' : 'ABOUT FAIRLY VALUED';
  return `${cur} looks ${call} on my assumptions: model $${fmt(v.price)} vs market $${fmt(s.price)} (${up >= 0 ? '+' : ''}${fmt(up * 100, 0)}%).

Key assumptions:
${A.assets.map(a => `- ${a.name}: ${pct(a.pos)} chance of approval (benchmark ${pct(a.pos_benchmark)}), peak ${money(a.peak_b)}, launch ${a.launch}`).join('\n')}${A.dcf ? `\n- Current business: ${pct(A.dcf.g1)} growth in years 2-5, ${pct(A.dcf.margin_target)} FCF margin, ${pct(A.dcf.wacc, 1)} WACC` : ''}
- Discount rate ${pct(A.g.r, 1)}; ${v.net >= 0 ? 'net cash' : 'net debt'} ${money(Math.abs(v.net))}

What the market seems to believe: ${imp.text.replace(/<[^>]+>/g, '')}

Catalysts that test this: ${(bt().trials()[cur]?.programs || []).flatMap(p => (p.next_catalysts || []).map(c => `${c.event} (${c.timing})`)).slice(0, 3).join('; ') || 'none listed'}.

Why the market is wrong: ${A.thesis.why.trim() || '(write this in the box above)'}

Binary bet: if ${lead.name} works, about $${fmt(value({ leadPos: 1 }).price)}; if it fails, about $${fmt(value({ leadPos: 0 }).price)}.
Return hurdle: ${hurText()}

Kill conditions:
${(A.thesis.kill.trim() ? A.thesis.kill.trim().split(/\n+/) : killSuggest()).map(k => '- ' + k.replace(/^[-•]\s*/, '')).join('\n')}`;
}
function learn() {
  const L = [
    ['Price, market cap and enterprise value', 'Market cap is the share price times the number of shares: what the whole company costs. Enterprise value (EV) takes away the cash and adds back debt. EV is what the market pays for the drugs and business themselves. Many small biotechs trade for little more than their cash, which means the market gives their pipeline almost no value.'],
    ['rNPV: the standard tool for drug developers', 'For each drug: forecast yearly sales, keep the share that becomes profit, multiply by the chance the drug is ever approved, subtract the trial costs still to come, then discount each year back to today. Add the drugs up, add net cash, divide by shares. The chance of approval and peak sales do most of the work, which is why a single trial readout can move a stock 50% in a day: it resets the probability.'],
    ['Probability of success (PoS)', 'Industry data (BIO/Informa 2011-2020) say about 8% of drugs entering Phase 1 get approved, 15% from Phase 2, 52% from Phase 3 and 91% once filed. Your job as an analyst is to say why a specific drug is better or worse than average: a validated target, a strong Phase 2, a clean safety profile or a known biomarker all argue for more.'],
    ['Discount rate', 'A dollar in 2032 is worth less than a dollar today, and investors want paying for waiting and for risk. Big pharma is valued at 7-9% a year; small biotechs at 10-15%. In rNPV the clinical risk is already in the PoS, so the discount rate only needs to cover market risk.'],
    ['DCF for companies that already sell', 'For argenx, Sanofi or a company in launch, forecast revenue and free cash flow for 10 years, then add a "terminal value" for everything after, and discount it all back. Watch how much comes from the terminal value: if it is most of the answer, the long-run assumptions matter more than next year\'s sales.'],
    ['Multiples and comparables', 'EV ÷ sales and price ÷ earnings let you compare companies quickly. They only work between similar companies: a launch-stage biotech has a high EV/sales because sales are about to grow, not necessarily because it is expensive.'],
    ['Catalysts and binary events', 'Readouts, FDA decisions (PDUFA dates) and advisory committees are the moments when probabilities snap to 0 or near 100%. Before an event, the price sits between the "win" and "lose" values, weighted by the market\'s odds. You can estimate those odds by comparing the price with your win and lose scenarios.'],
    ['Dilution, cash runway and financing', 'A company that needs money before its drug sells will issue shares, often right after good news. Count the cash, the yearly burn and the runway. New shares spread the same value over more owners.'],
    ['Who owns it and who is betting against it', 'Specialist funds (RTW, Commodore, Baker, Fairmount) do deep science work, so their buying is a signal. Large short interest means many bets against the stock. 13D filings and option activity can hint at a takeover, and buyouts usually come at a 50-100% premium.'],
    ['Takeover value', 'For small and mid caps, a buyer\'s view matters: would big pharma pay more for this drug than the market does? Patent cliffs (Dupixent in 2031, Keytruda in 2028) push pharma to buy. If your rNPV is far below the price, the market may be pricing a takeout.']
  ];
  return L.map(([h, t], i) => `<details${i < 2 ? ' open' : ''}><summary>${esc(h)}</summary><p>${esc(t)}</p></details>`).join('');
}

/* ---------- events ---------- */
function bind() {
  $('vpick').addEventListener('click', e => { const b = e.target.closest('[data-vt]'); if (b) { cur = b.dataset.vt; A = load(cur); render(); } });
  $('vbody').addEventListener('input', e => {
    const id = e.target.id, val = +e.target.value;
    if (id === 't_why' || id === 't_kill') { A.thesis[id === 't_why' ? 'why' : 'kill'] = e.target.value; save(); $('vcase').textContent = caseText(value(), implied()); return; }
    if (e.target.type !== 'range') return;
    if (id === 'g_r') A.g.r = val; else if (id === 'g_m') A.g.margin = val;
    else if (/^a\d+_/.test(id)) { const [, i, k] = id.match(/^a(\d+)_(\w+)$/); A.assets[+i][k === 'peak' ? 'peak_b' : k] = val; }
    else if (A.dcf) ({ d_rev1: () => A.dcf.rev1 = val, d_g1: () => A.dcf.g1 = val, d_g2: () => A.dcf.g2 = val, d_m: () => A.dcf.margin_target = val, d_w: () => A.dcf.wacc = val, d_tg: () => A.dcf.tg = val })[id]?.();
    save(); live(id);
  });
  $('vbody').addEventListener('change', e => { if (e.target.type === 'range') render(); });
  $('vbody').addEventListener('click', async e => {
    if (e.target.id === 'vreset') { A = defaults(cur); save(); render(); }
    if (e.target.id === 'vcopy') { try { await navigator.clipboard.writeText($('vcase').textContent); $('vmsg').textContent = 'Copied.'; } catch { $('vmsg').textContent = 'Select the text and copy it.'; } }
    if (e.target.id === 'vnote') { const st = bt().state()[cur] || {}; const d = bt().today(); bt().upd(cur, { note: `${d} valuation:\n${$('vcase').textContent}\n\n${st.note || ''}` }); $('vmsg').textContent = 'Added to the top of your notes for ' + cur + '.'; }
  });
}
let raf = 0;
function live(id) {
  const o = $(id + 'o'); if (o) { const el = $(id); o.textContent = o.textContent; }
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    // update the slider readout, headline numbers and charts without rebuilding the inputs
    const el = $(id), out = $(id + 'o');
    if (out) { const v = +el.value, k = id.replace(/^a\d+_/, ''); out.textContent = k === 'peak' ? money(v) : k === 'launch' ? v : ['d_rev1'].includes(id) ? money(v, 2) : pct(v, ['g_r', 'd_w'].includes(id) ? 1 : id === 'd_tg' ? 2 : 0); }
    const s = V.stocks[cur], v = value(), up = v.price / s.price - 1, b = document.querySelectorAll('.verdict b');
    if (b.length === 3) { b[1].textContent = '$' + fmt(v.price); b[2].textContent = (up >= 0 ? '+' : '−') + fmt(Math.abs(up) * 100, 0) + '%'; b[2].className = up >= 0 ? 'up' : 'dn'; b[2].previousElementSibling.textContent = (up >= 0 ? 'Upside' : 'Downside') + ' to your model'; }
    if ($('vpayt')) { $('vpayt').textContent = payText(); $('vhur').textContent = hurText(); $('vcase').textContent = caseText(v, implied()); }
    for (const [fid, fn] of [['vff', football], ['vbr', bridge], ['vrev', revenue], ['vpay', payoff]]) { const box = $(fid); if (box) box.querySelector('svg').innerHTML = fn(box.clientWidth, box.clientHeight); }
  });
}
function start() {
  if (!window.BT || V) return;
  fetch('data/valuation.json', { cache: 'no-store' }).then(r => r.json()).then(j => {
    V = j; cur = (bt().sel() && V.stocks[bt().sel()]) ? bt().sel() : Object.keys(V.stocks)[0]; A = load(cur); bind(); render();
  }).catch(() => { $('vbody').innerHTML = '<p class="empty">Could not load the valuation data.</p>'; });
}
document.addEventListener('bt:data', start);
start();
addEventListener('hashchange', () => { if (location.hash === '#valuation' && V) { const s = bt().sel(); if (s && V.stocks[s] && s !== cur) { cur = s; A = load(cur); } render(); } });
}
