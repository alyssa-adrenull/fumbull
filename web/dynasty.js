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
const loadBio = () => busy ||= F.getJSON('bio.json').then(d => d || ({})).then(d => (BIO = d));
const loadCfb = () => cbusy ||= Promise.all(['players.json', 'teams.json'].map(n => F.getJSON('cfb/' + n))).then(([p, t]) => (CFB = { p, T: Object.fromEntries((t || []).map(x => [x.id, x])) }));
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
  const POSX = [...POS, 'PICK'], list = F.mvAssets().filter(a => S.pos === 'ALL' || a.pos === S.pos).slice(0, 250);
  const rk = {}; let n = 0;
  const ch = k => { const c = F.mvChange(k, 7); return c == null ? '<span class="mute">–</span>' : `<span class="${c > 0.05 ? 'good' : c < -0.05 ? 'bad' : 'mute'}">${c > 0 ? '+' : ''}${F.mvTxt(c)}</span>`; };
  return `<div class="controls">${F.seg('dynpos', ['ALL', ...POSX].map(x => [x, x === 'ALL' ? 'All' : x === 'PICK' ? 'Picks' : x]), S.pos, 'Position')}</div>
  <div class="card flush scroll"><h2>Dynasty trade value chart</h2><table><thead><tr><th>#</th><th class="l stk">Player or pick</th><th>Pos</th><th>Team</th><th>Age</th><th>Dynasty value</th><th class="l"><span class="vh">Value bar</span></th><th>7-day change</th><th>Redraft value</th><th>Fumbull value</th></tr></thead><tbody>
  ${list.map(a => { n++; const r = a.p ? vOf(a.p.id) : null; rk[a.pos] = (rk[a.pos] || 0) + 1;
    return `<tr><td>${n}</td><td class="l stk">${F.mvLink(a)}${a.rookie ? ' <span class="pill">Rookie</span>' : ''}</td><td>${a.pick ? 'Pick' : a.pos + rk[a.pos]}</td><td>${a.team ? F.tLink(a.team) : ''}</td><td>${a.age || ''}</td><td><b>${F.mvTxt(a.v)}</b></td><td class="l"><span class="pobar dyn"><i data-s="width:${Math.min(100, a.v)}%"></i></span></td><td>${a.pick ? '' : ch(a.k)}</td><td>${!a.pick && F.mvRed(a.k) != null ? F.mvTxt(F.mvRed(a.k)) : '<span class="mute">–</span>'}</td><td>${r ? F.f1(r.v) : '<span class="mute">–</span>'}</td></tr>`; }).join('')}</tbody></table>
  <p class="note">${F.mvCredit()} Dynasty and redraft values are Dynasty Dealer's own, 0 to 10,000, from real trades. Fumbull value is our own stats-based model: points above a replacement starter over the next three seasons with an age curve. Add up both sides of a deal in the trade calculator.</p></div>`;
}

// young players: market value, recent moves, and this season against last
function youngTab() {
  const board = Object.fromEntries(F.draftBoard(12).map(r => [r.p.id, r]));
  const days = F.mvDays(), win = days >= 8 ? 7 : days >= 2 ? days - 1 : 0;
  const list = F.mvAssets().filter(a => !a.pick && (a.age && a.age <= 25 || a.rookie)).filter(a => S.pos === 'ALL' || a.pos === S.pos).map(a => {
    const b = a.p && board[a.p.id], trend = b && b.prev != null && b.cur ? (b.cur - b.prev) : null;
    return { ...a, d7: F.mvChange(a.k, 7), d30: F.mvChange(a.k, 30), trend, b };
  });
  const move = a => win ? F.mvChange(a.k, win) : a.trend;
  const ranked = list.filter(a => move(a) != null).sort((x, y) => move(y) - move(x));
  const lab = win ? `${win}-day change in market value` : 'Points per game, this season vs last';
  const fmtc = c => c == null ? '<span class="mute">–</span>' : `<span class="${c > 0.05 ? 'good' : c < -0.05 ? 'bad' : 'mute'}">${c > 0 ? '+' : ''}${F.mvTxt(c)}</span>`;
  const mini = (title, rows) => `<div class="card flush"><h2>${title}</h2><table><tbody>${rows.map(a => `<tr><td class="l">${F.mvLink(a)} <span class="mute small">${a.pos} · ${a.age || ''}</span></td><td>${fmtc(move(a))}</td></tr>`).join('') || '<tr><td class="empty">Not enough data yet.</td></tr>'}</tbody></table></div>`;
  return `<div class="controls">${F.seg('dynpos', ['ALL', ...POS], S.pos, 'Position')}</div>
  <div class="grid2">${mini('Risers', ranked.slice(0, 8))}${mini('Fallers', ranked.slice(-8).reverse())}</div>
  <div class="card flush scroll mt"><h2>Young players (25 and under)</h2><table><thead><tr><th>#</th><th class="l stk">Player</th><th>Pos</th><th>Team</th><th>Age</th><th>Market value</th><th class="l"><span class="vh">Value bar</span></th><th>7 days</th><th>30 days</th><th>PPG ${F.D.meta.season}</th><th>PPG ${F.D.meta.season - 1}</th></tr></thead><tbody>
  ${list.slice(0, 150).map((a, i) => `<tr><td>${i + 1}</td><td class="l stk">${F.mvLink(a)}${a.rookie ? ' <span class="pill">Rookie</span>' : ''}</td><td>${a.pos}</td><td>${a.team ? F.tLink(a.team) : ''}</td><td>${a.age || ''}</td><td><b>${F.mvTxt(a.v)}</b></td><td class="l"><span class="pobar dyn"><i data-s="width:${Math.min(100, a.v)}%"></i></span></td><td>${fmtc(a.d7)}</td><td>${fmtc(a.d30)}</td><td>${a.b?.cur ? F.f1(a.b.cur) : '–'}</td><td>${a.b?.prev != null ? F.f1(a.b.prev) : '–'}</td></tr>`).join('')}</tbody></table>
  <p class="note">Risers and fallers: ${lab}${win ? '' : ' (market changes take over once a week of daily values has built up)'}. ${F.mvCredit()} Points per game in ${F.FMT[F.fmt]} scoring.</p></div>`;
}

// Trade calculator on market values. Two good players rarely equal one great one, so each piece counts as
// value^1.5 (scaled back so 100 stays 100): stars weigh more than their face value.
const eff = v => Math.pow(Math.max(0, v) / 100, 1.5) * 100;
const assetOf = k => F.mvAssets().find(a => a.k === k);
const assetList = () => `<datalist id="dyn-al">${F.mvAssets().slice(0, 600).map(a => `<option value="${esc(a.name)}${a.pick ? '' : ` (${a.pos}${a.team ? ', ' + esc(a.team) : ''})`}">`).join('')}</datalist>`;
const assetByLabel = v => F.mvAssets().find(a => (a.pick ? a.name : `${a.name} (${a.pos}${a.team ? ', ' + a.team : ''})`) === v);
// Sleeper league (when linked): every asset key on a roster, players and the draft picks it owns
function league() {
  if (!F.SL) return null;
  F.slEnsure();
  const s = F.slState(); if (!s?.mine) return null;
  return { ...s, keys: r => [...(r.players || []).map(id => s.M[id]?.id || 'sl:' + id), ...s.picks(r)] };
}
// the other team: the one picked in "Trade with", else the roster holding most of "You get", else the first
function partner(lg) {
  const chosen = lg.teams.find(r => String(r.roster_id) === String(S.with));
  if (chosen) return chosen;
  const best = lg.teams.map(r => { const ks = new Set(lg.keys(r)); return [r, S.b.filter(k => ks.has(k)).length]; }).sort((x, y) => y[1] - x[1])[0];
  return best?.[1] ? best[0] : lg.teams[0];
}
function tradeTab() {
  const lg = league(), other = lg ? partner(lg) : null;
  const side = k => { const rows = S[k].map(assetOf).filter(Boolean), raw = rows.reduce((a, r) => a + r.v, 0), adj = rows.reduce((a, r) => a + eff(r.v), 0);
    return { raw, adj, rows, html: `<div class="card"><h2>${k === 'a' ? 'You give' : 'You get'}</h2><label class="tfsearch"><span class="vh">Add a player or pick</span><input list="dyn-al" id="dyn-add-${k}" placeholder="Add a player or pick" autocomplete="off"></label>
      ${rows.length ? `<ul class="mt-list">${rows.map(r => `<li>${F.mvLink(r)} <span class="mute small">${r.pick ? 'Pick' : `${r.pos}${r.team ? ' · ' + esc(r.team) : ''}${r.age ? ' · age ' + r.age : ''}`}</span> <b class="fr">${F.mvTxt(r.v)}</b> <button class="link" data-dynrm="${k}|${esc(r.k)}" aria-label="Remove ${esc(r.name)}">✕</button></li>`).join('')}</ul>` : '<p class="mute">Nothing added yet.</p>'}
      <p><b>Trade value ${F.mvTxt(adj)}</b> <span class="mute small">(face value ${F.mvTxt(raw)})</span></p></div>` }; };
  const A = side('a'), B = side('b'), both = A.rows.length && B.rows.length;
  const d = B.adj - A.adj, pct = d / Math.max(1, Math.max(A.adj, B.adj)) * 100;
  const verdict = !both ? 'Add players or picks to both sides.' : Math.abs(pct) < 5 ? 'Fair trade: within 5% either way.' : d > 0 ? `You win this one by ${F.mvTxt(d)} (${Math.round(pct)}%).` : `You give up ${F.mvTxt(-d)} more than you get (${Math.round(-pct)}%).`;
  // what would even it out: single assets worth about the gap, added to the short side
  let fix = '';
  if (both && Math.abs(pct) >= 5) {
    const gap = Math.abs(d), used = new Set([...S.a, ...S.b]), short = d > 0 ? 'you add' : 'they add';
    // with a Sleeper league, suggestions come only from the roster (players and picks) of the side that adds them
    const pool = lg?.mine ? new Set(d > 0 ? lg.keys(lg.mine) : other ? lg.keys(other) : []) : null;
    const fits = F.mvAssets().filter(a => !used.has(a.k) && a.v > 0 && eff(a.v) <= gap && (!pool || pool.has(a.k))).sort((x, y) => y.v - x.v);
    // players, and separately the picks (one per value, so 1.06 and "Round 1 Mid" at the same price don't both show)
    const seen = new Set(), picks = fits.filter(a => a.pick && !seen.has(a.v) && seen.add(a.v)).slice(0, 4);
    const chip = a => `<button class="chip" data-dynfix="${d > 0 ? 'a' : 'b'}|${esc(a.k)}">${esc(a.name)} <span class="mute">${a.pick ? 'Pick' : a.pos} · ${F.mvTxt(a.v)}</span></button>`;
    const who = pool ? (d > 0 ? ' from your roster' : other ? ` from ${esc(lg.name(other))}` : '') : '';
    fix = !fits.length ? `<p class="small mute">Nothing on ${d > 0 ? 'your roster' : 'their roster'} is worth the gap or less without tipping the trade the other way.</p>` : `<h3>To even it out, ${short} one of these${who}</h3><p class="small mute">Each is worth no more than the gap, so adding any one closes it without tipping the trade the other way. Closest first.</p>${fits.some(a => !a.pick) ? `<div class="chips">${fits.filter(a => !a.pick).slice(0, 6).map(chip).join('')}</div>` : ''}${picks.length ? `<h3>${fits.some(a => !a.pick) ? 'Or a draft pick' : 'Draft picks'}</h3><div class="chips">${picks.map(chip).join('')}</div>` : ''}`;
  }
  const bar = both ? `<div class="dyn-bal" role="img" aria-label="You give ${F.mvTxt(A.adj)}, you get ${F.mvTxt(B.adj)}"><i class="a" data-s="flex:${A.adj}"></i><i class="b" data-s="flex:${B.adj}"></i></div><div class="dyn-bal-l small"><span>You give ${F.mvTxt(A.adj)}</span><span>You get ${F.mvTxt(B.adj)}</span></div>` : '';
  const withSel = lg ? `<div class="controls"><label class="vc-add">Trade with <select id="dyn-with">${lg.teams.map(r => `<option value="${esc(r.roster_id)}"${r === other ? ' selected' : ''}>${esc(lg.name(r))}</option>`).join('')}</select></label></div>` : '';
  return `${assetList()}${withSel}<div class="grid2">${A.html}${B.html}</div><div class="card mt"><h2>Verdict</h2>${bar}<p class="dyn-verdict">${verdict}</p>${fix}<button class="btn" data-dynclear>Clear both sides</button>
    <p class="note">${F.mvCredit()} Trade value counts each piece as its market value to the power 1.5, scaled so a 10,000 stays 10,000. That makes one star worth more than two good players with the same total. Dynasty Dealer's dynasty values are superflex-based.</p></div>`;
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
  if (!CFB?.p) { loadCfb().then(() => F.route(true)); return F.loadingHTML ? F.loadingHTML() : ''; }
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

// A trade filled in by a link (tradeRead() in app.js)
F.dynTrade = t => { S.a = t.a; S.b = t.b; S.tab = 'trade'; save(); };
function dynastyView() {
  if (F.fantasy || F.tradeFrom()) return F.tradePage(tradeTab());
  const tabs = { league: 'My league', values: 'Trade value chart', young: 'Young players', trade: 'Trade calculator', incoming: 'Incoming rookies', rookies: 'This year’s rookies', devy: 'Devy watch', keepers: 'Keepers' };
  const body = { league: () => F.dynLeagueTab ? F.dynLeagueTab() : '', values: valuesTab, young: youngTab, trade: tradeTab, incoming: () => F.incomingTab ? F.incomingTab() : '', rookies: rookiesTab, devy: devyTab, keepers: keepersTab }[S.tab] || valuesTab;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#fantasy">← Fantasy hub</a>${F.modeBar('dynasty')}<h1>Dynasty and keeper tools</h1><p>A trade value chart from real dynasty trades${F.sf() ? ' (superflex)' : ''}, young risers and fallers, a trade calculator, rookie rankings, a devy watch list, and a keeper calculator. Also see the <a href="#draft">${F.D.meta.season + 1} draft kit</a>.</p><p class="mt pl-links"><a class="btn" href="#movers"><span class="bi" aria-hidden="true">📈</span>Waiver value tracker</a> <a class="btn" href="#nfldraft"><span class="bi" aria-hidden="true">🏈</span>NFL Draft tracker</a> <a class="btn" href="#valueprod"><span class="bi" aria-hidden="true">⚖️</span>Value vs production</a> <a class="btn" href="#valcompare"><span class="bi" aria-hidden="true">📉</span>Compare value history</a> <a class="btn" href="#teamvalue"><span class="bi" aria-hidden="true">🏟️</span>Team value over time</a></p></div></section>
  <section class="sec"><div class="wrap"><div class="tabs" role="tablist">${Object.entries(tabs).map(([k, v]) => `<button role="tab" aria-selected="${S.tab === k}" data-dyntab="${k}" class="${S.tab === k ? 'on' : ''}">${v}</button>`).join('')}</div>${body()}</div></section>`;
}

document.addEventListener('click', e => {
  if (!location.hash.startsWith('#dynasty')) return;
  const t = e.target.closest('[data-dyntab],[data-dynpos],[data-dyndpos],[data-dynrm],[data-dynclear],[data-dynkadd],[data-dynkrm],[data-dynfix]'); if (!t) return;
  const d = t.dataset;
  if (d.dyntab) S.tab = d.dyntab;
  else if (d.dynpos) S.pos = d.dynpos;
  else if (d.dyndpos) S.dpos = d.dyndpos;
  else if (d.dynrm) { const [k, id] = d.dynrm.split('|'); S[k] = S[k].filter(x => x !== id); }
  else if (d.dynclear !== undefined) { S.a = []; S.b = []; }
  else if (d.dynkadd !== undefined) { const r = byLabel(document.getElementById('dyn-kp')?.value || ''); if (!r) return; S.keepers = [...S.keepers.filter(k => k.id !== r.p.id), { id: r.p.id, round: +document.getElementById('dyn-kr').value }]; }
  else if (d.dynfix) { const [k, id] = d.dynfix.split('|'); if (!S[k].includes(id)) S[k].push(id); }
  else if (d.dynkrm) S.keepers = S.keepers.filter(k => k.id !== d.dynkrm);
  save(); F.route(true);
});
document.addEventListener('change', e => {
  const m = /^dyn-add-([ab])$/.exec(e.target.id || ''); if (!m) return;
  const a = assetByLabel(e.target.value); if (!a) return;
  if (!S[m[1]].includes(a.k)) S[m[1]].push(a.k);
  // adding a player you get from a league mate makes them the trade partner
  const lg = m[1] === 'b' && league(), r = lg && lg.teams.find(t => lg.keys(t).includes(a.k));
  if (r && !a.pick) S.with = r.roster_id;
  save(); F.route(true);
});
document.addEventListener('change', e => { if (e.target.id === 'dyn-with') { S.with = e.target.value; save(); F.route(true); } });

F.pages.push({ id: 'dynasty', match: h => h === 'dynasty', nav: 'fantasy', need: () => { const w = [F.draftLoad(), BIO ? null : loadBio(), F.mvReady() ? null : F.mvLoad()].filter(Boolean); return w.length ? Promise.all(w) : null; }, view: dynastyView });
F.search.push(q => /dynasty|keeper|devy|rookie|trade value/.test(q) ? [{ href: '#dynasty', l: 'Dynasty and keeper tools', s: 'Trade values, rookies, devy, keepers' }] : []);
}
