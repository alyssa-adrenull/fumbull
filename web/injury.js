/* Injury impact: when a starter misses games, who picks up the work? For each player who has missed games
   this season (team played, he didn't, after his first game), compare his teammates' targets, carries,
   snap share and fantasy points in games with him and without him. Shown on team pages and in the
   fantasy hub's Injuries tab. Samples are small, so every card says how many games it's built on. */
{
const F = window.Fumbull;
const POS = ['QB', 'RB', 'WR', 'TE'];
const avgOf = (ws, f) => ws.length ? ws.reduce((a, w) => a + (f(w) || 0), 0) / ws.length : 0;
const M = [['tgt', 'Targets', w => w.tgt], ['car', 'Carries', w => w.car], ['snap', 'Snap %', w => w.snap], ['pts', 'Fantasy pts', w => F.pts(w)]];

function impact(p) {
  const t = F.D.T[p.team]; if (!t || !p.wk.length) return null;
  const mine = new Set(p.wk.map(w => w.wk)), first = Math.min(...mine);
  const played = t.games.filter(g => g.res).map(g => g.wk);
  const missed = played.filter(w => w > first && !mine.has(w));
  if (!missed.length) return null;
  const miss = new Set(missed);
  const rows = F.D.players.filter(q => q.team === p.team && q.id !== p.id && POS.includes(q.pos)).map(q => {
    const own = q.wk.filter(w => played.includes(w.wk)), wo = own.filter(w => miss.has(w.wk)), wi = own.filter(w => mine.has(w.wk));
    if (!wo.length || !wi.length) return null;
    const d = Object.fromEntries(M.map(([k, , f]) => [k, [avgOf(wi, f), avgOf(wo, f)]]));
    return { q, d, nWith: wi.length, nWo: wo.length, gain: d.pts[1] - d.pts[0], use: (d.tgt[1] - d.tgt[0]) + (d.car[1] - d.car[0]) };
  }).filter(Boolean).filter(r => r.use > 0.5 || r.d.snap[1] - r.d.snap[0] > 8 || r.gain > 2).sort((a, b) => b.gain - a.gain).slice(0, 5);
  return { p, missed, rows };
}

const starterish = p => POS.includes(p.pos) && p.wk.length >= 3 && (F.ppg(p) >= 8 || avgOf(p.wk, w => w.snap) >= 60);

function card(I, link = F.pLink) {
  if (!I || !I.rows.length) return '';
  const esc = F.esc, n = I.missed.length, s = F.injState(I.p);
  const cell = ([a, b], k) => { const dd = b - a, f = k === 'snap' ? v => Math.round(v) + '%' : F.f1; return `<td>${f(a)} → <b>${f(b)}</b> <span class="${dd > 0 ? 'good' : dd < 0 ? 'bad' : 'mute'} small">${dd > 0 ? '+' : ''}${k === 'snap' ? Math.round(dd) : F.f1(dd)}</span></td>`; };
  const cols = M.filter(([k]) => I.rows.some(r => r.d[k][0] || r.d[k][1]));
  return `<div class="card flush scroll inj-card"><h3>Without ${link(I.p)} <span class="mute small">${esc(I.p.pos)}${s ? ` · <span class="pill ${s.cls}">${esc(s.label)}</span>` : ''}</span></h3>
    <p class="sub mute small">Missed ${n} game${n > 1 ? 's' : ''} (week${n > 1 ? 's' : ''} ${I.missed.join(', ')}). Per game with him → without him${n < 2 ? '. One game is a small sample' : ''}.</p>
    <table><thead><tr><th class="l">Teammate</th>${cols.map(m => `<th>${m[1]}</th>`).join('')}</tr></thead><tbody>${I.rows.map(r => `<tr><td class="l">${link(r.q)} <span class="mute small">${esc(r.q.pos)}</span></td>${cols.map(([k]) => cell(r.d[k], k)).join('')}</tr>`).join('')}</tbody></table></div>`;
}

// team page: every starter-level player who has missed time, injured-now first
F.slots.team = [...(F.slots.team || []), t => {
  const list = F.D.players.filter(p => p.team === t.id && starterish(p)).map(impact).filter(I => I && I.rows.length)
    .sort((a, b) => !!F.injState(b.p) - !!F.injState(a.p) || F.ppg(b.p) - F.ppg(a.p)).slice(0, 4);
  if (!list.length) return '';
  return `<div class="card"><h2>Injury impact</h2><p class="mute small">Who picked up the work when a starter sat this season.</p><div class="stack">${list.map(I => card(I)).join('')}</div></div>`;
}];
// a finished season: the same comparison, worked out by scripts/build_teamseasons.py
F.slots.teamPast = [...(F.slots.teamPast || []), p => {
  if (!p.t.inj.length) return '';
  const who = ([id, name, pos]) => ({ id, name, pos });
  const list = p.t.inj.map(r => ({ p: who(r), missed: r[3], rows: r[4].map(q => { const at = i => [q[i], q[i + 1]]; return { q: who(q), d: { tgt: at(3), car: at(5), snap: at(7), pts: [p.fp(q[9], q[11]), p.fp(q[10], q[12])] } }; }) }));
  return `<div class="card"><h2>Injury impact</h2><p class="mute small">Who picked up the work when a starter missed games, whether hurt, resting, or benched. Fantasy points are ${p.fpName}.</p><div class="stack">${list.map(I => card(I, p.link)).join('')}</div></div>`;
}];

// fantasy hub, Injuries tab: players on the report who have already missed games
F.slots.fantasyInj = [...(F.slots.fantasyInj || []), ok => {
  const list = F.D.players.filter(p => F.injState(p) && ok(p.team) && starterish(p)).map(impact).filter(I => I && I.rows.length)
    .sort((a, b) => F.ppg(b.p) - F.ppg(a.p)).slice(0, 12);
  if (!list.length) return '';
  return `<div class="card mt"><h2>Injury impact: who gains</h2><p class="mute small">For injured players who have already missed games this season, how their teammates did with them and without them. A preview of who to pick up or start if they sit again.</p><div class="stack">${list.map(I => card(I)).join('')}</div>
    <p class="note">Averages per game in ${F.FMT[F.fmt]} scoring. Only teammates whose targets, carries, snaps, or points rose are shown. Games missed are team games after the player's first game this season, so trades and late debuts don't count against him.</p></div>`;
}];
F.injuryImpact = impact;
}
