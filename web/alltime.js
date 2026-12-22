/* All-time team builder (#alltime, #alltime-<TEAM>?m=cap&r=<ids>): pick the best lineup from a franchise's whole history,
   24 spots, and get an overall rating. Two ways to play: free pick, or a salary cap where better players cost more.
   Data: data/alltime/ from scripts/build_alltime.py (daily refresh), which also explains how players are rated.
   Lineups are kept in this browser (fumbull.alltime). A shared link carries the lineup in r= and doesn't touch yours. */
{
const F = window.Fumbull, { esc, tmb } = F;
const CAP = 300;
const LABEL = { QB: 'Quarterback', RB: 'Running back', WR: 'Receiver', TE: 'Tight end', FLEX: 'Flex (RB, WR, or TE)', OL: 'Offensive line', DL: 'Defensive line', LB: 'Linebacker', DB: 'Defensive back', K: 'Kicker', P: 'Punter' };
// the 24 spots, in the order they're filled; the overall counts the quarterback 3 times and kickers and punters half (build_alltime.py best_team matches)
const SPOTS = ['QB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'OL', 'OL', 'OL', 'OL', 'OL', 'DL', 'DL', 'DL', 'DL', 'LB', 'LB', 'LB', 'DB', 'DB', 'DB', 'DB', 'K', 'P'];
const UNITS = [['Offense', 0, 11], ['Defense', 11, 22], ['Special teams', 22, 24]];
const WT = { QB: 3, K: 0.5, P: 0.5 }, wt = g => WT[g] ?? 1;
const fits = (spot, g) => spot === g || (spot === 'FLEX' && (g === 'RB' || g === 'WR' || g === 'TE'));
const price = r => Math.max(1, Math.round((1 + 44 * ((r.rating - 50) / 49) ** 2.2) * (r.g === 'QB' ? 1.5 : r.g === 'K' || r.g === 'P' ? 0.5 : 1)));
const X = { index: null, teams: {}, best: {} };
const S = { team: null, mode: 'open', pos: 'QB', q: '', era: 'ALL', shared: null, from: '', msg: '' };
const ERAS = [['ALL', 'Any era'], ['1920', 'Before 1950'], ['1950', '1950 to 1969'], ['1970', '1970 to 1989'], ['1990', '1990 to 2009'], ['2010', '2010 to now']];
const nick = t => F.D.T[t].name.split(' ').pop();

const loadIndex = () => X.index ? null : F.getJSON('alltime/index.json').then(d => { X.index = d || { teams: {} }; });
const loadTeam = t => X.teams[t] ? null : F.getJSON(`alltime/${t}.json`).then(d => {
  const list = (d?.p || []).map(([id, name, g, pos, years, rating, hon, line, basis, page]) => ({ id, name, g, pos, years, rating, hon, line, basis, page }));
  list.forEach(r => { r.price = price(r); });
  X.teams[t] = { list, by: new Map(list.map(r => [r.id, r])) };
});

/* ---------- lineups ---------- */
const saved = () => F.store.get('alltime', {}) || {};
const blank = () => SPOTS.map(() => null);
const clean = (t, ids) => { const seen = new Set(); return SPOTS.map((s, i) => { const r = X.teams[t].by.get(ids?.[i]); if (!r || !fits(s, r.g) || seen.has(r.id)) return null; seen.add(r.id); return r; }); };
const lineup = () => clean(S.team, S.shared || saved()[S.team]?.[S.mode]);
function keep(rows) {
  const all = saved(), mine = { ...all[S.team], [S.mode]: rows.map(r => r?.id || '') };
  F.store.set('alltime', { ...all, [S.team]: mine });
}
const cost = rows => rows.reduce((s, r) => s + (r?.price || 0), 0);
function overall(rows, a = 0, z = SPOTS.length) {
  let s = 0, w = 0;
  for (let i = a; i < z; i++) if (rows[i]) { s += rows[i].rating * wt(SPOTS[i]); w += wt(SPOTS[i]); }
  return w ? s / w : null;
}
const show = v => v == null ? '–' : F.f1(v);
const full = rows => rows.every(Boolean);
// under the cap the bar moves with the best lineup the money can buy
const tier = v0 => { const v = v0 + (S.mode === 'cap' ? 90 - bestOf(S.team, 'cap') : 0); return v >= 89.5 ? 'All-time great' : v >= 87 ? 'Dynasty' : v >= 83 ? 'Title contender' : v >= 78 ? 'Playoff team' : v >= 72 ? 'In the hunt' : 'Rebuilding'; };

/* The best way to fill the open spots with the money left: for each position, the best k players for every price (a knapsack),
   then the positions are joined, trying a running back, a receiver, and a tight end in the flex spot. */
function fill(t, rows, money) {
  const M = Number.isFinite(money) ? money : 0, free = !Number.isFinite(money), used = new Set(rows.filter(Boolean).map(r => r.id));
  if (M < 0) return null;
  const open = {}; SPOTS.forEach((s, i) => { if (!rows[i]) open[s] = (open[s] || 0) + 1; });
  const table = (g, k) => { // T[n][b] = best {v, r, p} picking exactly n players for at most b
    const T = Array.from({ length: k + 1 }, (_, n) => Array(M + 1).fill(n ? null : { v: 0 }));
    for (const r of X.teams[t].list) {
      if (r.g !== g || used.has(r.id)) continue;
      const c = free ? 0 : r.price, v = r.rating * wt(g);
      for (let n = k; n > 0; n--) for (let b = M; b >= c; b--) { const p = T[n - 1][b - c]; if (p && (!T[n][b] || p.v + v > T[n][b].v)) T[n][b] = { v: p.v + v, r, p }; }
    }
    return T;
  };
  const groups = ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'DB', 'K', 'P'], T = {};
  for (const g of groups) T[g] = table(g, (open[g] || 0) + (open.FLEX && fits('FLEX', g) ? 1 : 0));
  let best = null;
  for (const fx of open.FLEX ? ['RB', 'WR', 'TE'] : ['']) {
    let acc = Array(M + 1).fill({ v: 0, parts: null });
    for (const g of groups) {
      const n = (open[g] || 0) + (g === fx ? 1 : 0); if (!n) continue;
      const row = T[g][n], next = Array(M + 1).fill(null);
      for (let b = 0; b <= M; b++) for (let c = 0; c <= b; c++) { const a = acc[b - c], x = row[c]; if (a && x && (!next[b] || a.v + x.v > next[b].v)) next[b] = { v: a.v + x.v, parts: { x, up: a.parts } }; }
      acc = next;
    }
    const end = acc[M]; if (end && (!best || end.v > best.v)) best = end;
  }
  if (!best) return null;
  const got = []; for (let p = best.parts; p; p = p.up) for (let x = p.x; x?.r; x = x.p) got.push(x.r);
  got.sort((a, b) => b.rating - a.rating);
  const out = rows.slice();
  for (const flex of [false, true]) SPOTS.forEach((s, i) => { if (out[i] || (s === 'FLEX') !== flex) return; const j = got.findIndex(r => fits(s, r.g)); if (j >= 0) out[i] = got.splice(j, 1)[0]; });
  return out;
}
const bestOf = (t, mode) => X.best[`${t}|${mode}`] ??= overall(fill(t, blank(), mode === 'cap' ? CAP : Infinity) || blank());

/* ---------- pick a team ---------- */
function hub() {
  const T = X.index.teams, mine = saved(), order = Object.entries(T).sort((a, b) => b[1][0] - a[1][0]);
  const cards = order.map(([t, [best]], i) => {
    const has = mine[t] && Object.values(mine[t]).some(l => l?.some(Boolean));
    return `<a class="card at-team" href="#alltime-${esc(t)}">${tmb(t)}<span><b>${esc(F.D.T[t].name)}</b><small class="mute">Best possible: ${show(best)} (${F.ord(i + 1)})${has ? ', yours is started' : ''}</small></span></a>`;
  }).join('');
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#teams">← Teams</a><h1>All-time team builder</h1><p>Pick a franchise and draft the best lineup from its whole history: 24 spots, from quarterback to punter. You get an overall rating and a card to share. Play it open, or with a salary cap that makes you choose where the stars go.</p></div></section>
    <section class="sec"><div class="wrap stack"><h2>Pick a franchise</h2><div class="at-teams">${cards}</div><p class="note">Best possible is the overall rating of the franchise's best lineup with no salary cap.</p>${how()}</div></section>`;
}

const how = () => `<details class="card at-how"><summary><h2>How players are rated, and who's missing</h2></summary>
  <p>A rating covers only what a player did for that franchise, not their whole career. It runs from 50 to 99 and shows where they rank among everyone who ever played the position for any one team, so ratings compare across eras and across teams. The “Rated by” column shows what each one is based on:</p>
  <ul><li><b>Stats:</b> each season's production against that year's top players at the position. Every season since 1999, plus older seasons where Fumbull has the stat line. Defense starts in 1993, when full tackle numbers begin.</li>
  <li><b>AV:</b> Approximate Value, one number per career from nflverse's draft data. It covers offensive linemen, who have no stats of their own, and older defenders, if they were drafted in 1980 or later.</li>
  <li><b>Honors:</b> older players with no stat line here. Their All-Pro and Pro Bowl seasons, years with the team, and the Hall of Fame are all there is to go on, so treat these as estimates.</li></ul>
  <p>All-Pro teams, Pro Bowls, and the Hall of Fame count for everyone. Long careers with one team help, but a great peak counts most, because each season after the best one counts a little less.</p>
  <p><b>Who might be missing:</b> players from before 1999 who never made a Pro Bowl, an All-Pro team, or the Hall of Fame, mostly those from before the 1980 draft. Solid starters from the 1950s, 1960s, and 1970s are the biggest gap. Pro Bowls only began with the 1950 season (apart from a few all-star games around 1940), so stars from before then have fewer honors to show. Playoff games don't count toward ratings.</p>
  <p>Teams include their earlier homes and names: the Rams have their Cleveland, St. Louis, and Los Angeles years, and the Titans have the Houston Oilers. Browns history stays with Cleveland, so the Ravens start in 1996. Honors and older team years are from Wikipedia (CC BY-SA). <a href="/how-it-works/">Full method</a></p></details>`;

/* ---------- build a team ---------- */
const honors = h => [h[0] && 'Hall of Fame', h[1] && `${h[1]}× All-Pro`, h[2] && `${h[2]}× second-team All-Pro`, h[3] && `${h[3]}× Pro Bowl`].filter(Boolean).join(', ');
const BASIS = { s: 'Stats', v: 'AV', h: 'Honors' };
const link = r => r.page ? `<a href="#${F.D.P[r.id] || F.SX?.byId?.[r.id] ? 'p' : 'c'}-${esc(r.id)}">${esc(r.name)}</a>` : esc(r.name);
const inEra = r => { if (S.era === 'ALL') return true; const a = +S.era, z = a === 1920 ? 1949 : a === 2010 ? 9999 : a + 19; return r.years.split(', ').some(s => { const [x, y] = s.split('-'); return +x <= z && (y === 'now' ? 9999 : +(y || x)) >= a; }); };
const spotFor = (rows, r) => { const i = SPOTS.findIndex((s, k) => !rows[k] && s === r.g); return i >= 0 ? i : SPOTS.findIndex((s, k) => !rows[k] && fits(s, r.g)); };

function spots(rows, a, z, cap) {
  return rows.slice(a, z).map((r, k) => {
    const i = a + k, s = SPOTS[i], tag = `<span class="at-pos">${s === 'FLEX' ? 'FLX' : s}</span>`;
    if (r) return `<li class="on">${tag}<span class="at-who"><b>${link(r)}</b><small>${esc(r.years)}${cap ? `, $${r.price}M` : ''}</small></span><b class="at-r">${r.rating}</b>${S.shared ? '' : `<button class="btn sm ghost" data-atdrop="${i}" aria-label="Remove ${esc(r.name)}">✕</button>`}</li>`;
    return `<li>${tag}${S.shared ? '<span class="mute">Empty</span>' : `<button class="link" data-atspot="${s}">Pick ${/^[AEIOU]/.test(LABEL[s]) ? 'an' : 'a'} ${s === 'OL' ? 'offensive lineman' : s === 'DL' ? 'defensive lineman' : s === 'FLEX' ? 'flex player' : LABEL[s].toLowerCase()}</button>`}</li>`;
  }).join('');
}

function summary(rows, cap) {
  const n = rows.filter(Boolean).length, v = overall(rows), done = full(rows), spent = cost(rows), t = S.team;
  let line = `${n} of ${SPOTS.length} spots filled${n ? '. The rating is for the players picked so far' : ''}.`;
  if (done) {
    const best = bestOf(t, S.mode), gap = Math.round((best - v) * 10) / 10;
    line = gap <= 0 ? `${cap ? 'Nobody can build a better one under the cap' : `That's the best ${esc(nick(t))} lineup there is`}.` : `${F.f1(gap)} short of the best possible ${esc(nick(t))} lineup${cap ? ' under the cap' : ''} (${F.f1(best)}).`;
    if (!cap) { const o = Object.entries(X.index.teams).filter(([k]) => k !== t), r = 1 + o.filter(([, b]) => b[0] > Math.round(v * 10) / 10).length; line += ` Against every other franchise's best lineup, it would rank ${F.ord(r)} of ${o.length + 1}.`; }
  }
  const money = cap ? `<div class="at-cap${spent > CAP ? ' over' : ''}"><span><b>$${CAP - spent}M</b> left of $${CAP}M</span><i aria-hidden="true"><i data-s="width:${Math.min(100, spent / CAP * 100)}%"></i></i></div>` : '';
  return `<div class="card at-sum"><div class="at-big"><b>${show(v)}</b><span>${done ? tier(v) : 'Overall'}</span></div><div class="at-side"><div class="kv">${UNITS.map(([l, a, z]) => `<div><span>${l}</span><b>${show(overall(rows, a, z))}</b></div>`).join('')}</div>${money}<p class="note" role="status">${line}${S.msg ? ` <b>${esc(S.msg)}</b>` : ''}</p></div></div>`;
}

function picker(rows, cap) {
  const used = new Set(rows.filter(Boolean).map(r => r.id)), left = CAP - cost(rows), openN = rows.filter(r => !r).length, q = S.q.trim().toLowerCase();
  const list = X.teams[S.team].list.filter(r => fits(S.pos, r.g) && inEra(r) && (!q || r.name.toLowerCase().includes(q)));
  const body = list.map(r => {
    const at = spotFor(rows, r), dear = cap && r.price > left - (openN - 1); // every other open spot needs at least $1M
    const act = used.has(r.id) ? '<span class="pill">Picked</span>' : at < 0 ? '<span class="mute small">No spot open</span>' : dear ? '<span class="mute small">Over the cap</span>' : `<button class="btn sm" data-atadd="${esc(r.id)}" aria-label="Add ${esc(r.name)}">Add</button>`;
    return `<tr><td class="l stk">${link(r)} <span class="mute small">${esc(r.pos)}</span></td><td>${act}</td><td><b>${r.rating}</b></td>${cap ? `<td>$${r.price}M</td>` : ''}<td class="l nw">${esc(r.years)}</td><td class="l">${esc(r.line) || '<span class="mute">–</span>'}</td><td class="l">${honors(r.hon) || '<span class="mute">–</span>'}</td><td class="l">${BASIS[r.basis]}</td></tr>`;
  }).join('');
  return `<div class="card flush scroll" id="at-list"><h2>${LABEL[S.pos]}: ${esc(nick(S.team))} history</h2>${list.length ? `<table><thead><tr><th class="l stk">Player</th><th></th><th>Rating</th>${cap ? '<th>Price</th>' : ''}<th class="l">Years</th><th class="l">With the team</th><th class="l">Honors with the team</th><th class="l">Rated by</th></tr></thead><tbody>${body}</tbody></table>` : '<p class="mute">Nobody matches those filters.</p>'}</div>`;
}

function view(h) {
  const t = h.split('?')[0].slice(8), p = new URLSearchParams(location.hash.split('?')[1] || '');
  if (S.team !== t) Object.assign(S, { team: t, pos: 'QB', q: '', era: 'ALL', shared: null, from: '', msg: '' });
  const r = p.get('r') || '';
  if (S.from !== r) { S.from = r; S.shared = r ? r.split(',') : null; }
  if (p.get('m')) S.mode = p.get('m') === 'cap' ? 'cap' : 'open';
  const rows = lineup(), cap = S.mode === 'cap', any = rows.some(Boolean), opts = (l, c) => l.map(([v, x]) => `<option value="${v}"${v === c ? ' selected' : ''}>${esc(x)}</option>`).join('');
  const teams = F.D.teams.map(x => [x.id, x.name]).sort((a, b) => a[1].localeCompare(b[1]));
  const share = `<button class="btn on" data-atgo="card"${any ? '' : ' disabled'}>Share card</button><button class="btn" data-atgo="link"${any ? '' : ' disabled'}>Copy link</button>`;
  const panel = S.shared
    ? `<div class="controls"><button class="btn on" data-atgo="mine">Edit a copy</button><button class="btn" data-atgo="own">Build my own</button></div><div class="controls">${share}</div>`
    : `<div class="controls"><label class="small">Franchise <select id="at-team">${opts(teams, t)}</select></label></div>
      <div class="controls">${F.seg('atmode', [['open', 'Free pick'], ['cap', 'Salary cap']], S.mode, 'How to play')}</div>
      <div class="controls"><label class="small">Position <select id="at-pos">${opts(Object.entries(LABEL), S.pos)}</select></label><label class="small">Era <select id="at-era">${opts(ERAS, S.era)}</select></label><label class="small">Find a player <input id="at-q" type="search" value="${esc(S.q)}" autocomplete="off" placeholder="Name"></label></div>
      <div class="controls"><button class="btn" data-atgo="fill"${full(rows) ? ' disabled' : ''}>Fill the rest for me</button><button class="btn ghost" data-atgo="clear"${any ? '' : ' disabled'}>Start over</button></div>
      <div class="controls">${share}</div>`;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#alltime">← All franchises</a><div class="ph"><div class="tmb-big">${tmb(t)}</div><div class="who-t"><h1>All-time ${esc(nick(t))}</h1></div></div><p>${S.shared ? 'Someone shared this lineup with you. Edit a copy, or build your own from scratch.' : cap ? `Build the best lineup you can for $${CAP}M. Better players cost more, and a star quarterback costs the most.` : `Draft from the best players in ${esc(nick(t))} history. Nobody costs anything, so take whoever you like.`}</p></div></section>
    <section class="sec"><div class="wrap stack">${panel}
      ${summary(rows, cap)}
      <div class="at-units">${UNITS.map(([l, a, z]) => `<div class="card"><h2>${l}</h2><ol class="at-spots">${spots(rows, a, z, cap)}</ol></div>`).join('')}</div>
      ${S.shared ? '' : picker(rows, cap)}${how()}</div></section>`;
}

/* ---------- share ---------- */
const linkTo = rows => `${location.origin}/#alltime-${S.team}?m=${S.mode}&r=${rows.map(r => r?.id || '').join(',')}`;
function card(rows) {
  const K = F.cardKit, SC = K.SC, t = S.team, cap = S.mode === 'cap', v = overall(rows), done = full(rows);
  return {
    file: `fumbull-all-time-${F.slug(nick(t))}.png`, title: `All-time ${nick(t)} lineup, ${show(v)} overall`,
    draw(ctx, logo) {
      K.frame(ctx, logo, cap ? `All-time team · $${CAP}M cap` : 'All-time team');
      const bw = K.badge(ctx, t, 60, 138, 62), name = `All-time ${nick(t)}`;
      K.fit(ctx, name, 800, 54, K.RUB, 700, 30); ctx.fillStyle = SC.cream; ctx.fillText(name, 60 + bw + 24, 188);
      ctx.textAlign = 'right'; ctx.font = `800 72px ${K.RUB}`; ctx.fillStyle = SC.amber; ctx.fillText(show(v), 1140, 192);
      const w = ctx.measureText(show(v)).width; ctx.font = `600 20px ${K.INT}`; ctx.fillStyle = SC.mute;
      ctx.fillText(done ? tier(v) : `${rows.filter(Boolean).length} of ${SPOTS.length} picked`, 1140 - w - 18, 188);
      ctx.fillStyle = SC.cream; ctx.fillText('Overall', 1140 - w - 18, 162); ctx.textAlign = 'left';
      // four columns, with the kicker and punter under the offensive line
      const cw = 258, gap = 16;
      [['Offense', [0, 1, 2, 3, 4, 5]], ['Line and kicking', [6, 7, 8, 9, 10, 22, 23]], ['Front seven', [11, 12, 13, 14, 15, 16, 17]], ['Secondary', [18, 19, 20, 21]]].forEach(([l, ix], c) => {
        const x = 60 + c * (cw + gap);
        ctx.fillStyle = SC.card; ctx.beginPath(); ctx.roundRect(x, 226, cw, 326, 16); ctx.fill();
        ctx.font = `700 16px ${K.INT}`; ctx.fillStyle = SC.amberT; ctx.fillText(l.toUpperCase(), x + 16, 256);
        ix.forEach((i, k) => {
          const r = rows[i], y = 292 + k * 40;
          ctx.font = `700 14px ${K.INT}`; ctx.fillStyle = SC.mute; ctx.fillText(SPOTS[i] === 'FLEX' ? 'FLX' : SPOTS[i], x + 16, y);
          if (!r) { ctx.fillText('–', x + 54, y); return; }
          K.fit(ctx, r.name, 700, 20, K.INT, cw - 100, 12); ctx.fillStyle = SC.cream; ctx.fillText(r.name, x + 54, y);
          ctx.textAlign = 'right'; ctx.font = `800 20px ${K.RUB}`; ctx.fillStyle = SC.teal2; ctx.fillText(r.rating, x + cw - 14, y); ctx.textAlign = 'left';
        });
      });
      const x = 60 + 3 * (cw + gap) + 16;
      UNITS.forEach(([l, a, z], i) => { const y = 470 + i * 30; ctx.font = `600 16px ${K.INT}`; ctx.fillStyle = SC.mute; ctx.fillText(l, x, y); ctx.textAlign = 'right'; ctx.font = `800 20px ${K.RUB}`; ctx.fillStyle = SC.amberT; ctx.fillText(show(overall(rows, a, z)), x + cw - 30, y); ctx.textAlign = 'left'; });
    }
  };
}

/* ---------- controls ---------- */
const here = () => location.hash.startsWith('#alltime-');
const go = (t, extra = '') => { location.hash = `#alltime-${t}${extra}`; };
const redraw = () => F.route(true);
function add(id) {
  const rows = lineup(), r = X.teams[S.team].by.get(id), i = r ? spotFor(rows, r) : -1;
  if (i < 0) return;
  rows[i] = r; keep(rows); S.msg = `${r.name} added.`; S.q = '';
  // when the spots at this position are full, move on to the next open one
  if (!SPOTS.some((s, k) => !rows[k] && s === S.pos)) { const nx = SPOTS.find((s, k) => !rows[k]); if (nx) S.pos = nx; }
}
const jump = () => document.getElementById('at-list')?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-atmode],[data-atadd],[data-atdrop],[data-atspot],[data-atgo]'); if (!b || !here()) return;
  const d = b.dataset; S.msg = '';
  if (d.atmode) { S.mode = d.atmode; if (location.hash.includes('?')) return go(S.team, `?m=${S.mode}`); return redraw(); }
  if (d.atadd) { add(d.atadd); redraw(); document.querySelector('#at-list [data-atadd]')?.focus({ preventScroll: true }); return; }
  if (d.atspot) { S.pos = d.atspot; redraw(); jump(); return; }
  const rows = lineup();
  if (d.atdrop) { const i = +d.atdrop, r = rows[i]; rows[i] = null; keep(rows); S.pos = SPOTS[i]; S.msg = `${r.name} removed.`; return redraw(); }
  if (d.atgo === 'card') F.share(card(rows));
  else if (d.atgo === 'link') { const u = linkTo(rows); navigator.clipboard?.writeText(u).then(() => { S.msg = 'Link copied.'; redraw(); }, () => prompt('Copy this link', u)); }
  else if (d.atgo === 'fill') { const f = fill(S.team, rows, S.mode === 'cap' ? CAP - cost(rows) : Infinity); if (f) keep(f); else S.msg = 'There isn\'t enough money left to fill every spot. Take someone out first.'; redraw(); }
  else if (d.atgo === 'clear') { keep(blank()); S.pos = 'QB'; redraw(); }
  else if (d.atgo === 'mine') { S.shared = null; const had = saved()[S.team]?.[S.mode]?.some(Boolean); if (had && !confirm(`Replace the ${nick(S.team)} lineup you already started?`)) { S.shared = S.from.split(','); return; } keep(rows); go(S.team, `?m=${S.mode}`); }
  else if (d.atgo === 'own') go(S.team, `?m=${S.mode}`);
});
document.addEventListener('change', e => {
  const t = e.target; if (!here()) return;
  if (t.id === 'at-team') return go(t.value);
  if (t.id === 'at-pos') S.pos = t.value; else if (t.id === 'at-era') S.era = t.value; else return;
  S.msg = ''; redraw();
});
let qt = 0;
document.addEventListener('input', e => {
  if (e.target.id !== 'at-q') return;
  clearTimeout(qt); qt = setTimeout(() => { S.q = e.target.value; redraw(); const q = document.getElementById('at-q'); if (q) { q.focus({ preventScroll: true }); q.setSelectionRange(q.value.length, q.value.length); } }, 150);
});

F.pages.push({ id: 'alltime', match: h => h === 'alltime', nav: 'teams', need: loadIndex, view: hub });
F.pages.push({ id: 'alltime-team', match: h => /^alltime-[A-Z]{2,3}(\?|$)/.test(h) && !!F.D.T[h.split('?')[0].slice(8)], nav: 'teams', need: h => { const w = [loadIndex(), loadTeam(h.split('?')[0].slice(8))].filter(Boolean); return w.length ? Promise.all(w) : null; }, view });
(F.slots.teamActs ||= []).push((t, on) => on !== 'all' ? '' : `<a class="btn" href="#alltime-${esc(t.id)}"><span class="bi" aria-hidden="true">⭐</span>Build an all-time team</a>`);
F.search.push(q => /all.?time|builder|build a|greatest|best (team|roster|lineup)|dream team/.test(q) ? [{ href: '#alltime', l: 'All-time team builder', s: 'Draft the best lineup from a franchise\'s whole history' }] : []);
}
