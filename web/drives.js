/* Drive charts, shared by the NFL and college game pages (F.driveChart), and the live NFL drive chart on live game
   pages ('gameLive' slot). One row per drive, each bar from where the drive started to where it ended, measured from
   the team's own goal line (left) to the end zone (right); a drive still going pulses with the ball at its end.
   Above the bars, each team's drives, scores, average start, yards, and giveaways.
   Rows: [side 'a'|'h', quarter, clock, start, end, plays, yards, time, result, scored] (yards may be null).
   Live NFL drives: data/drives/<game id>.json, written by scripts/live_scores.py on the server from ESPN's public game
   summary every 45 seconds during a game and once at the final. The browser never contacts ESPN. Once nflverse's full
   play-by-play is published (usually the morning after), the full game page with its own drive chart takes over. */
{
const F = window.Fumbull, { esc } = F;
const ordQ = q => q > 4 ? (q > 5 ? (q - 4) + 'OT' : 'OT') : 'Q' + (q || 1);
const QN = ['', '1st quarter', '2nd quarter', '3rd quarter', '4th quarter'];
const yl = n => n == null ? '?' : n === 50 ? 'midfield' : n < 50 ? 'own ' + n : 'opp ' + (100 - n);
const LOST = /fumble|interception|downs|safety|blocked/i;

function driveChart(rows, A, H, o = {}) {
  const all = (rows || []).map((x, i) => ({ x, now: i === o.cur })).filter(r => r.x[0]);
  if (!all.length) return '';
  const team = s => s === 'h' ? H : A;
  const tot = s => {
    const d = all.filter(r => r.x[0] === s && !r.now).map(r => r.x), st = d.map(x => x[3]).filter(v => v != null);
    return { n: d.length, sc: d.filter(x => x[9]).length, td: d.filter(x => /touchdown/i.test(x[8])).length, lost: d.filter(x => LOST.test(x[8]) && !x[9]).length,
      avg: st.length ? Math.round(st.reduce((a, b) => a + b, 0) / st.length) : null, yds: d.some(x => x[6] != null) ? d.reduce((a, x) => a + (x[6] || 0), 0) : null };
  };
  const ta = tot('a'), th = tot('h');
  const sumRow = (l, f) => `<tr><td class="l">${l}</td><td>${f(ta)}</td><td>${f(th)}</td></tr>`;
  const summary = `<table class="drv-sum"><thead><tr><th class="l"></th><th>${esc(A)}</th><th>${esc(H)}</th></tr></thead><tbody>
    ${sumRow('Drives', t => t.n)}${sumRow('Scoring drives', t => `${t.sc}${t.td ? ` <span class="mute small">(${t.td} TD)</span>` : ''}`)}
    ${sumRow('Average start', t => t.avg == null ? '–' : esc(yl(t.avg)))}${ta.yds != null || th.yds != null ? sumRow('Drive yards', t => t.yds ?? '–') : ''}
    ${sumRow('Giveaways and downs', t => t.lost)}</tbody></table>`;
  let q = 0;
  const bars = all.map(({ x, now }, i) => {
    const s = Math.max(0, Math.min(100, x[3] ?? 0)), e = Math.max(0, Math.min(100, x[4] ?? s)), lo = Math.min(s, e), w = Math.max(1, Math.abs(e - s));
    const head = x[1] && x[1] !== q ? `<div class="drv-q">${esc(x[1] > 4 ? 'Overtime' : QN[x[1]])}</div>` : '';
    if (x[1]) q = x[1];
    const res = now ? 'Driving' : x[8] || '';
    const tip = `${team(x[0])} drive ${i + 1}${x[2] ? `, ${ordQ(x[1])} ${x[2]}` : ''}: ${x[5] ?? 0} play${x[5] === 1 ? '' : 's'}${x[6] != null ? `, ${x[6]} yards` : ''}${x[7] ? `, ${x[7]}` : ''}, from ${yl(x[3])} to ${yl(x[4])}. ${now ? 'Still going.' : res}`;
    return `${head}<div class="drv${now ? ' now' : ''}" data-tip="${esc(tip)}"><span class="dl">${esc(team(x[0]))}${x[2] ? ` <span class="mute">${esc(x[2])}</span>` : ''}</span><span class="fld"><i class="${x[0]}" data-s="left:${lo}%;width:${w}%"></i>${now ? `<b class="drv-ball" data-s="left:${e}%" aria-hidden="true">🏈</b>` : ''}</span><span class="dr ${x[9] ? 'sc' : ''}">${esc(res)}</span></div>`;
  }).join('');
  return `<div class="card drv-card"${o.id ? ` id="${o.id}"` : ''}><h2>${o.live ? 'Live drive chart' : 'Drive chart'}</h2>${summary}<div class="drives">${bars}</div>
    <p class="note">Each bar runs from where the drive started to where it ended, measured from the team's own goal line (left) to the end zone (right). <span class="key h"></span> ${esc(H)} <span class="key a"></span> ${esc(A)}${o.live ? '. The drive still going pulses, with the ball where it is now.' : '.'} Giveaways and downs counts fumbles, interceptions, turnovers on downs, safeties, and blocked kicks.${o.note ? ' ' + o.note : ''}</p></div>`;
}
F.driveChart = driveChart;

// Live NFL game pages: data/drives/<gid>.json, fetched again at most every 30 s while the game is on (the page
// re-draws every time live.json changes, about every 15 s).
const D = {};
function load(gid, live) {
  const x = D[gid] ||= {};
  if (x.p || (x.t && (!live || Date.now() - x.t < 30e3))) return;
  x.p = fetch(`data/drives/${encodeURIComponent(gid)}.json`, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null)
    .then(d => { const was = JSON.stringify(x.d); x.d = d; x.t = Date.now(); x.p = null; if (d && JSON.stringify(d) !== was && location.hash === F.gHash(gid)) F.reroute(); });
}
(F.slots.gameLive ||= []).push((gid, L, A, H) => {
  if (L.st !== 'in_progress' && L.st !== 'final') return '';
  const live = L.st === 'in_progress';
  load(gid, live);
  const d = D[gid]?.d;
  if (!d?.dr?.length) return '';
  return `<section class="sec"><div class="wrap">${driveChart(d.dr, A, H, { cur: live ? d.cur : null, live,
    note: `Drives from ESPN’s public game summary, read by Fumbull’s server${live ? ' about every 45 seconds' : ''}; the full drive chart from nflverse replaces this once the play-by-play data is published.` })}</div></section>`;
});
}
