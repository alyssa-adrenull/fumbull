/* The main team page (#t-<team>): every season since 1999 together. Win rate, efficiency, scoring, and pass rate by
   season, a table of every season, team leaders and records, starting quarterbacks, head coaches, records by
   situation, and the biggest wins and losses. Data: data/teamhist/<TEAM>.json (build_teamhist.py, rebuilt daily, so
   the current season is included). One season at a time is teamView in app.js (this season) and teamseason.js (past
   ones). Add-ons put cards that span seasons here with F.slots.teamAll; F.slots.team is this season's page. */
{
const F = window.Fumbull, { esc, sgn, ord, n0, f1 } = F;
const H = {}, S = { lead: 'lead' };
const idOf = h => { const id = h.slice(2).toUpperCase(); return F.FR[id] || id; };
const wlt = (w, l, t) => `${w}-${l}${t ? '-' + t : ''}`;
const winPct = (w, l, t) => (w + t / 2) / Math.max(1, w + l + t);
const pc = x => Math.round(x * 100) + '%';
const span = (a, b) => a === b ? a : `${a}–${b}`;
const who = (id, name) => `<a href="#c-${esc(id)}">${F.nm(name)}</a>`;
const game = gid => `#${+gid.slice(0, 4) < F.D.meta.season ? 'hg' : 'g'}-${gid.replace(/_/g, '-')}`;
const PO = { SB: 'Won the Super Bowl', SBL: 'Lost the Super Bowl', CON: 'Lost the conference title game', DIV: 'Lost in the divisional round', WC: 'Lost in the wild card round', IN: 'In the playoffs' };
const LEAD = [['passing_yards', 'Passing yards'], ['rushing_yards', 'Rushing yards'], ['receiving_yards', 'Receiving yards'], ['passing_tds', 'Passing TDs'], ['rushing_tds', 'Rushing TDs'], ['receiving_tds', 'Receiving TDs'],
  ['receptions', 'Catches'], ['tackles', 'Tackles'], ['def_sacks', 'Sacks'], ['def_interceptions', 'Interceptions'], ['fg_made', 'Field goals made'], ['ppr', 'Fantasy points (PPR)']];
const SPLIT = [['home', 'At home'], ['away', 'On the road'], ['div', 'Division games'], ['one', 'One-score games'], ['big', 'Decided by 17 or more'], ['ot', 'Overtime games'], ['fav', 'As the favorite'], ['dog', 'As the underdog']];

function leaders(d) {
  const val = v => Number.isInteger(v) ? n0(v) : f1(v);
  const sub = { lead: r => `${span(r[5], r[6])}, ${r[4]} games`, year: r => `<a href="#ts-${esc(d.team)}-${r[4]}">${r[4]}</a>`, game: r => `<a href="${game(r[4])}">${r[4].slice(0, 4)} vs ${esc(r[5])}</a>${r[6] === 'p' ? ', playoffs' : ''}` }[S.lead];
  return `<div class="card"><div class="head"><h2>Team leaders since ${d.first}</h2>${F.seg('thlead', [['lead', 'All seasons'], ['year', 'One season'], ['game', 'One game']], S.lead, 'Leaders over')}</div>
    <div class="ts-leads th-leads">${LEAD.map(([k, l]) => d[S.lead][k].length ? `<div class="ts-lead"><h3>${l}</h3><ol>${d[S.lead][k].map(r => `<li><b>${val(r[3])}</b>${who(r[0], r[1])} <small class="mute">${esc(r[2])} · ${sub(r)}</small></li>`).join('')}</ol></div>` : '').join('')}</div>
    <p class="note">Only what a player did for this team counts. ${S.lead === 'game' ? 'Single games include the playoffs.' : 'Regular season.'}</p></div>`;
}

function view(h) {
  const id = idOf(h), t = F.D.T[id], d = H[id]; if (!t) return F.notFound();
  const now = F.D.meta.season, slot = (k, ...a) => (F.slots[k] || []).map(f => { try { return f(...a) || ''; } catch (e) { console.error(e); return ''; } }).join('');
  const head = `<a class="crumb" href="#teams">← All teams</a>`;
  const acts = `<div class="acts"><a class="btn on" href="${F.tNow(id)}">${now} season</a>${slot('teamActs', t, 'all')}</div>`;
  const top = `<div class="ph"><div class="avatar tm" aria-hidden="true">${esc(id)}</div><div class="who-t"><h1>${esc(t.name)}</h1></div>${acts}</div>`;
  if (!d) return `<section class="hero"><div class="wrap">${head}${top}</div></section>${slot('teamTop', t, '')}<section class="sec"><div class="wrap">${F.empty('Not available yet', `The all-seasons numbers are built with the next daily refresh. The <a href="${F.tNow(id)}">${now} season page</a> is ready.`)}</div></section>`;
  const s = d.s, sum = k => s.reduce((a, r) => a + r[k], 0), gp = r => Math.max(1, r.w + r.l + r.t), live = r => r.y === now && !d.done;
  const w = sum('w'), l = sum('l'), ti = sum('t'), pw = sum('pw'), pl = sum('pl'), trips = s.filter(r => r.pw + r.pl).length;
  const sb = s.filter(r => r.po === 'SB'), sbl = s.filter(r => r.po === 'SBL');
  const full = s.filter(r => !live(r)), best = [...full].sort((a, b) => winPct(b.w, b.l, b.t) - winPct(a.w, a.l, a.t) || (b.pf - b.pa) - (a.pf - a.pa))[0];
  const cur = s.find(r => r.y === now);
  const x = s.map(r => String(r.y)), tipX = i => `${s[i].y} (${wlt(s[i].w, s[i].l, s[i].t)}${live(s[i]) ? ' so far' : ''})`;
// A by-season chart, and beside it the same numbers for each week of the season, averaged over every year.
  // lines: [name, value from a season (d.s), value from a week (d.wk)]
  const wk = d.wk || [], wkTip = i => { const [n, a, b, c] = wk[i]; return `Week ${n} (${wlt(a, b, c)} in ${a + b + c} games)`; };
  const pair = (title, o, lines, note) => {
    const say = `${t.name} ${title.toLowerCase()}`;
    return `<div class="card"><h2>${title} by season</h2>${F.lineChart({ aria: `${say} by season`, xName: 'Season', x, tipX, none: '–', labelW: 40, ...o, series: lines.map(([name, f]) => ({ name, vals: s.map(f) })) })}<p class="note">${note}</p></div>
      ${wk.length ? `<div class="card"><h2>Average ${title.toLowerCase()} by week</h2>${F.lineChart({ aria: `${say} in each week of the season, averaged since ${d.first}`, x: wk.map(r => String(r[0])), tipX: wkTip, none: '–', ...o, series: lines.map(([name, , f]) => ({ name, vals: wk.map(f) })) })}<p class="note">The average for each week of the season, over every year since ${d.first}. Week 18 started in 2021, so it has only a few games.</p></div>` : ''}`;
  };
  const epa = (v, rk) => v == null ? '–' : `${sgn(v)} <span class="mute small">${ord(rk)}</span>`;
  const blow = (title, rows) => `<h3>${title}</h3><table><tbody>${rows.map(([gid, home, opp, a, b, k]) => `<tr><td class="l"><a href="${game(gid)}">${a}-${b}</a></td><td class="l">${home ? 'vs' : '@'} ${esc(opp)}</td><td class="l mute small">${gid.slice(0, 4)}, ${k === 'p' ? 'playoffs' : `week ${+gid.slice(5, 7)}`}</td></tr>`).join('')}</tbody></table>`;
  return `<section class="hero"><div class="wrap">${head}<p class="pv-k">${d.first} to ${d.last}</p>${top}
    <p>Every season since ${s[0].y} in one place.${cur ? ` In ${now} they're ${wlt(cur.w, cur.l, cur.t)}${live(cur) ? ' so far' : ''}: see the <a href="${F.tNow(id)}">${now} season page</a> for the schedule, players, and this year's numbers.` : ''}</p>
    <div class="figs">
      <div class="fig"><b>${wlt(w, l, ti)}</b><span>Record since ${s[0].y}</span><small>${pc(winPct(w, l, ti))} of games won</small></div>
      <div class="fig"><b>${trips}</b><span>Playoff trips</span><small>${trips ? `${pw}-${pl} in playoff games` : 'none since ' + s[0].y}</small></div>
      <div class="fig"><b>${sb.length}</b><span>Super Bowl wins</span><small>${sb.length ? sb.map(r => r.y).join(', ') + ' season' + (sb.length > 1 ? 's' : '') : sbl.length ? `lost ${sbl.length === 1 ? 'one' : sbl.length}` : 'none played in'}</small></div>
      ${best ? `<div class="fig"><b>${wlt(best.w, best.l, best.t)}</b><span>Best season</span><small><a href="#ts-${esc(id)}-${best.y}">${best.y}</a>, ${best.pf - best.pa > 0 ? '+' : ''}${best.pf - best.pa} points</small></div>` : ''}
    </div></div></section>${slot('teamTop', t, '')}
  <section class="sec"><div class="wrap stack">
    <div class="grid2">
      ${pair('Win rate', { yMin: 0, yMax: 100, fmt: v => Math.round(v) + '%', ref: { v: 50, label: 'Half' } }, [['Win rate', r => winPct(r.w, r.l, r.t) * 100, r => winPct(r[1], r[2], r[3]) * 100]], 'Regular season. A tie counts as half a win.')}
      ${pair('Efficiency', { zero: true, fmt: v => sgn(v, 2) }, [['Offense', r => r.oe ?? null, r => r[6]], ['Defense allowed', r => r.de ?? null, r => r[7]]], "Expected points added per play. For the offense, higher is better. For the defense, it's what opponents gained, so lower is better.")}
      ${pair('Points per game', { fmt: f1 }, [['Scored', r => r.pf / gp(r), r => r[4]], ['Allowed', r => r.pa / gp(r), r => r[5]]], 'Regular season.')}
      ${pair('Pass rate', { fmt: v => +v.toFixed(1) + '%' }, [['Pass rate', r => r.pr == null ? null : r.pr * 100, r => r[8] * 100]], 'Share of plays that were passes, counting sacks.')}
    </div>
    <div class="card flush"><h2>Every season</h2><div class="scroll"><table><thead><tr><th class="l stk">Season</th><th>W-L</th><th class="l">Playoffs</th><th>Points for</th><th>Points against</th><th>Off EPA</th><th>Def EPA</th><th>Yards a game</th><th>Yards allowed</th><th>Turnovers</th><th class="l">Head coach</th><th class="l">Main QB</th></tr></thead><tbody>
      ${[...s].reverse().map(r => `<tr${r.po === 'SB' ? ' class="me"' : ''}><td class="l stk"><a href="#ts-${esc(id)}-${r.y}">${r.y}</a>${r.id !== id ? ` <span class="mute small">${esc(r.id)}</span>` : ''}</td><td><b>${wlt(r.w, r.l, r.t)}</b></td><td class="l nw${r.po === 'SB' ? ' good' : ''}">${PO[r.po] || (live(r) ? '<span class="mute">In progress</span>' : '<span class="mute">Missed</span>')}</td><td>${r.pf}</td><td>${r.pa}</td><td class="nw">${epa(r.oe, r.or)}</td><td class="nw">${epa(r.de, r.dr)}</td><td>${r.yo == null ? '–' : f1(r.yo)}</td><td>${r.ya == null ? '–' : f1(r.ya)}</td><td>${r.to == null ? '–' : (r.to > 0 ? '+' : '') + r.to}</td><td class="l nw">${r.hc.map(c => `<a href="#coach-${F.slug(c)}">${esc(c)}</a>`).join(', ')}</td><td class="l nw">${r.qb ? who(...r.qb) : '–'}</td></tr>`).join('')}</tbody></table></div>
      <p class="note">Regular season. EPA is per play, with the rank that season (1st is best). Turnovers is takeaways minus giveaways on interceptions and lost fumbles. Main QB started the most games.</p></div>
    ${leaders(d)}
    <div class="grid2">
      <div class="card flush scroll"><h2>Starting quarterbacks</h2><table><thead><tr><th class="l stk">Quarterback</th><th class="l">Seasons</th><th>Starts</th><th>W-L</th><th>Win %</th></tr></thead><tbody>${d.qb.slice(0, 12).map(([pid, n, a, b, c, y0, y1]) => `<tr><td class="l stk">${who(pid, n)}</td><td class="l nw">${span(y0, y1)}</td><td>${a + b + c}</td><td class="nw">${wlt(a, b, c)}</td><td>${pc(winPct(a, b, c))}</td></tr>`).join('')}</tbody></table>
        <p class="note">${d.qb.length > 12 ? `The 12 with the most regular-season starts, of ${d.qb.length} since ${d.first}.` : 'Regular-season starts.'} The record is the team's in those starts.</p></div>
      <div class="card flush scroll"><h2>Head coaches</h2><table><thead><tr><th class="l stk">Coach</th><th class="l">Seasons</th><th>W-L</th><th>Win %</th><th>Playoffs</th></tr></thead><tbody>${d.hc.map(([n, a, b, c, x1, x2, y0, y1]) => `<tr><td class="l stk"><a href="#coach-${F.slug(n)}">${esc(n)}</a></td><td class="l nw">${span(y0, y1)}</td><td class="nw">${wlt(a, b, c)}</td><td>${a + b + c ? pc(winPct(a, b, c)) : '–'}</td><td>${x1 + x2 ? `${x1}-${x2}` : '–'}</td></tr>`).join('')}</tbody></table>
        <p class="note">With this team since ${d.first}, interim coaches included.</p></div>
      <div class="card flush scroll"><h2>Record by situation</h2><table><thead><tr><th class="l">Games</th><th>W-L</th><th>Win %</th></tr></thead><tbody>${SPLIT.map(([k, n]) => { const r = d.split[k]; return r ? `<tr><td class="l">${n}</td><td>${wlt(...r)}</td><td>${pc(winPct(...r))}</td></tr>` : ''; }).join('')}</tbody></table>
        <p class="note">Regular season since ${d.first}. One-score games were decided by 8 points or fewer. Favorites and underdogs are by the closing point spread.</p></div>
      <div class="card scroll"><h2>Biggest wins and losses</h2>${blow('Wins', d.best)}${blow('Losses', d.worst)}</div>
    </div>
    ${slot('teamAll', t)}
  </div></section>`;
}

document.addEventListener('click', e => { const b = e.target.closest('[data-thlead]'); if (b) { S.lead = b.dataset.thlead; F.route(true); } });
F.pages.push({ id: 'teamhist', match: h => /^t-[a-z]{2,3}$/i.test(h), nav: 'teams', view,
  need: h => { const id = idOf(h); return H[id] !== undefined || !F.D.T[id] ? null : F.getJSON(`teamhist/${id}.json`).then(j => { H[id] = j; }); } });
}
