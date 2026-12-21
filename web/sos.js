/* Next season's strength of schedule (#sos, #sos-<team>, and a card on team pages): every team's opponents
   and how hard they are, overall and for each fantasy position. Before the NFL releases the schedule (May),
   opponents come from the scheduling formula and this season's division finishes; after, from the real
   schedule. Data: data/sos.json from scripts/build_sos.py (daily refresh). 1 = easiest. */
{
const F = window.Fumbull, { esc } = F;
let X = null, busy = null;
const load = () => busy ||= F.getJSON('sos.json').then(d => { X = d || { teams: [] }; });
const S = { sort: 'pct', dir: 1 };
const name = id => F.D.T[id]?.name || id;
const rec = r => `${r.w}-${r.l}${r.t ? '-' + r.t : ''}`;
const pct = x => x.toFixed(3).replace(/^0/, '');
const sg = x => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(1);
const POS = [['QB', 'QB'], ['RB', 'RB'], ['WR', 'WR'], ['TE', 'TE'], ['K', 'K'], ['DEF', 'D/ST']];
const cls = r => r <= 8 ? 'good' : r >= 25 ? 'bad' : '';
const rk = r => `<span class="pv-rk ${cls(r)}">${F.ord(r)}</span>`;
const how = () => X.released ? `the ${X.season} schedule` : `the NFL scheduling formula and ${X.final ? `the final ${X.from} standings` : `${X.from} standings through Week ${X.week}`}`;

function leagueView() {
  const rows = [...X.teams];
  const key = r => S.sort === 'team' ? name(r.id) : r.rk[S.sort];
  rows.sort((a, b) => (S.sort === 'team' ? key(a).localeCompare(key(b)) : key(a) - key(b)) * S.dir);
  const th = (k, l, tip) => `<th${k === 'team' ? ' class="l stk"' : ''}><button class="tdsort${S.sort === k ? ' on' + (S.dir < 0 ? ' up' : '') : ''}" data-sossort="${k}" title="${esc(tip || '')}">${esc(l)}</button></th>`;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#teams">← Teams</a><p class="pv-k">Looking ahead</p><h1>${X.season} strength of schedule</h1>
    <p>Who has the easiest road next season, overall and for each fantasy position. ${X.released ? `Built from the released ${X.season} schedule.` : `The ${X.season} schedule comes out in the spring, but the opponents are already set by the scheduling formula. Five of them depend on where teams finish, so this uses ${X.final ? 'the final' : 'the current'} ${X.from} standings and fills in by itself when the real schedule is released.`}</p></div></section>
  <section class="sec"><div class="wrap stack"><div class="card flush scroll"><h2>Every team's ${X.season} schedule</h2>
    <table class="tdt"><thead><tr>${th('team', 'Team')}${th('pct', 'Overall', 'Opponents’ combined win % this season. 1st = easiest.')}<th>Opp record</th><th>Opp win %</th>${th('pd', 'By point diff', 'Opponents’ average point differential per game. 1st = easiest.')}${POS.map(([p, l]) => th(p, l, `Fantasy points opponents allow to ${l}s. 1st = easiest.`)).join('')}</tr></thead>
    <tbody>${rows.map(r => `<tr><td class="l stk"><a href="#sos-${esc(r.id)}">${F.tmb(r.id)}${esc(name(r.id))}</a></td><td>${rk(r.rk.pct)}</td><td>${rec(r)}</td><td>${pct(r.pct)}</td><td>${rk(r.rk.pd)} <span class="mute small">${sg(r.pd)}</span></td>${POS.map(([p]) => `<td>${rk(r.rk[p])}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <p class="note">Ranks are 1 to 32, where 1st is the easiest schedule. Green: 8 easiest. Red: 8 hardest. Position columns use the fantasy points each opponent allows per game to that position this season. Based on ${how()}.</p></div></div></section>`;
}

function teamView(id) {
  const r = X.teams.find(t => t.id === id), tm = F.D.T[id];
  if (!r || !tm) return F.notFound();
  const T = o => F.D.T[o];
  const groups = X.released ? [['', r.opps]] : ['Division', 'Rotation', 'Same place', '17th game'].map(g => [g, r.opps.filter(o => o.why === g)]);
  const why = { Division: 'Division (home and away)', Rotation: 'Rotating divisions', 'Same place': `Same-place finishers from ${X.from}`, '17th game': '17th game (other conference, same place)' };
  const seen = {};
  const line = o => { const t = T(o.o); if (!t) return ''; const k = o.o + (o.wk || ''); if (seen[k]++) return ''; seen[k] = 1;
    return `<tr>${X.released ? `<td>${o.wk}</td>` : ''}<td class="l">${X.released ? (o.at ? '@ ' : 'vs ') : ''}<a href="#t-${esc(o.o)}">${F.tmb(o.o)}${esc(t.name)}</a>${!X.released && o.why === 'Division' ? ' <span class="mute small">×2</span>' : ''}</td><td>${t.w}-${t.l}${t.t ? '-' + t.t : ''}</td><td>${sg((t.pf - t.pa) / Math.max(1, t.w + t.l + t.t))}</td>${POS.slice(0, 4).map(([p]) => `<td class="${cls(33 - (t.allowedRank?.[p] || 16))}">${F.f1(t.allowed?.[p] || 0)}</td>`).join('')}</tr>`; };
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#sos">← All teams</a><p class="pv-k">${X.season} strength of schedule</p><h1>${F.tmb(id)}${esc(tm.name)}</h1>
    <p>${X.released ? 'From the released schedule.' : `Opponents from ${how()}; dates and home or away come with the real schedule in the spring.`}</p>
    <div class="figs"><div class="fig"><b>${F.ord(r.rk.pct)}</b><span>Easiest overall</span><small>Opponents ${rec(r)} (${pct(r.pct)})</small></div>${POS.slice(0, 3).map(([p, l]) => `<div class="fig"><b>${F.ord(r.rk[p])}</b><span>For ${l}s</span><small>${F.f1(r.fp[p])} pts allowed a game</small></div>`).join('')}</div></div></section>
  <section class="sec"><div class="wrap stack">${groups.filter(g => g[1].length).map(([g, os]) => `<div class="card flush scroll"><h2>${esc(g ? why[g] : 'Schedule')}</h2><table><thead><tr>${X.released ? '<th>Wk</th>' : ''}<th class="l">Opponent</th><th>${X.from} record</th><th>Pt diff/g</th>${POS.slice(0, 4).map(([, l]) => `<th>${l} pts allowed</th>`).join('')}</tr></thead><tbody>${os.map(line).join('')}</tbody></table></div>`).join('')}
    <p class="note">Fantasy points allowed are PPR per game this season. Green: one of the 8 softest defenses against that position. Red: one of the 8 toughest. <a href="#t-${esc(id)}">Back to the ${esc(tm.name)} page</a> · <a href="#sos">Every team</a></p>
  </div></section>`;
}

const view = h => !X.teams?.length ? `<section class="sec"><div class="wrap">${F.empty('Not ready yet', 'Next season’s schedule strength appears after the next data refresh.')}</div></section>` : h.startsWith('sos-') ? teamView(h.slice(4).toUpperCase()) : leagueView();

document.addEventListener('click', e => {
  if (location.hash !== '#sos') return;
  const b = e.target.closest('[data-sossort]'); if (!b) return;
  const k = b.dataset.sossort; S.dir = S.sort === k ? -S.dir : 1; S.sort = k; F.route(true);
});
F.slots.team = [...(F.slots.team || []), tm => {
  if (!X) { load().then(() => { if (F.onTeam(tm.id, 1)) F.route(true); }); return ''; }
  const r = X.teams?.find(t => t.id === tm.id);
  return r ? card(r, `${X.season} schedule strength`, `<a class="more" href="#sos-${esc(tm.id)}">Every opponent</a>`) : '';
}];
// a finished season: the opponents they had that year, by their final records
F.slots.teamPast = [...(F.slots.teamPast || []), p => { const [w, l, t, rk, by] = p.t.sos, at = i => Object.fromEntries(Object.entries(by).map(([k, x]) => [k, x[i]]));
  return card({ w, l, t, rk: { pct: rk, ...at(1) }, fp: at(0) }, 'Schedule strength', '', `Where the ${p.y} schedule ranked, 1st being the easiest: opponents' final records, and the fantasy points (PPR) they allowed a game to each position.`); }];
function card(r, title, more, note = '') {
  return `<div class="card"><div class="head"><h2>${title}</h2>${more}</div><div class="tdsplits">
    <div class="tdsplit"><span>Overall</span><b>${F.ord(r.rk.pct)} easiest</b><small class="mute">Opponents ${rec(r)}</small></div>
    ${POS.slice(0, 4).map(([p, l]) => `<div class="tdsplit"><span>For ${l}s</span><b>${F.ord(r.rk[p])}</b><small class="mute">${F.f1(r.fp[p])} pts allowed</small></div>`).join('')}</div>${note ? `<p class="note">${note}</p>` : ''}</div>`;
}
F.pages.push({ id: 'sos', match: h => h === 'sos' || h.startsWith('sos-'), nav: 'teams', need: () => X ? null : load(), view });
F.search.push(q => /schedule|sos|strength|2027|next season/.test(q) ? [{ href: '#sos', l: 'Next season’s strength of schedule', s: 'Easiest and hardest schedules, by fantasy position too' }] : []);
}
