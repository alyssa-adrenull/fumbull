/* Career arc: a player's fantasy points per game by age, against the typical arc for a starter at the
   same position since 1999. Data: data/arcs.json from scripts/build_arcs.py (daily refresh). Shown on
   player pages for QBs, RBs, WRs and TEs through the 'player' slot. */
{
const F = window.Fumbull, esc = (...a) => F.esc(...a);
let A = null, busy = null;
const load = () => busy ||= fetch('data/arcs.json').then(r => r.ok ? r.json() : null).catch(() => null)
  .then(d => { A = d || { curve: {}, players: {}, peak: {} }; if (location.hash.startsWith('#p-')) F.route(true); });
const FI = { ppr: 0, half: 1, std: 2 };
const POSN = { QB: 'quarterbacks', RB: 'running backs', WR: 'receivers', TE: 'tight ends' };
function card(p) {
  if (!A) { load(); return ''; }
  const rows = A.players[p.id], cv = A.curve[p.pos];
  if (!rows?.length || !cv) return '';
  const fi = FI[F.fmt] ?? 0, fname = F.fmt in FI ? F.FMT[F.fmt] : 'PPR';
  const byAge = {}; for (const r of rows) if (r[2] > 0) byAge[r[1]] = r; // a rare two seasons at one age: the later wins
  const pAges = Object.keys(byAge).map(Number), cAges = Object.keys(cv).map(Number);
  const lo = Math.max(Math.min(...cAges), Math.min(...pAges) - 1), hi = Math.min(Math.max(...cAges), Math.max(...pAges) + 3);
  const x = []; for (let a = lo; a <= hi; a++) x.push(a);
  const ppg = r => r[3 + fi] / r[2];
  const mine = x.map(a => byAge[a] ? +ppg(byAge[a]).toFixed(1) : null), typ = x.map(a => cv[a] ? cv[a][fi] : null);
  const last = rows[rows.length - 1], age = last[1], pk = A.peak[p.pos], cur = cv[age]?.[fi], top = cv[pk]?.[fi];
  const stage = age < pk - 1 ? `still ${pk - age} year${pk - age > 1 ? 's' : ''} short of the usual peak` : age <= pk + 1 ? 'right around the usual peak' : `${age - pk} years past the usual peak`;
  const drop = cur && top && top > cur ? ` A typical starter at ${age} scores ${F.f1(cur)} a game, ${Math.round((1 - cur / top) * 100)}% below the peak level of ${F.f1(top)}.` : '';
  const next = cv[age + 1]?.[fi] && cur ? ` The usual change from ${age} to ${age + 1}: ${F.sgn(cv[age + 1][fi] - cur, 1)} points a game.` : '';
  return `<div class="card"><div class="head"><h2>Career arc</h2><a class="more" href="#c-${esc(p.id)}">Full career →</a></div>
    <p class="verdict small">${esc(p.name)} is ${age}, ${stage} for ${POSN[p.pos]} (age ${pk}).${drop}${next}</p>
    ${F.lineChart({ aria: `${p.name} ${fname} points per game by age against the typical ${p.pos} arc`, xName: 'Age', x, yMin: 0, fmt: F.f1,
      tipX: i => { const r = byAge[x[i]]; return `Age ${x[i]}${r ? `: ${r[0]}${r[0] === A.season ? ' so far' : ''}, ${r[2]} games` : ''}`; },
      series: [{ name: p.name, vals: mine }, { name: `Typical starting ${p.pos}`, vals: typ }] })}
    <p class="note">${fname} points per game by age on September 1 of each season${F.fmt in FI ? '' : ' (custom scoring uses PPR here)'}. The typical arc follows how the same players changed from one age to the next, using every ${p.pos} season of ${A.min_g}+ games since 1999, set to the level of an average starter (top ${p.pos === 'QB' || p.pos === 'TE' ? 12 : 24}). Seasons under ${A.min_g} games still show for ${esc(p.name)}.</p></div>`;
}
(F.slots.player ||= []).push(p => ['QB', 'RB', 'WR', 'TE'].includes(p.pos) ? card(p) : '');
F.search.push(q => /career arc|aging|age curve|peak age/.test(q) ? [{ href: '#players', l: 'Career arcs', s: 'Open a player page to see their arc by age' }] : []);
}
