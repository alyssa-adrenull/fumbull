/* The trade helper and pickup picks in full fantasy leagues (leagues.js draws the pages they sit on, and passes its helpers to F.leagueHelp).
   Everything here is worked out in the browser from what the league pages already have.
   - Both measure a roster by its best lineup in each week left through week 17, byes included, from everyone's projected points a game.
     perGame() mixes Fumbull's projection with what a player has averaged, the way proj() in accounts/full_leagues.py does.
   - Trade helper: Dynasty Dealer's value of each side (stars weighted up, as in the trade calculators), and each team's lineup before and after.
     Its link opens #trade or #dynasty with the same players filled in (tradeRead() in app.js).
   - Pickup picks: the free players who would add the most to a team's lineup, after dropping someone if the roster is full. */
{
const F = window.Fumbull, { esc } = F;
const LAST = 17, FLEX = ['RB', 'WR', 'TE'], MIN = 2; // MIN: the fewest points over the rest of the season worth suggesting someone for
const weigh = v => Math.pow(Math.max(0, v) / 100, 1.5) * 100; // the trade calculators' star weighting

F.leagueHelp = ({ S, R, K, T, nm, link, lines, size, lab, f1, myTeam }) => {
const H = () => S.H, L = () => R.S.L, slots = () => L().cfg.slots, info = id => R.S.P[id] || {};
const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`, and = xs => xs.length > 2 ? `${xs.slice(0, -1).join(', ')}, and ${xs.at(-1)}` : xs.join(' and ');
const short = id => esc(info(id).pos === 'DEF' ? `${info(id).name.split(' ').at(-2)} D/ST` : F.shortName(info(id).name || ''));

/* ---------- projections and lineups ---------- */
let memo = {}, memoFor = null;
const once = (k, f) => { if (memoFor !== S.P || memo.h !== S.H) { memo = { h: S.H }; memoFor = S.P; } return memo[k] ??= f(); };
const seen = () => once('seen', () => new Map((S.P || []).map(r => [r[0], r])));
const row = id => once('rows', () => new Map(S.H.lines.flat().map(r => [r[0], r]))).get(id);
function perGame(id) {
  if (H().off) return row(id)?.[8] || 0;
  const base = (R.S.ranks?.by[id]?.p || 0) / 17, r = seen().get(id), n = base > 0 ? 4 : 0, g = r?.[4] || 0;
  return n + g ? (base * n + (r?.[3] || 0)) / (n + g) : 0;
}
// Replays have today's injury labels, not that week's, so only live weeks use them
const label = id => H().live ? seen().get(id)?.[8] || '' : '';
const weeks = () => once('weeks', () => H().off ? [0] : Array.from({ length: Math.max(0, LAST - H().wk + 1) }, (_, k) => H().wk + k));
const byeOf = id => R.S.pool?.bye?.[0] === H().season ? R.S.pool.bye[1][info(id).team] : null;
const expect = (id, w) => w && (byeOf(id) === w || label(id) === 'IR' || w === H().wk && label(id) === 'Out') ? 0 : perGame(id);
const gone = r => r && ['live', 'played', 'out'].includes(r[7]);
// The best lineup a list of players could start in week w: {id: spot}. Fills spots like best() on the server: this week's locked starters stay put.
function fill(ids, w) {
  const room = { ...slots() }, on = {}, free = [];
  for (const id of ids) { const r = w === H().wk ? row(id) : null; if (gone(r)) { if (r[4] && r[4] !== 'IR') { on[id] = r[4]; room[r[4]]--; } } else free.push([id, expect(id, w), info(id).pos]); }
  free.sort((a, b) => b[1] - a[1]);
  for (const fit of [p => p, p => FLEX.includes(p) && 'FLEX', p => !['K', 'DEF'].includes(p) && 'SFLEX']) for (const [id, n, pos] of free) { const s = fit(pos); if (n > 0 && s && !on[id] && room[s] > 0) { room[s]--; on[id] = s; } }
  return on;
}
// A roster over the weeks left: total points, points by position, points from each position's own spots, and the weeks each player starts
function outlook(ids, from = 0) {
  const out = { total: 0, pos: {}, own: {}, starts: {} };
  for (const w of weeks().slice(from)) for (const [id, s] of Object.entries(fill(ids, w))) {
    const n = expect(id, w), p = info(id).pos; out.total += n; out.pos[p] = (out.pos[p] || 0) + n; (out.starts[id] ||= []).push(w);
    if (s === p) out.own[p] = (out.own[p] || 0) + n;
  }
  return out;
}
const roster = i => lines(i).map(r => r[0]);

/* ---------- what players and picks are worth ---------- */
const valueKey = () => ({ ppr: 'ppr', half: 'half', std: 'std' }[L().scoring] || 'ppr') + (slots().SFLEX ? '_sf' : '');
// A draft pick's id at Dynasty Dealer. The coming draft's order is known, so its picks have a place; later ones count as the middle of their round.
function pickKey(id) {
  const p = (H().picks || []).find(x => x[0] === id); if (!p || !K.isDyn()) return null;
  const years = F.mvPickYears(), y = years[Math.min(p[1] - (H().off ? 0 : 1), years.length - 1)];
  if (H().off && !p[1]) { const n = (p[2] - 1) * H().teams.length + p[3], k = `pick_${y}_${Math.floor(n / 12) + 1}_slot_${String(n % 12 + 1).padStart(2, '0')}`; if (F.mvDyn(k) != null) return k; }
  const k = `pick_${y}_${p[2]}_mid`; return F.mvDyn(k) != null ? k : null;
}
const keyOf = id => K.isPick(id) ? pickKey(id) : id;
const value = id => { const k = keyOf(id); return k == null ? null : K.isDyn() ? F.mvDyn(k) : F.mvRed(k, valueKey()); };
const sum = ids => ids.reduce((t, id) => t + weigh(value(id) || 0), 0);

/* ---------- the trade helper ---------- */
const SMALL = .05; // the calculators call anything under 5% fair
function calculator(give, get) {
  const ks = ids => ids.map(id => keyOf(id)).filter(k => k != null && !k.startsWith('DEF-')).join(',');
  return `#${K.isDyn() ? 'dynasty' : 'trade'}?${new URLSearchParams({ give: ks(give), get: ks(get), fmt: valueKey().split('_')[0], sf: slots().SFLEX ? 1 : 0, lg: S.code })}`;
}
// One team's best lineup before and after, in points a week
function effect(i, out, inn, cut) {
  const locked = [...out, ...inn].some(id => gone(row(id))), from = locked ? 1 : 0, n = weeks().length - from; if (n < 1) return null; // players in a game now move after this week
  const ids = roster(i), after = [...ids.filter(id => !out.includes(id) && !cut.includes(id)), ...inn.filter(id => !K.isPick(id))], a = outlook(ids, from), b = outlook(after, from);
  const moved = Object.keys({ ...a.pos, ...b.pos }).map(p => [p, ((b.pos[p] || 0) - (a.pos[p] || 0)) / n]).filter(([, d]) => Math.abs(d) >= .05).sort((x, y) => y[1] - x[1]);
  const have = (xs, p) => xs.filter(id => info(id).pos === p).length, bare = Object.keys(slots()).filter(p => !['FLEX', 'SFLEX'].includes(p) && have(after, p) < slots()[p] && have(after, p) < have(ids, p));
  return { was: a.total / n, now: b.total / n, moved, bare: bare.map(p => [p, have(after, p)]) };
}
const signed = d => `${d > 0 ? '+' : ''}${f1(d)}`, tone = d => d >= .05 ? 'good' : d <= -.05 ? 'bad' : 'mute';
function effectCol(i, e) {
  const d = e.now - e.was;
  return `<div><h3${i === H().mine ? ' class="fl-me"' : ''}>${nm(i)}</h3><p><b class="${tone(d)}">${Math.abs(d) < .05 ? 'No change' : `${signed(d)} points a week`}</b><br><span class="small mute">Best lineup, ${f1(e.was)} now and ${f1(e.now)} after</span></p>${e.moved.length ? `<ul class="fl-pks">${e.moved.map(([p, x]) => `<li>${lab(p)} <b class="${tone(x)}">${signed(x)}</b></li>`).join('')}</ul>` : ''}${e.bare.map(([p, n]) => `<p class="small bad">${n ? `Only ${n} ${lab(p)} left for ${slots()[p]} spots.` : `No ${lab(p)} left.`}</p>`).join('')}</div>`;
}
function verdict(a, b, x, y) { // team a gives x worth of value, and team b gives y
  const d = (y - x) / Math.max(1, x, y), n = `${Math.round(Math.abs(d) * 100)}%`, me = H().mine;
  if (!x && !y) return '';
  if (Math.abs(d) < SMALL) return 'This trade is fair.';
  if (me === a || me === b) { const up = me === a ? d > 0 : d < 0; return `You come out ${up ? 'ahead' : 'behind'} by ${n}.`; }
  return `<b>${nm(d > 0 ? a : b)}</b> comes out ahead by ${n}.`;
}
// Like the dynasty calculator: the weighted value, then Dynasty Dealer's own numbers added up
const worth = (i, w, ids) => `<span>${nm(i)} gives ${F.mvTxt(w)} <span class="mute">(face value ${F.mvTxt(ids.reduce((t, id) => t + (value(id) || 0), 0))})</span></span>`;
// Team a gives `give` and gets `get` from team b. make: it's the offer being built, so it can suggest something to even it out
function trade(a, b, give, get, { cutA = [], cutB = [], make = false } = {}) {
  if (!give.length || !get.length || !F.mvReady()) return '';
  const x = sum(give), y = sum(get), all = [...give, ...get], none = all.filter(id => value(id) == null), h = H();
  // Keepers mostly go back into the draft, so a lineup in a keeper league's offseason wouldn't mean anything
  const show = (h.off ? K.isDyn() : S.P) && weeks().length, ea = show && effect(a, give, get, cutA), eb = show && effect(b, get, give, cutB), hurt = all.filter(id => label(id) === 'IR');
  const bar = x + y ? `<div class="dyn-bal" role="img" aria-label="${nm(a)} gives ${F.mvTxt(x)}, ${nm(b)} gives ${F.mvTxt(y)}"><i class="a" data-s="flex:${x}"></i><i class="b" data-s="flex:${y}"></i></div><div class="dyn-bal-l small">${worth(a, x, give)}${worth(b, y, get)}</div>` : '';
  const left = none.map(id => K.isPick(id) ? 'draft picks' : ['K', 'DEF'].includes(info(id).pos) ? 'kickers and defenses' : info(id).name).filter((n, i, xs) => xs.indexOf(n) === i);
  return `<div class="fl-help"><h3>Trade helper</h3>${x + y ? `<p class="fl-verd">${verdict(a, b, x, y)}</p>${bar}` : '<p>Nothing in this trade has a market value, so go by the lineups.</p>'}${make ? even(a, b, give, get, x, y) : ''}
    ${ea && eb ? `<div class="fl-two">${effectCol(a, ea)}${effectCol(b, eb)}</div>` : ''}
    <p class="acts"><a class="btn" href="${esc(calculator(give, get))}">Open in the trade calculator</a></p>
    <p class="note">${left.length ? `The values leave out ${esc(and(left))}. ` : ''}${hurt.length ? `${and(hurt.map(short))} ${hurt.length === 1 ? 'is' : 'are'} on injured reserve and ${hurt.length === 1 ? 'doesn\'t' : 'don\'t'} count toward a lineup here. ` : ''}${ea && eb ? h.off ? 'Lineups use projected points a game. ' : `Lineups are the best each team could start every week through week ${LAST}, byes included. ` : ''}Stars count for more, so one great player beats two good ones.${K.isDyn() && !slots().SFLEX ? ' Dynasty values are made for superflex leagues, so quarterbacks look better here than they are in yours.' : ''}${L().practice ? ' Values are today\'s, even in a replay.' : ''} ${F.mvCredit()}</p></div>`;
}
// Something from the short side's roster worth no more than the gap, as in the trade calculators
function even(a, b, give, get, x, y) {
  const gap = Math.abs(y - x); if (gap / Math.max(1, x, y) < SMALL) return '';
  const [i, set, used] = y > x ? [a, 'give', give] : [b, 'get', get], own = [...lines(i).map(r => [r[0], r[1]]), ...K.pickRows(i).map(p => [p[0], p[1]])];
  const fits = own.filter(([id]) => !used.includes(id) && value(id) > 0 && weigh(value(id)) <= gap).sort((p, q) => value(q[0]) - value(p[0])).slice(0, 4);
  return fits.length ? `<p class="small">To even it out, ${nm(i)} could add:</p><div class="chips">${fits.map(([id, n]) => `<button type="button" class="chip" data-fladd="${set}" data-pid="${esc(id)}">${esc(n)} <span class="mute">${F.mvTxt(value(id))}</span></button>`).join('')}</div>` : '';
}
// An offer or accepted trade, from the viewer's side when they're in it
function offer(x) {
  const ids = ps => ps.map(p => p[0]), flip = x.b === H().mine, cuts = [ids(x.adrop), x.st === 'offered' && S.yes?.id === x.id ? S.yes.cut : ids(x.bdrop)];
  return flip ? trade(x.b, x.a, ids(x.get), ids(x.give), { cutA: cuts[1], cutB: cuts[0] }) : trade(x.a, x.b, ids(x.give), ids(x.get), { cutA: cuts[0], cutB: cuts[1] });
}

/* ---------- pickup picks ---------- */
// Where a team's starters rank against the league, position by position. Weak means the bottom third
function weakSpots(i) {
  const all = once('all', () => H().teams.map((_, k) => outlook(roster(k)).own)), n = all.length;
  return Object.keys(slots()).filter(p => slots()[p] && !['FLEX', 'SFLEX'].includes(p)).map(p => [p, 1 + all.filter(o => (o[p] || 0) > (all[i][p] || 0) + .05).length]).filter(([, r]) => r > n * 2 / 3).sort((a, b) => b[1] - a[1]);
}
function find(i) {
  const h = H(), ids = roster(i), now = outlook(ids), full = size(i) >= h.size, claimed = new Set(h.claims.map(x => x.pid)), boss = S.as != null;
  const loss = lines(i).filter(r => r[4] !== 'IR' && (boss || !gone(r))).map(r => ({ id: r[0], pos: r[2], v: value(r[0]) || 0, n: now.total - outlook(ids.filter(x => x !== r[0])).total }));
  // Who to drop: among those the lineup would miss least, the one worth the least in a trade
  const least = Math.min(...loss.map(x => x.n)), cheap = loss.filter(x => x.n <= least + (K.isDyn() ? MIN : .5) && !['K', 'DEF'].includes(x.pos)).sort((a, b) => a.v - b.v || perGame(a.id) - perGame(b.id))[0], out = [];
  const pool = {}; for (const r of S.P) { const p = info(r[0]); if (r[1] == null && r[2] !== 'locked' && !claimed.has(r[0]) && p.pos && !['IR', 'Out'].includes(label(r[0]))) (pool[p.pos] ||= []).push(r); }
  for (const [pos, rs] of Object.entries(pool)) for (const r of rs.sort((a, b) => perGame(b[0]) - perGame(a[0])).slice(0, 15)) {
    // A kicker or defense takes the place of the one a team has. In a dynasty league, nobody worth more gets dropped for a short-term fill-in
    const same = ['K', 'DEF'].includes(pos) ? loss.filter(x => x.pos === pos).sort((a, b) => perGame(a.id) - perGame(b.id))[0] : null, d = full ? same || cheap : null;
    if (full && !d || d && d !== same && K.isDyn() && d.v > (value(r[0]) || 0)) continue;
    const o = outlook([...ids.filter(x => x !== d?.id), r[0]]), gain = o.total - now.total, starts = o.starts[r[0]] || [];
    if (gain >= MIN && starts.length) out.push({ r, id: r[0], pos, gain, drop: d?.id || '', starts });
  }
  const n = {}; return out.sort((a, b) => b.gain - a.gain).filter(x => (n[x.pos] = (n[x.pos] || 0) + 1) <= 2).slice(0, 5);
}
function why(x, i) {
  const left = weeks().length, few = x.starts.length <= 2, off = few ? lines(i).filter(r => r[2] === x.pos && r[0] !== x.drop && x.starts.includes(byeOf(r[0]))) : [];
  const start = off.length ? `Covers ${and(off.map(r => `${short(r[0])}'s`))} bye in week ${and([...new Set(off.map(r => byeOf(r[0])))].sort((a, b) => a - b))}` : x.starts.length === left ? left === 1 ? 'Would start this week' : 'Would start every week' : few ? `Would start in ${x.starts.length === 1 ? 'week' : 'weeks'} ${and(x.starts)}` : `Would start in ${x.starts.length} of the next ${left} weeks`;
  return `${start}, for about ${many(Math.round(x.gain), 'more point')} in all.${x.drop ? ` Drop ${short(x.drop)}.` : ''}`;
}
function pickups() {
  const i = myTeam(), h = H(); if (i == null || h.over || h.off || !S.P || S.q || S.add || !weeks().length || !lines(i).length || !F.mvReady()) return '';
  const xs = once('find' + i, () => find(i)), weak = once('weak' + i, () => weakSpots(i)), n = h.teams.length, whose = S.as != null ? `${nm(i)}'s` : 'Your';
  return `<div class="card fl-bull open" id="fl-pickups"><h2>Pickup picks</h2><p>${weak.length ? `${whose} weak ${weak.length === 1 ? 'spot is' : 'spots are'} ${and(weak.map(([p, r]) => `<b>${lab(p)}</b> (${F.ord(r)} of ${n})`))}.` : `${whose} starters hold up at every position.`} ${xs.length ? 'These free players would help the most:' : 'Nobody free would add much to the lineup right now.'}</p>
    ${xs.length ? `<ul class="fl-chk">${xs.map(x => `<li><span class="fl-spot bbd-${x.pos}">${lab(x.pos)}</span><div><b>${F.D.P[x.id] ? F.pLink(F.D.P[x.id]) : esc(info(x.id).name)}</b><small>${why(x, i)}</small></div><button class="btn sm on" data-flpick="${esc(x.id)}" data-out="${esc(x.drop)}">${x.r[2] === 'wire' && S.as == null ? 'Claim' : 'Add'}</button></li>`).join('')}</ul>` : ''}
    <p class="note">Each one is on its own, not added together, and counts your best lineup every week through week ${LAST}, byes included. Position ranks compare starters with the rest of the league.${h.live ? ' Players who are out or on injured reserve are left out.' : ''}</p></div>`;
}
return { offer, trade, pickups };
};
}
