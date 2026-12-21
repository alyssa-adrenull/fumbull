/* Weekly digest (#digest, #digest-<week>): one page that sums up a finished week for the players you follow
   and your team (My team): points and stat lines, how that compares with their average, your team's result
   and next game, injury news, and next week's matchups. With phone alerts on, the alert server can push a
   short version every week after Monday night's game (push/fumbull_push.py, "digest" in the subscription). */
{
const F = window.Fumbull, esc = (...a) => F.esc(...a);
const on = () => !!F.store.get('digest', false);

function line(w) {
  if (!w) return '';
  const b = [];
  if (w.att) b.push(`${w.cmp || 0}/${w.att}, ${w.pyd || 0} yds, ${w.ptd || 0} TD${w.int ? `, ${w.int} INT` : ''}`);
  if (w.car) b.push(`${w.car} car, ${w.ryd || 0} yds${w.rtd ? `, ${w.rtd} TD` : ''}`);
  if (w.tgt || w.rec) b.push(`${w.rec || 0}/${w.tgt || 0} rec, ${w.yd || 0} yds${w.td ? `, ${w.td} TD` : ''}`);
  return b.join(' · ');
}
function teamBox(id, wk) {
  const t = F.D.T[id]; if (!t) return '';
  const g = t.games.find(x => x.wk === wk), nx = t.games.find(x => x.wk > wk && x.res == null);
  const res = !g ? `<p>Bye in week ${wk}.</p>` : g.res == null ? `<p>Week ${wk}: ${F.matchTxt(g)} hasn't been played yet.</p>`
    : `<p class="dg-res"><b class="${g.res === 'W' ? 'good' : g.res === 'L' ? 'bad' : 'tie'}">${g.res === 'W' ? 'Won' : g.res === 'L' ? 'Lost' : 'Tied'} ${g.pf}-${g.pa}</b> ${F.matchTxt(g)} · <a href="${F.gHash ? F.gHash(g.gid) : '#g-' + g.gid.replace(/_/g, '-')}">Game centre</a></p>`;
  const div = F.D.teams.filter(x => x.conf === t.conf && x.div === t.div).sort((a, b) => b.w - a.w || a.l - b.l), rk = div.indexOf(t) + 1;
  return `<div class="card"><h2>${esc(t.name)}</h2>${res}<p>${F.rec(t)}, ${F.ord(rk)} in the ${esc(t.conf)} ${esc(t.div)}.</p>${nx ? `<p class="mute">Next: week ${nx.wk} ${F.matchTxt(nx)}, ${F.dateTxt(nx.date)}.</p>` : ''}
    <p class="mt"><a class="btn sm" href="#t-${esc(id)}">Team page</a> <a class="btn sm" href="#clinch">Playoff scenarios</a></p></div>`;
}
function view(h) {
  const D = F.D, last = D.meta.lastWeek, wk = Math.min(last, Math.max(1, +(h.split('-')[1] || last))) || last;
  const team = F.myTeam?.() || '', ps = [...F.follow].map(id => D.P[id]).filter(Boolean);
  const weeks = Array.from({ length: last }, (_, i) => last - i);
  const picker = `<div class="controls"><label class="small">Week <select data-dgwk aria-label="Digest week">${weeks.map(w => `<option value="${w}" ${w === wk ? 'selected' : ''}>Week ${w}</option>`).join('')}</select></label></div>`;
  const hero = `<section class="hero ink"><div class="wrap"><h1>Your week ${wk} digest</h1><p>How your followed players and your team did in week ${wk}, in ${F.FMT[F.fmt]} scoring.</p></div></section>`;
  if (!ps.length && !team) return `${hero}<section class="sec"><div class="wrap">${F.empty('Nothing to sum up yet', 'Follow a few players (☆ Follow on any player page) or pick your team on the Home page, and your digest fills in here every week.', '<a class="btn" href="#players">Find players</a> <a class="btn" href="#teams">Pick your team</a>')}${pushCard()}</div></section>`;
  const rows = ps.map(p => { const w = p.wk.find(x => x.wk === wk), before = p.wk.filter(x => x.wk < wk); const avg = before.length ? F.sum(before, F.pts) / before.length : null; return { p, w, pts: w ? F.pts(w) : null, avg }; })
    .sort((a, b) => (b.pts ?? -1) - (a.pts ?? -1));
  const played = rows.filter(r => r.w), total = F.sum(played, 'pts');
  const best = played[0], hot = played.filter(r => r.avg != null && r.pts >= Math.max(10, r.avg * 1.4)), cold = played.filter(r => r.avg != null && r.avg >= 8 && r.pts <= r.avg * 0.6);
  const inj = ps.filter(p => F.injState(p));
  const nxt = wk === last ? ps.map(p => ({ p, pr: F.project(p) })).filter(x => !x.pr.bye && !x.pr.stale).sort((a, b) => b.pr.pts - a.pr.pts) : [];
  const sum = `<div class="kv dg-kv"><div><span>Followed players' points</span><b>${F.f1(total)}</b><small>${played.length} of ${ps.length} played</small></div>${best ? `<div><span>Top scorer</span><b>${F.f1(best.pts)}</b><small>${esc(best.p.name)}</small></div>` : ''}<div><span>Beat their average</span><b>${played.filter(r => r.avg != null && r.pts > r.avg).length}</b><small>of ${played.filter(r => r.avg != null).length}</small></div></div>`;
  const table = ps.length ? `<div class="card flush scroll"><h2>Followed players, week ${wk}</h2><table><thead><tr><th class="l stk">Player</th><th class="l">Game</th><th class="l">Stat line</th><th>Pts</th><th>vs avg</th></tr></thead><tbody>${rows.map(r => `<tr><td class="l stk">${F.pLink(r.p)} <span class="mute small">${esc(r.p.pos)} ${esc(r.p.team)}</span></td><td class="l">${r.w ? `${r.w.opp ? 'vs ' + esc(r.w.opp) : ''}` : '<span class="mute">Didn\'t play</span>'}</td><td class="l small">${esc(line(r.w))}</td><td><b>${r.w ? F.f1(r.pts) : '–'}</b></td><td>${r.w && r.avg != null ? `<span class="${r.pts >= r.avg ? 'good' : 'bad'}">${F.sgn(r.pts - r.avg, 1)}</span>` : '–'}</td></tr>`).join('')}</tbody></table>
    <p class="note">vs avg: points this week minus the player's average in earlier weeks.</p></div>` : '';
  const notes = [
    hot.length ? `<li>🔥 <b>Big weeks:</b> ${hot.map(r => `${F.pLink(r.p)} (${F.f1(r.pts)})`).join(', ')}.</li>` : '',
    cold.length ? `<li>🧊 <b>Quiet weeks:</b> ${cold.map(r => `${F.pLink(r.p)} (${F.f1(r.pts)}, usually ${F.f1(r.avg)})`).join(', ')}.</li>` : '',
    inj.length ? `<li>🩹 <b>On the injury report now:</b> ${inj.map(p => `${F.pLink(p)}${F.injPill(p)}`).join(', ')}.</li>` : '',
  ].join('');
  const ahead = nxt.length ? `<div class="card flush scroll"><h2>Week ${D.meta.nextWeek} look-ahead</h2><table><thead><tr><th class="l stk">Player</th><th class="l">Matchup</th><th>Proj</th></tr></thead><tbody>${nxt.map(x => `<tr><td class="l stk">${F.pLink(x.p)}${F.injPill(x.p)}</td><td class="l">${F.matchTxt(x.pr.g)}</td><td><b>${F.f1(x.pr.pts)}</b></td></tr>`).join('')}</tbody></table></div>` : '';
  return `${hero}<section class="sec"><div class="wrap">${picker}<div class="stack">
    ${ps.length ? `<div class="card"><h2>The week in short</h2>${sum}${notes ? `<ul class="dg-notes">${notes}</ul>` : ''}</div>` : ''}
    ${team ? teamBox(team, wk) : ''}${table}${ahead}${pushCard()}</div></div></section>`;
}
function pushCard() {
  const pushOn = !!F.store.get('push', null);
  return `<div class="card"><h2>Get it every week</h2>${pushOn
    ? `<label class="chk"><input type="checkbox" data-digest ${on() ? 'checked' : ''}> Send me a short digest as a phone alert every week, after Monday night's game</label><p class="note">It lists your top scorers and your team's result. Tap it to open this page.</p>`
    : `<p>Turn on phone alerts in the Alerts card on <a href="#home">Home</a>, then tick the weekly digest box here or there. Free, no account, and no email address needed.</p>`}</div>`;
}
document.addEventListener('change', e => {
  const c = e.target.closest('[data-digest]');
  if (c) { F.store.set('digest', c.checked); dispatchEvent(new CustomEvent('fumbull:follow', { detail: [...F.follow] })); return; } // push.js re-sends the subscription
  const s = e.target.closest('[data-dgwk]'); if (s) location.hash = '#digest-' + s.value;
});
F.pages.push({ id: 'digest', match: h => h === 'digest' || /^digest-\d+$/.test(h), nav: 'home', view });
F.search.push(q => /digest|my week|summary|weekly/.test(q) ? [{ href: '#digest', l: 'Your weekly digest', s: 'Followed players and your team, week by week' }] : []);
F.digestOn = on;
}
