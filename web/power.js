/* Fantasy league power rankings (#power): every team in your Sleeper league ranked each week, with luck and
   schedule strength taken out of the standings. Built from Sleeper's weekly matchups (public API, from the browser).
   Power score (0 to 100) = 50% all-play win rate (your score against every team each week, so who you happened
   to face doesn't matter) + 30% recent form (points over the last three weeks, as a percentile in the league)
   + 20% actual win rate. Luck = actual wins minus all-play expected wins. Schedule strength = how many points a
   week your opponents scored against you, against the league average. */
{
const F = window.Fumbull, { esc } = F;
const API = 'https://api.sleeper.app/v1';
const S = { lid: '', weeks: null, cur: 0, busy: false, err: '', sort: 'rank', at: 0 };
const get = path => fetch(API + path).then(r => { if (!r.ok) throw new Error(`Sleeper answered ${r.status}`); return r.json(); });

async function load(force) {
  const L = F.SL; if (!L || S.busy) return;
  if (!force && S.lid === L.lid && S.weeks) return;
  S.busy = true; S.err = '';
  try {
    const st = await get('/state/nfl').catch(() => null);
    const lg = await get(`/league/${L.lid}`).catch(() => null);
    const cur = Math.max(1, +(st?.display_week || st?.week || F.D.meta.nextWeek));
    const lastReg = Math.max(1, +(lg?.settings?.playoff_week_start || 15) - 1);
    const upto = Math.min(cur, 18), ws = [];
    for (let w = 1; w <= upto; w++) ws.push(w);
    const res = await Promise.all(ws.map(w => get(`/league/${L.lid}/matchups/${w}`).catch(() => [])));
    // keep weeks where points were scored; the regular season only (playoff weeks are knockout games)
    S.weeks = res.map((m, i) => ({ wk: ws[i], m: (m || []).filter(x => x.roster_id != null) }))
      .filter(x => x.wk <= lastReg && x.m.some(r => (r.points || 0) > 0));
    S.cur = cur; S.lid = L.lid; S.at = Date.now(); S.lastReg = lastReg;
  } catch (e) { S.err = e.message === 'Failed to fetch' ? 'Couldn\'t reach Sleeper. Check your connection and try again.' : e.message; S.lid = L.lid; }
  S.busy = false;
  if (location.hash.startsWith('#power')) F.route(true);
}

// Standings and power scores through each week. Returns [{wk, rows: [{rid, ...}]}].
function compute(rids) {
  const out = [], acc = Object.fromEntries(rids.map(r => [r, { w: 0, l: 0, t: 0, pf: 0, pa: 0, apW: 0, apG: 0, pts: [], opp: [] }]));
  for (const { wk, m } of S.weeks) {
    const score = Object.fromEntries(m.map(x => [x.roster_id, x.points || 0]));
    const played = m.filter(x => score[x.roster_id] != null && acc[x.roster_id]);
    const all = played.map(x => score[x.roster_id]);
    const byMu = {};
    played.forEach(x => { if (x.matchup_id != null) (byMu[x.matchup_id] ||= []).push(x.roster_id); });
    for (const x of played) {
      const a = acc[x.roster_id], me = score[x.roster_id];
      a.pf += me; a.pts.push(me);
      // all-play: beat everyone who scored less this week
      a.apW += all.filter(v => v < me).length + all.filter(v => v === me).length / 2 - 0.5; a.apG += all.length - 1;
      const opp = (byMu[x.matchup_id] || []).find(r => r !== x.roster_id);
      if (opp != null) { const o = score[opp]; a.pa += o; a.opp.push(o); if (me > o) a.w++; else if (me < o) a.l++; else a.t++; }
    }
    const leagueAvg = F.avg(Object.values(acc).flatMap(a => a.pts));
    const recent = rids.map(r => F.avg(acc[r].pts.slice(-3)));
    const rows = rids.map((r, i) => {
      const a = acc[r], g = a.w + a.l + a.t, ap = a.apG ? a.apW / a.apG : 0, win = g ? (a.w + a.t / 2) / g : 0;
      const form = recent.filter(v => v < recent[i]).length / Math.max(1, rids.length - 1);
      const exp = a.apG ? ap * g : 0;
      return { rid: r, w: a.w, l: a.l, t: a.t, g, pf: a.pf, pa: a.pa, ppg: g ? a.pf / a.pts.length : 0, ap, win, form, recent: recent[i],
        luck: a.w + a.t / 2 - exp, exp, sos: a.opp.length ? F.avg(a.opp) - leagueAvg : 0,
        score: 100 * (0.5 * ap + 0.3 * form + 0.2 * win) };
    });
    rows.sort((x, y) => y.score - x.score || y.pf - x.pf).forEach((x, i) => { x.rank = i + 1; });
    const stand = rows.slice().sort((x, y) => (y.w + y.t / 2) - (x.w + x.t / 2) || y.pf - x.pf);
    stand.forEach((x, i) => { x.srank = i + 1; });
    out.push({ wk, rows });
  }
  return out;
}

function view() {
  const hero = sub => `<section class="hero ink"><div class="wrap"><a class="crumb" href="#fantasy">← Fantasy hub</a><h1>League power rankings</h1><p>${sub}</p></div></section>`;
  if (!F.SL) return hero('Your Sleeper league ranked every week, with luck and schedule strength taken out of the standings.') +
    `<section class="sec"><div class="wrap">${F.empty('Link your Sleeper league first', 'It takes your Sleeper username, nothing else. Once it\'s linked, come back here.', '<button class="btn" data-sblink>Link a Sleeper league</button>')}</div></section>`;
  F.slEnsure(); load();
  const s = F.slState();
  if (!s || (S.busy && !S.weeks) || S.lid !== F.SL.lid) return hero(esc(F.SL.lname)) + F.loadingHTML('Loading your league\'s weekly scores from Sleeper…');
  if (S.err && !S.weeks) return hero(esc(F.SL.lname)) + `<section class="sec"><div class="wrap">${F.empty('Couldn\'t load the scores', esc(S.err), '<button class="btn" data-pwre="1">Try again</button>')}</div></section>`;
  const rosters = [s.mine, ...s.teams].filter(Boolean), rids = rosters.map(r => r.roster_id), R = Object.fromEntries(rosters.map(r => [r.roster_id, r]));
  if (!S.weeks.length) return hero(esc(F.SL.lname)) + `<section class="sec"><div class="wrap">${F.empty('No scores yet', 'Power rankings start after week 1 is played.', '<a class="btn" href="#fantasy">Open the Fantasy hub</a>')}</div></section>`;
  const hist = compute(rids), now = hist[hist.length - 1], prev = hist[hist.length - 2];
  const prevRank = Object.fromEntries((prev?.rows || []).map(x => [x.rid, x.rank]));
  const mineId = s.mine?.roster_id, me = now.rows.find(x => x.rid === mineId);
  const nm = rid => esc(s.name(R[rid]));
  const recTxt = x => `${x.w}-${x.l}${x.t ? '-' + x.t : ''}`;
  const sortF = { rank: (a, b) => a.rank - b.rank, stand: (a, b) => a.srank - b.srank, luck: (a, b) => b.luck - a.luck, sos: (a, b) => b.sos - a.sos, pf: (a, b) => b.pf - a.pf }[S.sort] || ((a, b) => a.rank - b.rank);
  const rows = now.rows.slice().sort(sortF);
  const mv = x => { const p = prevRank[x.rid]; if (!p || p === x.rank) return '<span class="mute">–</span>'; return p > x.rank ? `<b class="good">▲${p - x.rank}</b>` : `<b class="bad">▼${x.rank - p}</b>`; };
  const luckiest = now.rows.slice().sort((a, b) => b.luck - a.luck)[0], unluckiest = now.rows.slice().sort((a, b) => a.luck - b.luck)[0];
  const toughest = now.rows.slice().sort((a, b) => b.sos - a.sos)[0];
  const table = `<div class="card flush scroll"><h2>Week ${now.wk} power rankings</h2><table><thead><tr><th>#</th><th>Move</th><th class="l stk">Team</th><th>Power</th><th>Record</th><th>Standings</th><th>All-play</th><th>Luck</th><th>Points</th><th>Last 3 avg</th><th>Schedule</th></tr></thead><tbody>
    ${rows.map(x => `<tr class="${x.rid === mineId ? 'me' : ''}"><td>${x.rank}</td><td>${mv(x)}</td><td class="l stk">${nm(x.rid)}</td><td><b>${Math.round(x.score)}</b></td><td>${recTxt(x)}</td><td>${F.ord(x.srank)}</td><td>${Math.round(x.ap * 100)}%</td><td class="${x.luck > 0.5 ? 'good' : x.luck < -0.5 ? 'bad' : ''}">${F.sgn(x.luck, 1)}</td><td>${F.f1(x.pf)}</td><td>${F.f1(x.recent)}</td><td class="${x.sos > 3 ? 'bad' : x.sos < -3 ? 'good' : ''}" data-tip="Opponents scored ${F.f1(x.sos)} points a week ${x.sos >= 0 ? 'more' : 'less'} than the league average against this team">${F.sgn(x.sos, 1)}</td></tr>`).join('')}</tbody></table>
    <p class="note">Power (0 to 100) = 50% all-play win rate + 30% form (last three weeks' points, as a percentile in the league) + 20% actual win rate. All-play: how often a team would have won if it played every other team every week. Luck: actual wins minus the wins its all-play rate would give. Schedule: points a week opponents scored against the team, compared with the league average (higher is tougher). Regular season only, from Sleeper's scores.</p></div>`;
  // power score by week: yours and the current top two (three lines keep the chart readable)
  const top = [mineId, ...now.rows.filter(x => x.rid !== mineId).slice(0, 2).map(x => x.rid)].filter(r => r != null);
  const chart = hist.length > 1 ? `<div class="card"><h2>Power score by week</h2>${F.lineChart({ aria: 'Power score by week', x: hist.map(h => 'Week ' + h.wk), xName: 'Week', fmt: v => String(Math.round(v)), yMin: 0, yMax: 100,
    series: top.map(r => ({ name: s.name(R[r]), vals: hist.map(h => { const x = h.rows.find(y => y.rid === r); return x ? Math.round(x.score) : null; }) })),
    tipX: i => `Week ${hist[i].wk}` })}
    <p class="note">Your team and the current top two. Ranks each week are in the table's Move column.</p></div>` : '';
  const verdict = me ? `<p class="verdict"><b>${nm(me.rid)}</b> is ${F.ord(me.rank)} in power and ${F.ord(me.srank)} in the standings. ${me.luck > 0.5 ? `You've been lucky: about ${F.f1(me.luck)} more wins than your scoring earned.` : me.luck < -0.5 ? `You've been unlucky: about ${F.f1(-me.luck)} fewer wins than your scoring earned.` : 'Your record is about what your scoring earned.'} ${me.sos > 3 ? 'Your opponents have scored more than average against you.' : me.sos < -3 ? 'Your opponents have scored less than average against you.' : ''}</p>` : '';
  const notes = `<div class="card"><h2>Luck and schedule</h2><div class="kv"><div><span>Luckiest</span><b>${nm(luckiest.rid)}</b><small>${F.sgn(luckiest.luck, 1)} wins</small></div><div><span>Unluckiest</span><b>${nm(unluckiest.rid)}</b><small>${F.sgn(unluckiest.luck, 1)} wins</small></div><div><span>Toughest schedule</span><b>${nm(toughest.rid)}</b><small>${F.sgn(toughest.sos, 1)} points a week</small></div></div></div>`;
  return hero(`${esc(F.SL.lname)}, through week ${now.wk}: who's really good once luck and schedule are taken out.`) +
    `<section class="sec"><div class="wrap">
      <div class="controls">${F.seg('pwsort', [['rank', 'Power'], ['stand', 'Standings'], ['luck', 'Luck'], ['sos', 'Schedule'], ['pf', 'Points']], S.sort, 'Sort by')}</div>
      <div class="stack"><div class="card">${verdict}<p class="mute small">${S.err ? esc(S.err) + ' ' : ''}<button class="linkbtn" data-pwre="1">Refresh from Sleeper</button></p></div>${table}${chart}${notes}</div>
    </div></section>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-pwsort],[data-pwre]'); if (!b) return;
  if (b.dataset.pwsort) S.sort = b.dataset.pwsort;
  else { S.weeks = null; F.slReload(); load(true); }
  F.route(true);
});
F.pages.push({ id: 'power', match: h => h === 'power', nav: 'fantasy', view });
F.search.push(q => /power rank|league rank|luck|all-play|all play/.test(q) ? [{ href: '#power', l: 'League power rankings', s: 'Your Sleeper league ranked, with luck taken out' }] : []);
}
