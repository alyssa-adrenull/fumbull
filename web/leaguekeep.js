/* Keeper and dynasty leagues: the offseason pages, picking keepers, and draft picks in trades. leagues.js draws the rest of the league and
   calls F.leagueKeep once with the pieces it shares (kit). The server's side is accounts/league_keep.py, which explains how a season carries over.
   In the offseason H.off is true and H.wk is 0: teams have players but no lineups, games, or waivers. What H adds for these leagues:
   - picks: [[id, drafts from now, round, first owner, owner now, name], ...]. Teams are places in H.teams, which is also the draft order.
   - in a keeper league's offseason, kept: how many each team has picked (null if it hasn't), keeps: your own, and cost: {player id: round}. */
window.Fumbull.leagueKeep = kit => {
const F = window.Fumbull, { esc } = F, { S, R, H, T, nm, pl, lab, f1, link, size, sure, send, active, lines, myTeam, takeCard, activity, inj, fun, unread } = kit;
const type = () => H().rules.type, isPick = id => id.startsWith('pick-'), dyn = () => type() === 'dynasty', many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const picksOf = i => (H().picks || []).filter(p => p[4] === i);
// A pick as a trade row, in the shape of a lineup row
const pickRows = i => picksOf(i).map(p => [p[0], p[5], 'PICK', '', null, null, '', '', null]);
const label = r => (isPick(r[0]) ? 'Draft pick' : [lab(r[2]), esc(r[3]), dyn() ? `${R.worth(r[0])} value` : `${f1(r[8])} proj`, H().cost?.[r[0]] ? `round ${H().cost[r[0]]} to keep` : ''].filter(Boolean).join(' · '));
// How many more players a team has to drop to make a move, the way the server's excess() counts
function excess(i, add, drop) {
  if (H().off) return 0;
  const now = size(i), ir = id => lines(i).find(r => r[0] === id)?.[4] === 'IR', real = ids => ids.filter(id => !isPick(id));
  return Math.max(0, now + real(add).length - real(drop).filter(id => !ir(id)).length - Math.max(H().size, now));
}
const costText = () => ({ same: 'Keeping someone costs the round they were drafted in.', up: 'Keeping someone costs one round earlier than last time, every year.', none: 'Keepers use up your last picks.' }[H().rules.cost]);
const kindText = r => ({ redraft: 'Nothing: a new draft every year', keeper: `Up to ${many(r.keep, 'player')} a team. ${{ same: 'Costs the round they were drafted in', up: 'Costs one round earlier every year', none: 'Costs your last picks' }[r.cost]}`, dynasty: `Every player, with a ${r.rookie}-round draft each year` }[r.type]);

/* ---------- draft picks ---------- */
const chips = (ps, i) => `<ul class="fl-pks">${ps.map(p => `<li class="${p[3] === i ? '' : 'got'}">${esc(p[5])}</li>`).join('')}</ul>`;
function picksCard(i) {
  const mine = picksOf(i), gone = (H().picks || []).filter(p => p[3] === i && p[4] !== i); if (!H().picks) return '';
  const next = Math.min(...H().picks.map(p => p[1])), ours = mine.filter(p => p[1] === next || dyn());
  // A keeper league has a pick in every round, so only what's changed hands is worth listing
  const show = dyn() ? ours : ours.filter(p => p[3] !== i);
  return `<div class="card"><h2>Draft picks</h2>${show.length ? chips(show, i) : dyn() ? '<p class="mute">None left. They\'ve all been traded.</p>' : ''}${dyn() ? '' : `<p>${gone.length || show.length ? `${many(ours.length, 'pick')} in all${show.length ? ', with the traded ones above' : ''}.` : 'One in every round. None have been traded.'}</p>`}${gone.length ? `<h3>Traded away</h3><ul class="fl-pks">${gone.map(p => `<li>${esc(p[5].replace(/ \(from .*\)$/, ''))}, to ${nm(p[4])}</li>`).join('')}</ul>` : ''}</div>`;
}

/* ---------- the offseason ---------- */
const chosen = () => (S.kp ??= S.as == null ? [...H().keeps || []] : []); // the boxes checked now, saved or not
function keepersCard() {
  const h = H(), i = myTeam(); if (type() !== 'keeper' || i == null) return '';
  const on = chosen(), max = h.rules.keep, saved = S.as == null && h.keeps && [...h.keeps].sort().join() === [...on].sort().join(), rows = [...lines(i)].sort((a, b) => (b[8] || 0) - (a[8] || 0));
  return `<div class="card" id="fl-keepers"><div class="head"><h2>${S.as == null ? 'Pick your keepers' : `Keepers for ${nm(i)}`}</h2><b>${on.length} of ${max}</b></div><p>${costText()} Everyone else goes back into the draft. Only you can see who you picked until it starts.</p>
    <div class="fl-ks">${rows.map(r => `<label class="fl-box${on.includes(r[0]) ? ' on' : ''}"><input type="checkbox" data-flkeep="${esc(r[0])}" ${on.includes(r[0]) ? 'checked' : on.length >= max ? 'disabled' : ''}><span>${esc(r[1])}${inj(r[0])}<small class="bb-line">${lab(r[2])} · ${esc(r[3])} · ${f1(r[8])} proj${h.rules.cost === 'none' ? '' : ` · <b>round ${h.cost[r[0]]}</b>`}</small></span></label>`).join('')}</div>
    <div class="controls bb-acts nofilt"><button class="btn on" data-flkeeps="1" ${saved ? 'disabled' : ''}>${saved ? 'Saved' : on.length ? `Save ${many(on.length, 'keeper')}` : 'Save with no keepers'}</button></div>
    <p class="note">${h.keeps || S.as != null ? 'You can change these until the draft starts.' : 'If you don\'t save any, Fumbull keeps your best values when the draft starts.'}${h.rules.cost === 'none' ? '' : ' If you don\'t have a pick in that round, it costs your next one before it. A player nobody drafted costs the last round.'}</p></div>`;
}
function startCard() {
  const h = H(), wait = h.trades.filter(x => x.st === 'accepted').length, left = type() === 'keeper' ? h.teams.filter((t, i) => !t.bot && h.kept[i] == null).length : 0;
  if (!h.owner) return h.mine == null ? '' : `<div class="card"><h2>Waiting for the draft</h2><p>The commissioner starts it. Until then you can ${type() === 'keeper' ? 'pick your keepers and trade players and picks' : 'trade players and picks, and make cuts'}.</p>${R.alertNote()}</div>`;
  return `<div class="card"><h2>Start the draft</h2><p>${type() === 'keeper' ? left ? `<b>${many(left, 'team')} ${left === 1 ? 'hasn\'t' : 'haven\'t'} picked keepers yet.</b> Start now and Fumbull keeps their best values.` : 'Everyone has picked their keepers.' : `It's ${many(h.rules.rookie, 'round')}, for rookies and anyone else without a team. The same order runs every round.`}</p>${wait ? `<p>${many(wait, 'accepted trade')} still under review will go through first.</p>` : ''}
    <div class="controls bb-acts nofilt"><button class="btn on" data-flstart="1">${S.sure === 'start' ? 'Yes, start the draft' : 'Start the draft'}</button><button class="btn" data-flmix="1">Shuffle the order</button></div><p class="note">Trading stops while the draft is on.${dyn() ? ` Teams can go over ${h.size} players in the draft, and then have until the season's first game to cut down.` : ''}</p>${R.alertNote()}</div>`;
}
function orderCard() {
  const h = H(), now = (h.picks || []).filter(p => p[1] === 0), keep = type() === 'keeper';
  return `<div class="card flush scroll"><h2>Draft order</h2><table class="nocut fl-ord"><thead><tr><th>Pick</th><th class="l">Team</th>${keep ? '<th>Keepers</th>' : ''}<th class="l">${dyn() ? 'Picks in this draft' : 'Traded picks they have'}</th>${h.owner ? '<th></th>' : ''}</tr></thead><tbody>${h.teams.map((t, i) => { const ps = now.filter(p => p[4] === i && (dyn() || p[3] !== i));
    return `<tr class="${i === h.mine ? 'me' : ''}"><td>${i + 1}</td><td class="l"><a href="${link('team')}" data-flsee="${i}">${fun().mark(i)} <b>${nm(i)}</b></a><small class="bb-line">${t.bot ? 'No manager' : R.who(t)}</small></td>${keep ? `<td>${h.kept[i] == null ? '<span class="mute">Not yet</span>' : h.kept[i]}</td>` : ''}<td class="l">${ps.length ? `<ul class="fl-pks">${ps.map(p => `<li class="${p[3] === i ? '' : 'got'}">${dyn() ? `${p[2]}.${String(p[3] + 1).padStart(2, '0')}` : `Round ${p[2]}`}${p[3] === i ? '' : ` from ${nm(p[3])}`}</li>`).join('')}</ul>` : '<span class="mute">None</span>'}</td>${h.owner ? `<td class="bb-btns"><button class="btn sm" data-flmove="${i}" data-by="-1" aria-label="Move ${nm(i)} up" ${i ? '' : 'disabled'}>↑</button> <button class="btn sm" data-flmove="${i}" data-by="1" aria-label="Move ${nm(i)} down" ${i < h.teams.length - 1 ? '' : 'disabled'}>↓</button></td>` : ''}</tr>`; }).join('')}</tbody></table>
    <p class="note">Last season's worst finish picks first, and the champion picks last${keep ? '. The order snakes back each round.' : ', in every round.'} A traded pick keeps its place.</p></div>`;
}
function home() {
  const h = H(), waiting = h.trades.filter(x => x.st === 'offered' && x.b === h.mine).length;
  return `${waiting ? `<div class="card fl-note"><p><b>You have ${waiting === 1 ? 'a trade offer' : `${waiting} trade offers`}.</b> <a href="${link('trades')}">See ${waiting === 1 ? 'it' : 'them'}</a></p></div>` : ''}${unread()}${F.leaguePlan.planCard(R.S.L)}${startCard()}${takeCard()}${keepersCard()}${orderCard()}${activity(12)}`;
}
function team() {
  const h = H(), i = S.as ?? S.see ?? h.mine ?? 0, t = T(i), edit = i === myTeam(), age = id => R.S.P[id]?.age, rows = [...lines(i)].sort((a, b) => R.SPOTS.indexOf(a[2]) - R.SPOTS.indexOf(b[2]) || (b[8] || 0) - (a[8] || 0));
  return `<div class="card fl-head" data-s="--lk:${fun().color(i)}">${fun().mark(i, 64)}<div><h2>${esc(t.name)}</h2><p class="mute">${t.bot ? 'No manager' : R.who(t)} · picks ${F.ord(i + 1)} · ${many(rows.length, 'player')}</p></div><div class="controls bb-acts nofilt">${fun().lookButton(i)}${!edit && h.mine != null && S.as == null ? `<button class="btn" data-fltrade="${i}">Offer a trade</button>` : ''}${h.owner && S.as == null && i !== h.mine ? `<button class="btn" data-flas="${i}">Manage as commissioner</button>` : ''}</div></div>
    ${i === h.mine && S.as == null ? fun().lookCard() : ''}${edit ? keepersCard() : ''}<div class="card flush scroll"><h2>Roster</h2><table class="nocut"><thead><tr><th>Pos</th><th class="l">Player</th><th>Age</th><th>Proj</th>${dyn() ? '<th>Value</th>' : '<th>To keep</th>'}</tr></thead><tbody>${rows.map(r => `<tr><td>${lab(r[2])}</td><td class="l">${pl(r[0], r[1])}${inj(r[0])}<small class="bb-line">${esc(r[3] || 'No team')}</small></td><td>${age(r[0]) || '–'}</td><td>${r[8] ? f1(r[8]) : '–'}</td><td>${dyn() ? R.worth(r[0]) : `Round ${h.cost[r[0]]}`}</td></tr>`).join('') || '<tr><td colspan="5" class="mute">Nobody yet.</td></tr>'}</tbody></table><p class="note">Projections are points a game.${dyn() ? ` ${R.CREDIT}` : ''}</p></div>
    ${picksCard(i)}${edit && dyn() && rows.length ? `<div class="card"><h2>Cut a player</h2><form id="fl-drop" class="ac-form">${F.select('id="fl-dp" name="pid"', 'Player', [['', 'Pick someone'], ...rows.map(x => [x[0], `${x[1]} (${lab(x[2])})`])], '')}<button class="btn" type="submit">${S.sure === 'drop' ? 'Yes, cut them' : 'Cut'}</button></form><p class="note">They go into the draft, where anyone can take them. Rosters hold ${h.size}, but you don't have to be under that until the season's first game.</p></div>` : ''}`;
}
// After a dynasty draft: a team that's too big
function tooMany() {
  const h = H(), i = h.mine, n = i == null || h.over || h.off ? 0 : size(i) - h.size; if (n <= 0) return '';
  return `<div class="card fl-note fl-row"><p><b>You have ${many(n, 'player')} too many.</b> Drop ${n === 1 ? 'one' : n} ${h.live ? 'before the season\'s first game' : 'before the commissioner plays the first week'}, or the lowest-ranked on your bench will be cut.</p><a class="btn on" href="${link('team')}">Choose who to drop</a></div>`;
}
// The commissioner's menu for what carries over, on the settings page
const kindForm = () => !H().owner || H().next ? '' : `<h3>What carries over</h3><form id="fl-kind" class="ac-form">${R.carryFields(H().rules, H().off)}<button class="btn" type="submit">Save</button></form><p class="note">${H().off ? 'This changes the draft that\'s coming up.' : 'You can change this any time before the next season starts, unless draft picks have been traded.'}</p>`;

/* ---------- events ---------- */
document.addEventListener('change', e => {
  const id = e.target.dataset?.flkeep; if (!id || !H()) return;
  S.kp = e.target.checked ? [...chosen(), id] : chosen().filter(x => x !== id); S.msg = '';
  kit.redraw(); document.querySelector(`[data-flkeep="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
});
document.addEventListener('click', async e => {
  const b = e.target.closest?.('[data-flkeeps],[data-flstart],[data-flmix],[data-flmove]'); if (!b || !H()?.off || !kit.here()) return;
  const d = b.dataset, h = H(); S.msg = '';
  if (d.flkeeps) { if (await send('keep', { pids: chosen(), ...S.as != null ? { team: T(S.as).id } : {} }, 'Keepers saved.')) { if (S.as == null) S.kp = null; kit.redraw(); } return; }
  if (d.flstart) { if (sure('start')) { await R.send('run', { do: 'start' }); S.msg = R.S.msg; } return; }
  const ids = h.teams.map(t => t.id); if (d.flmove) { const i = +d.flmove, j = i + +d.by; [ids[i], ids[j]] = [ids[j], ids[i]]; }
  const ok = await R.send('order', d.flmix ? {} : { ids }); S.msg = ok ? d.flmix ? 'The order is shuffled.' : '' : R.S.msg; R.S.msg = ''; await kit.reload();
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'fl-kind') return;
  e.preventDefault();
  const v = k => e.target.elements[k].value; send('boss', { do: 'kind', rules: { type: v('type'), cost: v('cost'), keep: +v('keep'), rookie: +v('rookie') } }, 'Saved.');
});
return { home, team, picksCard, pickRows, isPick, label, excess, kindText, kindForm, tooMany, isKeep: () => type() !== 'redraft', isDyn: dyn };
};
