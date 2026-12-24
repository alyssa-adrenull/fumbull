/* Draft grades, power rankings, and playoff odds in full fantasy leagues (leagues.js draws the rest, and passes its helpers to F.leagueRank).
   D is /api/full/rank (accounts/league_rank.py): the draft's grades, and each team's strength (what its best lineup should score in a normal
   week) as each week opened. Everything else is worked out here from H.games, so everyone in a league sees the same numbers.
   - Draft grades (#league-<code>-grades): the letters, steals, and reaches are the server's. ROAST has the Bull's words.
   - Power rankings (#league-<code>-power): regular season only, the same formula as the Sleeper ones in power.js. Half is how often a team
     would have won against everyone each week, 30% is its last three weeks, and 20% is its record.
   - Playoff odds (#league-<code>-odds): the rest of the season played out RUNS times from the start of the open week, by the league's own
     schedule and rules. The dice are seeded by the league and week, so the odds only move when a week closes. */
{
const F = window.Fumbull, { esc } = F;
// Seasons played out: for this week and last, for each week before that on the chart, and how many are also played with each of this week's
// results turned around, for who to root for. Changing one result and nothing else shows small effects that chance would hide.
const RUNS = 10000, QUICK = 2500, FLIPS = 4000;
/* How much a team's strength is worth, from odds_cal.py and odds_check.py in the project's files: 112 made-up leagues over seven real NFL seasons. Half of a projected
   edge holds up, and so does 15% of an edge in points so far. Around that, a team's true level is off by about 7.5 points and any one week by 21.5,
   in a league that averages 110. Of teams given about 75%, 74% made it, and of those given about 25%, 27% did. */
const EDGE = .5, FORM = .15, UNSURE = 7.5, WEEK = 21.5, USUAL = 110;

/* ---------- the Bull's words. Each set is used in turn, so two teams rarely get the same line ---------- */
const ROAST = { // from the facts in roasts() on the server
  auto: [(n, of) => `Autopick made ${n} of the ${of} picks. Whoever built that robot should ask for a raise.`, (n, of) => `Went to get a snack and let autopick make ${n} of ${of} picks. Honestly, the robot has a feel for it.`, n => `${n} autopicks. This team was drafted by a computer, and it shows, mostly in the good parts.`],
  kicker: [(p, r) => `Took ${p} in round ${r}. A kicker. In round ${r}. I had to go lie down.`, (p, r) => `${p} in round ${r}? The kickers weren't going anywhere. They never do.`, (p, r) => `Somebody told this team kickers were running out in round ${r}. Somebody lied.`],
  defense: [(p, r) => `Drafted the ${p} in round ${r}, a bold move by someone who really hates sleepers.`, (p, r) => `The ${p} in round ${r}. I like defense too, but I also like patience.`, (p, r) => `Round ${r} was for the ${p}, apparently. The rest of the league said thank you.`],
  qbs: [(n, s) => `${n} quarterbacks for ${s === 1 ? 'one spot' : `${s} spots`}. That's not depth, that's a support group.`, n => `Drafted ${n} quarterbacks. Only so many can throw at once. I checked.`, n => `${n} quarterbacks? Leave some hay for the rest of the herd.`],
  bye: [(n, w) => `${n} starters share a bye in week ${w}. Circle it, and plan a nice day out.`, (n, w) => `Week ${w} is going to be quiet around here: ${n} starters have it off.`, (n, w) => `${n} starters on a bye in week ${w}. The calendar was right there.`],
  pals: [(n, t) => `${n} players from the ${t}. That's not a fantasy team, that's a fan club.`, (n, t) => `Drafted ${n} of the ${t}. If they have a bad Sunday, everybody has a bad Sunday.`, (n, t) => `${n} from the ${t}? Just buy the jersey next time.`],
  reach: [(p, n) => `Grabbed ${p} about ${n} picks early. Nobody was chasing you.`, (p, n) => `${p} would have been there ${n} picks later. I'd have waited, and I charge at things for a living.`, (p, n) => `Jumped ${n} picks to get ${p}. Enthusiasm is a strategy, I suppose.`, (p, n) => `${p}, ${n} picks ahead of schedule. Love is blind, and so was this pick.`, (p, n) => `Reached ${n} picks for ${p}. Long arms on this one.`],
  who: [(p, r) => `Used round ${r} on ${p}. I had to look that one up.`, (p, r) => `${p} in round ${r}. Either a genius move or a typo.`, p => `${p}? My rankings go on for a while, and I still ran out of page.`],
  norb: [n => `Didn't take a running back until pick number ${n}. The ground game is more of a rumor here.`, n => `${n - 1} picks before the first running back. Bold. Drafty. Very drafty.`, n => `Waited until pick ${n} for a running back. I run for a living, and I'm a little hurt.`],
  old: [(p, a) => `Starts ${p}, who is ${a}. In bull years, that's a statue.`, (p, a) => `Trusting ${p} at ${a}. Pack a blanket and a good stretch.`, (p, a) => `${p} is ${a}. This team drafts players it can reminisce with.`],
  A: ['I looked for something to make fun of and found nothing. I hate this team.', 'A very good draft. Naturally, everyone will get hurt by October.', 'Nothing to roast. I\'ll be back when the lineup is set wrong.'],
  B: ['A solid draft. The oatmeal of drafts, and I love oatmeal.', 'Perfectly fine. Nobody will write a song about it.', 'A sensible draft by a sensible person. We need to get you out more.'],
  C: ['I\'ve seen worse. I\'ve also seen a barn fall over.', 'An average draft, if everyone else had been asleep.', 'There\'s a team in here somewhere. I\'ll keep digging.'],
  D: ['The good news is the waiver wire is open.', 'I\'ve stepped in better drafts than this.', 'Bold choices, all of them. Not one of them right, but bold.'],
};
const QUIP = { // power rankings, from the week's numbers: n is a rank change, a streak, or wins off from what the scoring earned
  newtop: ['New boss of the pasture. Try not to eat all the good grass.', 'Climbed to the top. The view is nice, and everyone can see you now.', 'There\'s a new No. 1, and it already walks differently.'],
  top: ['Still on top, and still insufferable about it.', 'Best team in the league again. I checked twice, hoping.', 'Nobody has moved this team yet. I\'ve tried leaning on it.', 'No. 1, and comfortable up there.'],
  last: ['Somebody has to hold up the fence.', 'Last, but the grass is very peaceful back here.', 'The good news: the only way is up. The bad news: everything else.', 'I believe in this team. I also believed in that gate.'],
  up: [n => `Up ${n} spots. Somebody found the good feed.`, n => `Charging: ${n} spots in one week. Mind the horns.`, n => `Jumped ${n} spots. I barely got out of the way.`],
  down: [n => `Down ${n} spots. That made a sound.`, n => `Fell ${n} spots, like a cow off a small hill.`, n => `Dropped ${n} spots. We don't have to talk about it. I will, though.`],
  lucky: [n => `The schedule has been kind: about ${n} more wins than the scoring earned.`, n => `Has about ${n} wins it can't explain. Never ask questions of a gift.`, n => `Lucky by about ${n} wins. Buy a ticket.`],
  unlucky: [n => `Robbed. The scoring earned about ${n} more wins than this.`, n => `About ${n} wins short of what it deserves. The schedule has it in for this team.`, n => `Better than the record, by about ${n} wins. Somebody owes them hay.`],
  hot: [n => `${n} wins in a row. Don't touch anything.`, n => `Has won ${n} straight. I'm giving it a wide berth.`, n => `A ${n}-game winning streak, and starting to snort.`],
  cold: [n => `${n} losses in a row. I've sent a card.`, n => `Has lost ${n} straight. It's only a phase. Probably.`, n => `${n} straight losses. Turn the barn off and on again.`],
  mid: ['Right about where it should be.', 'Good enough to hope, bad enough to worry.', 'Grazing in the middle of the field.', 'Steady. Suspiciously steady.', 'One good week from a very loud group chat.', 'Not bad. Not anything else, either.', 'Holding its ground, which is most of my job too.', 'I have no complaints, which is unlike me.', 'Could go either way, and so could I.', 'Quietly fine.'],
  pre: ['Looks good on paper. Paper is delicious.', 'The projections like this team. They\'ve been wrong before.', 'I\'ll believe it when I see it, and I see fine.', 'Untested. So is most of the fence.', 'Plenty of promise. I\'ve been promised things.', 'A team that could surprise people. Which way is the question.', 'No games yet, so no excuses yet.', 'Ask me again after week one.', 'Has a plan. I hope it\'s written down.', 'Undefeated, for now.', 'Interesting. That\'s all I\'ll say.', 'It\'s early. Everyone calm down.', 'Somebody worked hard on this one. You can tell, sort of.', 'Shiny hooves. We\'ll see.'],
};

/* K is leagues.js's side of things: S (its state), T, nm, link, f1, rec, row, redraw, lab, fun (team looks), and league (the draft room's copy, with the picks) */
F.leagueRank = K => {
const { S, T, nm, link, f1, rec, row, lab } = K, X = { v: '', d: null, see: null, code: '', wk: 0, runs: new Map() };
const H = () => S.H, key = () => S.code + H().v, mark = (i, px) => K.fun().mark(i, px);
const num = s => [...s].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261); // a whole number from some text
async function load() { const v = key(); X.d = await F.account.api('full/rank?code=' + S.code).catch(() => null); X.v = v; X.runs.clear(); if (X.code !== S.code) Object.assign(X, { code: S.code, see: null, wk: 0 }); }
const need = tab => ['', 'grades', 'power', 'odds'].includes(tab) && X.v !== key() ? load : null;
const oops = what => F.empty(`The ${what} didn't load`, 'Check your connection and reload the page.');
const seen = () => X.see ?? H().mine ?? H().table[0].i;
const lines = salt => { const used = {}; return (set, k, ...v) => { used[k] = (used[k] ?? num(S.code + salt + k)) + 1; const x = set[k][used[k] % set[k].length]; return typeof x === 'string' ? x : x(...v); }; };
const bull = html => `<div class="card fl-recap"><img src="/bull-still.svg" width="76" height="50" alt=""><div>${html}</div></div>`;
const copyRow = k => `<div class="controls bb-acts nofilt"><button class="btn sm" data-lrcopy="${k}">Copy for the group chat</button></div>`;

/* ---------- draft grades ---------- */
const letter = (g, big) => `<span class="fd-g fd-${g[0]}${big ? ' lr-g' : ''}">${g}</span>`;
const order = G => G.teams.map((t, i) => ({ ...t, i })).filter(t => t.g).sort((a, b) => b.s - a.s);
function roastOf(G) { // {team: the Bull's line}, worst draft first, the way the server handed out the facts
  const say = lines('grades'), out = {};
  for (const t of order(G).reverse()) { const [k, ...v] = t.roast || [t.g[0] === 'F' ? 'D' : t.g[0]]; out[t.i] = say(ROAST, k, ...k === 'pals' ? [v[0], F.teamName(v[1])] : v); }
  return out;
}
const kd = p => p[3] === 'K' || p[3] === 'DEF', ranked = (G, k) => { const n = K.league().picks.length; return G.rank[k] >= n * 1.5 ? 'not in the top of the rankings' : `ranked ${F.ord(G.rank[k] + 1)}`; };
const pickLine = (G, k) => { const p = K.league().picks[k]; return kd(p) ? `${F.ord(k + 1)} pick, when it could have waited` : `${F.ord(k + 1)} pick, ${ranked(G, k)}`; };
function grades() {
  const G = X.d?.grades, P = K.league().picks; if (!G) return oops('draft grades');
  const T_ = order(G), say = roastOf(G); if (!T_.length) return F.empty('Nothing to grade', 'Nobody made a pick in this draft.');
  const spot = (ic, name, k, none) => `<li><i aria-hidden="true">${ic}</i><div><small>${name}</small>${k == null ? `<span class="mute">${none}</span>` : `<b>${esc(P[k][2])}</b> <span>${pickLine(G, k)}</span>`}</div></li>`;
  const card = t => `<div class="card lr-c${t.i === H().mine ? ' mine' : ''}"><div class="lr-h">${letter(t.g, true)}<div><h2 data-jnno>${mark(t.i)} ${nm(t.i)}</h2><p class="mute small">${T(t.i).bot ? 'No manager' : K.who(T(t.i))} · best lineup projected for ${f1(t.pts)} a week</p></div></div>
    <p class="lr-r">${esc(say[t.i])}</p><ul class="lr-s">${spot('💎', 'Best steal', t.steal, 'None. Nobody fell far enough')}${spot('🙈', 'Biggest reach', t.reach, 'None. Every pick was about on time')}</ul>
    <details><summary>See every pick</summary><ol class="lr-p">${P.flatMap((p, k) => p[0] === t.i ? [`<li><span>${esc(p[2])} <small class="mute">${lab(p[3])}</small></span><small>${F.ord(k + 1)}, ${kd(p) && G.rank[k] <= k ? 'right on time' : kd(p) ? 'too early' : ranked(G, k)}</small></li>`] : []).join('')}</ol></details></div>`;
  return `${bull(`<h2>The Bull grades the draft</h2><p>${T_.length > 1 ? `I went over every pick. <b>${nm(T_[0].i)}</b> had the best draft, and <b>${nm(T_.at(-1).i)}</b> had a draft. Complaints go in the trough.` : 'I went over every pick.'}</p>${copyRow('grades')}`)}
    <div class="lr-cs">${T_.map(card).join('')}</div><p class="note">${H().rules.type !== 'redraft' && P.length < H().teams.length * H().size ? 'Grades compare each pick' : 'Half of a grade compares each pick'} with where this league's rankings had that player, and early picks count the most. ${H().rules.type !== 'redraft' && P.length < H().teams.length * H().size ? '' : 'The other half is the best lineup the team can start. '}Grades are next to the rest of your league${X.d.late ? '. This draft was before Fumbull gave grades, so these use today\'s rankings.' : ', and they were set when the draft ended.'}</p>`;
}

/* ---------- power rankings ---------- */
const firstWeek = () => X.d?.proj?.[H().start];
function power() { // [{wk, rows}] for each closed regular season week, with the preseason first if it was saved
  const h = H(), n = h.teams.length, A = h.teams.map(() => ({ w: 0, l: 0, t: 0, all: 0, pts: [], run: 0 })), out = [], pre = firstWeek();
  const add = (wk, rows) => { rows.sort((a, b) => b.s - a.s || b.pf - a.pf).forEach((r, k) => { r.n = k + 1; const was = out.at(-1)?.rows.find(x => x.i === r.i); r.d = was ? was.n - r.n : 0; }); out.push({ wk, rows }); };
  if (pre) add(0, pre.map((p, i) => ({ i, s: p, pf: 0 })));
  const wks = [...new Set(h.games.filter(g => g[3] === 'reg' && g[6]).map(g => g[0]))].sort((a, b) => a - b);
  for (const wk of wks) {
    const pts = []; for (const [w, a, b, k, p, q, done] of h.games) if (w === wk && k === 'reg' && done) {
      pts[a] = p; pts[b] = q; const e = Math.sign(p - q);
      for (const [i, s] of [[a, e], [b, -e]]) { A[i][s > 0 ? 'w' : s < 0 ? 'l' : 't']++; A[i].run = s && s === Math.sign(A[i].run) ? A[i].run + s : s; }
    }
    A.forEach((x, i) => { x.pts.push(pts[i]); x.all += pts.reduce((t, p, j) => t + (j === i ? 0 : p < pts[i] ? 1 : p === pts[i] ? .5 : 0), 0) / (n - 1); });
    const last3 = A.map(x => F.avg(x.pts.slice(-3))), g = A[0].pts.length;
    add(wk, A.map((x, i) => {
      const all = x.all / g, form = last3.filter((v, j) => j !== i && v < last3[i]).length / (n - 1), win = (x.w + x.t / 2) / g;
      return { i, w: x.w, l: x.l, t: x.t, run: x.run, all, last3: last3[i], pf: x.pts.reduce((a, b) => a + b, 0), luck: x.w + x.t / 2 - x.all, s: 100 * (.5 * all + .3 * form + .2 * win) };
    }));
  }
  return out;
}
const move = r => r.d > 0 ? `<b class="lr-m good">▲${r.d}<span class="vh"> up ${r.d}</span></b>` : r.d < 0 ? `<b class="lr-m bad">▼${-r.d}<span class="vh"> down ${-r.d}</span></b>` : '<span class="lr-m mute">–<span class="vh"> no change</span></span>';
function quips(P) { // {team: the Bull's line} for one week
  const say = lines('power' + P.wk), out = {}, last = P.rows.length;
  for (const r of P.rows) {
    const [k, v] = !P.wk ? ['pre'] : r.n === 1 ? [r.d > 0 ? 'newtop' : 'top'] : r.n === last ? ['last'] : Math.abs(r.d) >= 3 ? [r.d > 0 ? 'up' : 'down', Math.abs(r.d)] : Math.abs(r.run) >= 3 ? [r.run > 0 ? 'hot' : 'cold', Math.abs(r.run)] : Math.abs(r.luck) >= 1.25 ? [r.luck > 0 ? 'lucky' : 'unlucky', +f1(Math.abs(r.luck))] : ['mid'];
    out[r.i] = say(QUIP, k, v);
  }
  return out;
}
const shown = P => P.find(p => p.wk === X.wk && X.wk) || P.at(-1), title = p => p.wk ? `Week ${p.wk} power rankings` : 'Preseason power rankings';
function powerPage() {
  const h = H(), all = power(); if (!all.length) return X.d ? F.empty('No rankings yet', 'They come out when the first week closes.') : oops('power rankings');
  const P = shown(all), say = quips(P), mine = P.rows.find(r => r.i === h.mine), stand = i => row(i).rank, now = P === all.at(-1), done = h.wk >= h.pstart || h.over;
  const li = r => `<li class="${r.i === h.mine ? 'mine' : ''}"><b class="lr-n">${r.n}</b>${move(r)}${mark(r.i, 38)}<div><a href="${link('team')}" data-flsee="${r.i}"><b>${nm(r.i)}</b></a> <small class="mute">${P.wk ? rec(r) : `${f1(r.s)} projected`}</small><p>${esc(say[r.i])}</p></div></li>`;
  const cols = P.wk ? `<div class="card flush scroll"><h2>Behind the rankings</h2><table class="nocut"><thead><tr><th>#</th><th class="l stk">Team</th><th>Power</th><th>Record</th><th>Against everyone</th><th>Last 3 weeks</th><th>Luck</th></tr></thead><tbody>${P.rows.map(r => `<tr class="${r.i === h.mine ? 'me' : ''}"><td>${r.n}</td><td class="l stk"><b>${nm(r.i)}</b></td><td><b>${Math.round(r.s)}</b></td><td>${rec(r)}</td><td>${Math.round(100 * r.all)}%</td><td>${f1(r.last3)}</td><td class="${r.luck > .5 ? 'good' : r.luck < -.5 ? 'bad' : ''}">${F.sgn(r.luck, 1)}</td></tr>`).join('')}</tbody></table><p class="note">Power is out of 100. Half is how often a team's scores would have won against everyone else in the league each week, 30% is its last three weeks, and 20% is its record. Luck is wins next to what the scoring earned.</p></div>` : '';
  const wks = all.filter(p => p.wk), top = [...new Set([h.mine, ...wks.at(-1)?.rows.slice(0, 3).map(r => r.i) || []].filter(i => i != null))].slice(0, 3);
  const chart = wks.length > 1 ? `<div class="card"><h2>Power by week</h2>${F.lineChart({ aria: 'Power score by week', x: wks.map(p => String(p.wk)), xName: 'Week', fmt: v => String(Math.round(v)), yMin: 0, yMax: 100, series: top.map(i => ({ name: T(i).name, vals: wks.map(p => Math.round(p.rows.find(r => r.i === i).s)) })), tipX: i => `Week ${wks[i].wk}` })}<p class="note">${h.mine != null ? 'Your team and the best of the rest.' : 'The top three teams now.'}</p></div>` : '';
  return `${bull(`<h2>${title(P)}</h2><p>${mine ? `You're <b>${F.ord(mine.n)}</b>${mine.d ? `, ${mine.d > 0 ? 'up' : 'down'} ${Math.abs(mine.d)}` : ''}${now && P.wk && !done ? `, and ${F.ord(stand(h.mine))} in the standings` : ''}. ` : ''}${P.wk ? 'These are about who\'s playing the best, not who has been handed an easy schedule.' : 'Nobody has played yet, so this is just the projected lineups. Real rankings start after week 1.'}${now && done ? ' The regular season is over, so these are final.' : ''}</p>${copyRow('power')}`)}
    <div class="card"><h2 class="vh" data-jnno>The rankings</h2><ol class="lr-l">${P.rows.map(li).join('')}</ol></div>${cols}${chart}`;
}

/* ---------- playoff odds ---------- */
function dice(s) { // evenly spread numbers from a seed (mulberry32), turned into a bell curve two at a time
  const u = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  let spare = null;
  return () => { if (spare != null) { const x = spare; spare = null; return x; } let a, b, r; do { a = 2 * u() - 1; b = 2 * u() - 1; r = a * a + b * b; } while (r >= 1 || !r); const m = Math.sqrt(-2 * Math.log(r) / r); spare = b * m; return a * m; };
}
/* The season played out from the start of week wk: {in, won: chances by team, games: [[a, b, chances if a wins, if b wins, ...]] for that week}.
   The first pair turns only that one result around, which is fair to everyone else's game. The second is every season where it went that way, which is where
   the two teams in it would really stand afterward, since a win also says something about how good a team is.
   The bracket works the way pair() and alive() do on the server: the best seed left plays the worst, and six teams means two byes. */
const late = wk => wk >= S.H.pstart;
function odds(wk, runs) {
  const k = `${wk}-${runs}`; if (X.runs.has(k)) return X.runs.get(k);
  const h = H(), n = h.teams.length, proj = X.d?.proj?.[wk]; if (!proj) return null;
  const W = new Float64Array(n), PF = new Float64Array(n), left = []; let played = 0;
  for (const g of h.games) if (g[3] === 'reg') {
    if (g[0] >= wk || !g[6]) { left.push(g); continue; }
    const [, a, b, , p, q] = g; PF[a] += p; PF[b] += q; if (p > q) W[a]++; else if (p < q) W[b]++; else { W[a] += .5; W[b] += .5; } if (a === 0 || b === 0) played++;
  }
  const mid = F.avg(proj), avg = played ? PF.reduce((t, x) => t + x, 0) / n / played : mid, size = avg / USUAL || 1, form = FORM * Math.min(1, played / 4);
  const base = proj.map((p, i) => avg + EDGE * (p - mid) + (played ? form * (PF[i] / played - avg) : 0)), z = dice(num(S.code) + wk), sd = WEEK * size;
  const made = new Float64Array(n), won = new Float64Array(n), now = left.filter(g => g[0] === wk).map(g => ({ g, p: 0, q: 0, n: [0, 0], if: [new Float64Array(n), new Float64Array(n)], in: [new Float64Array(n), new Float64Array(n)] })), flips = late(wk) ? 0 : Math.min(runs, FLIPS);
  const po = h.rules.po, done = late(wk), out = new Set(done ? h.games.filter(g => g[3] === 'po' && g[6] && g[0] < wk && g[2] != null).map(g => { const [, a, b, , p, q] = g; return p > q || p === q && T(a).seed < T(b).seed ? b : a; }) : []);
  const seeds = done ? h.teams.map((t, i) => i).filter(i => T(i).seed <= po).sort((a, b) => T(a).seed - T(b).seed) : null, ids = h.teams.map((_, i) => i), lvl = new Float64Array(n), w = new Float64Array(n), pf = new Float64Array(n);
  const top = () => ids.sort((a, b) => w[b] - w[a] || pf[b] - pf[a]).slice(0, po);
  for (let r = 0; r < runs; r++) {
    for (let i = 0; i < n; i++) { lvl[i] = base[i] + z() * UNSURE * size; w[i] = W[i]; pf[i] = PF[i]; }
    let m = 0;
    for (const g of left) {
      const a = g[1], b = g[2], p = lvl[a] + z() * sd, q = lvl[b] + z() * sd; pf[a] += p; pf[b] += q; w[p > q ? a : b]++;
      if (g[0] === wk) { now[m].p = p; now[m++].q = q; }
    }
    let field = done ? seeds : top();
    for (const i of field) made[i]++;
    for (const x of now) { const s = x.p > x.q ? 0 : 1; x.n[s]++; for (const i of field) x.if[s][i]++; }
    if (r < flips && runs === RUNS) for (const x of now) {
      const [, a, b] = x.g, { p, q } = x, s = p > q ? 0 : 1, d = q - p, k = s ? 1 : -1; for (const i of field) x.in[s][i]++;
      w[a] += k; w[b] -= k; pf[a] += d; pf[b] -= d; for (const i of top()) x.in[1 - s][i]++; w[a] -= k; w[b] += k; pf[a] -= d; pf[b] += d;
    }
    const place = new Map(field.map((i, s) => [i, s])); if (done) field = field.filter(i => !out.has(i));
    while (field.length > 1) {
      const c = field.length, bye = c === 6 ? 2 : 0, on = field.slice(0, bye);
      for (let j = 0; j < (c - bye) / 2; j++) { const a = field[bye + j], b = field[c - 1 - j]; on.push(lvl[a] + z() * sd >= lvl[b] + z() * sd ? a : b); }
      field = on.sort((a, b) => place.get(a) - place.get(b));
    }
    won[field[0]]++;
  }
  const share = (xs, of) => Array.from(xs, x => x / of), res = { in: share(made, runs), won: share(won, runs), games: now.map(x => [x.g[1], x.g[2], share(x.in[0], flips), share(x.in[1], flips), share(x.if[0], x.n[0]), share(x.if[1], x.n[1])]) };
  X.runs.set(k, res); return res;
}
// Settled for good? Only from wins, so it never says so too soon: a tie in the standings could still go either way
function fate(i) {
  const h = H(), po = h.rules.po, n = h.teams.length; if (po >= n) return 'in';
  if (h.wk >= h.pstart || h.over) return T(i).seed <= po ? 'in' : 'out';
  const w = j => row(j).w + row(j).t / 2, most = j => w(j) + h.games.filter(g => g[3] === 'reg' && !g[6] && (g[1] === j || g[2] === j)).length, rest = h.teams.map((_, j) => j).filter(j => j !== i);
  return rest.filter(j => most(j) >= w(i)).length < po ? 'in' : rest.filter(j => w(j) > most(i)).length >= po ? 'out' : '';
}
const beaten = i => { const h = H(); return h.wk >= h.pstart && (T(i).seed > h.rules.po || h.games.some(g => g[3] === 'po' && g[6] && g[2] != null && (g[1] === i || g[2] === i) && (g[1] === i ? g[4] < g[5] || g[4] === g[5] && T(i).seed > T(g[2]).seed : g[5] < g[4] || g[4] === g[5] && T(i).seed > T(g[1]).seed))); };
const pct = p => p >= .995 ? '>99%' : p < .005 ? '<1%' : `${Math.round(100 * p)}%`, chance = (i, p) => ({ in: 'Clinched', out: 'Out' })[fate(i)] || pct(p);
const before = () => { const h = H(), ws = Object.keys(X.d?.proj || {}).map(Number).filter(w => w < h.wk && w < h.pstart); return ws.length && h.wk <= h.pstart ? odds(Math.max(...ws), RUNS) : null; };
const pts = d => { const n = Math.round(100 * Math.abs(d)); return `${n} ${n === 1 ? 'point' : 'points'}`; };
const shift = d => Math.abs(d) < .005 ? '<span class="mute">–</span>' : `<b class="${d > 0 ? 'good' : 'bad'}">${d > 0 ? '▲' : '▼'}${Math.round(100 * Math.abs(d))}<span class="vh"> ${pts(d).split(' ')[1]} ${d > 0 ? 'up' : 'down'}</span></b>`;
function rooting(i, O) {
  const h = H(), you = i === h.mine, set = fate(i), whose = you ? 'your' : 'their', g = O.games.find(x => x[0] === i || x[1] === i), rest = O.games.filter(x => x !== g);
  if (set) return `<div class="card"><h2>Who to root for in week ${h.wk}</h2><p>${set === 'in' ? `${you ? 'You\'ve' : `<b>${nm(i)}</b> has`} clinched a playoff spot, so root for whoever you like. The rest is about seeding.` : `${you ? 'You\'re' : `<b>${nm(i)}</b> is`} out of the playoff race, so root for chaos.`}</p></div>`;
  const rows = rest.map(([a, b, x, y]) => x[i] >= y[i] ? [a, b, x[i], y[i]] : [b, a, y[i], x[i]]).sort((p, q) => q[2] - q[3] - (p[2] - p[3])), big = rows.filter(r => r[2] - r[3] >= .01), meh = rows.filter(r => r[2] - r[3] < .01);
  const own = g && (g[0] === i ? [g[1], g[4][i], g[5][i]] : [g[0], g[5][i], g[4][i]]);
  return `<div class="card"><h2>Who to root for in week ${h.wk}</h2>${own ? `<p class="lr-own">${you ? 'Yourself, first of all' : `<b>${nm(i)}</b>, first of all`}. ${pct(own[1]) === pct(own[2]) ? `Win or lose against <b>${nm(own[0])}</b>, ${whose} chance is <b>${pct(own[1])}</b>.` : `Beat <b>${nm(own[0])}</b>, and ${whose} chance is <b>${pct(own[1])}</b>. Lose, and it's <b>${pct(own[2])}</b>.`}</p>` : ''}
    ${big.length ? `<ul class="lr-root">${big.map(([a, b, x, y]) => `<li><div>${mark(a, 30)}<span><b>${nm(a)}</b> <small class="mute">over ${nm(b)}</small></span></div><small>${pct(x)} if they win, ${pct(y)} if they don't</small></li>`).join('')}</ul>` : ''}${meh.length ? `<p class="note">${big.length ? 'The other' : 'The'} ${meh.length === 1 ? 'matchup doesn\'t' : 'matchups don\'t'} move ${whose} chance by much: ${meh.map(([a, b]) => `${nm(a)} vs. ${nm(b)}`).join(', ').replace(/, ([^,]*)$/, meh.length > 2 ? ', and $1' : ' and $1')}.</p>` : ''}</div>`;
}
function oddsPage() {
  const h = H(); if (h.over) return h.champ == null ? F.empty('No playoffs this season', 'The draft finished too late in the year.') : F.empty('The season is over', `${nm(h.champ)} won it all, whatever the odds said.`);
  if (!X.d) return oops('playoff odds');
  const O = odds(h.wk, RUNS); if (!O) return oops('playoff odds');
  const po = h.wk >= h.pstart, was = before(), i = seen(), you = i === h.mine, rows = h.teams.map((_, k) => k).sort((a, b) => (po ? O.won[b] - O.won[a] : (fate(b) === 'in') - (fate(a) === 'in') || O.in[b] - O.in[a] || O.won[b] - O.won[a]) || row(a).rank - row(b).rank);
  const d = was && O.in[i] - was.in[i], who = you ? 'Your' : `${nm(i)}'s`, set = fate(i);
  const say = po ? set === 'out' ? `${you ? 'You' : nm(i)} missed the playoffs.` : beaten(i) ? `${you ? 'You\'re' : `${nm(i)} is`} out of the running for the title.` : `${who} chance to win the title.`
    : set === 'in' ? `${you ? 'You\'re' : `${nm(i)} is`} in the playoffs, with a ${pct(O.won[i])} chance to win the title.` : set === 'out' ? 'No way in this season, even by winning out.' : `${who} chance to make the playoffs${d == null || Math.abs(d) < .005 ? '' : `, ${d > 0 ? 'up' : 'down'} ${pts(d)} from last week`}. The chance to win it all is ${pct(O.won[i])}.`;
  const bigN = po ? set === 'out' || beaten(i) ? 'Out' : pct(O.won[i]) : chance(i, O.in[i]), bar = (p, t) => `<td class="lr-t"><span class="lr-b" data-s="--w:${Math.round(100 * p)}%"></span><b>${t}</b></td>`;
  const wks = Object.keys(X.d.proj).map(Number).filter(w => w <= h.wk && w <= h.pstart).sort((a, b) => a - b), trend = wks.length > 2 ? wks.map(w => Math.round(100 * (w >= h.wk - 1 ? odds(w, RUNS) : odds(w, QUICK)).in[i])) : null;
  return `<div class="card lr-me">${mark(i, 64)}<div><b class="lr-big">${bigN}</b><p>${say}</p></div></div>${po ? '' : rooting(i, O)}
    <div class="card flush scroll"><h2>${po ? 'Who wins the title' : 'Every team\'s chances'}</h2><table class="nocut"><thead><tr><th class="l stk">Team</th>${po ? '<th>Seed</th>' : `<th class="ph-x">Record</th><th class="l">Make the playoffs</th>${was ? '<th>Change</th>' : ''}`}<th${po ? ' class="l"' : ''}>Win the title</th></tr></thead><tbody>${rows.filter(k => !po || fate(k) === 'in').map(k => `<tr class="${k === h.mine ? 'me' : ''}"><td class="l stk"><a href="${link('team')}" data-flsee="${k}">${mark(k)} <b>${nm(k)}</b></a></td>${po ? `<td>${T(k).seed}</td>${bar(O.won[k], beaten(k) ? 'Out' : pct(O.won[k]))}` : `<td class="ph-x">${rec(row(k))}</td>${bar(fate(k) === 'in' ? 1 : fate(k) === 'out' ? 0 : O.in[k], chance(k, O.in[k]))}${was ? `<td>${shift(O.in[k] - was.in[k])}</td>` : ''}<td>${fate(k) === 'out' ? 'Out' : pct(O.won[k])}</td>`}</tr>`).join('')}</tbody></table>
    <p class="note">Fumbull plays out the rest of the season ${RUNS.toLocaleString('en-US')} times, from your league's real schedule, each team's projected lineup, and its points so far. The odds update when a week closes, so they don't move during games.</p></div>
    ${trend ? `<div class="card"><h2>${you ? 'Your' : `${nm(i)}'s`} playoff chance by week</h2>${F.lineChart({ aria: 'Chance to make the playoffs, week by week', x: wks.map(w => w === h.pstart ? 'End' : String(w)), xName: 'Going into week', fmt: v => `${v}%`, yMin: 0, yMax: 100, series: [{ name: T(i).name, vals: trend }], tipX: k => wks[k] === h.pstart ? 'After the regular season' : `Going into week ${wks[k]}` })}</div>` : ''}`;
}

/* ---------- on league home ---------- */
function homeCard() {
  const h = H(), i = h.mine; if (i == null || h.over || !X.d) return '';
  const wrap = (t, ...go) => `<div class="card fl-note fl-row"><p>${t}</p><div class="controls bb-acts nofilt">${go.map(([to, l]) => `<a class="btn" href="${link(to)}">${l}</a>`).join('')}</div></div>`;
  if (!h.games.some(g => g[6])) { const G = X.d.grades, t = G?.teams[i]; return t?.g ? wrap(`${letter(t.g)} <b>The Bull graded your draft.</b> ${esc(roastOf(G)[i])}`, ['grades', 'See every grade']) : ''; }
  if (h.wk > h.pstart) return '';
  const P = power().at(-1), r = P.rows.find(x => x.i === i), O = odds(h.wk, RUNS), set = fate(i); if (!P.wk) return '';
  return wrap(`You're <b>${F.ord(r.n)}</b> in the Bull's power rankings${r.d ? `, ${r.d > 0 ? 'up' : 'down'} ${Math.abs(r.d)}` : ''}. ${set === 'in' ? 'You\'ve clinched a playoff spot.' : set === 'out' ? 'You\'re out of the playoff race.' : O ? `Your chance to make the playoffs is <b>${pct(O.in[i])}</b>.` : ''}`, ['power', 'Power rankings'], ['odds', 'Playoff odds']);
}

/* ---------- filters and events ---------- */
function filters(tab) {
  if (tab === 'odds' && X.d && !H().over) return F.select('id="fl-lr-team"', 'Team', H().table.map(r => [r.i, T(r.i).name]), seen());
  const P = tab === 'power' ? power() : []; return P.length > 1 ? F.select('id="fl-lr-wk"', 'Week', [...P].reverse().filter(p => p.wk).map(p => [p.wk, `Week ${p.wk}`]), shown(P).wk) : '';
}
document.addEventListener('change', e => { const x = e.target; if (!S.H || !/^fl-lr-/.test(x.id)) return; X[x.id === 'fl-lr-team' ? 'see' : 'wk'] = +x.value; K.redraw(); });
document.addEventListener('click', async e => {
  const b = e.target.closest?.('[data-lrcopy]'); if (!b || !S.H || !X.d) return;
  let t;
  if (b.dataset.lrcopy === 'grades') { const G = X.d.grades, say = roastOf(G); t = `The Bull grades the draft\n${order(G).map(x => `\n${x.g}  ${T(x.i).name}: ${say[x.i]}`).join('')}`; }
  else { const P = shown(power()), say = quips(P); t = `${title(P)}\n${P.rows.map(r => `\n${r.n}. ${T(r.i).name}${r.d ? ` (${r.d > 0 ? '▲' : '▼'}${Math.abs(r.d)})` : ''}: ${say[r.i]}`).join('')}`; }
  b.textContent = await (navigator.clipboard?.writeText(t) || Promise.reject()).then(() => 'Copied', () => 'Couldn\'t copy');
});
return { bull, need, grades, power: powerPage, odds: oddsPage, homeCard, filters };
};
}
