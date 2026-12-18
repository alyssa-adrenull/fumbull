/* Dynasty and keeper tools (#dynasty): long-term player values, a trade value chart and calculator,
   rookie rankings, a devy watch list of college producers, and a keeper calculator.
   Values: three seasons ahead (2027 to 2029), each projected from the draft kit's points per game with an
   age curve, minus a replacement-level starter, weighted 1, 0.75 and 0.55, then scaled so the top player is 100.
   Rookies with few games lean on draft capital. Saved in this browser: fumbull.dyn (keepers, trade sides). */
{
const F = window.Fumbull;
const POS = ['QB', 'RB', 'WR', 'TE'];
const PEAK = { QB: 35, RB: 26, WR: 29, TE: 30 };
const W = [1, 0.75, 0.55];
const S = Object.assign({ tab: 'values', pos: 'ALL', keepers: [], a: [], b: [], dpos: 'QB' }, F.store.get('dyn', {}));
const save = () => F.store.set('dyn', S);
let BIO = null, CFB = null, busy = null, cbusy = null;
const loadBio = () => busy ||= fetch('data/bio.json').then(r => r.ok ? r.json() : {}).catch(() => ({})).then(d => (BIO = d));
const loadCfb = () => cbusy ||= Promise.all(['players.json', 'teams.json'].map(n => fetch('data/cfb/' + n).then(r => r.ok ? r.json() : null).catch(() => null))).then(([p, t]) => (CFB = { p, T: Object.fromEntries((t || []).map(x => [x.id, x])) }));
const { esc } = F;

// how much of today's production a player keeps at a given age, relative to now
function ageMult(pos, age, years) {
  let m = 1;
  for (let y = 1; y <= years; y++) { const a = age + y; m *= a <= 23 ? 1.05 : a <= PEAK[pos] ? 1 : a <= PEAK[pos] + 2 ? 0.92 : 0.85; }
  return m;
}
// rookies with little NFL tape: points per game expected from where they were drafted
const capital = (pos, round) => round == null ? 0 : ({ QB: [15, 12, 10], RB: [13, 10, 8], WR: [12, 9, 7], TE: [9, 7, 5] }[pos] || [0])[Math.min(2, round - 1)] ?? 5;

let VAL = null, valKey = '';
function values() {
  const key = F.fmt + (BIO ? 1 : 0) + (F.sf() ? 'sf' : '');
  if (VAL && valKey === key) return VAL;
  const board = F.draftBoard(12), season = F.D.meta.season;
  const rep = Object.fromEntries(POS.map(pos => { const l = board.filter(r => r.pos === pos); return [pos, l[Math.min(l.length - 1, { QB: F.sf() ? 26 : 14, RB: 36, WR: 42, TE: 14 }[pos])]?.ppg / ageMult(pos, 0, 0) * 17 || 0]; }));
  const seen = new Set(), rows = [];
  const add = (p, base, src) => {
    const age = +p.age || 25, dr = BIO?.[p.id]?.dr, rookie = dr && dr[0] === season;
    const yrs = W.map((w, i) => Math.max(0, base * 17 * ageMult(p.pos, age, i + 1) - rep[p.pos]) * w);
    rows.push({ p, pos: p.pos, age, base, rookie, dr, src, raw: yrs.reduce((a, b) => a + b, 0), y1: base * 17 * ageMult(p.pos, age, 1) });
    seen.add(p.id);
  };
  for (const r of board) if (POS.includes(r.pos)) {
    const dr = BIO?.[r.p.id]?.dr, base0 = r.ppg / (r.af || 1);
    const base = dr && dr[0] === season && r.g < 10 ? Math.max(base0, capital(r.pos, dr[1]) * (1 - r.g / 10) + base0 * (r.g / 10)) : base0;
    add(r.p, base, 'stats');
  }
  // drafted this year but not on the board yet (hurt or barely played)
  for (const p of F.D.players) { const dr = BIO?.[p.id]?.dr; if (!seen.has(p.id) && POS.includes(p.pos) && dr && dr[0] === season && dr[1] <= 3) add(p, capital(p.pos, dr[1]), 'draft'); }
  const top = Math.max(1, ...rows.map(r => r.raw));
  rows.forEach(r => { r.v = Math.round(r.raw / top * 1000) / 10; });
  rows.sort((a, b) => b.v - a.v);
  rows.forEach((r, i) => { r.rank = i + 1; });
  const byPos = {}; rows.forEach(r => { r.prank = (byPos[r.pos] = (byPos[r.pos] || 0) + 1); });
  valKey = key;
  return (VAL = rows);
}
const vOf = id => values().find(r => r.p.id === id);
const pickList = () => `<datalist id="dyn-pl">${values().slice(0, 400).map(r => `<option value="${esc(r.p.name)} (${r.pos}, ${esc(r.p.team)})">`).join('')}</datalist>`;
const byLabel = v => values().find(r => `${r.p.name} (${r.pos}, ${r.p.team})` === v);
const drTxt = dr => dr ? `${dr[0]} round ${dr[1]}, pick ${dr[2]}` : 'Undrafted';

function valuesTab() {
  const list = values().filter(r => S.pos === 'ALL' || r.pos === S.pos).slice(0, 200);
  return `<div class="controls">${F.seg('dynpos', ['ALL', ...POS], S.pos, 'Position')}</div>
  <div class="card flush scroll"><table><thead><tr><th>#</th><th class="l stk">Player</th><th>Pos</th><th>Team</th><th>Age</th><th>Dynasty value</th><th class="l"><span class="vh">Value bar</span></th><th>${F.D.meta.season + 1} proj</th></tr></thead><tbody>
  ${list.map(r => `<tr><td>${S.pos === 'ALL' ? r.rank : r.prank}</td><td class="l stk">${F.pLink(r.p)}${r.rookie ? ' <span class="pill">Rookie</span>' : ''}</td><td>${r.pos}${r.prank}</td><td>${F.tLink(r.p.team)}</td><td>${r.age}</td><td><b>${F.f1(r.v)}</b></td><td class="l"><span class="pobar dyn"><i style="width:${r.v}%"></i></span></td><td>${Math.round(r.y1)}</td></tr>`).join('')}</tbody></table></div>
  <p class="note">Dynasty value, 0 to 100: points above a replacement-level starter over the next three seasons, weighted toward the nearest season, with an age curve (younger players grow a little, and each position declines past its usual peak: RB 26, WR 29, TE 30, QB 35). Scoring follows the top bar. Use it as a trade value chart: add up both sides and compare.</p>`;
}

function tradeTab() {
  const side = k => { const rows = S[k].map(vOf).filter(Boolean), tot = rows.reduce((a, r) => a + r.v, 0);
    return { tot, rows, html: `<div class="card"><h2>${k === 'a' ? 'You give' : 'You get'}</h2><label class="tfsearch"><span class="vh">Add a player</span><input list="dyn-pl" id="dyn-add-${k}" placeholder="Add a player" autocomplete="off"></label>
      ${rows.length ? `<ul class="mt-list">${rows.map(r => `<li>${F.pLink(r.p)} <span class="mute small">${r.pos} · ${esc(r.p.team)} · age ${r.age}</span> <b class="fr">${F.f1(r.v)}</b> <button class="link" data-dynrm="${k}|${esc(r.p.id)}" aria-label="Remove ${esc(r.p.name)}">✕</button></li>`).join('')}</ul>` : '<p class="mute">No players yet.</p>'}
      <p><b>Total ${F.f1(tot)}</b></p></div>` }; };
  const A = side('a'), B = side('b');
  // a 2-for-1 isn't even if the totals match: the side getting the best player wins a little, so the top piece counts extra
  const adj = s => s.tot + (s.rows.length ? Math.max(...s.rows.map(r => r.v)) * 0.25 : 0);
  const d = adj(B) - adj(A), verdict = !A.rows.length || !B.rows.length ? 'Add players to both sides.' : Math.abs(d) < 5 ? 'Fair trade: within 5 points either way.' : d > 0 ? `You win this one by about ${F.f1(d)}.` : `You give up about ${F.f1(-d)} more than you get.`;
  return `${pickList()}<div class="grid2">${A.html}${B.html}</div><div class="card"><h2>Verdict</h2><p class="dyn-verdict">${verdict}</p><button class="btn" data-dynclear>Clear both sides</button>
    <p class="note">Totals use the dynasty values. The best player in the deal counts a quarter extra, since two good players rarely equal one great one.</p></div>`;
}

function rookiesTab() {
  const season = F.D.meta.season;
  const list = values().filter(r => r.rookie).sort((a, b) => b.v - a.v);
  return `<div class="card flush scroll"><h2>${season} rookies, ranked for dynasty</h2><table><thead><tr><th>#</th><th class="l">Player</th><th>Pos</th><th>Team</th><th class="l">Drafted</th><th>Games</th><th>Per game</th><th>Value</th><th class="l">Combine</th></tr></thead><tbody>
  ${list.map((r, i) => { const b = BIO?.[r.p.id], pc = b?.pc || {}, best = Object.entries(pc).sort((x, y) => y[1] - x[1])[0];
    return `<tr><td>${i + 1}</td><td class="l">${F.pLink(r.p)}</td><td>${r.pos}</td><td>${F.tLink(r.p.team)}</td><td class="l">${esc(drTxt(r.dr))}</td><td>${r.p.wk.length}</td><td>${r.p.wk.length ? F.f1(F.ppg(r.p)) : '–'}</td><td><b>${F.f1(r.v)}</b></td><td class="l small">${best ? `${esc(best[0].replace('_', ' '))} ${ord(best[1])} pct` : '–'}</td></tr>`; }).join('') || '<tr><td colspan="9" class="empty">No rookies found.</td></tr>'}</tbody></table>
  <p class="note">Rookies with fewer than 10 games lean on draft capital: an early pick starts higher. Combine shows each player's best drill as a percentile against his position since 2000.</p></div>`;
}
const ord = n => F.ord(n);

function devyTab() {
  if (!CFB?.p) { loadCfb().then(() => F.route(true)); return F.loadingHTML ? F.loadingHTML('Loading college stats…') : ''; }
  const cats = CFB.p.cats, ix = c => Object.fromEntries(cats[c].map((k, i) => [k, i]));
  const g = (st, c, k) => st[c]?.[ix(c)[k]] || 0;
  const score = st => g(st, 'passing', 'YDS') / 25 + g(st, 'passing', 'TD') * 4 - g(st, 'passing', 'INT') * 2 + g(st, 'rushing', 'YDS') / 10 + g(st, 'rushing', 'TD') * 6 + g(st, 'receiving', 'REC') * (F.fmt === 'ppr' ? 1 : F.fmt === 'half' ? 0.5 : F.fmt === 'custom' ? F.SCU.rec : 0) + g(st, 'receiving', 'YDS') / 10 + g(st, 'receiving', 'TD') * 6;
  const list = CFB.p.players.filter(p => p[2] === S.dpos).map(p => ({ p, s: score(p[4]) })).sort((a, b) => b.s - a.s).slice(0, 50);
  const line = st => S.dpos === 'QB' ? `${g(st, 'passing', 'YDS')} pass yds, ${g(st, 'passing', 'TD')} TD, ${g(st, 'rushing', 'YDS')} rush yds` : S.dpos === 'RB' ? `${g(st, 'rushing', 'YDS')} rush yds, ${g(st, 'rushing', 'TD')} TD, ${g(st, 'receiving', 'REC')} rec` : `${g(st, 'receiving', 'REC')} rec, ${g(st, 'receiving', 'YDS')} yds, ${g(st, 'receiving', 'TD')} TD`;
  return `<div class="controls">${F.seg('dyndpos', POS, S.dpos, 'Position')}</div>
  <div class="card flush scroll"><h2>College production leaders, ${CFB.p.season || F.D.meta.season}</h2><table><thead><tr><th>#</th><th class="l">Player</th><th class="l">School</th><th class="l">Season</th><th>Fantasy pts</th></tr></thead><tbody>
  ${list.map((r, i) => { const t = CFB.T[r.p[3]]; return `<tr><td>${i + 1}</td><td class="l"><a href="#college-p-${esc(r.p[0])}">${F.nm(r.p[1])}</a></td><td class="l">${t ? `<a href="#college-t-${t.id}">${esc(t.school)}</a>` : ''}</td><td class="l small">${esc(line(r.p[4]))}</td><td><b>${F.f1(r.s)}</b></td></tr>`; }).join('')}</tbody></table>
  <p class="note">Devy watch: this season's top FBS producers by fantasy points (${F.FMT[F.fmt]}), a starting point for devy leagues. It doesn't know class year or draft eligibility, and college production is only part of the picture. College data provided by <a href="https://collegefootballdata.com" rel="noopener">CollegeFootballData.com</a>; not official NCAA data.</p></div>`;
}

function keepersTab() {
  const T = 12, rows = S.keepers.map(k => ({ k, r: vOf(k.id) })).filter(x => x.r);
  const draftRank = id => F.draftBoard(T).find(x => x.p.id === id)?.rank;
  return `${pickList()}<div class="card"><h2>Keeper calculator</h2><p class="mute">Add a player and the round it costs to keep him. Fumbull compares that with where he'd go in a ${T}-team ${F.D.meta.season + 1} draft.</p>
    <div class="controls"><label class="tfsearch"><span class="vh">Player</span><input list="dyn-pl" id="dyn-kp" placeholder="Player" autocomplete="off"></label>
    <label class="small">Costs round <select id="dyn-kr">${Array.from({ length: 16 }, (_, i) => `<option>${i + 1}</option>`).join('')}</select></label><button class="btn" data-dynkadd>Add</button></div></div>
  ${rows.length ? `<div class="card flush scroll"><table><thead><tr><th class="l">Player</th><th>Cost</th><th>Draft rank</th><th>Would go in</th><th>Rounds saved</th><th class="l">Verdict</th><th></th></tr></thead><tbody>
  ${rows.map(({ k, r }) => { const dr = draftRank(r.p.id), goes = dr ? Math.ceil(dr / T) : 17, saved = goes ? k.round - goes : 0;
    const verdict = saved >= 3 ? '<span class="pill good">Keep</span>' : saved >= 1 ? '<span class="pill q">Good value</span>' : saved === 0 ? '<span class="pill">Even</span>' : '<span class="pill out">Throw back</span>';
    return `<tr><td class="l">${F.pLink(r.p)} <span class="mute small">${r.pos} · ${esc(r.p.team)}</span></td><td>Rd ${k.round}</td><td>${dr || '–'}</td><td>${goes > 16 ? 'Undrafted' : 'Rd ' + goes}</td><td><b>${saved > 0 ? '+' : ''}${saved}</b></td><td class="l">${verdict}</td><td><button class="link" data-dynkrm="${esc(k.id)}" aria-label="Remove">✕</button></td></tr>`; }).sort().join('')}</tbody></table>
  <p class="note">Rounds saved: how many rounds earlier he'd go than the round you pay. Keep the players with the most rounds saved, and favour younger ones in ties (check their dynasty value).</p></div>` : ''}`;
}

function dynastyView() {
  const tabs = { values: 'Trade value chart', trade: 'Trade calculator', rookies: 'Rookies', devy: 'Devy watch', keepers: 'Keepers' };
  const body = { values: valuesTab, trade: tradeTab, rookies: rookiesTab, devy: devyTab, keepers: keepersTab }[S.tab] || valuesTab;
  return `<section class="hero ink"><div class="wrap">${F.modeBar('dynasty')}<h1>Dynasty and keeper tools</h1><p>Long-term player values in ${F.FMT[F.fmt]} scoring${F.sf() ? ' and superflex' : ''}, a trade calculator, rookie rankings, a devy watch list and a keeper calculator. Also see the <a href="#draft">${F.D.meta.season + 1} draft kit</a>.</p></div></section>
  <section class="sec"><div class="wrap"><div class="tabs" role="tablist">${Object.entries(tabs).map(([k, v]) => `<button role="tab" aria-selected="${S.tab === k}" data-dyntab="${k}" class="${S.tab === k ? 'on' : ''}">${v}</button>`).join('')}</div>${body()}</div></section>`;
}

document.addEventListener('click', e => {
  if (!location.hash.startsWith('#dynasty')) return;
  const t = e.target.closest('[data-dyntab],[data-dynpos],[data-dyndpos],[data-dynrm],[data-dynclear],[data-dynkadd],[data-dynkrm]'); if (!t) return;
  const d = t.dataset;
  if (d.dyntab) S.tab = d.dyntab;
  else if (d.dynpos) S.pos = d.dynpos;
  else if (d.dyndpos) S.dpos = d.dyndpos;
  else if (d.dynrm) { const [k, id] = d.dynrm.split('|'); S[k] = S[k].filter(x => x !== id); }
  else if (d.dynclear !== undefined) { S.a = []; S.b = []; }
  else if (d.dynkadd !== undefined) { const r = byLabel(document.getElementById('dyn-kp')?.value || ''); if (!r) return; S.keepers = [...S.keepers.filter(k => k.id !== r.p.id), { id: r.p.id, round: +document.getElementById('dyn-kr').value }]; }
  else if (d.dynkrm) S.keepers = S.keepers.filter(k => k.id !== d.dynkrm);
  save(); F.route(true);
});
document.addEventListener('change', e => {
  const m = /^dyn-add-([ab])$/.exec(e.target.id || ''); if (!m) return;
  const r = byLabel(e.target.value); if (!r) return;
  if (!S[m[1]].includes(r.p.id)) S[m[1]].push(r.p.id); save(); F.route(true);
});

F.pages.push({ id: 'dynasty', match: h => h === 'dynasty', nav: 'fantasy', need: () => { const w = [F.draftLoad(), BIO ? null : loadBio()].filter(Boolean); return w.length ? Promise.all(w) : null; }, view: dynastyView });
F.search.push(q => /dynasty|keeper|devy|rookie|trade value/.test(q) ? [{ href: '#dynasty', l: 'Dynasty and keeper tools', s: 'Trade values, rookies, devy, keepers' }] : []);
}
