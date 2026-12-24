/* Fantasy batch 5:
   - Dynasty → My league: a connected Sleeper league's rosters on Dynasty Dealer market values: total value, league rank,
     value by position and an age curve (share of value by age group). Picks aren't counted.
   - #prospect-<cfb id>: a page per incoming rookie prospect: college season, size, board rank, and "Plays like"
     comparisons with current NFL players' final college seasons (data/college.json) plus size (data/bio.json combine).
   - #movers: waiver value tracker. Biggest market value climbers, redraft (PPR) or dynasty, over the last week of
     daily snapshots (data/values-hist.json). Until a few days of history exist, redraft falls back to recent form.
     With a Sleeper league connected it can show only free agents.
   - #byes: bye week planner. Your Sleeper roster (or a list saved in this browser, fumbull.byes) against each team's
     bye week; flags weeks where the lineup can't be filled and suggests pickups. */
{
const F = window.Fumbull, { esc } = F;
const FP = ['QB', 'RB', 'WR', 'TE'];
const getj = n => F.getJSON(n);
const S = Object.assign({ mode: 'redraft', pos: 'ALL', free: false, roster: [] }, F.store.get('byes', {}));
const save = () => F.store.set('byes', S);
const connectCard = what => `<div class="card"><h2>Connect your Sleeper league</h2><p class="mute">${what}</p><button class="btn" data-f5connect>Connect Sleeper</button></div>`;
document.addEventListener('click', e => { if (e.target.closest('[data-f5connect]')) { F.ui.ftab = 'league'; location.hash = '#fantasy'; } });

/* ---------- Dynasty: My league ---------- */
const AGES = [['24 and under', a => a <= 24], ['25 to 27', a => a >= 25 && a <= 27], ['28 to 30', a => a >= 28 && a <= 30], ['31 and up', a => a >= 31]];
F.dynLeagueTab = () => {
  if (!F.SL) return connectCard('Pull in your dynasty league from Sleeper to see every roster\'s total market value, its age curve, and where your team ranks.');
  F.slEnsure();
  const s = F.slState();
  if (!s) return `<div class="card">${F.loadingHTML('Loading your league from Sleeper…')}</div>`;
  const A = Object.fromEntries(F.mvAssets().map(a => [a.k, a]));
  const teams = [s.mine, ...s.teams].filter(Boolean).map(r => {
    const ps = (r.players || []).map(id => A[s.M[id]?.id] || A['sl:' + id]).filter(Boolean).sort((a, b) => b.v - a.v);
    const tot = ps.reduce((t, a) => t + a.v, 0) || 1;
    const pos = Object.fromEntries(FP.map(p => [p, ps.filter(a => a.pos === p).reduce((t, a) => t + a.v, 0)]));
    const ages = AGES.map(([, f]) => ps.filter(a => a.age && f(a.age)).reduce((t, a) => t + a.v, 0) / tot * 100);
    const aged = ps.filter(a => a.age), age = aged.reduce((t, a) => t + a.age * a.v, 0) / Math.max(1, aged.reduce((t, a) => t + a.v, 0));
    return { r, me: r === s.mine, name: s.name(r), ps, tot: ps.reduce((t, a) => t + a.v, 0), pos, ages, age };
  }).sort((a, b) => b.tot - a.tot);
  teams.forEach((t, i) => { t.rank = i + 1; });
  FP.forEach(p => [...teams].sort((a, b) => b.pos[p] - a.pos[p]).forEach((t, i) => { t['r' + p] = i + 1; }));
  const me = teams.find(t => t.me), n = teams.length;
  const bar = t => `<span class="agebar" role="img" aria-label="${AGES.map(([l], i) => `${l}: ${Math.round(t.ages[i])}%`).join(', ')}">${t.ages.map((w, i) => `<i class="a${i}" data-s="flex:${w}"></i>`).join('')}</span>`;
  const legend = `<p class="agekey small">${AGES.map(([l], i) => `<span><i class="a${i}"></i>${l}</span>`).join('')}</p>`;
  const mine = me ? `<div class="card"><div class="head"><h2>${esc(me.name)}</h2><span class="mute small">${esc(F.SL.lname)}</span></div>
    <div class="kv"><div><span>League rank</span><b>${me.rank} of ${n}</b></div><div><span>Total market value</span><b>${F.mvTxt(me.tot)}</b></div><div><span>Value-weighted age</span><b>${F.f1(me.age)}</b></div>${FP.map(p => `<div><span>${p} room</span><b>${F.ord(me['r' + p])}</b></div>`).join('')}</div>
    <h3>Age curve</h3>${bar(me).replace("agebar", "agebar big")}${legend}
    <p class="mute small">${me.ages[0] + me.ages[1] >= 55 ? 'Young core: most of your value is 27 or younger, so you can play the long game.' : me.ages[2] + me.ages[3] >= 50 ? 'Win-now roster: half your value is 28 or older. Push this year, or sell the veterans before they slide.' : 'Balanced ages across the roster.'}</p></div>
    <div class="card flush scroll"><h2>Your players by value</h2><table><thead><tr><th>#</th><th class="l stk">Player</th><th>Pos</th><th>Age</th><th>Value</th><th>7-day change</th></tr></thead><tbody>
    ${me.ps.map((a, i) => { const c = F.mvChange(a.k, 7); return `<tr><td>${i + 1}</td><td class="l stk">${F.mvLink(a)}</td><td>${a.pos}</td><td>${a.age || '–'}</td><td><b>${F.mvTxt(a.v)}</b></td><td>${c == null ? '<span class="mute">–</span>' : `<span class="${c > 0.05 ? 'good' : c < -0.05 ? 'bad' : 'mute'}">${F.mvTxt(c, true)}</span>`}</td></tr>`; }).join('')}</tbody></table></div>` : '';
  return `<div class="stack">${mine}<div class="card flush scroll"><h2>League power ranking by value</h2><table><thead><tr><th>#</th><th class="l stk">Team</th><th>Total</th>${FP.map(p => `<th>${p}</th>`).join('')}<th>Age</th><th class="l">Age curve</th></tr></thead><tbody>
    ${teams.map(t => `<tr class="${t.me ? 'me' : ''}"><td>${t.rank}</td><td class="l stk">${esc(t.name)}</td><td><b>${F.mvTxt(t.tot)}</b></td>${FP.map(p => `<td>${F.mvTxt(t.pos[p])} <span class="mute small">${F.ord(t['r' + p])}</span></td>`).join('')}<td>${F.f1(t.age)}</td><td class="l">${bar(t)}</td></tr>`).join('')}</tbody></table>
    ${legend}<p class="note">${F.mvCredit()} Totals add every rostered player's market value; draft picks aren't counted. Age is weighted by value. Dynasty Dealer's dynasty values are superflex-based.</p></div></div>`;
};

/* ---------- prospect pages ---------- */
let COL = null, BIO = null, cbusy = null;
const loadCol = () => cbusy ||= Promise.all([getj('college.json'), getj('bio.json')]).then(([c, b]) => { COL = c || { players: {} }; BIO = b || {}; });
const FEAT = { QB: [['passing', 'YDS'], ['passing', 'TD'], ['passing', 'INT'], ['rushing', 'YDS'], ['rushing', 'TD']],
  RB: [['rushing', 'CAR'], ['rushing', 'YDS'], ['rushing', 'TD'], ['receiving', 'REC'], ['receiving', 'YDS']],
  WR: [['receiving', 'REC'], ['receiving', 'YDS'], ['receiving', 'TD'], ['rushing', 'YDS']], TE: [['receiving', 'REC'], ['receiving', 'YDS'], ['receiving', 'TD']] };
const ftxt = (pos, st) => FEAT[pos].map(([c, k]) => `${Math.round(st[c]?.[k] || 0)} ${{ YDS: c === 'passing' ? 'pass yds' : c === 'rushing' ? 'rush yds' : 'rec yds', TD: c === 'passing' ? 'pass TD' : c === 'rushing' ? 'rush TD' : 'rec TD', INT: 'INT', CAR: 'carries', REC: 'rec' }[k]}`).join(', ');
const COMPS = {};
function comps(pr) {
  if (COMPS[pr.id]) return COMPS[pr.id];
  const feats = FEAT[pr.pos], pool = [];
  for (const [id, seasons] of Object.entries(COL.players || {})) {
    const p = F.D.P[id]; if (!p || p.pos !== pr.pos || !seasons.length) continue;
    const last = seasons[seasons.length - 1], c = BIO[id]?.cmb || {};
    pool.push({ p, yr: last[0], school: last[1], st: last[2], ht: c.ht, wt: c.wt });
  }
  const val = (st, [c, k]) => st?.[c]?.[k] || 0;
  const dims = [...feats.map(f => x => val(x.st, f)), x => x.ht, x => x.wt];
  const sd = dims.map(d => { const v = pool.map(d).filter(x => x != null); const m = v.reduce((a, b) => a + b, 0) / Math.max(1, v.length); return [m, Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, v.length)) || 1]; });
  const me = dims.map(d => d(pr));
  const out = pool.map(x => {
    let d = 0, k = 0;
    dims.forEach((f, i) => { const a = me[i], b = f(x); if (a == null || b == null) return; d += ((a - b) / sd[i][1]) ** 2 * (i >= feats.length ? 0.6 : 1); k++; });
    return { ...x, d: Math.sqrt(d / Math.max(1, k)) };
  }).sort((a, b) => a.d - b.d).slice(0, 5);
  return (COMPS[pr.id] = out);
}
const inch = h => h ? `${Math.floor(h / 12)}'${Math.round(h % 12)}"` : '–';
function prospectView(h) {
  const id = h.slice(9), B = F.rk27.board(), i = B.rows.findIndex(r => r.id === id), r = B.rows[i];
  const C = F.rk27.C(), raw = C.p.players.find(p => String(p[0]) === id);
  if (!r && !raw) return F.notFound();
  const pr = r || { id, name: raw[1], pos: raw[2], team: C.T[raw[3]], cls: raw[5] };
  const st = Object.fromEntries(Object.entries(raw?.[4] || {}).map(([c, a]) => [c, Object.fromEntries((C.p.cats[c] || []).map((k, j) => [k, a[j]]))]));
  const ht = raw?.[6] || null, wt = raw?.[7] || null, ok = FP.includes(pr.pos);
  const cs = ok ? comps({ id, pos: pr.pos, st, ht, wt }) : [];
  const posRank = r ? B.rows.filter(x => x.pos === r.pos).indexOf(r) + 1 : null;
  const statRows = Object.entries(st).filter(([c]) => ['passing', 'rushing', 'receiving'].includes(c));
  return `<section class="hero ink"><div class="wrap"><p class="crumb"><a href="#dynasty">Dynasty</a> › Incoming rookies</p><h1>${esc(pr.name)}</h1>
    <p>${esc(pr.pos)} · ${pr.team?.id ? `<a href="#college-t-${pr.team.id}">${esc(pr.team.school)}</a>` : esc(pr.team?.school || '')}${pr.cls ? ` · ${F.rk27.CLS[pr.cls] || ''}` : ''}${r?.dec ? ' · <span class="pill good">Declared</span>' : ''}</p>
    <div class="figs"><div class="fig"><b>${i >= 0 ? '#' + (i + 1) : '–'}</b><span>Rookie big board</span></div><div class="fig"><b>${posRank ? pr.pos + posRank : '–'}</b><span>At his position</span></div><div class="fig"><b>${inch(ht)}</b><span>Height</span></div><div class="fig"><b>${wt ? wt + ' lb' : '–'}</b><span>Weight</span></div>${r?.pick ? `<div class="fig"><b>${esc(r.pick[3])}</b><span>Drafted Rd ${r.pick[1]}, #${r.pick[0]}</span></div>` : ''}</div>
    <p class="mt pl-links"><a class="btn" href="#college-p-${esc(id)}">College player page</a> <a class="btn" href="#nfldraft">NFL Draft tracker</a></p></div></section>
  <section class="sec"><div class="wrap stack">
    <div class="card"><h2>${F.D.meta.season} college season</h2>${statRows.length ? `<div class="kv">${statRows.map(([c, o]) => `<div><span>${c[0].toUpperCase() + c.slice(1)}</span><b>${Object.entries(o).filter(([k]) => k !== 'LONG').map(([k, v]) => `${v ?? 0} ${k === 'COMPLETIONS' ? 'cmp' : k.toLowerCase()}`).join(' · ')}</b></div>`).join('')}</div>` : '<p class="mute">No passing, rushing, or receiving stats this season.</p>'}
      ${r?.pts ? `<p class="small mute">${F.f1(r.pts)} college fantasy points (${F.FMT[F.fmt]}), big board value ${F.f1(r.v)}.</p>` : ''}${!ht ? '<p class="note">Height and weight arrive with the next college data update.</p>' : ''}</div>
    ${ok ? `<div class="card flush scroll"><h2>Plays like</h2><table><thead><tr><th class="l stk">NFL player</th><th class="l">Final college season</th><th>Size</th><th>Fantasy pts per game now</th><th>Match</th></tr></thead><tbody>
    ${cs.map(x => `<tr><td class="l stk">${F.pLink(x.p)} <span class="mute small">${esc(x.p.team)}</span></td><td class="l small">${x.yr} ${esc(x.school)}: ${esc(ftxt(pr.pos, x.st))}</td><td class="small">${inch(x.ht)}${x.wt ? ', ' + x.wt : ''}</td><td>${x.p.wk.length ? F.f1(F.ppg(x.p)) : '–'}</td><td><b>${Math.max(0, Math.round(100 - x.d * 40))}%</b></td></tr>`).join('') || '<tr><td colspan="5" class="empty">No comparisons found.</td></tr>'}</tbody></table>
    <p class="note">His line: ${esc(ftxt(pr.pos, st))}. Compared with today's NFL ${pr.pos}s in their final college season on the same stats${ht ? ', plus height and weight (from the combine)' : ''}. A production comparison, not a scouting report. College data provided by <a href="https://collegefootballdata.com" rel="noopener">CollegeFootballData.com</a>; not official NCAA data.</p></div>` : ''}
  </div></section>`;
}
F.pages.push({ id: 'prospect', match: h => h.startsWith('prospect-'), nav: 'fantasy', need: () => { const w = [F.rk27.ready() ? null : F.rk27.load(), COL ? null : loadCol(), F.draftLoad ? F.draftLoad() : null].filter(Boolean); return w.length ? Promise.all(w) : null; }, view: prospectView });

/* ---------- waiver value tracker ---------- */
function moversView() {
  F.slEnsure();
  const lg = F.slState(), days = F.mvDays(), win = days >= 8 ? 7 : days - 1, dyn = S.mode === 'dynasty';
  const useHist = win >= 1;
  const A = F.mvAssets().filter(a => a.p && FP.includes(a.pos));
  let rows = A.map(a => {
    const p = a.p, v = dyn ? a.v : F.mvRed(a.k), ch = useHist ? (dyn ? F.mvChange(a.k, win) : F.mvRedChange(a.k, win)) : null;
    const form = p.wk.length >= 3 ? F.avg(p.wk.slice(-3).map(F.pts)) - F.ppg(p) : null;
    return { a, p, v, ch, form, move: useHist ? ch : dyn ? null : form };
  }).filter(x => x.move != null && (S.pos === 'ALL' || x.a.pos === S.pos));
  if (S.free && lg?.mine) rows = rows.filter(x => !F.slTaken(x.p));
  rows.sort((x, y) => y.move - x.move);
  const top = rows.slice(0, 40);
  const fmtc = c => c == null ? '<span class="mute">–</span>' : `<span class="${c > 0.05 ? 'good' : c < -0.05 ? 'bad' : 'mute'}">${useHist ? F.mvTxt(c, true) : F.sgn(c, 1)}</span>`;
  const how = useHist ? `Change in ${dyn ? 'dynasty' : 'redraft (PPR)'} market value over the last ${win} day${win > 1 ? 's' : ''}.` : dyn ? '' : 'Market history is just starting, so for now this ranks recent form: points per game over the last 3 games minus the season average. Value changes take over after a couple of days.';
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#fantasy">← Fantasy hub</a>${F.modeBar(dyn ? 'dynasty' : 'redraft')}<h1>Waiver value tracker</h1><p>Whose value is climbing fastest right now. Grab them before your leaguemates do.</p></div></section>
  <section class="sec"><div class="wrap"><div class="controls">${F.seg('mvmode', [['redraft', 'Redraft'], ['dynasty', 'Dynasty']], S.mode, 'Values')}${F.seg('mvpos', ['ALL', ...FP], S.pos, 'Position')}${lg?.mine ? F.seg('mvfree', [['0', 'Everyone'], ['1', 'Free agents']], S.free ? '1' : '0', 'Show') : ''}</div>
  ${!top.length ? F.empty('Values are building up', dyn ? 'Dynasty movers need at least two days of daily market values. Check back tomorrow.' : 'Nothing to show for this filter.') : `<div class="card flush scroll"><h2>Fastest climbers</h2><table><thead><tr><th>#</th><th class="l stk">Player</th><th>Pos</th><th>Team</th><th>${dyn ? 'Dynasty' : 'Redraft'} value</th><th>${useHist ? win + '-day change' : 'Form vs season'}</th><th>Last 3 avg</th><th>Season avg</th>${lg?.mine ? '<th><span class="vh">Roster</span></th>' : ''}</tr></thead><tbody>
  ${top.map((x, i) => `<tr><td>${i + 1}</td><td class="l stk">${F.pLink(x.p)}${F.injPill(x.p)}</td><td>${x.a.pos}</td><td>${F.tLink(x.p.team)}</td><td><b>${F.mvTxt(x.v)}</b></td><td>${fmtc(x.move)}</td><td>${x.p.wk.length ? F.f1(F.avg(x.p.wk.slice(-3).map(F.pts))) : '–'}</td><td>${x.p.wk.length ? F.f1(F.ppg(x.p)) : '–'}</td>${lg?.mine ? `<td>${F.slMine(x.p) ? '<span class="pill good">Yours</span>' : F.slTaken(x.p) ? '<span class="mute small">Rostered</span>' : '<span class="pill">Free</span>'}</td>` : ''}</tr>`).join('')}</tbody></table>
  <p class="note">${how} ${F.mvCredit()} Points in ${F.FMT[F.fmt]} scoring.${lg?.mine ? '' : ' Connect your Sleeper league in the Fantasy hub to see who\'s still a free agent.'}</p></div>`}</div></section>`;
}
F.pages.push({ id: 'movers', match: h => h === 'movers', nav: 'fantasy', need: () => F.mvReady() ? null : F.mvLoad(), view: moversView });

/* ---------- bye week planner ---------- */
const DEF_SLOTS = () => ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', ...(F.sf() ? ['SUPER_FLEX'] : [])];
const OK = { QB: ['QB'], RB: ['RB'], WR: ['WR'], TE: ['TE'], FLEX: ['RB', 'WR', 'TE'], WRRB_FLEX: ['RB', 'WR'], REC_FLEX: ['WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'] };
const byeOf = team => { const t = F.D.T[team]; if (!t) return null; const w = new Set(t.games.map(g => g.wk)); for (let k = 1; k <= 18; k++) if (!w.has(k)) return k; return null; };
function fill(players, slots) {
  const used = new Set(), short = [];
  for (const sl of [...slots].sort((a, b) => OK[a].length - OK[b].length)) {
    const p = players.find(x => !used.has(x.id) && OK[sl].includes(x.pos));
    if (p) used.add(p.id); else short.push(sl);
  }
  return short;
}
function byesView() {
  F.slEnsure();
  const lg = F.slState(), D = F.D;
  const fromLg = !!lg?.mine, roster = (fromLg ? lg.ids(lg.mine) : S.roster).map(id => D.P[id]).filter(p => p && OK.SUPER_FLEX.includes(p.pos)).sort((a, b) => F.ppg(b) - F.ppg(a));
  const slots = (fromLg ? (F.SL.slots || []).filter(s => OK[s]) : DEF_SLOTS());
  const wks = Array.from({ length: 18 }, (_, i) => i + 1), done = D.meta.nextWeek > 14;
  const by = Object.fromEntries(roster.map(p => [p.id, byeOf(p.team)]));
  const plan = wks.map(w => { const out = roster.filter(p => by[p.id] === w), short = fill(roster.filter(p => by[p.id] !== w), slots); return { w, out, short }; });
  const bad = plan.filter(x => x.short.length);
  const pick = x => {
    const need = new Set(x.short.flatMap(s => OK[s]));
    return D.players.filter(p => F.here(p) && need.has(p.pos) && byeOf(p.team) !== x.w && !roster.includes(p) && (!fromLg || !F.slTaken(p)) && p.wk.length >= 3)
      .sort((a, b) => F.ppg(b) - F.ppg(a)).slice(0, 4);
  };
  const add = fromLg ? '' : `<datalist id="bye-dl">${D.players.filter(p => FP.includes(p.pos) && p.wk.length).sort((a, b) => F.ppg(b) - F.ppg(a)).slice(0, 500).map(p => `<option value="${esc(p.name)} (${p.pos}, ${esc(p.team)})">`).join('')}</datalist>
    <div class="card"><h2>Your roster</h2><p class="mute small">Add your players, or <button class="linkbtn" data-f5connect>connect Sleeper</button> to load your roster. Saved in this browser.</p><label class="tfsearch"><span class="vh">Add a player</span><input id="bye-add" list="bye-dl" placeholder="Add a player" autocomplete="off"></label>
    ${roster.length ? `<div class="chips">${roster.map(p => `<button class="chip" data-byerm="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">${esc(p.name)} <span class="mute">${p.pos} · bye ${by[p.id] || '–'}</span> ✕</button>`).join('')}</div>` : ''}</div>`;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#fantasy">← Fantasy hub</a>${F.modeBar('redraft')}<h1>Bye week planner</h1><p>See which weeks your lineup comes up short when teams are on bye, and who to pick up.</p></div></section>
  <section class="sec"><div class="wrap stack">${done ? `<p class="note">The ${D.meta.season} byes (weeks 5 to 14) are done. Plan ahead for ${D.meta.season + 1} once the NFL releases the schedule in May; until then this shows ${D.meta.season} byes.</p>` : ''}${add}
  ${roster.length ? `<div class="card flush scroll"><h2>${fromLg ? esc(lg.name(lg.mine)) : 'Your lineup'} by week</h2><table><thead><tr><th>Week</th><th class="l">On bye</th><th class="l">Lineup</th></tr></thead><tbody>
  ${plan.filter(x => x.out.length).map(x => `<tr class="${x.short.length ? 'warnrow' : ''}"><td>${x.w}</td><td class="l">${x.out.map(p => `${F.pLink(p)} <span class="mute small">${p.pos}</span>`).join(', ')}</td><td class="l">${x.short.length ? `<b class="bad">Short: ${x.short.map(s => s.replace('SUPER_FLEX', 'Superflex').replace(/_?FLEX$/, ' flex').replace('WRRB', 'RB/WR').replace('REC', 'WR/TE').replace(/^ flex$/, 'Flex')).join(', ')}</b>` : '<span class="good">Full</span>'}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">None of your players has a bye.</td></tr>'}</tbody></table>
  <p class="note">Lineup: ${slots.map(s => s.replace('SUPER_FLEX', 'SF')).join(', ')}${fromLg ? ' (from your Sleeper league)' : F.sf() ? ' (Superflex on)' : ''}. A week is short when the players left can't fill every starting spot.</p></div>
  ${bad.length ? `<div class="card"><h2>Pickups for short weeks</h2>${bad.map(x => `<h3>Week ${x.w}</h3><div class="chips">${pick(x).map(p => `<a class="chip" href="#p-${esc(p.id)}">${esc(p.name)} <span class="mute">${p.pos} ${esc(p.team)} · ${F.f1(F.ppg(p))} pts/g</span></a>`).join('') || '<span class="mute">No one obvious.</span>'}</div>`).join('')}<p class="note">${fromLg ? 'Free agents in your league' : 'Players'} not on bye that week, by points per game (${F.FMT[F.fmt]}).</p></div>` : `<p class="verdict">No short weeks: your lineup is full every week.</p>`}` : ''}
  </div></section>`;
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-mvmode],[data-mvpos],[data-mvfree],[data-byerm]'); if (!t) return;
  const d = t.dataset;
  if (d.mvmode) S.mode = d.mvmode; else if (d.mvpos) S.pos = d.mvpos; else if (d.mvfree) S.free = d.mvfree === '1';
  else if (d.byerm) S.roster = S.roster.filter(x => x !== d.byerm);
  save(); F.route(true);
});
document.addEventListener('change', e => {
  if (e.target.id !== 'bye-add') return;
  const p = F.D.players.find(x => `${x.name} (${x.pos}, ${x.team})` === e.target.value);
  if (p && !S.roster.includes(p.id)) { S.roster.push(p.id); save(); F.route(true); }
});
F.pages.push({ id: 'byes', match: h => h === 'byes', nav: 'fantasy', need: () => null, view: byesView });

F.search.push(q => [
  ...(/waiver|value|riser|climb|mover/.test(q) ? [{ href: '#movers', l: 'Waiver value tracker', s: 'Fastest climbing values, redraft and dynasty' }] : []),
  ...(/bye/.test(q) ? [{ href: '#byes', l: 'Bye week planner', s: 'Weeks your lineup comes up short' }] : []),
  ...(/prospect|rookie|draft class/.test(q) ? [{ href: '#dynasty', l: 'Incoming rookie prospects', s: 'Dynasty → Incoming rookies' }] : []),
]);
}
