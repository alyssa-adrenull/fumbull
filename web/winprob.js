/* Live win probability (game pages, while a game is on and until nflverse's play by play replaces it).
   The server keeps the score through the game in data/live.json ("tr": [seconds played, away, home]) along
   with the quarter and clock. Win chance comes from the same model as Fumbull's picks: the home team's final
   margin is the current margin plus the pregame predicted margin for the time that's left, give or take a
   normal spread of 13.5 points scaled by the square root of the share of the game left. So it swings with
   every score and drifts toward the leader as the clock runs. Down, distance, and field position need the
   BALLDONTLIE GOAT plan; when live.json has them (drive.wp), the latest point uses that model instead. */
{
const F = window.Fumbull, { esc } = F;
const SD = 13.5, GAME = 3600;
const phi = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989423 * Math.exp(-x * x / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
// Overtime periods: 10 minutes, or 15 in the playoffs (weeks 19 to 22).
let OT = 600;
const otOf = gid => +gid.split('_')[1] > 18 ? 900 : 600;
// Home win chance with `el` seconds played and the home team ahead by `diff`. Overtime counts as a sliver of time left.
function wp(diff, el, pre) {
  const left = el >= GAME ? Math.max(0, OT - (el - GAME) % OT) * 0.25 : GAME - el, r = left / GAME;
  if (r <= 0) return diff > 0 ? 1 : diff < 0 ? 0 : 0.5;
  return phi((diff + pre * r) / (SD * Math.sqrt(r)));
}
const clockTxt = el => {
  if (el >= GAME) { const s = OT - (el - GAME) % OT; return `OT ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
  const q = Math.min(4, Math.floor(el / 900) + 1), s = q * 900 - el;
  return `Q${q} ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
// Playoff games have no Fumbull pick, so the betting line stands in for the pregame margin.
const lineOf = gid => F.poSched().find(g => g.gid === gid)?.spread || 0;
// What the browser has seen, for a server that doesn't send a trail yet.
const seen = {};

function card(gid, L, A, H) {
  OT = otOf(gid);
  const p = F.pickOf(gid), pre = p ? p.pred : lineOf(gid);
  let tr = L.tr?.length ? L.tr.slice() : null;
  if (!tr && L.el != null) { const s = seen[gid] ||= []; const last = s[s.length - 1]; if (!last || last[1] !== L.as || last[2] !== L.hs || L.el - last[0] >= 60) s.push([L.el, L.as, L.hs]); tr = s.slice(); }
  if (!tr?.length) return L.st === 'in_progress' ? `<section class="sec"><div class="wrap"><div class="card"><h2>Live win probability</h2><p class="mute">The chart starts once the game clock shows up in the live feed.${p ? ` Before kick-off: ${esc(H)} ${Math.round(p.wp * 100)}%, ${esc(A)} ${Math.round((1 - p.wp) * 100)}%.` : ''}</p></div></div></section>` : '';
  const end = L.st === 'final' ? Math.max(GAME, tr[tr.length - 1][0]) : L.el ?? tr[tr.length - 1][0];
  if (L.st !== 'final' && (tr[tr.length - 1][1] !== L.as || tr[tr.length - 1][2] !== L.hs)) tr.push([end, L.as, L.hs]);
  const at = t => { let x = [0, 0, 0]; for (const r of tr) { if (r[0] <= t) x = r; else break; } return x; };
  // one point a game minute, through overtime if there is one
  const mins = Math.max(60, Math.ceil(end / 60)), last = Math.floor(end / 60);
  const vals = [], xs = [];
  for (let m = 0; m <= mins; m++) {
    xs.push(m === 0 ? 'Kick-off' : m * 60 === GAME ? 'End' : clockTxt(m * 60));
    if (m > last && !(m === last + 1 && end % 60)) { vals.push(null); continue; }
    const t = Math.min(m * 60, end), s = at(t);
    vals.push(Math.round(wp(s[2] - s[1], t, pre) * 1000) / 10);
  }
  let now = wp(L.hs - L.as, end, pre);
  const goat = L.drive?.wp != null && L.st === 'in_progress';
  if (goat) { now = L.drive.wp; vals[vals.length - 1 - vals.slice().reverse().findIndex(v => v != null)] = Math.round(now * 1000) / 10; }
  if (L.st === 'final') now = L.hs > L.as ? 1 : L.hs < L.as ? 0 : 0.5;
  // swings: every scoring change, with the win chance before and after
  const sw = [];
  for (let i = 1; i < tr.length; i++) {
    const a = tr[i - 1], b = tr[i]; if (a[1] === b[1] && a[2] === b[2]) continue;
    const w0 = wp(a[2] - a[1], b[0], pre), w1 = wp(b[2] - b[1], b[0], pre), who = b[2] - a[2] > 0 ? H : A, pts = (b[2] - a[2]) + (b[1] - a[1]);
    sw.push({ t: b[0], who, pts, w0, w1, sc: `${A} ${b[1]}, ${H} ${b[2]}` });
  }
  const big = sw.slice().sort((x, y) => Math.abs(y.w1 - y.w0) - Math.abs(x.w1 - x.w0))[0];
  const kind = n => n === 6 || n === 7 || n === 8 ? 'Touchdown' : n === 3 ? 'Field goal' : n === 2 ? 'Safety or two-point try' : `${n} points`;
  const fig = (t, v) => `<div><span>${esc(t)} win chance</span><b>${Math.round(v * 100)}%</b><small>${L.st === 'final' ? 'Final' : 'Right now'}</small></div>`;
  const chart = F.lineChart({ aria: `${F.D.T[H].name} win probability through the game, live`, xName: 'Game clock', x: xs, labelW: 64, noDots: true, yMin: 0, yMax: 100, fmt: v => Math.round(v) + '%',
    series: [{ name: `${H} win chance`, vals }], ref: { v: 50, label: 'Even' }, tipX: i => xs[i] });
  return `<section class="sec"><div class="wrap"><div class="card"><h2>Live win probability</h2>
    <div class="kv">${fig(H, now)}${fig(A, 1 - now)}${big ? `<div><span>Biggest swing</span><b>${big.w1 > big.w0 ? '+' : '−'}${Math.round(Math.abs(big.w1 - big.w0) * 100)} for ${esc(H)}</b><small>${esc(kind(big.pts))}, ${esc(big.who)}, ${esc(clockTxt(big.t))}</small></div>` : ''}</div>
    ${chart}
    ${sw.length ? `<details class="lctab"><summary>Every score and its swing</summary><div class="scroll"><table><thead><tr><th class="l">Clock</th><th class="l">Score</th><th class="l">Play</th><th>${esc(H)} before</th><th>${esc(H)} after</th></tr></thead><tbody>${sw.slice().reverse().map(x => `<tr><td class="l">${esc(clockTxt(x.t))}</td><td class="l">${esc(x.sc)}</td><td class="l">${esc(kind(x.pts))}, ${esc(x.who)}</td><td>${Math.round(x.w0 * 100)}%</td><td><b class="${x.w1 > x.w0 ? 'good' : 'bad'}">${Math.round(x.w1 * 100)}%</b></td></tr>`).join('')}</tbody></table></div></details>` : ''}
    <p class="note">Updates with every score and as the clock runs, every 15 seconds. ${goat ? 'The latest point also counts down, distance, and field position. ' : `It knows the score, the clock, and the pregame ${p ? 'pick' : 'line'}, but not who has the ball or where, so it moves on scores rather than on every play. `}Before kick-off it starts from ${p ? `Fumbull's pick (${esc(H)} ${Math.round(p.wp * 100)}%)` : pre ? `the betting line (${esc(H)} ${Math.round(wp(0, 0, pre) * 100)}%)` : 'an even game'}. Once nflverse posts the play by play, usually the next morning, this page switches to the full play-by-play chart. <a href="/how-it-works/#team-and-game-charts">How it works</a>.</p></div></div></section>`;
}
(F.slots.gameLive ||= []).push(card);
F.liveWP = (L, gid) => { const p = F.pickOf(gid); OT = otOf(gid); return L?.el != null ? wp(L.hs - L.as, L.el, p ? p.pred : lineOf(gid)) : null; };
}
