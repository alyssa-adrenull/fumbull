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
// How a drive ended, from ESPN's ("Fumble", "Blocked FG, Downs", "End of Half") or nflverse's ("Opp touchdown",
// "Turnover on downs", "Missed field goal") wording. Defensive and return scores count as turnovers.
const OUT = [['td', 'Touchdown'], ['fg', 'Field goal'], ['punt', 'Punt'], ['to', 'Turnover'], ['downs', 'Downs'], ['miss', 'Missed FG'], ['end', 'End of half'], ['oth', 'Other']];
const outcome = r => {
  r = r || '';
  if (/opp|fumble|interception|^turnover$|safety|blocked punt/i.test(r)) return 'to';
  if (/blocked f|missed|no good/i.test(r)) return 'miss';
  if (/downs/i.test(r)) return 'downs';
  if (/touchdown/i.test(r)) return 'td';
  if (/field goal|^fg\b/i.test(r)) return 'fg';
  if (/punt/i.test(r)) return 'punt';
  if (/half|game|end/i.test(r)) return 'end';
  return 'oth';
};
const secs = t => { const m = /(\d+):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
const mmss = n => `${Math.floor(n / 60)}:${String(Math.round(n % 60)).padStart(2, '0')}`;
const f1 = n => (Math.round(n * 10) / 10).toFixed(1);

// Drive analytics for one team: finished drives only (the one still going is left out).
function stats(d, pts) {
  const n = d.length, by = {}, st = d.map(x => x[3]).filter(v => v != null), tm = d.map(x => secs(x[7])).filter(v => v != null);
  for (const x of d) { const k = outcome(x[8]); by[k] = (by[k] || 0) + 1; }
  const yd = d.filter(x => x[6] != null || (x[3] != null && x[4] != null)).map(x => x[6] ?? x[4] - x[3]);
  const rz = d.filter(x => outcome(x[8]) === 'td' || (x[4] != null && x[4] >= 80));
  const long = d.slice().sort((a, b) => ((b[6] ?? (b[4] ?? 0) - (b[3] ?? 0)) - (a[6] ?? (a[4] ?? 0) - (a[3] ?? 0))) || (b[5] || 0) - (a[5] || 0))[0];
  return { n, by, pts, ppd: n && pts != null ? pts / n : null, avg: st.length ? Math.round(st.reduce((a, b) => a + b, 0) / st.length) : null,
    plays: n ? d.reduce((a, x) => a + (x[5] || 0), 0) / n : null, yds: yd.length ? yd.reduce((a, b) => a + b, 0) / yd.length : null,
    time: tm.length ? tm.reduce((a, b) => a + b, 0) / tm.length : null, sc: d.filter(x => x[9] || ['td', 'fg'].includes(outcome(x[8]))).length,
    rz: rz.length, rztd: rz.filter(x => outcome(x[8]) === 'td').length, tao: d.filter(x => (x[5] || 0) <= 3 && outcome(x[8]) === 'punt').length,
    lost: (by.to || 0) + (by.downs || 0), long };
}
// Each team's drive endings as one stacked bar.
const endBar = (t, name) => t.n ? `<div class="drv-out"><span class="dl">${esc(name)}</span><span class="drv-stack" role="img" aria-label="${esc(name)} drives: ${OUT.filter(([k]) => t.by[k]).map(([k, l]) => `${t.by[k]} ${l.toLowerCase()}`).join(', ')}">${OUT.filter(([k]) => t.by[k]).map(([k, l]) => `<i class="o-${k}" data-s="width:${t.by[k] / t.n * 100}%" data-tip="${esc(l)}: ${t.by[k]} of ${t.n}">${t.by[k] / t.n >= 0.12 ? t.by[k] : ''}</i>`).join('')}</span></div>` : '';

function driveChart(rows, A, H, o = {}) {
  const all = (rows || []).map((x, i) => ({ x, now: i === o.cur })).filter(r => r.x[0]);
  if (!all.length) return '';
  const team = s => s === 'h' ? H : A;
  const fin = s => all.filter(r => r.x[0] === s && !r.now).map(r => r.x);
  const ta = stats(fin('a'), o.as), th = stats(fin('h'), o.hs);
  const best = (f, hi = true) => { const a = f(ta), h = f(th); return a == null || h == null || a === h ? ['', ''] : (a > h) === hi ? [' class="me"', ''] : ['', ' class="me"']; };
  const row = (l, f, tip, cmp, hi) => { const [ca, ch] = cmp ? best(cmp, hi) : ['', '']; return `<tr><td class="l">${l}${tip ? ` <span class="mute small">${tip}</span>` : ''}</td><td${ca}>${f(ta)}</td><td${ch}>${f(th)}</td></tr>`; };
  const pct = (a, b) => b ? ` <span class="mute small">(${Math.round(a / b * 100)}%)</span>` : '';
  const longTxt = t => t.long ? `${t.long[5] ?? 0} pl, ${t.long[6] ?? Math.max(0, (t.long[4] ?? 0) - (t.long[3] ?? 0))} yds${t.long[7] ? ', ' + esc(t.long[7]) : ''}` : '–';
  const summary = `<div class="scroll"><table class="drv-sum"><thead><tr><th class="l">Drive analytics</th><th>${esc(A)}</th><th>${esc(H)}</th></tr></thead><tbody>
    ${row('Drives', t => t.n)}
    ${o.as != null && o.hs != null ? row('Points per drive', t => t.ppd == null ? '–' : f1(t.ppd), 'all points', t => t.ppd) : ''}
    ${row('Scoring drives', t => `${t.sc}${pct(t.sc, t.n)}`, '', t => t.n ? t.sc / t.n : null)}
    ${row('Red zone trips', t => t.rz ? `${t.rztd} TD of ${t.rz}` : '0', 'inside the 20', t => t.rz ? t.rztd / t.rz : null)}
    ${row('Average start', t => t.avg == null ? '–' : esc(yl(t.avg)), '', t => t.avg)}
    ${row('Plays per drive', t => t.plays == null ? '–' : f1(t.plays))}
    ${row('Yards per drive', t => t.yds == null ? '–' : f1(t.yds), '', t => t.yds)}
    ${ta.time != null || th.time != null ? row('Time per drive', t => t.time == null ? '–' : mmss(t.time)) : ''}
    ${row('Three and outs', t => `${t.tao}${pct(t.tao, t.n)}`, '', t => t.n ? t.tao / t.n : null, false)}
    ${row('Giveaways and downs', t => t.lost, '', t => t.lost, false)}
    ${row('Longest drive', longTxt)}</tbody></table></div>
    <h3 class="drv-h">How drives ended</h3>${endBar(ta, A)}${endBar(th, H)}
    <div class="drv-leg">${OUT.filter(([k]) => ta.by[k] || th.by[k]).map(([k, l]) => `<span><i class="o-${k}"></i>${esc(l)}</span>`).join('')}</div>`;
  let q = 0;
  const bars = all.map(({ x, now }, i) => {
    const s = Math.max(0, Math.min(100, x[3] ?? 0)), e = Math.max(0, Math.min(100, x[4] ?? s)), lo = Math.min(s, e), w = Math.max(1, Math.abs(e - s));
    const head = x[1] && x[1] !== q ? `<div class="drv-q">${esc(x[1] > 4 ? 'Overtime' : QN[x[1]])}</div>` : '';
    if (x[1]) q = x[1];
    const res = now ? 'Driving' : x[8] || '';
    const tip = `${team(x[0])} drive ${i + 1}${x[2] ? `, ${ordQ(x[1])} ${x[2]}` : ''}: ${x[5] ?? 0} play${x[5] === 1 ? '' : 's'}${x[6] != null ? `, ${x[6]} yards` : ''}${x[7] ? `, ${x[7]}` : ''}, from ${yl(x[3])} to ${yl(x[4])}. ${now ? 'Still going.' : res}`;
    return `${head}<div class="drv${now ? ' now' : ''}" data-tip="${esc(tip)}"><span class="dl">${esc(team(x[0]))}${x[2] ? ` <span class="mute">${esc(x[2])}</span>` : ''}</span><span class="fld"><i class="${x[0]}" data-s="left:${lo}%;width:${w}%"></i>${now ? `<b class="drv-ball" data-s="left:${e}%" aria-hidden="true">🏈</b>` : ''}</span><span class="dr ${x[9] ? 'sc' : ''}">${esc(res)}</span></div>`;
  }).join('');
  return `<div class="card drv-card"${o.id ? ` id="${o.id}"` : ''}><h2>${o.live ? 'Live drive chart' : 'Drive chart'}</h2>${summary}<h3 class="drv-h">Every drive</h3><div class="drives">${bars}</div>
    <p class="note">Each bar runs from where the drive started to where it ended, measured from the team's own goal line (left) to the end zone (right). <span class="key h"></span> ${esc(H)} <span class="key a"></span> ${esc(A)}${o.live ? '. The drive still going pulses, with the ball where it is now.' : '.'} Bold numbers are the better team. Points per drive counts all of a team’s points, return and defensive scores too. A red zone trip is a drive that reached the opponent’s 20. A three and out is a punt after three plays or fewer. Giveaways and downs counts fumbles, interceptions, safeties, blocked punts, and turnovers on downs.${o.note ? ' ' + o.note : ''}</p></div>`;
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
  return `<section class="sec"><div class="wrap">${driveChart(d.dr, A, H, { cur: live ? d.cur : null, live, as: L.as, hs: L.hs,
    note: `Drives from ESPN’s public game summary, read by Fumbull’s server${live ? ' about every 45 seconds' : ''}; the full drive chart from nflverse replaces this once the play-by-play data is published.` })}</div></section>`;
});
}
