/* Market value charts (Dynasty Dealer values; history from the droplet's database export in data/vh/):
   - #valueprod: value vs production. Each player's market value against their fantasy points per game this season,
     with a best-fit line; the players furthest above it look pricey for their output, those below it look cheap.
   - #valcompare?p=<id>,<id>: up to three players' dynasty value histories on one chart.
   - #teamvalue?team=<abbr>: a team's total dynasty value (QBs, RBs, WRs, TEs) since 2019 against the league average,
     plus where every team stands today. */
{
const F = window.Fumbull, FP = ['QB', 'RB', 'WR', 'TE'];
const S = { pos: 'WR', y: 'dyn', range: 'all' };
const q = k => new URLSearchParams(location.hash.split('?')[1] || '').get(k);
const day = d => Date.parse(d + 'T12:00:00Z');
const longDate = d => new Date(day(d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const vfmt = v => Math.round(v).toLocaleString('en-US');
const getJ = (u, c, k) => c[k] !== undefined ? c[k] : (c[k] = null, F.getJSON(u.replace(/^data\//, '')).then(j => { c[k] = j || false; F.route(true); }), null);

// weekly sample days between two dates (plus the last day), and a step-filled series on them
const weekly = (a, b) => { const out = []; for (let x = day(a); x < day(b); x += 7 * 864e5) out.push(new Date(x).toISOString().slice(0, 10)); return [...out, b]; };
const fillOn = (days, pts) => { let i = 0, cur = null; return days.map(d => { while (i < pts.length && pts[i][0] <= d) cur = pts[i++][1]; return cur; }); };
const since = r => r === 'all' ? '0000' : new Date(Date.now() - (r === '1y' ? 365 : 3 * 365) * 864e5).toISOString().slice(0, 10);
const rangeSeg = () => F.seg('vcrange', [['1y', '1 year'], ['3y', '3 years'], ['all', 'Since 2019']], S.range, 'Range');
const estNote = until => `<p class="small mute">Before ${until ? longDate(until) : 'Dynasty Dealer values start'}, dynasty values are estimates from <a href="https://github.com/dynastyprocess/data" rel="noopener">DynastyProcess</a> (weekly expert rankings), converted to Dynasty Dealer's scale.</p>`;

/* ---------- value vs production ---------- */
function vpRows() {
  const out = [];
  for (const a of F.mvAssets()) {
    if (!a.p || a.pos !== S.pos || a.p.wk.length < 4) continue;
    const v = S.y === 'dyn' ? a.v : F.mvRed(a.k);
    if (v == null || v < 5) continue; // under 500: mostly free agents and retired players
    out.push({ p: a.p, x: F.ppg(a.p), y: v * 100 });
  }
  if (out.length < 3) return { rows: out };
  const n = out.length, mx = out.reduce((s, r) => s + r.x, 0) / n, my = out.reduce((s, r) => s + r.y, 0) / n;
  const b = out.reduce((s, r) => s + (r.x - mx) * (r.y - my), 0) / (out.reduce((s, r) => s + (r.x - mx) ** 2, 0) || 1), a = my - b * mx;
  out.forEach(r => { r.fit = a + b * r.x; r.res = r.y - r.fit; });
  const sd = Math.sqrt(out.reduce((s, r) => s + r.res ** 2, 0) / n);
  out.forEach(r => { r.tag = r.res > sd ? 'over' : r.res < -sd ? 'under' : ''; });
  return { rows: out, a, b };
}
function drawVP() {
  const svg = document.getElementById('vpsc'); if (!svg) return;
  const { rows, a, b } = vpRows(), W = svg.clientWidth, H = svg.clientHeight, pad = { l: 56, r: 16, t: 14, b: 40 };
  if (W < 120 || rows.length < 3) return;
  const x1 = Math.max(...rows.map(r => r.x)) * 1.05, y1 = Math.min(10000, Math.max(...rows.map(r => r.y)) * 1.05);
  const X = v => pad.l + v / x1 * (W - pad.l - pad.r), Y = v => H - pad.b - v / y1 * (H - pad.t - pad.b);
  const yt = [0, 2500, 5000, 7500, 10000].filter(v => v <= y1), xt = []; for (let v = 0; v <= x1; v += x1 > 20 ? 5 : 2) xt.push(v);
  const lab = [...rows].filter(r => r.tag).sort((m, n) => Math.abs(n.res) - Math.abs(m.res)).slice(0, W < 520 ? 4 : 8), placed = [];
  const fitL = [0, x1].map(x => [X(x), Y(Math.max(0, Math.min(y1, a + b * x)))]);
  svg.innerHTML = `${yt.map(v => `<line x1="${pad.l}" x2="${W - pad.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${pad.l - 8}" y="${Y(v) + 4}" text-anchor="end">${vfmt(v)}</text>`).join('')}
    ${xt.map(v => `<text x="${X(v)}" y="${H - pad.b + 18}" text-anchor="middle">${v}</text>`).join('')}
    <text x="${(pad.l + W - pad.r) / 2}" y="${H - 6}" text-anchor="middle">${F.FMT[F.fmt]} points per game</text>
    <line x1="${fitL[0][0]}" y1="${fitL[0][1]}" x2="${fitL[1][0]}" y2="${fitL[1][1]}" stroke="var(--mute)" stroke-dasharray="5 4" stroke-width="1.5"/>
    ${rows.map(r => `<a href="#p-${F.esc(r.p.id)}" ${(t => `data-tip="${t}" aria-label="${t}"`)(`${F.esc(r.p.name)}: ${vfmt(r.y)} value, ${F.f1(r.x)} points per game${r.tag ? r.tag === 'over' ? ' (pricey for the output)' : ' (cheap for the output)' : ''}`)}><circle cx="${X(r.x)}" cy="${Y(r.y)}" r="6" class="vp-${r.tag || 'mid'}" stroke="var(--card)" stroke-width="2"/><circle cx="${X(r.x)}" cy="${Y(r.y)}" r="13" fill="transparent"/></a>`).join('')}
    ${lab.map(r => { const cx = X(r.x), cy = Y(r.y), nm = F.shortName ? F.shortName(r.p.name) : r.p.name, w = nm.length * 7 + 4;
      const tries = [[cx + 9, cy + 4, 'start'], [cx - 9, cy + 4, 'end'], [cx, cy - 10, 'middle'], [cx, cy + 18, 'middle']];
      const box = ([x, y, an]) => { const x0 = an === 'start' ? x : an === 'end' ? x - w : x - w / 2; return [x0, y - 11, x0 + w, y + 2]; };
      const pick = tries.find(t => { const bx = box(t); return bx[0] > pad.l && bx[2] < W && !placed.some(o => bx[0] < o[2] && bx[2] > o[0] && bx[1] < o[3] && bx[3] > o[1]); }) || tries[0];
      placed.push(box(pick)); return `<text class="lbl" x="${pick[0]}" y="${pick[1]}" text-anchor="${pick[2]}">${F.esc(nm)}</text>`; }).join('')}`;
}
function vpView() {
  setTimeout(drawVP);
  const { rows } = vpRows(), dyn = S.y === 'dyn';
  const list = (tag, title, note) => { const r = rows.filter(x => x.tag === tag).sort((m, n) => tag === 'over' ? n.res - m.res : m.res - n.res).slice(0, 8);
    return `<div class="card flush scroll"><h2>${title}</h2>${r.length ? `<table><thead><tr><th class="l">Player</th><th>Value</th><th>Pts/game</th><th>${tag === 'over' ? 'Above' : 'Below'} the line</th></tr></thead><tbody>${r.map(x => `<tr><td class="l">${F.pLink(x.p)}</td><td>${vfmt(x.y)}</td><td>${F.f1(x.x)}</td><td>${vfmt(Math.abs(x.res))}</td></tr>`).join('')}</tbody></table>` : F.empty('Nobody stands out', 'No player is far from the line at this position.')}<p class="note">${note}</p></div>`; };
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#dynasty">← Dynasty and keeper tools</a><h1>Value vs production</h1><p>Market value against fantasy points per game this season. Players well above the line cost more than their scoring suggests (often youth or upside); players below it are producing more than their price.</p></div></section>
  <section class="sec"><div class="wrap"><div class="controls">${F.seg('vppos', FP, S.pos, 'Position')}${F.seg('vpy', [['dyn', 'Dynasty'], ['red', 'Redraft']], S.y, 'Value')}</div>
  <div class="card"><h2>${S.pos}s: ${dyn ? 'dynasty' : 'redraft'} value vs points per game</h2>${rows.length < 3 ? F.empty('Not enough players', 'Values are still loading or too few players have 4+ games.') : `<div class="vp-key small"><span><i class="vp-over"></i>Pricey for the output</span><span><i class="vp-mid"></i>Close to the line</span><span><i class="vp-under"></i>Cheap for the output</span><span><i class="vp-fit"></i>Best fit</span></div><svg id="vpsc" class="vpsc" role="group" aria-label="${S.pos} ${dyn ? 'dynasty' : 'redraft'} value against points per game"></svg>`}
  <p class="note">Players with 4 or more games. "Pricey" and "cheap" mean more than one standard deviation from the line. ${F.mvCredit()}</p></div>
  <div class="grid2">${list('over', 'Pricey for the output', dyn ? 'Usually young players the market expects to grow.' : 'The market expects more than they\'ve shown.')}${list('under', 'Cheap for the output', dyn ? 'Usually older producers; good win-now buys.' : 'Producing above their price; buy-low targets.')}</div></div></section>`;
}
addEventListener('resize', () => { clearTimeout(drawVP.t); drawVP.t = setTimeout(drawVP, 120); });

/* ---------- compare value history ---------- */
const VH = {};
const ids = () => (q('p') || '').split(',').filter(Boolean).slice(0, 3);
const setIds = a => { location.hash = '#valcompare' + (a.length ? '?p=' + a.join(',') : ''); };
const nameOf = k => F.D.P[k]?.name || F.mvAssets().find(a => a.k === k)?.name || k;
function vcView() {
  const sel = ids(), waiting = sel.filter(k => getJ(`data/vh/${k.replace(':', '-')}.json`, VH, k) === null && VH[k] === null);
  const opts = F.mvAssets().filter(a => !a.pick && FP.includes(a.pos)).slice(0, 400).sort((m, n) => m.name.localeCompare(n.name));
  let chart = '';
  const have = sel.filter(k => VH[k]);
  if (have.length) {
    const from = since(S.range), last = have.map(k => VH[k].last).sort().at(-1);
    const pts = have.map(k => [...(VH[k].dyn_dp || []).filter(x => !VH[k].dyn?.length || x[0] < VH[k].dyn[0][0]), ...(VH[k].dyn || [])]);
    const first = pts.flatMap(a => a.map(x => x[0])).filter(d => d >= from).sort()[0];
    if (first && first < last) {
      const days = weekly(first, last);
      const lab = d => new Date(day(d)).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
      chart = F.lineChart({ aria: 'Dynasty value history compared', xName: 'Date', x: days.map(lab), tipX: i => longDate(days[i]), yMin: 0, none: '–', labelW: 70, noDots: days.length > 30, fmt: vfmt, series: have.map((k, i) => ({ name: nameOf(k), vals: fillOn(days, pts[i]) })) });
    }
  }
  const until = have.map(k => VH[k].dyn?.[0]?.[0]).filter(Boolean).sort()[0];
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#dynasty">← Dynasty and keeper tools</a><h1>Compare value history</h1><p>Up to three players' dynasty trade value over time, on one chart. Handy when you're weighing a trade.</p></div></section>
  <section class="sec"><div class="wrap"><div class="controls"><label class="vc-add">Add a player<input list="vc-names" id="vc-in" placeholder="Type a name" ${sel.length >= 3 ? 'disabled' : ''}></label><datalist id="vc-names">${opts.map(a => `<option value="${F.esc(a.name)} (${a.pos}${a.team ? ', ' + F.esc(a.team) : ''})"></option>`).join('')}</datalist>${rangeSeg()}</div>
  <div class="card"><h2>Dynasty value</h2>${sel.length ? `<p class="vc-chips">${sel.map(k => `<span class="pill">${F.esc(nameOf(k))} <button type="button" data-vcrm="${F.esc(k)}" aria-label="Remove ${F.esc(nameOf(k))}">×</button></span>`).join(' ')}</p>` : ''}
  ${!sel.length ? F.empty('Pick a player', 'Add up to three players to compare their dynasty value over time.') : waiting.length ? '<p class="mute">Loading value history…</p>' : chart || F.empty('No history yet', 'These players have no saved value history in this range.')}
  ${chart ? estNote(until) : ''}<p class="note">${F.mvCredit()}</p></div></div></section>`;
}
document.addEventListener('change', e => {
  if (e.target.id !== 'vc-in') return;
  const v = e.target.value, a = F.mvAssets().find(x => !x.pick && `${x.name} (${x.pos}${x.team ? ', ' + x.team : ''})` === v) || F.mvAssets().find(x => !x.pick && x.name.toLowerCase() === v.trim().toLowerCase());
  if (a && !ids().includes(a.k)) setIds([...ids(), a.k].slice(0, 3));
});

/* ---------- team value over time ---------- */
const TV = {};
function tvView() {
  const T = getJ('data/vh/teams.json', TV, 'x'), team = (q('team') || F.myTeam?.() || 'KC').toUpperCase();
  if (T === null) return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#dynasty">← Dynasty and keeper tools</a><h1>Team value over time</h1></div></section><section class="sec"><div class="wrap"><p class="mute">Loading…</p></div></section>`;
  const teams = T ? Object.keys(T.teams).filter(t => F.D.T[t]).sort((m, n) => F.D.T[m].name.localeCompare(F.D.T[n].name)) : [];
  let chart = '', table = '';
  if (T && T.teams[team]) {
    const from = since(S.range), all = Object.values(T.teams).flat().map(x => x[0]).filter(d => d >= from).sort();
    const days = weekly(all[0], T.last || all.at(-1)), lab = d => new Date(day(d)).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    const per = teams.map(t => fillOn(days, T.teams[t])), avg = days.map((_, i) => { const v = per.map(a => a[i]).filter(x => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; });
    const rank = days.map((_, i) => { const me = per[teams.indexOf(team)][i]; return me == null ? null : 1 + per.filter(a => a[i] != null && a[i] > me).length; });
    const mine = per[teams.indexOf(team)], idx = mine.map((v, i) => v == null || !avg[i] ? null : v / avg[i] * 100);
    chart = mine.filter(v => v != null).length < 2 ? `<p class="mute">Only ${mine.some(v => v != null) ? 'one day' : 'no days'} of team values so far, so there's no line to draw yet. The full history since 2019 fills in after the server's next daily value update.</p>` : F.lineChart({ aria: `${F.D.T[team].name} dynasty value against the league average over time`, xName: 'Date', x: days.map(lab), tipX: i => `${longDate(days[i])}${mine[i] != null ? `: total ${vfmt(mine[i])}, ranked ${rank[i]} of 32` : ''}`, none: '–', labelW: 70, noDots: days.length > 30, fmt: v => Math.round(v) + '%', series: [{ name: F.D.T[team].name, vals: idx }], ref: { v: 100, label: 'League average' } });
    const now = teams.map(t => [t, T.teams[t].at(-1)[1]]).sort((m, n) => n[1] - m[1]), top = now[0][1];
    table = `<div class="card flush scroll"><h2>Every team today</h2><table><thead><tr><th>#</th><th class="l">Team</th><th class="l">Total dynasty value</th></tr></thead><tbody>${now.map(([t, v], i) => `<tr${t === team ? ' class="me"' : ''}><td>${i + 1}</td><td class="l"><a href="#teamvalue?team=${t}">${F.tmb(t)}${F.esc(F.D.T[t].name)}</a></td><td class="l"><span class="tv-bar"><i data-s="--w:${(v / top * 100).toFixed(1)}%"></i></span>${vfmt(v)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#dynasty">← Dynasty and keeper tools</a><h1>Team value over time</h1><p>The total dynasty trade value of each team's quarterbacks, running backs, receivers, and tight ends since 2019. A rising line means a team is stocking young talent; a falling one, an aging or thinning roster.</p></div></section>
  <section class="sec"><div class="wrap"><div class="controls"><label class="vc-add">Team<select id="tv-team">${teams.map(t => `<option value="${t}"${t === team ? ' selected' : ''}>${F.esc(F.D.T[t].name)}</option>`).join('')}</select></label>${T && Object.values(T.teams).some(a => a.length > 1) ? rangeSeg() : ''}</div>
  ${!T ? F.empty('Not available yet', 'Team value history appears once the value database has been built on the server.') : `<div class="card"><h2>${F.esc(F.D.T[team]?.name || team)}</h2>${chart}${estNote(T.est_until)}<p class="note">The line is the team's total as a share of the league average (100% = average), so it compares fairly across years. Hover for the total and rank. Players are counted with the team they were on at the time. ${F.mvCredit()}</p></div>${table}`}</div></section>`;
}
document.addEventListener('change', e => { if (e.target.id === 'tv-team') location.hash = '#teamvalue?team=' + e.target.value; });
document.addEventListener('click', e => {
  const t = e.target.closest('[data-vppos],[data-vpy],[data-vcrange],[data-vcrm]'); if (!t) return;
  const d = t.dataset;
  if (d.vcrm) return setIds(ids().filter(k => k !== d.vcrm));
  if (d.vppos) S.pos = d.vppos; else if (d.vpy) S.y = d.vpy; else if (d.vcrange) S.range = d.vcrange;
  F.route(true);
});

const need = () => F.mvReady() ? null : F.mvLoad();
F.pages.push({ id: 'valueprod', match: h => h === 'valueprod', nav: 'fantasy', need, view: vpView });
F.pages.push({ id: 'valcompare', match: h => h === 'valcompare', nav: 'fantasy', need, view: vcView });
F.pages.push({ id: 'teamvalue', match: h => h === 'teamvalue', nav: 'fantasy', need, view: tvView });
F.search.push(q => [
  ...(/value|overvalued|undervalued|production/.test(q) ? [{ href: '#valueprod', l: 'Value vs production', s: 'Who is pricey or cheap for their scoring' }] : []),
  ...(/value|compare|history/.test(q) ? [{ href: '#valcompare', l: 'Compare value history', s: 'Dynasty value over time, side by side' }] : []),
  ...(/team value|roster value|value/.test(q) ? [{ href: '#teamvalue', l: 'Team value over time', s: 'Each team\'s dynasty roster value since 2019' }] : []),
]);
}
