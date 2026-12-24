/* Best ball leagues and the draft room (#bestball, and #bestball-<code> for one league). Once a league has scores, that page is
   the season overview, #bestball-<code>-week is the newest week's lineups, and #bestball-<code>-w3 is week 3's.
   - You draft once, and your best lineup counts by itself every week: no waivers, trades, or lineups to set.
   - #bestball-<code>-sheet is your cheat sheet for the draft (leaguelists.js). places() has the order it makes.
   - The accounts server (/api/bestball) keeps the league, the draft order, the clock, and everyone's queue. While a league
     is on screen this page asks for changes every second or two (sending the version it has, so most answers are tiny).
   - After the draft, bestball/scores has the standings, and either every week at once or one week's lineups, worked out on the
     server. S.sc holds them, and overview() or weekPage() draws them; it's asked again every 30 seconds during games. Practice leagues show a replay of last season.
   - Players and projections come from data/bestball.json (scripts/build_bestball.py). ROUNDS, CLOCKS, and the usual
     lineup and points match the server's BB_ settings. Each league can change its lineup and points (L.cfg), and
     bestball/ranks has the player order and projections that go with them (S.ranks).
   - Leagues made before August 1 are practice ones, where bots can fill empty seats.
   - A keeper or dynasty league that has carried over (L.carry) drafts from L.seq, which has every pick as [round, column, team], so traded picks
     and the ones keepers cost are already worked out. L.kept is who was on a team before the draft.
   - Full leagues (leagues.js) use the same lobby and draft room at #league-<code>, through F.draftRoom. L.kind is 'full' there, and
     once they've drafted, leagues.js draws everything. */
{
const F = window.Fumbull, { esc } = F, A = F.account;
const SIZES = [4, 6, 8, 10, 12, 14], ROUNDS = Array.from({ length: 21 }, (_, i) => i + 10), // best ball stops at 20
   SCORING = [['ppr', 'PPR'], ['half', 'Half PPR'], ['std', 'Standard']];
const CLOCKS = [[30, '30 seconds'], [60, '1 minute'], [90, '90 seconds'], [120, '2 minutes'], [3600, '1 hour (slow draft)'], [14400, '4 hours (slow draft)'], [28800, '8 hours (slow draft)'], [86400, '24 hours (slow draft)']];
const POS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'], FLEX = ['RB', 'WR', 'TE'], SPOTS = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'SFLEX', 'K', 'DEF'];
const LABEL = { DEF: 'D/ST', SFLEX: 'SF' }, lab = p => LABEL[p] || p;
const SLOTS = { QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 1, SFLEX: 0, K: 0, DEF: 0 }, MOST = { QB: 2, RB: 4, WR: 5, TE: 3, FLEX: 4, SFLEX: 2, K: 2, DEF: 2 };
const FULL = { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 1, SFLEX: 0, K: 1, DEF: 1 };
const { SFLEX: _, ...LINE } = FULL, FULLUPS = [['usual', 'Standard', LINE], ['nokd', 'No kicker or defense', { ...LINE, WR: 3, K: 0, DEF: 0 }]]; // superflex has its own menu in a full league, so these leave it alone
const LINEUPS = [['usual', 'Best ball', SLOTS], ['kd', 'With a kicker and defense', { ...SLOTS, K: 1, DEF: 1 }], ['sf', 'Superflex', { ...SLOTS, SFLEX: 1 }]];
const SPOTNAME = { QB: 'Quarterbacks', RB: 'Running backs', WR: 'Receivers', TE: 'Tight ends', FLEX: 'Flex (RB, WR, or TE)', SFLEX: 'Superflex (adds QB)', K: 'Kickers', DEF: 'Team defenses' };
const REC = { ppr: 1, half: 0.5, std: 0 }, PTS = { pyd: 0.04, ptd: 4, int: -2, ryd: 0.1, rtd: 6, rec: 1, recte: 0, reyd: 0.1, retd: 6, sttd: 6, two: 2, fl: -2, fg: 3, fg40: 4, fg50: 5, fgmiss: -1, xp: 1, xpmiss: -1, dsk: 1, dint: 2, fr: 2, sfty: 2, blk: 2, dtd: 6 };
const PTNAME = { pyd: 'Passing yard', ptd: 'Passing touchdown', int: 'Interception thrown', ryd: 'Rushing yard', rtd: 'Rushing touchdown', rec: 'Catch', recte: 'Extra per TE catch', reyd: 'Receiving yard', retd: 'Receiving touchdown', sttd: 'Return touchdown', two: '2-point conversion', fl: 'Lost fumble',
  fg: 'Field goal under 40', fg40: 'Field goal, 40 to 49', fg50: 'Field goal, 50 or more', fgmiss: 'Missed field goal', xp: 'Extra point', xpmiss: 'Missed extra point', dsk: 'Sack', dint: 'Interception', fr: 'Fumble recovery', sfty: 'Safety', blk: 'Blocked kick', dtd: 'Defensive touchdown' };
const PTGROUPS = [['Offense', Object.keys(PTS).slice(0, 12)], ['Kickers', Object.keys(PTS).slice(12, 18)], ['Team defenses', Object.keys(PTS).slice(18)]];
const NEW = { size: 12, rounds: 18, scoring: 'ppr', clock: 60 }, NEWFULL = { size: 10, rounds: 15, scoring: 'ppr', clock: 60, kind: 'full', cfg: { slots: FULL, pts: PTS } };
const isFull = L => L?.kind === 'full', lineups = v => isFull(v) ? FULLUPS : LINEUPS, homeOf = L => isFull(L) ? 'leagues' : 'bestball', pageOf = L => (isFull(L) ? 'league-' : 'bestball-') + L.code;
const S = { pool: null, P: {}, L: null, code: '', who: null, err: '', msg: '', mine: null, tried: false, busy: null, sure: '', pos: 'ALL', q: '', see: null, end: 0, sending: false, big: false, heir: 0, show: 25, ranks: null, cust: false, sc: null, wk: null, cells: 'pts', drafted: false, ord: '' };
const route = F.page;
const codeNow = () => (/^(?:bestball|league)-([A-Z0-9]{6,12})(-[a-z0-9]+)?$/i.exec(route()) || [])[1]?.toUpperCase() || '';
const onSheet = () => /-sheet$/i.test(route());
// What the page needs from bestball/scores: 'all' for the overview, '' for the newest week, or a week's number
const viewNow = () => { const m = /-w(eek|\d{1,2})$/i.exec(route()); return !m ? 'all' : /eek/i.test(m[1]) ? '' : String(+m[1]); };
const fresh = () => { S.sc = null; S.wk = null; S.drafted = false; S.L = null; S.code = ''; S.tried = false; S.see = null; }; // tried = false: the list of your leagues loads again the next time it's needed
const name = () => A.me?.user?.name || '';
const who = t => esc([t.user, t.co].filter(Boolean).join(' and ')); // a team's manager, and its co-manager if it has one

/* ---------- loading ---------- */
const poolLoad = () => F.getJSON('bestball.json').then(j => { S.pool = j || { players: [] }; S.P = Object.fromEntries([...S.pool.players, ...S.pool.more || []].map(([id, nm, pos, team, age, proj, rank]) => [id, { id, name: nm, pos, team, age, proj, rank }])); });
function take(L) { S.L = L; S.code = L.code; clock(L.left); }
// The league's own player order and projections. Asked for again only when its lineup or points change
const isDyn = L => L?.rules?.type === 'dynasty', rankKey = L => L.cfg ? L.code + JSON.stringify(L.cfg) + isDyn(L) : '';
async function loadRanks(L) {
  const key = rankKey(L); if (!key || S.ranks?.key === key) return;
  try { const r = await A.api('bestball/ranks?code=' + L.code); S.ranks = { key, by: Object.fromEntries(r.players.map(([id, p], i) => [id, { n: i + 1, p }])) }; } catch { /* the usual order stands in */ }
}
const clock = left => { S.end = left == null ? 0 : performance.now() + left * 1000; };
// The server sends a "your turn" alert unless one of your draft rooms is in view (push.js)
const eyes = () => document.hidden ? '&away=1' : '';
async function loadLeague(code) {
  try { const L = await A.api(`bestball/draft?code=${code}${eyes()}`); await loadRanks(L); take(L); S.err = ''; }
  catch (e) { if (S.code !== code || e.code === 404) S.L = null; S.err = e.code === 404 && e.message === 'not found' ? 'Best ball isn\'t on yet. Check back soon.' : e.message; }
  if (S.L?.st === 'done' && !isFull(S.L)) await loadView(code);
  S.code = code; S.who = name();
}
// Keeps what's on screen if the server doesn't answer. True when there's something new to draw
async function loadScores(code) {
  const wk = S.wk ??= viewNow(), was = S.sc;
  try {
    const r = await A.api(`bestball/scores?code=${code}${wk ? '&wk=' + wk : ''}${was?.at ? `&key=${was.key}&at=${was.at}` : ''}`);
    if (S.wk !== wk || !r.rows) return false;
    S.sc = r; return true;
  } catch { return false; }
}
async function loadView(code) { S.wk = viewNow(); if (!await loadScores(code) && S.sc && (S.sc.at === 'all') !== (S.wk === 'all')) { S.sc = null; S.msg = 'The scores didn\'t load. Refresh the page to try again.'; } }
// Your leagues, both kinds. The Best ball and Full season tabs and Fumbull Fantasy's home page (leagues.js) all read this one list.
async function loadMine() {
  S.who = name();
  [S.mine, S.full] = S.who ? await Promise.all(['bestball/mine', 'full/mine'].map(p => A.api(p).catch(() => null))) : [{ leagues: [] }, null];
  S.tried = true;
}
const HUBS = ['bestball', 'leagues', ...F.fantasy ? ['home'] : []];
const mineStale = () => !S.tried || S.who !== name();
function need() {
  const code = codeNow(), w = [];
  if (!S.pool) w.push(poolLoad());
  if (A.me === undefined) w.push(A.ensure());
  const go = () => { const again = code ? S.code !== code || S.who !== name() : mineStale();
    if (again || code && S.L?.st === 'done' && !isFull(S.L) && S.wk !== viewNow()) return S.busy ||= (!code ? loadMine() : again ? loadLeague(code) : loadView(code)).finally(() => { S.busy = null; }); };
  if (w.length) return Promise.all(w).then(go);
  return go() || null;
}
// While someone is using a dropdown or the filters, news from the server is drawn around them: replacing an open
// dropdown closes it. Returns false when the page has to be redrawn whole.
function around(a) {
  const view = document.getElementById('view'), side = a?.closest?.('.sidef, .controls.nofilt'), old = view.querySelector('.sec:not(.bb-top) .stack');
  if (!old || !view.contains(a) || !side && a.tagName !== 'SELECT') return false;
  const t = document.createElement('template'); t.innerHTML = leagueView(S.code);
  const now = t.content.querySelector('.sec:not(.bb-top) .stack'), tops = [view, t.content].map(x => x.querySelector('.bb-top'));
  if (!now || !tops[0] !== !tops[1]) return false;
  const card = side ? null : [...old.children].find(x => x.contains(a)), twin = card && [...now.children].find(x => a.id && x.querySelector('#' + a.id));
  if (!side && !twin) return false;
  view.querySelector('.hero').replaceWith(t.content.querySelector('.hero'));
  tops[0]?.replaceWith(tops[1]);
  const ros = [view, t.content].map(x => x.querySelector('.bb-side')); if (ros[0] && ros[1]) ros[0].replaceWith(ros[1]);
  if (!card) old.replaceChildren(...now.children);
  else {
    const kids = [...now.children], i = kids.indexOf(twin);
    [...old.children].forEach(x => x !== card && x.remove());
    card.before(...kids.slice(0, i)); card.after(...kids.slice(i + 1));
  }
  return true;
}
// Redraw without losing the search box, or the place in a long list. news: it came from the server, not from a tap here
function redraw(news) {
  if (!/^(bestball|league-)/.test(route()) || news && (offseason(S.L) || F.leagueLists.hold())) return; // leagues.js keeps an offseason page up to date
  const a = document.activeElement, id = a?.id && document.getElementById('view').contains(a) ? a.id : '', sel = id && 'selectionStart' in a && a.type !== 'number' ? [a.selectionStart, a.selectionEnd] : null;
  const typed = id && a.matches('input:not([type=search])') ? a.value : null, at = [...document.querySelectorAll('#view .scroll')].map(x => [x.scrollLeft, x.scrollTop]), bd = boardAt(), kept = [...document.querySelectorAll('#view form[id^="bb-"] [name]')].filter(x => x.tagName === 'SELECT' ? !x.selectedOptions[0]?.defaultSelected : x.value !== x.defaultValue).map(x => [x.form.id, x.name, x.value]);
  const cols = !!document.querySelector('.bb-av > .cp[open], .sth-cp .cp[open]'), stay = news && around(a);
  if (!stay) F.route(true);
  if (cols) setTimeout(() => { const d = document.querySelector('.bb-av > .cp, .sth-cp .cp'); if (d) d.open = true; }, 60); // the Columns menu too, once colpick.js has made it again
  document.querySelectorAll('#view .scroll').forEach((x, i) => { if (at[i]) [x.scrollLeft, x.scrollTop] = at[i]; });
  kept.forEach(([f, n, v]) => { const x = document.getElementById(f)?.elements[n]; if (x) x.value = v; });
  document.querySelectorAll('[data-bbcust]').forEach(x => countUp(x.closest('form')));
  boardTo(bd); pin();
  if (stay) return;
  const b = id && document.getElementById(id); if (!b) return;
  if (typed != null) b.value = typed;
  b.focus({ preventScroll: true }); if (sel) try { b.setSelectionRange(...sel); } catch { /* not a text box */ }
}

// The board follows the draft: it moves to the pick on the clock, unless someone has scrolled away to look around
const inView = (box, c) => { const a = box.getBoundingClientRect(), b = c.getBoundingClientRect(); return b.left >= a.left - 1 && b.right <= a.right + 1 && b.top >= a.top - 1 && b.bottom <= a.bottom + 1; };
const boardAt = () => { const x = document.querySelector('.bbd-s'), c = x?.querySelector('.bbd-now'); return x && { left: x.scrollLeft, top: x.scrollTop, follow: !c || inView(x, c), big: !!x.closest('.bbd-big') }; };
// The board stops a screenful past the round being drafted. Rounds nobody has reached would only catch the page's own
// scrolling and carry the current round out of view; full screen shows every round.
function trim() {
  const x = document.querySelector('.bbd-s'), c = x?.querySelector('.bbd-now'); if (!c || S.big) return;
  const rows = [...x.querySelectorAll('.bbd-g>[role=row]')].slice(1), cur = rows.indexOf(c.parentElement), y = x.scrollTop;
  x.style.maxHeight = '';
  const head = x.querySelector('.bbd-t').offsetHeight, step = c.offsetHeight + (parseFloat(getComputedStyle(c.closest('.bbd-g')).rowGap) || 0), edge = x.offsetHeight - x.clientHeight;
  const fit = Math.max(2, Math.floor((parseFloat(getComputedStyle(x).maxHeight) - head - edge) / step));
  x.style.maxHeight = head + fit * step + edge + 'px';
  rows.forEach((r, i) => { r.hidden = i >= Math.max(fit, cur + fit - 1); });
  x.scrollTop = y; // measuring the full height can move it
}
function boardTo(was) {
  trim();
  const x = document.querySelector('.bbd-s'), c = x?.querySelector('.bbd-now'); if (!x) return;
  x.dataset.set = 1;
  if (was) { x.scrollLeft = was.left; x.scrollTop = was.top; }
  if (!c || was && !was.follow && was.big === S.big) return;
  const a = x.getBoundingClientRect(), b = c.getBoundingClientRect(), round = x.querySelector('.bbd-rd').offsetWidth, head = x.querySelector('.bbd-t').offsetHeight;
  if (b.left < a.left + round || b.right > a.right) x.scrollLeft += b.left - a.left - (a.width + round - b.width) / 2;
  if (b.top < a.top + head || b.bottom + b.height > a.bottom) x.scrollTop += b.top - a.top - head - b.height - 2 * (parseFloat(getComputedStyle(c.closest('.bbd-g')).rowGap) || 0);
}

/* ---------- shared pieces ---------- */
const ix = L => Math.max(0, SCORING.findIndex(x => x[0] === L.scoring));
const offseason = L => !!L?.carry && L.st === 'open';
const totalOf = L => L.seq ? L.seq.length : L.size * L.rounds;
const roundsOf = L => L.seq ? 1 + Math.max(...L.seq.map(x => x[0]), ...L.kept.map(k => k[5] ?? 0)) : L.rounds;
const snakes = (L, rd) => rd % 2 && !(L.seq && isDyn(L)); // whether a round runs backwards
// One spot on the board: {i: which pick it is, own: who has it}, or {own, kept} when a keeper cost it
function spotAt(L, rd, col) {
  if (!L.seq) return { i: rd * L.size + (rd % 2 ? L.size - 1 - col : col), own: col };
  L.at ||= new Map([...L.seq.map(([a, b, own], i) => [a * 100 + b, { i, own }]), ...L.kept.filter(k => k[5] != null).map(k => [k[5] * 100 + k[6], { i: -1, own: k[0], kept: k.slice(0, 5) }])]);
  return L.at.get(rd * 100 + col) || { i: -1, own: col };
}
const goneOf = L => new Set([...L.picks.map(p => p[1]), ...(L.kept || []).map(k => k[1])]);
const slotOf = (L, n) => { if (L.seq) return L.seq[n]?.[2]; const rd = Math.floor(n / L.size), k = n % L.size; return rd % 2 ? L.size - 1 - k : k; };
const spotNo = (L, rd, col) => `${rd + 1}.${String((snakes(L, rd) ? L.size - 1 - col : col) + 1).padStart(2, '0')}`;
const pickNo = (L, n) => L.seq ? spotNo(L, ...L.seq[n]) : `${Math.floor(n / L.size) + 1}.${String(n % L.size + 1).padStart(2, '0')}`;
const label = (list, v) => (list.find(x => String(x[0]) === String(v)) || [])[1] || v;
const hms = s => s >= 3600 ? `${Math.floor(s / 3600)}h ${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}m` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const leftNow = () => Math.max(0, Math.ceil((S.end - performance.now()) / 1000));
const pl = (id, nm) => F.D.P[id] ? F.pLink(F.D.P[id]) : esc(nm);
const keptOf = (L, t) => (L.kept || []).filter(k => k[0] === t).map(k => ({ n: -1, t, id: k[1], name: k[2], pos: k[3], nfl: k[4], kept: true }));
const picksOf = (L, t) => [...keptOf(L, t), ...draftedBy(L, t)], draftedBy = (L, t) => L.picks.map((p, n) => ({ n, t: p[0], id: p[1], name: p[2], pos: p[3], nfl: p[4], auto: p[5] })).filter(p => p.t === t);
const mineRanks = L => S.ranks && S.ranks.key === rankKey(L) ? S.ranks.by : null;
const proj = (L, id) => { const by = mineRanks(L); return (by ? by[id]?.p : S.P[id]?.proj[ix(L)]) || 0; };
const rankOf = (L, p) => { const by = mineRanks(L); return by ? by[p.id]?.n : p.rank[ix(L)]; };
// Your team's order for the draft: {list: every player's id, at: Map of id to place, own: whether you've changed it}. Your cheat sheet's players
// come first, then the rest in the league's rankings, as in order() in accounts/league_lists.py
let placed = null;
function places(L) {
  const sh = L.sheet || { ids: [], skip: [] }, by = mineRanks(L), k = L.code + L.scoring;
  if (placed?.sh === sh && placed.by === by && placed.pool === S.pool && placed.k === k) return placed;
  const ok = new Set(posOf(L)), rest = Object.values(S.P).filter(p => ok.has(p.pos) && rankOf(L, p)).sort((a, b) => rankOf(L, a) - rankOf(L, b)).map(p => p.id), can = new Set(rest), top = new Set(sh.ids.filter(id => can.has(id)));
  const list = [...top, ...rest.filter(id => !top.has(id))];
  return (placed = { sh, by, k, pool: S.pool, list, at: new Map(list.map((id, i) => [id, i + 1])), own: !!top.size });
}
const bySheet = L => places(L).own && S.ord !== 'rank', placeIn = (L, p) => bySheet(L) ? places(L).at.get(p.id) : rankOf(L, p);
// Weeks off. Before the NFL releases the league's own season (May), these are the last schedule's, and say so.
const byeOf = team => S.pool?.bye?.[1][team];
const byeName = L => S.pool?.bye?.[0] === L.season ? 'bye' : `${S.pool?.bye?.[0]} bye`;
const byeNote = L => !S.pool?.bye || S.pool.bye[0] === L.season ? '' : `Bye weeks are from the ${S.pool.bye[0]} schedule until the NFL releases the ${L.season} one in May.`;
const slotsOf = L => L.cfg?.slots || SLOTS;
const lineupOf = L => SPOTS.flatMap(s => Array(slotsOf(L)[s]).fill(s));
const canStart = (sl, p) => !!(sl[p] || FLEX.includes(p) && sl.FLEX || !['K', 'DEF'].includes(p) && sl.SFLEX);
const posOf = L => POS.filter(p => canStart(slotsOf(L), p));
const spotTakes = (s, p) => s === 'FLEX' ? FLEX.includes(p) : s === 'SFLEX' ? !['K', 'DEF'].includes(p) : s === p;
const slotText = sl => SPOTS.filter(s => sl[s]).map(s => `${sl[s] > 1 ? sl[s] + ' ' : ''}${s === 'SFLEX' ? 'superflex' : s === 'FLEX' ? 'flex' : lab(s)}`).join(', ');
// What a league scores differently from its usual PPR, half PPR, or standard points
const ptsText = L => Object.keys(PTS).filter(k => L.cfg && L.cfg.pts[k] !== (k === 'rec' ? REC[L.scoring] : PTS[k])).map(k => `${PTNAME[k].toLowerCase()} ${L.cfg.pts[k]}`).join(', ');
const rules = L => `${KINDS[L.rules?.type] ? `${KINDS[L.rules.type]}, ` : ''}${L.size} teams, ${L.seq || offseason(L) ? `rosters of ${L.rounds}, ${isDyn(L) ? L.rules.rookie : L.rounds} rounds` : `${L.rounds} rounds`}, ${ptsText(L) ? 'custom' : label(SCORING, L.scoring)} scoring, ${label(CLOCKS, L.clock).replace(' (slow draft)', '')} a pick`;
const fields = v => `${F.select('id="bb-size" name="size"', 'Teams', (v.carry ? [v.size] : SIZES).map(n => [n, n]), v.size)}${F.select('id="bb-rounds" name="rounds"', isFull(v) ? 'Roster size' : 'Rounds', ROUNDS.filter(n => (n <= 20 || isFull(v)) && !(v.carry && n < v.rounds)).map(n => [n, n]), v.rounds)}${F.select('id="bb-scoring" name="scoring"', 'Scoring', SCORING, v.scoring)}${F.select('id="bb-clock" name="clock"', 'Time per pick', CLOCKS, v.clock)}`;
const same = (a, b) => Object.keys(b).every(k => a[k] === b[k]);
// The part of the form that changes a league's lineup and points
function custom(v) {
  const sl = v.cfg?.slots || SLOTS, pts = v.cfg?.pts || PTS, pre = lineups(v).find(x => same(sl, x[2]))?.[0] || 'own';
  return `${F.select('id="bb-lineup" name="lineup"', 'Lineup', [...lineups(v).map(x => [x[0], x[1]]), ['own', 'Custom']], pre)}<details class="bb-cust" data-bbcust ${S.cust ? 'open' : ''}><summary>Customize lineup and points</summary>
    <h3>Starters each week</h3><div class="bb-grid">${SPOTS.map(s => F.select(`id="bb-s-${s}" name="s-${s}"`, SPOTNAME[s], Array.from({ length: MOST[s] + 1 }, (_, n) => [n, n]), sl[s])).join('')}</div><p class="note" data-bbcount role="status"></p>
    ${PTGROUPS.map(([h, ks]) => `<h3>${h === 'Offense' ? 'Points for offense' : h === 'Kickers' ? 'Points for kickers' : 'Points for team defenses'}</h3><div class="bb-grid">${ks.map(k => `<label class="small">${PTNAME[k]} <input id="bb-p-${k}" name="p-${k}" type="number" step="any" min="-20" max="20" required value="${pts[k]}"></label>`).join('')}</div>`).join('')}
    <p class="note">Defenses also get points for the score they allow: 10 for a shutout, 7 for 1 to 6, 4 for 7 to 13, 1 for 14 to 20, 0 for 21 to 27, -1 for 28 to 34, and -4 for 35 or more. A 2-point conversion, a field goal's distance, a safety, and a blocked kick count the morning after the game.</p></details>`;
}
// The count of starters under the form's lineup, and the lineup menu kept in step with it
function countUp(f) {
  if (!f?.elements.lineup) return;
  const sl = Object.fromEntries(SPOTS.map(s => [s, +f.elements['s-' + s].value])), n = SPOTS.reduce((t, s) => t + sl[s], 0), rounds = +f.elements.rounds.value;
  f.elements.lineup.value = (f.elements.waivers ? FULLUPS : LINEUPS).find(x => same(sl, x[2]))?.[0] || 'own';
  if (f.elements.sf) f.elements.sf.value = sl.SFLEX ? 1 : 0;
  f.querySelector('[data-bbcount]').textContent = n < 5 || n > 14 ? `A lineup needs 5 to 14 starters. This one has ${n}.` : n > rounds ? `${n} starters need at least ${n} rounds.` : `${n} starters and ${rounds - n} on the bench.`;
}
const formVals = f => ({ name: f.elements.name.value, size: +f.elements.size.value, rounds: +f.elements.rounds.value, scoring: f.elements.scoring.value, clock: +f.elements.clock.value, ...f.elements.lineup ? { slots: Object.fromEntries(SPOTS.map(s => [s, +f.elements['s-' + s].value])), pts: Object.fromEntries(Object.keys(PTS).map(k => [k, +f.elements['p-' + k].value])) } : {},
  ...f.elements.waivers ? { kind: 'full', rules: { waivers: f.elements.waivers.value, ...Object.fromEntries(['budget', 'review', 'deadline', 'po', 'ir', 'rivalry', 'losers', 'keep', 'rookie'].map(k => [k, +f.elements[k].value])), ...Object.fromEntries(['type', 'cost'].map(k => [k, f.elements[k].value])) } } : {} });
// A full league's season settings
const BIDS = [['order', 'Off'], ['faab', 'On'], ['none', 'No waivers']]; // waivers: by turns, by bids, or first come, first served
const LOSERS = [[1, 'On'], [0, 'Off']];
const KINDS = { keeper: 'Keeper', dynasty: 'Dynasty' }, CARRY = [['redraft', 'Redraft: start over every year'], ['keeper', 'Keeper: keep a few players'], ['dynasty', 'Dynasty: keep everyone']];
const COSTS = [['same', 'The round they were drafted in'], ['up', 'One round earlier every year'], ['none', 'Your last picks']];
// What a league carries over from year to year. CSS shows only the menus that go with the kind picked
const carryFields = (r, fixed) => `${fixed ? `<input type="hidden" name="type" value="${r.type}">` : F.select('id="bb-type" name="type"', 'Kind of league', CARRY, r.type)}<span class="bb-kp${fixed && r.type === 'keeper' ? ' on' : ''}">${F.select('id="bb-keep" name="keep"', 'Keepers per team', Array.from({ length: 8 }, (_, i) => [i + 1, i + 1]), r.keep)}</span><span class="bb-kp${fixed && r.type === 'keeper' ? ' on' : ''}">${F.select('id="bb-cost" name="cost"', 'What a keeper costs', COSTS, r.cost)}</span><span class="bb-dy${fixed && r.type === 'dynasty' ? ' on' : ''}">${F.select('id="bb-rookie" name="rookie"', 'Rounds in the yearly draft', Array.from({ length: 6 }, (_, i) => [i + 1, i + 1]), r.rookie)}</span>`;
const RULES = { waivers: 'order', budget: 100, review: 24, deadline: 11, ir: 1, type: 'redraft', keep: 3, cost: 'same', rookie: 4, rivalry: 12, losers: 1 }, usualPo = n => n < 6 ? 2 : n < 10 ? 4 : 6;
const poFor = f => { const n = +f.elements.size.value; f.elements.po.replaceChildren(...[2, 4, 6, 8].filter(k => k <= n).map(k => new Option(k, k, false, k === usualPo(n)))); };
function seasonFields(v) {
  const r = { ...RULES, po: usualPo(v.size), ...v.rules || {} };
  return `${carryFields(r, v.carry)}${F.select('id="bb-sf" name="sf"', 'Superflex', [[0, 'Off'], [1, 'On']], (v.cfg?.slots || FULL).SFLEX ? 1 : 0)}${F.select('id="bb-waivers" name="waivers"', 'Waiver bidding', BIDS, r.waivers)}<label class="small bb-bud">Bidding budget <input id="bb-budget" name="budget" type="number" min="1" max="1000" step="1" required value="${r.budget}"></label>${F.select('id="bb-po" name="po"', 'Playoff teams', [2, 4, 6, 8].filter(n => n <= v.size).map(n => [n, n]), r.po)}${F.select('id="bb-review" name="review"', 'Trade review', [[0, 'None'], [24, '24 hours'], [48, '48 hours']], r.review)}${F.select('id="bb-deadline" name="deadline"', 'Trade deadline', [[0, 'None'], ...Array.from({ length: 16 }, (_, i) => [i + 1, `Week ${i + 1}`])], r.deadline)}${F.select('id="bb-ir" name="ir"', 'IR spots', [0, 1, 2, 3].map(n => [n, n]), r.ir)}${F.select('id="bb-rivalry" name="rivalry"', 'Rivalry week', [[0, 'None'], ...Array.from({ length: 13 }, (_, i) => [i + 2, `Week ${i + 2}`])], r.rivalry)}${F.select('id="bb-losers" name="losers"', 'Loser\'s bracket', LOSERS, r.losers)}`;
}
const msg = () => `<p class="${S.msg ? 'ac-ok' : 'mute small'}" id="bb-msg" role="status">${esc(S.msg)}</p>`;
// The best lineup a roster can put out, strictest spots first
function best(L, rs) {
  const left = rs.map(r => ({ ...r, proj: proj(L, r.id) })).sort((a, b) => b.proj - a.proj);
  const start = SPOTS.filter(s => !['FLEX', 'SFLEX'].includes(s)).concat('FLEX', 'SFLEX').flatMap(s => Array(slotsOf(L)[s]).fill(s)).map(s => { const i = left.findIndex(r => spotTakes(s, r.pos)); return [s, i >= 0 ? left.splice(i, 1)[0] : null]; });
  start.sort((a, b) => SPOTS.indexOf(a[0]) - SPOTS.indexOf(b[0]));
  return { start, bench: left, pts: start.reduce((t, [, r]) => t + (r?.proj || 0), 0) };
}

/* ---------- the season: an overview of every week, and a page for one week's lineups ---------- */
const f2 = n => n.toFixed(2), f1 = n => n.toFixed(1); // the grids round to a tenth, so a whole season fits
const STATE = { live: 'Playing now', later: 'Yet to play', off: 'No game this week', out: 'Didn\'t play' };
const seen = L => S.see ?? L.mine ?? S.sc.rows[0].i;
const wkHref = (L, w) => `#bestball-${L.code}${w === 'all' ? '' : w === S.sc.weeks.at(-1) ? '-week' : '-w' + w}`;
const teamPick = L => F.select('id="bb-see"', 'Team', S.sc.rows.map(r => [r.i, `${r.rank}. ${r.name}`]), seen(L));
const weekPick = () => F.select('id="bb-wk"', 'Show', [['all', 'Season overview'], ...[...S.sc.weeks].reverse().map(w => [w, `Week ${w}`])], S.sc.at);
const teamBtn = (r, see) => `<button class="btn sm${r.i === see ? ' on' : ''}" data-bbsee="${r.i}" aria-pressed="${r.i === see}">${esc(r.name)}</button>`;
const liveTag = () => S.sc.live ? ' <span class="pill good">Live</span>' : '';
// A short name for tight spots: J. Allen, or Vikings D/ST
const brief = (id, nm, pos) => { const t = esc(pos === 'DEF' ? nm.split(' ').at(-2) + ' D/ST' : F.shortName(nm)); return F.D.P[id] ? `<a href="#p-${esc(id)}">${t}</a>` : t; };
const whose = (L, i) => i === L.mine ? 'Your team' : esc(L.teams[i].name);
function standings(L, see) {
  const C = S.sc, lead = C.rows[0].pts, champs = C.rows.filter(r => r.rank === 1).map(r => esc(r.name));
  const rows = C.rows.map(r => { const t = L.teams[r.i], hi = Math.max(...r.wk);
    return `<tr class="${r.i === L.mine ? 'me' : ''}"><td>${r.rank}</td><td class="l">${teamBtn(r, see)}</td><td class="l ph-x">${t.bot ? 'Autopick' : esc(t.user || '')}</td><td><b>${f2(r.pts)}</b></td><td>${r.pts === lead ? '–' : f2(lead - r.pts)}</td><td>${f2(r.wk.at(-1))}</td><td class="ph-x">${f2(hi)} <span class="mute small">wk ${C.weeks[r.wk.indexOf(hi)]}</span></td><td class="ph-x">${r.won}</td></tr>`; }).join('');
  const won = C.over ? `<p>${L.practice ? `Over all of ${C.season}, <b>${champs.join(' and ')}</b> would have won.` : `<b>${champs.join(' and ')}</b> ${champs.length > 1 ? 'share the title' : 'won the league'}.${C.sure ? '' : ' Official stats arrive the next morning and can still change this.'}`}</p>` : '';
  return `<div class="card flush scroll"><h2>${L.practice ? `${C.season} replay` : C.over ? 'Final standings' : 'Standings'}${liveTag()}</h2>${won ? `<div class="bb-won">${won}</div>` : ''}<table class="nocut"><thead><tr><th>#</th><th class="l">Team</th><th class="l ph-x">Manager</th><th>Total</th><th>Behind</th><th>Week ${C.weeks.at(-1)}</th><th class="ph-x">Best week</th><th class="ph-x">Weeks won</th></tr></thead><tbody>${rows}</tbody></table><p class="note">${L.practice ? `Practice leagues don't count. This is a replay: how each team would have done with ${C.season}'s real points.` : `Most total points after week 17 wins.${C.from > 1 ? ` This draft finished after an earlier week had kicked off, so scoring starts with week ${C.from}.` : ''}`} Pick a team to see its whole season below.</p></div>`;
}
// Every player's every week as one list: {t: team, id, name, w: place in C.weeks, pts, on: whether it counted}
const games = L => S.sc.teams.flatMap((ps, t) => { const nm = Object.fromEntries(picksOf(L, t).map(p => [p.id, p])); return ps.flatMap(([id, pts, on]) => pts.map((v, w) => ({ t, id, name: nm[id].name, pos: nm[id].pos, w, pts: v ?? 0, on: on[w] === '1' }))); });
const most = (xs, f) => xs.reduce((a, x) => a && f(a) >= f(x) ? a : x, null);
const sums = (xs, key) => { const o = {}; xs.forEach(x => { (o[key(x)] ||= { ...x, pts: 0 }).pts += x.pts; }); return Object.values(o); };
// Standings after each week: [{team: total}] and each team's place
const running = () => S.sc.weeks.map((_, j) => { const tot = Object.fromEntries(S.sc.rows.map(r => [r.i, +r.wk.slice(0, j + 1).reduce((a, b) => a + b, 0).toFixed(2)])); return { tot, place: i => 1 + Object.values(tot).filter(v => v > tot[i]).length }; });
function highlights(L, G) {
  const C = S.sc, tm = i => esc(L.teams[i].name), on = G.filter(g => g.on), wk = w => `week ${C.weeks[w]}`;
  const top = most(C.rows.flatMap(r => r.wk.map((p, w) => ({ i: r.i, w, pts: p }))), x => x.pts), game = most(on, g => g.pts), mvp = most(sums(on, g => g.id), g => g.pts), bench = most(sums(G.filter(g => !g.on && g.pts > 0), g => g.t + '-' + g.w), g => g.pts);
  return `<div class="card"><h2>Season highlights</h2><div class="figs flowfigs">${F.fig(f2(top.pts), 'Best week by a team', `${tm(top.i)}, ${wk(top.w)}`)}${game ? F.fig(f2(game.pts), 'Best game by a starter', `${brief(game.id, game.name, game.pos)}, ${wk(game.w)} (${tm(game.t)})`) : ''}${mvp ? F.fig(f2(mvp.pts), 'Most points from one player', `${brief(mvp.id, mvp.name, mvp.pos)} (${tm(mvp.t)})`) : ''}${bench ? F.fig(f2(bench.pts), 'Most left on a bench', `${tm(bench.t)}, ${wk(bench.w)}`) : ''}</div></div>`;
}
function recap(L, G, run) {
  const C = S.sc, tm = i => esc(L.teams[i].name);
  const rows = C.weeks.map((w, j) => {
    const hi = Math.max(...C.rows.map(r => r.wk[j])), by = C.rows.filter(r => r.wk[j] === hi), g = most(G.filter(x => x.on && x.w === j), x => x.pts), tot = Object.entries(run[j].tot).sort((a, b) => b[1] - a[1]), gap = tot.length > 1 ? tot[0][1] - tot[1][1] : 0;
    return `<tr><td class="l"><a href="${wkHref(L, w)}"><b>Week ${w}</b></a>${C.full.includes(w) ? '' : ' <span class="mute small">so far</span>'}</td><td class="l">${by.map(r => esc(r.name)).join(', ')}</td><td><b>${f2(hi)}</b></td><td class="l">${g ? `${pl(g.id, g.name)} <span class="mute small">${tm(g.t)}</span>` : ''}</td><td>${g ? f2(g.pts) : ''}</td><td class="l">${tm(+tot[0][0])} <span class="mute small">${gap ? `by ${f2(gap)}` : 'tied'}</span></td></tr>`; }).reverse().join('');
  return `<div class="card flush scroll"><h2>Week by week</h2><table class="nocut"><thead><tr><th class="l">Week</th><th class="l">Best team</th><th>Points</th><th class="l">Best starter</th><th>Points</th><th class="l">In first after it</th></tr></thead><tbody>${rows}</tbody></table><p class="note">Pick a week to see its lineups.</p></div>`;
}
const CELLS = [['pts', 'Points that week'], ['tot', 'Total so far'], ['place', 'Place in the standings']];
function weeksCard(L, run) {
  const C = S.sc, how = S.cells, val = (r, j) => how === 'pts' ? r.wk[j] : how === 'tot' ? run[j].tot[r.i] : run[j].place(r.i), top = C.weeks.map((_, j) => (how === 'place' ? Math.min : Math.max)(...C.rows.map(r => val(r, j))));
  const show = v => how === 'place' ? v : how === 'tot' ? Math.round(v) : f1(v);
  return `<div class="card flush scroll"><h2>${{ pts: 'Every team, every week', tot: 'Total points after each week', place: 'Place after each week' }[how]}</h2><table class="nocut bb-wks"><thead><tr><th class="l stk">Team</th>${C.weeks.map(w => `<th><a href="${wkHref(L, w)}" aria-label="Week ${w}">${w}</a></th>`).join('')}</tr></thead><tbody>${C.rows.map(r => `<tr class="${r.i === L.mine ? 'me' : ''}"><td class="l stk">${esc(r.name)}</td>${C.weeks.map((_, j) => { const v = val(r, j); return `<td>${v === top[j] ? `<b class="dk-you">${show(v)}</b>` : show(v)}</td>`; }).join('')}</tr>`).join('')}</tbody></table><p class="note">${{ pts: 'The best score each week is in green. Scores are rounded to a tenth of a point.', tot: 'The team in first after each week is in green. Totals are rounded to whole points.', place: 'First place is in green.' }[how]}</p></div>`;
}
// One team's whole season: a row per player, a column per week, with the scores that counted filled in
function teamSeason(L, see) {
  const C = S.sc, P = Object.fromEntries(picksOf(L, see).map(p => [p.id, p])), row = C.rows.find(r => r.i === see);
  const ps = C.teams[see].map(([id, pts, on]) => ({ ...P[id], pts, on, sum: pts.reduce((t, v, j) => t + (on[j] === '1' ? v ?? 0 : 0), 0) })).sort((a, b) => b.sum - a.sum);
  return `<div class="card flush scroll"><h2>${whose(L, see)}, player by player</h2><table class="nocut bb-wks"><thead><tr><th class="l stk">Player</th><th>Counted</th>${C.weeks.map(w => `<th><a href="${wkHref(L, w)}" aria-label="Week ${w}">${w}</a></th>`).join('')}</tr></thead><tbody>${ps.map(p => `<tr><td class="l stk">${brief(p.id, p.name, p.pos)}${p.pos === 'DEF' ? '' : ` <span class="mute small">${lab(p.pos)}</span>`}</td><td><b>${f2(p.sum)}</b></td>${p.pts.map((v, j) => `<td${v != null && p.on[j] === '1' ? ' class="bb-on"' : ' class="mute"'}>${v == null ? '–' : f1(v)}</td>`).join('')}</tr>`).join('')}<tr class="bb-all"><td class="l stk"><b>Team total</b></td><td><b>${f2(row.pts)}</b></td>${row.wk.map(v => `<td><b>${Math.round(v)}</b></td>`).join('')}</tr></tbody></table><p class="note">Filled scores counted that week. The rest were on the bench, and a dash means no stats that week. Weeks are rounded to a tenth of a point, and the bottom row to whole points.</p></div>`;
}
function overview(L) {
  const see = seen(L), G = games(L), run = running();
  return `<div class="controls nofilt">${weekPick()}${teamPick(L)}${F.select('id="bb-cells"', 'Every week shows', CELLS, S.cells)}</div><div class="stack">${S.msg ? msg() : ''}${standings(L, see)}${highlights(L, G)}${recap(L, G, run)}${teamSeason(L, see)}${weeksCard(L, run)}
    <details class="card md-bd" data-bbdrafted ${S.drafted || S.big ? 'open' : ''}><summary>The draft</summary>${projected(L, see)}${board(L)}</details>${bossCard(L)}${L.mine != null ? teamCard(L) : ''}</div>`;
}
function weekCard(L, see) {
  const C = S.sc, P = Object.fromEntries(picksOf(L, see).map(p => [p.id, p])), all = C.teams[see].map(([id, spot, pts, line, st]) => ({ ...P[id], id, spot, pts, line, st }));
  const left = lineupOf(L).map(s => { const i = all.findIndex(r => r.spot === s && !r.used); if (i < 0) return [s, null]; all[i].used = true; return [s, all[i]]; });
  const bench = all.filter(r => !r.used).sort((a, b) => b.pts - a.pts), sum = left.reduce((t, [, r]) => t + (r?.pts || 0), 0), togo = all.filter(r => r.st === 'later' || r.st === 'live').length;
  const row = (s, r) => `<tr${s === 'BN' ? ' class="mute"' : ''}><th>${lab(s)}</th><td class="l">${r ? `${pl(r.id, r.name)}<small class="bb-line">${lab(r.pos)} · ${r.st === 'live' ? '<b class="live">Playing now</b>' + (r.line ? ' · ' : '') : ''}${esc(r.line || (r.st === 'live' ? '' : STATE[r.st] || ''))}</small>` : '<span class="mute">Empty</span>'}</td><td>${r ? r.st === 'later' || r.st === 'off' || r.st === 'out' ? '–' : f2(r.pts) : ''}</td></tr>`;
  return `<div class="card"><div class="head"><h2>${whose(L, see)}, week ${C.at}</h2><b class="bb-sum">${f2(sum)}</b></div>${togo ? `<p class="small mute">${togo} ${togo > 1 ? 'players' : 'player'} still to finish. The lineup changes by itself as they score.</p>` : ''}<table class="md-lu nocut"><tbody>${left.map(([s, r]) => row(s, r)).join('')}${bench.map(r => row('BN', r)).join('')}</tbody></table><p class="note">The best scores at each spot count, and the bench (BN) doesn't. Points during games are unofficial: official stats replace them the next morning, with ${slotsOf(L).K || slotsOf(L).DEF ? '2-point conversions, field goal distances, safeties, and blocked kicks' : '2-point conversions'}.</p></div>`;
}
function weekPage(L) {
  const C = S.sc, see = seen(L), j = C.weeks.indexOf(C.at), T = [...C.rows].sort((a, b) => b.wk[j] - a.wk[j] || a.rank - b.rank), on = C.live && C.at === C.weeks.at(-1);
  return `<div class="controls nofilt">${weekPick()}${teamPick(L)}</div><div class="stack">${S.msg ? msg() : ''}${weekCard(L, see)}
    <div class="card flush scroll"><h2>Week ${C.at} scores${on ? liveTag() : ''}</h2><table class="nocut"><thead><tr><th>#</th><th class="l">Team</th><th>Week ${C.at}</th><th>Season</th><th>Place</th></tr></thead><tbody>${T.map(r => `<tr class="${r.i === L.mine ? 'me' : ''}"><td>${1 + T.filter(x => x.wk[j] > r.wk[j]).length}</td><td class="l">${teamBtn(r, see)}</td><td><b>${f2(r.wk[j])}</b></td><td>${f2(r.pts)}</td><td>${F.ord(r.rank)}</td></tr>`).join('')}</tbody></table><p class="note">Pick a team to see its lineup. Season and place are as of now.</p></div></div>`;
}

// Whether an alert will say it's your turn, for anyone who doesn't want to keep the page open
const alertNote = () => { const t = F.turnAlerts?.(); return !t ? '' : `<p class="note">${t === 'on' ? 'You\'ll get a notification when it\'s your turn and you don\'t have the draft open.' : '<a href="#notifications">Turn on notifications</a> to hear when it\'s your turn, even with Fumbull closed.'}</p>`; };
/* ---------- a league before its draft ---------- */
function lobby(L) {
  const open = L.size - L.teams.length, me = L.mine != null, gate = me ? '' : A.gate('Sign in to join this league. It\'s free, and there\'s no password.');
  const rows = L.teams.map((t, i) => `<tr class="${i === L.mine ? 'me' : ''}"><td>${i + 1}</td><td class="l"><b>${esc(t.name)}</b>${i === L.mine ? ' <span class="mute small">(you)</span>' : ''}</td><td class="l">${who(t)}${t.user === L.host ? ' <span class="mute small">commissioner</span>' : ''}</td>
    <td class="l ac-acts">${L.owner ? `<button class="btn sm" data-bbmove="${i}" data-by="-1" aria-label="Move ${esc(t.name)} up" ${i ? '' : 'disabled'}>↑</button><button class="btn sm" data-bbmove="${i}" data-by="1" aria-label="Move ${esc(t.name)} down" ${i < L.teams.length - 1 ? '' : 'disabled'}>↓</button>${i === L.mine ? '' : `<button class="btn sm ghost" data-bbout="${t.id}">${S.sure === 'out' + t.id ? 'Yes, remove' : 'Remove'}</button>`}` : me && i !== L.mine ? report(t) : ''}</td></tr>`).join('');
  const join = me ? '' : gate || (open ? `<div class="card"><h2>Join this league</h2><form id="bb-join" class="ac-form" autocomplete="off"><label class="grow">Your team's name <input id="bb-jteam" name="team" maxlength="30" minlength="3" required value="${esc(name())}"></label><button class="btn on" type="submit">Join</button></form></div>` : '<div class="card"><h2>This league is full</h2><p>You can still watch the draft from this page.</p></div>');
  const start = L.owner ? `<div class="card"><h2>Start the draft</h2><p>${open ? L.practice ? `${open} ${open > 1 ? 'seats are' : 'seat is'} open. Start now and bots fill ${open > 1 ? 'them' : 'it'}, or wait for friends.` : `${open} more ${open > 1 ? 'people have' : 'person has'} to join first, or make the league smaller.` : 'Everyone is in. Start when they\'re all here.'}</p>
    <div class="controls bb-acts"><button class="btn on" data-bbrun="start" ${open && !L.practice ? 'disabled' : ''}>${S.sure === 'start' ? 'Yes, start the draft' : 'Start the draft'}</button><button class="btn" data-bbshuffle="1">Shuffle the order</button></div><p class="note">The order is set by the list of teams: first in the list picks first, and it snakes back each round.</p>${me ? alertNote() : ''}</div>` : me ? '<div class="card"><h2>Waiting for the draft</h2><p>The commissioner starts it. Keep this page open, and it changes to the draft room by itself. You can build your queue below while you wait.</p>' + alertNote() + '</div>' : '';
  return `${join}${isFull(L) ? F.leaguePlan.planCard(L) : ''}${start}<div class="card flush scroll"><div class="head"><h2>Teams, in draft order</h2><button class="btn on" data-bbshare="1">Invite friends</button></div><table class="nocut"><thead><tr><th>Pick</th><th class="l">Team</th><th class="l">Manager</th><th class="l"></th></tr></thead><tbody>${rows}</tbody></table></div>
    ${board(L)}${me ? queueCard(L) : ''}${me ? avail(L) : ''}${me ? teamCard(L) : ''}${settingsCard(L)}${bossCard(L)}`;
}
const settingsCard = L => L.owner ? `<div class="card"><h2>League settings</h2><form id="bb-set" class="ac-form" autocomplete="off"><label class="grow">League name <input id="bb-name" name="name" maxlength="30" minlength="3" required value="${esc(L.name)}"></label>${fields(L)}${isFull(L) ? seasonFields(L) : ''}${L.cfg ? custom(L) : ''}<button class="btn" type="submit">Save settings</button></form></div>` : '';
const report = t => `<button class="btn sm ghost" data-bbreport="${t ? t.id : 0}">${S.sure === 'rep' + (t ? t.id : 0) ? 'Yes, report this name' : t ? 'Report name' : 'Report league name'}</button>`;
const teamCard = L => `<div class="card"><h2>Team settings</h2><form id="bb-team" class="ac-form" autocomplete="off"><label class="grow">Team name <input id="bb-tname" name="team" maxlength="30" minlength="3" required value="${esc(L.teams[L.mine].name)}"></label><button class="btn" type="submit">Rename</button></form>
  <div class="controls bb-acts"><button class="btn ghost" data-bbleave="1">${S.sure === 'leave' ? 'Yes, leave' : 'Leave this league'}</button>${L.owner ? '' : report()}</div></div>${isFull(L) ? F.leaguePlan.mateCard(L) : ''}`;
// The commissioner's card: run the draft, hand the league to someone else, or delete it
function bossCard(L) {
  if (!L.owner) return '';
  const heirs = L.teams.filter((t, i) => t.user && i !== L.mine), heir = heirs.find(t => t.id === S.heir);
  const run = `${L.st === 'draft' ? '<button class="btn" data-bbrun="pause">Pause</button>' : L.st === 'paused' ? '<button class="btn on" data-bbrun="resume">Resume</button>' : ''}${L.n && !(L.st === 'done' && !L.practice && S.sc?.weeks.length) ? `<button class="btn" data-bbrun="undo">${S.sure === 'undo' ? 'Yes, undo it' : 'Undo the last pick'}</button>` : ''}`;
  return `<div class="card" id="bb-boss"><h2>Manage league</h2>${run ? `<h3>Draft</h3><div class="controls bb-acts">${run}</div><p class="note">${L.n && L.st !== 'done' ? 'Undoing a pick pauses the draft, so press Resume when you\'re ready. ' : ''}${L.st === 'draft' ? 'If someone is stuck, press Pick for them, and the Draft buttons work for whoever is on the clock.' : ''}</p>` : ''}
    <h3>Transfer ownership</h3>${heirs.length ? `<div class="controls bb-acts">${F.select('id="bb-heir"', 'New commissioner', [['', 'Pick someone'], ...heirs.map(t => [t.id, `${t.user} (${t.name})`])], heir?.id || '')}<button class="btn" data-bbgive="1" ${heir ? '' : 'disabled'}>${heir && S.sure === 'give' ? `Yes, make ${esc(heir.user)} commissioner` : 'Transfer ownership'}</button></div><p class="note">They take over running the league right away. You keep your team, and only they can hand it back.</p>` : '<p class="mute">No one else is in this league yet, so there\'s no one to hand it to.</p>'}
    <h3>Delete league</h3><div class="controls bb-acts"><button class="btn bb-del" data-bbrun="delete">${S.sure === 'delete' ? 'Yes, delete it for everyone' : 'Delete league'}</button></div><p class="note">This removes the league, its teams, and its draft for everyone, and can't be undone.</p></div>`;
}

/* ---------- the draft room ---------- */
const canPick = L => L.st === 'draft' && (slotOf(L, L.n) === L.mine || L.owner && S.forThem === L.n);
function onClock(L) {
  const t = slotOf(L, L.n), mine = t === L.mine, team = L.teams[t], total = totalOf(L);
  let next = -1; if (L.mine != null) for (let i = L.n + (mine ? 1 : 0); i < total; i++) if (slotOf(L, i) === L.mine) { next = i; break; }
  const last = L.picks[L.n - 1];
  const auto = L.mine != null && L.teams[L.mine].auto;
  return `<div class="card md-clock bb-clock${mine && L.st === 'draft' ? ' bb-you' : ''}"><div class="bb-now"><div><p class="mute small">Pick ${pickNo(L, L.n)} (${L.n + 1} of ${total})</p><h2>${L.st === 'paused' ? 'The draft is paused' : mine ? 'You\'re on the clock' : `${esc(team.name)} is on the clock`}</h2></div><b class="bb-time" data-bbtime role="timer">${hms(leftNow())}</b></div>
    <p class="small">${next >= 0 ? next - L.n === 1 ? 'You\'re up next.' : `Your ${mine ? 'next ' : ''}pick is ${next - L.n} away.` : ''}${team.auto && !mine && L.st === 'draft' ? ' They\'re on autopick.' : ''}</p>
    ${L.mine != null ? `<div class="controls bb-acts">${canPick(L) ? '<button class="btn on" data-bbgo="1">Pick a player</button>' : ''}<button class="btn${auto ? ' on' : ''}" data-bbauto="${auto ? 0 : 1}" aria-pressed="${auto}">${auto ? 'Autopick is on: turn it off' : 'Turn on autopick'}</button>${L.owner && !mine && L.st === 'draft' ? `<button class="btn${S.forThem === L.n ? ' on' : ''}" data-bbfor="1" aria-pressed="${S.forThem === L.n}">Pick for them</button>` : ''}</div>` : ''}
    ${openSpots(L)}${last ? `<p class="small mute bb-last">Last pick: ${esc(L.teams[last[0]].name)} took <b>${esc(last[2])}</b> (${lab(last[3])}, ${esc(last[4])})${last[5] ? ' on autopick' : ''}.</p>` : ''}${L.mine != null && !auto && L.clock >= 3600 ? alertNote() : ''}</div>`;
}
function rosterCard(L, t) {
  const rs = picksOf(L, t), B = best(L, rs), offs = Object.entries(rs.reduce((o, r) => { const w = byeOf(r.nfl); if (w) o[w] = (o[w] || 0) + 1; return o; }, {})), n = Object.fromEntries(posOf(L).map(p => [p, rs.filter(r => r.pos === p).length]));
  const row = (s, r) => `<tr${s === 'BN' ? ' class="mute"' : ''}><th scope="row">${lab(s)}</th><td class="l" title="${r ? esc(r.name) : ''}">${r ? `${tiny(r)} <span class="mute small">${lab(r.pos)} · ${esc(r.nfl)}</span>` : '<span class="mute">Empty</span>'}</td>${S.pool.bye ? `<td>${r ? byeOf(r.nfl) || '–' : ''}</td>` : ''}<td>${r ? Math.round(r.proj) || '–' : ''}</td></tr>`;
  const tiny = r => { const nm = esc(r.pos === 'DEF' ? r.name.split(' ').at(-2) : F.shortName(r.name)); return F.D.P[r.id] ? `<a href="#p-${esc(r.id)}"><b>${nm}</b></a>` : `<b>${nm}</b>`; };
  const cols = `<thead><tr><th>Spot</th><th class="l">Player</th>${S.pool.bye ? '<th>Bye</th>' : ''}<th title="Projected points">Pts</th></tr></thead>`, back = L.st !== 'done' && L.mine != null && t !== L.mine ? '<button class="btn sm" data-bbsee="' + L.mine + '">Back to your team</button>' : '';
  return `<div class="card bb-ros" data-fold="roster"><div class="head"><h2>${t === L.mine ? 'Your team' : esc(L.teams[t].name)}</h2>${back}</div><p class="small mute">${posOf(L).map(p => `${lab(p)} ${n[p]}`).join(' · ')}</p><table class="md-lu nocut">${cols}<tbody>${B.start.map(([s, r]) => row(s, r)).join('')}${B.bench.map(r => row('BN', r)).join('')}${L.st === 'done' ? '' : Array(Math.max(0, L.rounds - rs.length - B.start.filter(x => !x[1]).length)).fill(row('BN', null)).join('')}</tbody></table>${offs.length ? `<p class="small">${byeName(L) === 'bye' ? 'Byes' : `${S.pool.bye[0]} byes`}: ${offs.map(([w, k]) => `week ${w} (${k})`).join(', ')}</p>` : ''}<p class="small mute">Projected best lineup: <b>${Math.round(B.pts)}</b> points</p></div>`;
}
function queueCard(L) {
  const gone = goneOf(L), q = L.queue.filter(id => !gone.has(id) && S.P[id]);
  return `<div class="card" data-fold="queue"><h2>Your queue</h2>${q.length ? `<ol class="bb-q">${q.map((id, i) => { const p = S.P[id]; return `<li><span>${pl(id, p.name)} <span class="mute small">${lab(p.pos)} · ${esc(p.team)}${byeOf(p.team) ? ` · bye ${byeOf(p.team)}` : ''}</span></span><span class="bb-qa">${canPick(L) ? `<button class="btn sm on" data-bbpick="${esc(id)}">Draft</button>` : ''}<button class="btn sm" data-bbq="up" data-id="${esc(id)}" aria-label="Move ${esc(p.name)} up" ${i ? '' : 'disabled'}>↑</button><button class="btn sm ghost" data-bbq="off" data-id="${esc(id)}" aria-label="Take ${esc(p.name)} out of your queue">✕</button></span></li>`; }).join('')}</ol>` : '<p class="mute">Empty. Press Queue next to a player to line them up.</p>'}<p class="note">If your time runs out, autopick takes the first player here who's still free, then goes by ${places(L).own ? 'your cheat sheet' : 'the rankings, or by your cheat sheet if you make one'}. Only you can see your queue.</p>${F.leagueLists.card(L)}</div>`;
}
const matches = L => {
  const ok = new Set(posOf(L)), gone = goneOf(L), rook = S.pos === 'ROOK' && new Set(S.pool.rook), q = S.q.trim().toLowerCase();
  return Object.values(S.P).filter(p => !gone.has(p.id) && ok.has(p.pos) && rankOf(L, p) && (S.pos === 'ALL' || (rook ? rook.has(p.id) : p.pos === S.pos)) && (!q || p.name.toLowerCase().includes(q) || p.team.toLowerCase() === q)).sort((a, b) => placeIn(L, a) - placeIn(L, b));
};
// Dynasty Dealer's numbers. Their terms ask for the link wherever they show
const worth = id => S.pool?.dyn?.[id]?.toLocaleString('en-US') || '–', CREDIT = 'Values by <a href="https://www.dynastydealer.com" rel="noopener">Dynasty Dealer</a>.';
function avail(L) {
  const all = matches(L), rows = all.slice(0, S.show), can = canPick(L), inQ = new Set(L.queue), dyn = isDyn(L) && S.pool.dyn, them = can && slotOf(L, L.n) !== L.mine, skip = new Set(L.sheet?.skip);
  return `<div class="card flush scroll bb-av"><h2>${L.st === 'open' ? 'Players' : 'Best available'}</h2><table class="nocut"><thead><tr><th class="ph-x">${bySheet(L) ? 'Sheet' : 'Rank'}</th><th class="l stk">Player</th><th class="ph-x">Pos</th>${S.pool.bye ? `<th class="ph-x">${byeName(L) === 'bye' ? 'Bye' : byeName(L)}</th>` : ''}<th class="ph-x bb-age">Age</th><th>Proj</th>${dyn ? '<th>Value</th>' : ''}<th></th></tr></thead><tbody>${rows.map(p => `<tr><td class="ph-x">${placeIn(L, p)}</td><td class="l stk">${pl(p.id, p.name)}${skip.has(p.id) ? ' <span class="pill bad">Skip</span>' : ''} <span class="mute small ph-x">${esc(p.team)}</span><small class="bb-line ph-o">${lab(p.pos)} · ${esc(p.team)}${byeOf(p.team) ? ` · bye ${byeOf(p.team)}` : ''}</small></td><td class="ph-x">${lab(p.pos)}</td>${S.pool.bye ? `<td class="ph-x">${byeOf(p.team) || '–'}</td>` : ''}<td class="ph-x bb-age">${p.age || '–'}</td><td>${Math.round(proj(L, p.id)) || '–'}</td>${dyn ? `<td>${worth(p.id)}</td>` : ''}<td class="bb-btns">${can ? `<button class="btn sm on" data-bbpick="${esc(p.id)}">${them ? 'Pick for them' : 'Draft'}</button>` : ''}${L.mine != null ? `<button class="btn sm${inQ.has(p.id) ? ' on' : ''}" data-bbq="${inQ.has(p.id) ? 'off' : 'add'}" data-id="${esc(p.id)}" aria-pressed="${inQ.has(p.id)}">${inQ.has(p.id) ? 'Queued' : 'Queue'}</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="mute">No one left who matches.</td></tr>'}</tbody></table>${all.length > S.show ? '<p class="note"><button class="btn sm" data-bbmore="1">Show 25 more</button></p>' : ''}${dyn ? `<p class="note">${CREDIT} ${bySheet(L) ? 'Your cheat sheet sets' : 'They set'} the order here${bySheet(L) || slotsOf(L).SFLEX || slotsOf(L).QB > 1 ? '' : ', with quarterbacks moved down because only one starts'}.</p>` : ''}${byeNote(L) ? `<p class="note">${byeNote(L)}</p>` : ''}</div>`;
}
const filters = L => `<div class="controls nofilt"><label class="small md-find">Find a player <input type="search" id="bb-find" value="${esc(S.q)}" placeholder="Name or team"></label>${F.seg('bbpos', ['ALL', ...posOf(L).map(p => [p, lab(p)]), ...isDyn(L) && S.pool.rook?.length ? [['ROOK', 'Rookies']] : []], S.pos, 'Position')}${places(L).own ? F.select('id="bb-ord"', 'Order by', [['', 'Your cheat sheet'], ['rank', 'Rankings']], S.ord) : ''}</div>`;
// The draft board: a column per team, a row per round, and a color per position. Team names open that team's roster
function board(L) {
  const here = new Set(L.here), live = L.st === 'draft' || L.st === 'paused', see = S.see ?? L.mine;
  const T = Array.from({ length: L.size }, (_, k) => L.teams[k]);
  const status = (t, k) => t.bot ? 'Bot' : L.st === 'done' ? who(t) : t.auto ? 'Autopick' : L.st === 'open' ? who(t) : here.has(k) ? 'Here' : 'Away';
  const heads = T.map((t, k) => { const c = `bbd-t${k === L.mine ? ' bbd-me' : ''}${live && slotOf(L, L.n) === k ? ' bbd-up' : ''}`;
    return `<div role="columnheader" class="${c}">${!t ? '<span class="mute">Open seat</span>' : L.st === 'open' ? `<b>${esc(t.name)}</b><small>${status(t, k)}</small>` : `<button data-bbsee="${k}" aria-pressed="${k === see}" title="See ${esc(t.name)}'s roster"><b>${esc(t.name)}</b><small>${status(t, k)}</small></button>`}</div>`; }).join('');
  const cell = (rd, k) => {
    const { i, own, kept } = spotAt(L, rd, k), p = kept || L.picks[i], no = `<i>${kept ? 'Kept' : spotNo(L, rd, k)}</i>`, me = own === L.mine ? ' bbd-me' : '', via = own === k ? '' : `<small class="bbd-via" title="${esc(L.teams[own].name)} traded for this pick">${esc(L.teams[own].name)}</small>`;
    if (!p) return live && i === L.n ? `<div role="cell" class="bbd-c bbd-now${me}">${no}<b>${L.st === 'paused' ? 'Paused' : 'On the clock'}</b><strong data-bbtime>${hms(leftNow())}</strong>${via}</div>` : `<div role="cell" class="bbd-c bbd-e${me}">${no}${via}</div>`;
    const [first, ...rest] = p[3] === 'DEF' ? [p[2].split(' ').slice(0, -2).join(' '), p[2].split(' ').at(-2)] : p[2].split(' ');
    return `<div role="cell" class="bbd-c bbd-${p[3]}${me}${i >= 0 && i === L.n - 1 && live ? ' bbd-last' : ''}" title="${esc(p[2])}${kept ? `, kept by ${esc(L.teams[own].name)}` : ''}${byeOf(p[4]) ? `, ${byeName(L)} week ${byeOf(p[4])}` : ''}${p[5] ? ' (autopick)' : ''}">${no}<span>${esc(rest.length ? first : '')}</span><b>${esc(rest.join(' ') || first)}</b><small>${lab(p[3])} · ${esc(p[4])}${byeOf(p[4]) ? ` · ${byeOf(p[4])}` : ''}</small>${via}</div>`;
  };
  const rows = Array.from({ length: roundsOf(L) }, (_, rd) => `<div role="row"><div role="rowheader" class="bbd-rd">${rd + 1}<small aria-hidden="true">${snakes(L, rd) ? '◂' : '▸'}</small></div>${T.map((_, k) => cell(rd, k)).join('')}</div>`).join('');
  return `<div class="card bbd${S.big ? ' bbd-big' : ''}"><div class="head"><h2>Draft board</h2><div class="bbd-key">${posOf(L).map(p => `<span class="bbd-${p}">${lab(p)}</span>`).join('')}<button class="btn sm" data-bbbig="${S.big ? 0 : 1}">${S.big ? 'Close full screen' : 'Full screen'}</button></div></div>
    <div class="bbd-s" tabindex="0" role="region" aria-label="Draft board"><div class="bbd-g" role="table" aria-label="Every pick by round and team" data-n="${L.size}"><div role="row"><div role="columnheader" class="bbd-rd bbd-t">Rd</div>${heads}</div>${rows}</div></div></div>`;
}
// How many of your lineup spots are still open: a chip per spot, with a check once it's full
function openSpots(L) {
  if (L.mine == null) return '';
  const rs = picksOf(L, L.mine), st = best(L, rs).start, sl = slotsOf(L), starters = st.length, benched = rs.length - st.filter(x => x[1]).length;
  const chip = (s, n) => `<li class="${n > 0 ? `bbd-${s}` : 'bb-full'}" title="${n > 0 ? `${n} open` : 'Full'}">${s === 'BN' ? 'Bench' : lab(s)} <b>${n > 0 ? n : '✓'}</b></li>`;
  return `<div class="bb-open"><span class="small">Open spots</span><ul aria-label="Your open lineup spots">${SPOTS.filter(s => sl[s]).map(s => chip(s, st.filter(x => x[0] === s && !x[1]).length)).join('')}${chip('BN', Math.max(0, L.rounds - starters - benched))}</ul></div>`;
}
// The round being drafted, pinned under the site header once the board has scrolled away (pin())
function bar(L) {
  const rd = L.seq ? L.seq[L.n][0] : Math.floor(L.n / L.size), t = slotOf(L, L.n);
  const cells = L.teams.map((x, k) => { const { i, own, kept } = spotAt(L, rd, k), p = kept || L.picks[i], now = i === L.n;
    return `<li class="bbd-c ${now ? 'bbd-now' : p ? 'bbd-' + p[3] : 'bbd-e'}${own === L.mine ? ' bbd-me' : ''}"><span>${esc(L.teams[own].name)}</span><b>${now ? `<strong data-bbtime>${hms(leftNow())}</strong>` : p ? esc(p[3] === 'DEF' ? p[2].split(' ').at(-2) : p[2].split(' ').slice(1).join(' ') || p[2]) : spotNo(L, rd, k)}</b></li>`; }).join('');
  return `<div class="bb-bar" hidden><div class="wrap"><div class="bb-bar-h"><button class="link" data-bbtop="1" title="Back to the draft board"><b>Round ${rd + 1}</b> ${snakes(L, rd) ? '◂' : '▸'} ${L.st === 'paused' ? 'Paused' : t === L.mine ? 'You\'re on the clock' : `${esc(L.teams[t].name)} on the clock`}</button>${openSpots(L)}</div><ol class="bb-bar-r" data-n="${L.size}" aria-label="Round ${rd + 1}">${cells}</ol></div></div>`;
}
function pin() {
  const b = document.querySelector('.bb-bar'), c = document.querySelector('.bbd-s .bbd-now'), s = c?.closest('.bbd-s').getBoundingClientRect(), root = document.documentElement; if (!b || !c) { root.style.removeProperty('--barh'); return; }
  // where the round sits on the page: the board's own scrolling can't take it past the board's edges
  const at = c && Math.min(Math.max(c.getBoundingClientRect().top, s.top + document.querySelector('.bbd-s .bbd-t').offsetHeight), s.bottom - c.offsetHeight);
  const y = Math.max(0, document.querySelector('.top')?.getBoundingClientRect().bottom || 0), on = !S.big && at < y, was = !b.hidden;
  b.hidden = !on; b.classList.toggle('pinned', on); b.style.top = y + 'px';
  root.style.setProperty('--barh', on ? b.offsetHeight + 'px' : '0px');
  if (on && !was) { const r = b.querySelector('.bb-bar-r'), n = r.querySelector('.bbd-now'); r.scrollLeft = n.offsetLeft - (r.clientWidth - n.offsetWidth) / 2; }
}
let pinning = 0;
const pinSoon = () => { if (!pinning && document.querySelector('.bb-bar')) pinning = requestAnimationFrame(() => { pinning = 0; pin(); }); };
for (const e of ['scroll', 'resize', 'transitionend']) addEventListener(e, pinSoon, { passive: true });
addEventListener('resize', trim, { passive: true });

// The clock and the board run across the top; the player list, with its filters beside it, goes under them
const top = L => `<section class="sec bb-top" data-jnno><div class="wrap stack">${msg()}${onClock(L)}${L.mine != null ? '' : '<p class="mute">You\'re watching this draft.</p>'}${board(L)}</div>${bar(L)}</section>`;
function room(L) {
  const me = L.mine != null, see = S.see ?? L.mine;
  // your roster sits to the right of the players on wide screens, and under them on narrow ones (.bb-room in more.css)
  return `<div class="bb-room"><div class="stack">${avail(L)}${me ? queueCard(L) : ''}${bossCard(L)}${me ? teamCard(L) : ''}</div>${see != null ? `<aside class="bb-side" aria-label="Roster">${rosterCard(L, see)}</aside>` : ''}</div>`;
}
const byProj = L => L.teams.map((t, i) => ({ t, i, B: best(L, picksOf(L, i)) })).sort((a, b) => b.B.pts - a.B.pts);
function projected(L, see) {
  const T = byProj(L);
  return `<div class="card flush scroll"><h2>Every team, by projected best lineup</h2><table class="nocut"><thead><tr><th>#</th><th class="l">Team</th><th class="l">Manager</th><th>Projected</th><th class="l">First three picks</th></tr></thead><tbody>${T.map((x, k) => `<tr class="${x.i === L.mine ? 'me' : ''}"><td>${k + 1}</td><td class="l"><button class="btn sm${x.i === see ? ' on' : ''}" data-bbsee="${x.i}" aria-pressed="${x.i === see}">${esc(x.t.name)}</button></td><td class="l">${x.t.bot ? 'Autopick' : esc(x.t.user || '')}</td><td><b>${Math.round(x.B.pts)}</b></td><td class="l small">${draftedBy(L, x.i).slice(0, 3).map(r => esc(F.shortName(r.name))).join(', ')}</td></tr>`).join('')}</tbody></table><p class="note">${L.practice ? 'This was a practice draft, so it doesn\'t count.' : S.sc?.weeks.length ? '' : `Weekly scores and standings start with week ${S.sc?.from > 1 && S.sc.from < 18 ? S.sc.from : 1} of the ${L.season} season.`} Projections are Fumbull's early ${L.season} numbers, before rookies and most offseason moves.</p></div>`;
}
function done(L) {
  const see = S.see ?? L.mine ?? byProj(L)[0].i;
  return `<div class="stack">${msg()}${projected(L, see)}
    ${rosterCard(L, see)}${board(L)}${bossCard(L)}${L.mine != null ? teamCard(L) : ''}</div>`;
}
function leagueView(code) {
  const L = S.code === code ? S.L : null;
  const scored = L?.st === 'done' && S.sc?.weeks.length, weekly = scored && S.sc.at !== 'all';
  const st = L && { open: 'Waiting to draft', draft: 'Drafting now', paused: 'Draft paused', done: L.practice || !S.sc?.weeks.length ? 'Drafted' : S.sc.over ? 'Season over' : `Week ${S.sc.weeks.at(-1)}` }[L.st];
  const hero = `<section class="hero ink"><div class="wrap">${weekly ? `<a class="crumb" href="#bestball-${L.code}">← League overview</a>` : isFull(L) || /^league-/.test(route()) ? '<a class="crumb" href="#leagues">← Leagues</a>' : '<a class="crumb" href="#bestball">← Leagues</a>'}<h1>${L ? esc(L.name) : /^league-/.test(route()) ? 'Fantasy league' : 'Best ball league'}</h1><p>${L ? `${L.practice ? '<b>Practice league.</b> ' : ''}${st}. ${rules(L)}. Starters: ${slotText(slotsOf(L))}. Commissioner: ${esc(L.host || '')}.` : 'Draft once, and your best lineup counts every week.'}</p>${L && ptsText(L) ? `<p>Changed points: ${esc(ptsText(L))}.</p>` : ''}${scored && !weekly || L?.owner && !weekly ? `<p class="acts">${scored ? `<a class="btn" href="#bestball-${L.code}-week">Weekly lineups</a>` : ''}${L.owner ? '<button class="btn" data-bbboss="1">Manage league</button>' : ''}</p>` : ''}</div></section>`;
  if (S.code !== code) return hero + F.loadingHTML();
  if (!L) return `${hero}<section class="sec"><div class="wrap">${F.empty('This league didn\'t load', S.err || 'Check the link and try again.')}</div></section>`;
  if (!S.pool.players.length) return `${hero}<section class="sec"><div class="wrap">${F.empty('The player list didn\'t load', 'Check your connection and reload the page.')}</div></section>`;
  if (onSheet()) return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#${pageOf(L)}">← ${{ open: 'Back to the lobby', done: 'Back to the league' }[L.st] || 'Back to the draft'}</a><h1>${esc(L.name)}</h1><p>Draft cheat sheet</p></div></section><section class="sec"><div class="wrap">${L.st !== 'done' && L.mine != null ? F.leagueLists.filters(L) : ''}<div class="stack">${msg()}${F.leagueLists.body(L)}</div></div></section>`;
  const body = L.st === 'open' ? `${L.mine != null ? filters(L) : ''}<div class="stack">${msg()}${lobby(L)}</div>` : L.st === 'done' ? S.sc?.weeks.length ? S.sc.at === 'all' ? overview(L) : weekPage(L) : done(L) : `${filters(L)}${room(L)}`;
  return `${hero}${L.st === 'draft' || L.st === 'paused' ? top(L) : ''}<section class="sec"><div class="wrap">${body}</div></section>`;
}

/* ---------- the hub: one page for both kinds of league (#bestball, and #leagues in leagues.js) ---------- */
// The start-a-league form as someone has filled it in. Any part of the site can redraw the page while they type (late data does)
const typed = {}, formKey = f => f.elements.waivers ? 'full' : 'best';
function keepForm() { // called while the page is being drawn, and runs once it's in place
  const a = document.activeElement, id = a?.form?.id === 'bb-new' ? a.id : '', sel = id && a.type === 'text' ? [a.selectionStart, a.selectionEnd] : null;
  queueMicrotask(() => {
    const f = document.getElementById('bb-new'); if (!f) return;
    const was = typed[formKey(f)]; if (was) { const set = ([k, v]) => { if (f.elements[k]) f.elements[k].value = v; }; was.forEach(set); if (f.elements.po) { poFor(f); was.filter(x => x[0] === 'po').forEach(set); } }
    const b = id && document.getElementById(id); if (b && b !== document.activeElement) { b.focus({ preventScroll: true }); if (sel) b.setSelectionRange(...sel); }
    if (f.elements.lineup) countUp(f);
  });
}
for (const ev of ['input', 'change']) document.addEventListener(ev, e => { const f = e.target.form; if (f?.id === 'bb-new') queueMicrotask(() => { typed[formKey(f)] = [...f.elements].filter(x => x.name).map(x => [x.name, x.value]); }); });
const hubNav = full => `<nav class="controls nofilt fl-nav" aria-label="Kind of league">${[['bestball', 'Best ball'], ['leagues', 'Full season']].map(([h, l], i) => `<a class="btn${!!i === full ? ' on' : ''}" href="#${h}" ${!!i === full ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;
// Everything someone is in, from bestball/mine and full/mine (either can be missing if it didn't load)
function hubMine(best, full) {
  const ST = { open: 'Waiting to draft', draft: 'Drafting now', paused: 'Draft paused', done: 'Drafted' }, day = l => l.day && l.st === 'open' ? `Drafts ${F.leaguePlan.short(l.day)}` : '', rec = l => `${l.w}-${l.l}${l.t ? `-${l.t}` : ''}`;
  const inBest = l => l.rank ? `${F.ord(l.rank)} of ${l.size}, ${f2(l.pts)} points${l.practice ? ' (replay)' : l.over ? ', final' : ''}` : ST[l.st];
  const inFull = l => l.st !== 'done' ? day(l) || (l.off ? 'Offseason' : ST[l.st]) : l.done ? l.champ ? 'Champion 🏆' : `Season over, finished ${F.ord(l.rank)}` : `Week ${l.wk}, ${rec(l)}, ${F.ord(l.rank)} of ${l.size}`;
  const row = (l, isFull) => `<tr><td class="l"><a href="#${isFull ? 'league' : 'bestball'}-${esc(l.code)}"><b>${esc(l.name)}</b></a> <span class="mute small">${l.season}${l.practice ? ' practice' : ''}${l.owner ? ', you run it' : ''}</span></td><td class="l">${isFull ? 'Full season' : 'Best ball'}</td><td class="l">${esc(l.team)}</td><td>${l.in} of ${l.size}</td><td class="l">${l.turn ? '<b class="dk-you">Your pick</b>' : (isFull ? inFull : inBest)(l)}</td></tr>`;
  const rows = [...(full?.leagues || []).map(l => row(l, true)), ...(best?.leagues || []).map(l => row(l, false))];
  return rows.length ? `<div class="card flush scroll"><h2>Your leagues</h2><table><thead><tr><th class="l">League</th><th class="l">Kind</th><th class="l">Your team</th><th>Teams</th><th class="l">Where it stands</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>` : '';
}
function hubView() {
  keepForm();
  const Y = S.pool?.season || F.D.meta.season + 1, M = S.mine, prac = M?.practice ?? Date.now() < Date.UTC(Y, 7, 1, 4);
  const gate = A.gate('Sign in to start or join a league. It\'s free, and there\'s no password.');
  const make = gate || (!M ? F.empty('Best ball isn\'t answering', 'Check back soon.') : `<div class="card"><h2>Start a ${prac ? 'practice ' : ''}league</h2><form id="bb-new" class="ac-form" autocomplete="off"><label class="grow">League name <input id="bb-lname" name="name" maxlength="30" minlength="3" required placeholder="Sunday regulars"></label><label class="grow">Your team's name <input id="bb-nteam" name="team" maxlength="30" minlength="3" required value="${esc(name())}"></label>${fields(NEW)}${M.slots ? custom(NEW) : ''}<button class="btn on" type="submit">Start league</button></form>${msg()}<p class="note">You'll get a link to send to friends. Settings can change until the draft starts.</p></div>`);
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#fantasy">← Fantasy hub</a><h1>Leagues</h1><p><b>Best ball:</b> draft once with friends, and your best lineup counts by itself every week. No waivers, no trades, and no lineups to set. Free, with no entry fee and no prizes beyond a trophy.</p></div></section>
  <section class="sec"><div class="wrap">${hubNav(false)}<div class="stack">${hubMine(M, S.full)}${prac ? `<div class="card"><h2>Practice drafts are open</h2><p>Leagues for the ${Y} season open on August 1, once rosters have settled. Until then you can run real drafts for practice, with friends, bots, or both. They don't count, but once you've drafted you can see how each team would have done with this season's real points.</p></div>` : ''}${make}
    <div class="card"><h2>How it works</h2><ul><li>Start a league, send friends the link, and draft in turns. The order snakes, so whoever picks last in one round picks first in the next.</li><li>Every week your best quarterback, two running backs, three receivers, tight end, and flex (a running back, receiver, or tight end) count. You never set a lineup.</li><li>Want a kicker, a team defense, or superflex? Whoever starts the league can choose how many of each spot count, and the points for every stat, until the draft starts.</li><li>Points update during games, and official stats replace them the next morning. Most total points over weeks 1 to 17 wins.</li><li>Out of time? Autopick takes the first free player in your queue, then goes by Fumbull's rankings. Miss two in a row and it stays on until you turn it off.</li></ul><p class="note">Want to practise alone? Try the <a href="#mockdraft">mock draft against bots</a>.</p></div></div></div></section>`;
}

/* ---------- events ---------- */
async function send(path, body, ok = '') {
  if (S.sending) return null;
  S.sending = true; S.sure = '';
  let r = null;
  try { r = await A.api('bestball/' + path, { code: S.code, ...body }); if (r.teams) { await loadRanks(r); take(r); if (r.st !== 'done') S.sc = null; else if (!S.sc && !isFull(r)) await loadScores(S.code); } S.msg = ok; }
  catch (e) { S.msg = e.message; if (e.code === 409) await loadLeague(S.code); }
  S.sending = false; redraw();
  return r;
}
async function setQueue(ids) { // shown right away, and put back if the server says no
  const was = S.L.queue; S.L.queue = ids; redraw();
  try { await A.api('bestball/queue', { code: S.code, ids }); } catch (e) { if (S.L) S.L.queue = was; S.msg = e.message; redraw(); }
}
const sure = k => { if (S.sure === k) return true; S.sure = k; redraw(); return false; };
document.addEventListener('click', async e => {
  const b = e.target.closest?.('[data-bbpos],[data-bbpick],[data-bbq],[data-bbauto],[data-bbfor],[data-bbrun],[data-bbmove],[data-bbshuffle],[data-bbout],[data-bbleave],[data-bbshare],[data-bbsee],[data-bbreport],[data-bbmore],[data-bbbig],[data-bbgo],[data-bbgive],[data-bbboss],[data-bbtop]'); if (!b || !S.L) return;
  const d = b.dataset, L = S.L;
  if (d.bbpos) { S.pos = d.bbpos; S.show = 25; redraw(); return; }
  if (d.bbmore) { S.show += 25; redraw(); return; }
  if (d.bbboss) { document.getElementById('bb-boss')?.scrollIntoView({ block: 'start' }); return; }
  if (d.bbgive) {
    const t = L.teams.find(x => x.id === S.heir);
    if (t && sure('give')) { S.heir = 0; await send('transfer', { team: t.id }, `${t.user} runs this league now.`); document.getElementById('bb-msg')?.scrollIntoView({ block: 'center' }); }
    return;
  }
  if (d.bbtop) { document.querySelector('.bb-clock')?.scrollIntoView({ block: 'start' }); return; }
  if (d.bbgo) { document.getElementById('bb-find')?.closest('.sidelay, .wrap').scrollIntoView({ block: 'start' }); return; }
  if (d.bbbig) { big(d.bbbig === '1'); return; }
  if (d.bbsee) { S.see = +d.bbsee; redraw(); return; }
  if (d.bbpick) { S.q = ''; await send('pick', { n: L.n, pid: d.bbpick, for: slotOf(L, L.n) !== L.mine || undefined }); return; }
  if (d.bbq) {
    const gone = goneOf(L), q = L.queue.filter(id => !gone.has(id) && S.P[id]), i = q.indexOf(d.id); // the server refuses players who left the list
    if (d.bbq === 'add' && i < 0) q.push(d.id); else if (d.bbq === 'off' && i >= 0) q.splice(i, 1); else if (d.bbq === 'up' && i > 0) q.splice(i - 1, 2, q[i], q[i - 1]);
    setQueue(q); return;
  }
  if (d.bbauto) return send('team', { auto: d.bbauto === '1' });
  if (d.bbfor) { S.forThem = S.forThem === L.n ? null : L.n; redraw(); return; }
  if (d.bbmove) { const ids = L.teams.map(t => t.id), i = +d.bbmove, j = i + +d.by; [ids[i], ids[j]] = [ids[j], ids[i]]; return send('order', { ids }); }
  if (d.bbshuffle) return send('order', {}, 'The order is shuffled.');
  if (d.bbout) { if (sure('out' + d.bbout) && await send('leave', { team: +d.bbout })) { await loadLeague(S.code); redraw(); } return; }
  if (d.bbreport) { if (sure('rep' + d.bbreport)) send('report', { team: +d.bbreport || undefined }, 'Thanks. We\'ll take a look at that name.'); return; }
  if (d.bbleave) { if (sure('leave') && await send('leave', {})) { const to = homeOf(L); fresh(); location.hash = to; } return; }
  if (d.bbshare) {
    const url = `${F.fantasy ? location.origin : 'https://fumbull.com'}/#${pageOf(L)}`;
    if (navigator.share) { navigator.share({ title: L.name, text: `Join my ${isFull(L) ? 'fantasy' : 'best ball'} league, ${L.name}`, url }).catch(() => {}); return; }
    S.msg = await (navigator.clipboard?.writeText(url) || Promise.reject()).then(() => 'Link copied. Send it to your friends.', () => url); redraw(); return;
  }
  if (d.bbrun) {
    if (['start', 'undo', 'delete'].includes(d.bbrun) && !sure(d.bbrun)) return;
    if (await send('run', { do: d.bbrun }) && d.bbrun === 'delete') { const to = homeOf(L); fresh(); location.hash = to; }
  }
});
document.addEventListener('submit', async e => {
  const id = e.target.id; if (!/^bb-(new|join|team|set)$/.test(id)) return;
  e.preventDefault();
  document.activeElement?.blur();
  if (id === 'bb-join') return send('join', { team: e.target.elements.team.value });
  if (id === 'bb-team') return send('team', { name: e.target.elements.team.value }, 'Team renamed.');
  if (id === 'bb-set') return send('settings', formVals(e.target), 'Settings saved.');
  try { const r = await A.api('bestball/create', { ...formVals(e.target), team: e.target.elements.team.value }); const full = !!e.target.elements.waivers; delete typed[formKey(e.target)]; fresh(); S.msg = ''; location.hash = (full ? 'league-' : 'bestball-') + r.code; }
  catch (err) { const m = document.getElementById('bb-msg'); if (m) { m.textContent = err.message; m.className = 'ac-ok'; } }
});
document.addEventListener('change', e => {
  const f = e.target.form, n = e.target.name; if (!f || !/^bb-(new|set)$/.test(f.id) || !f.elements.lineup) return;
  const pre = n === 'lineup' && (f.elements.waivers ? FULLUPS : LINEUPS).find(x => x[0] === e.target.value);
  if (pre) for (const s in pre[2]) f.elements['s-' + s].value = pre[2][s];
  if (n === 'sf') f.elements['s-SFLEX'].value = e.target.value;
  if (n === 'lineup' && !pre) { f.querySelector('[data-bbcust]').open = true; f.elements['s-QB'].focus(); return; }
  if (n === 'scoring') f.elements['p-rec'].value = REC[e.target.value];
  if (n === 'size' && f.elements.po) poFor(f);
  countUp(f);
});
document.addEventListener('invalid', e => { const d = e.target.closest?.('[data-bbcust]'); if (d) d.open = true; }, true); // so the browser can point at it
document.addEventListener('toggle', e => { if (e.target.matches?.('[data-bbcust]')) { S.cust = e.target.open; countUp(e.target.closest('form')); } }, true);
document.addEventListener('change', e => { if (e.target.id === 'bb-heir') { S.heir = +e.target.value; S.sure = ''; redraw(); } });
let qt = null;
document.addEventListener('input', e => { if (e.target.id !== 'bb-find') return; clearTimeout(qt); qt = setTimeout(() => { S.q = e.target.value.slice(0, 40); S.show = 25; redraw(); }, 150); });
document.addEventListener('change', async e => {
  if (e.target.id === 'bb-see') { S.see = +e.target.value; redraw(); return; }
  if (e.target.id === 'bb-ord') { S.ord = e.target.value; S.show = 25; redraw(); return; }
  if (e.target.id === 'bb-cells') { S.cells = e.target.value; redraw(); return; }
  if (e.target.id === 'bb-wk') location.hash = wkHref(S.L, e.target.value === 'all' ? 'all' : +e.target.value);
});
document.addEventListener('toggle', e => { if (e.target.matches?.('[data-bbdrafted]')) S.drafted = e.target.open; }, true);
// Full screen covers the page, and the whole screen where the browser allows it (good for a TV)
function big(on) {
  S.big = on;
  if (on) document.documentElement.requestFullscreen?.().catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  redraw(); document.querySelector('[data-bbbig]')?.focus({ preventScroll: true });
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && S.big) big(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.big) big(false); });
addEventListener('hashchange', () => { S.msg = ''; S.sure = ''; S.q = ''; S.forThem = null; S.heir = 0; S.show = 25; S.pos = 'ALL'; if (S.big) big(false); if (!codeNow() || codeNow() !== S.code) { const t = S.tried; fresh(); if (HUBS.includes(route())) S.tried = t; } title(); }); // the page just drawn has the newest list

/* ---------- keeping up ---------- */
// "Your pick" in the tab's title, for anyone drafting with other tabs open
let own = '';
function title() {
  const L = codeNow() && S.L, turn = L && L.st === 'draft' && slotOf(L, L.n) === L.mine && !L.teams[L.mine].auto;
  if (turn && !own) { own = document.title; document.title = 'Your pick! ' + own; if (document.hidden) navigator.vibrate?.(200); }
  else if (!turn && own) { if (document.title.startsWith('Your pick!')) document.title = own; own = ''; }
}
setInterval(() => {
  const els = document.querySelectorAll('[data-bbtime]'); if (!els.length || !S.L) return;
  const s = S.L.st === 'paused' ? S.L.left : leftNow();
  els.forEach(el => { el.textContent = hms(s); el.classList.toggle('low', S.L.st === 'draft' && s <= 10); });
}, 250);
let asked = 0, asking = false;
document.addEventListener('visibilitychange', () => { if (!document.hidden) asked = -Infinity; }); // catch up right away
setInterval(async () => {
  const code = codeNow(), L = S.L; if (!code || S.code !== code || !L || asking || S.sending || isFull(L) && L.st === 'done') return;
  const gap = L.st === 'done' ? document.hidden || !S.sc?.live ? 300000 : 30000 : L.st === 'draft' && L.clock < 3600 ? 1400 : document.hidden ? 60000 : L.st === 'draft' ? 10000 : 4000;
  if (performance.now() - asked < gap) return;
  asked = performance.now(); asking = true;
  if (L.st === 'done') { if (await loadScores(code) && S.code === code && S.L === L) redraw(); asking = false; return; }
  try {
    const r = await A.api(`bestball/draft?code=${code}&v=${L.v}${eyes()}`);
    if (S.sending || S.code !== code || S.L !== L) return;
    const same = r.st === L.st && r.owner === L.owner;
    if (r.teams) { await loadRanks(r); if (S.sending || S.code !== code || S.L !== L) return; if (r.owner && !L.owner) S.msg = 'You\'re the commissioner now. Manage league has the controls.'; take(r); if (r.st === 'done' && !isFull(r)) await loadScores(code); redraw(same); title(); } else { clock(r.left); if (String(r.here) !== String(L.here)) { L.here = r.here; redraw(true); } }
  } catch (e) { if (e.code === 404) { S.L = null; S.err = 'The commissioner deleted this league.'; redraw(); } } // anything else: try again next time
  finally { asking = false; }
}, 700);

const after = () => setTimeout(() => { document.querySelectorAll('[data-bbcust]').forEach(x => countUp(x.closest('form'))); title(); if (S.L && !document.querySelector('.bbd-s')?.dataset.set) boardTo(); // a new page starts at the round being drafted
   pin(); }, 0);
F.pages.push({ id: 'bestball', match: h => h === 'bestball' || /^bestball-[A-Z0-9]{6,12}(-w(eek|\d{1,2})|-sheet)?$/i.test(h), nav: 'fantasy', need, view: () => { after(); if (isFull(S.L) && codeNow() && S.code === codeNow()) { location.replace('#' + pageOf(S.L) + (onSheet() ? '-sheet' : '')); return F.loadingHTML(); } return codeNow() ? leagueView(codeNow()) : hubView(); } });
// For leagues.js: the lobby and draft room, the parts of its forms, and the player list
F.draftRoom = { S, loadMine, mineStale, who, LOSERS, settingsCard, bossCard, alertNote, carryFields, isDyn, worth, CREDIT, KINDS, COSTS, offseason, places, rankOf, proj, goneOf, slotOf, posOf, byeOf, byeNote, pl, pageOf, redraw, code: codeNow, need, send, fresh, sure, poolLoad, fields, custom, seasonFields, countUp, lab, slotsOf, canStart, SPOTS, FLEX, NEWFULL, RULES, BIDS, slotText, teamCard, hubNav, hubMine, keepForm, report, board, trim: boardTo, view: () => { after(); return leagueView(codeNow()); } };
F.search.push(q => /best ?ball|league|draft|fantasy/.test(q) ? [{ href: '#bestball', l: 'Best ball leagues', s: 'Draft once with friends, and your best lineup counts every week' }, { href: '#leagues', l: 'Full season leagues', s: 'Lineups, waivers, and trades with friends (in testing)' }] : []);
}
