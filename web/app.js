/* Fumbull: a hash-routed single page app over prebuilt JSON (see scripts/build_data.py). */
{
// The CSP blocks inline style attributes in markup (no 'unsafe-inline' in style-src). Templates write
// data-s="..." instead, and this applies it through the CSSOM (which the CSP allows) as soon as
// the markup lands in the page, before it is painted. Every page script relies on this.
const applyDataStyles = root => {
  if (root.nodeType !== 1) return;
  if (root.hasAttribute('data-s')) { root.style.cssText = root.getAttribute('data-s'); root.removeAttribute('data-s'); }
  for (const el of root.querySelectorAll('[data-s]')) { el.style.cssText = el.getAttribute('data-s'); el.removeAttribute('data-s'); }
};
new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) applyDataStyles(n); })
  .observe(document.documentElement, { childList: true, subtree: true });
applyDataStyles(document.documentElement);
const $ = s => document.querySelector(s);
// index.html arrives with the home page's top banner already drawn (scripts/build_shell.py), so something real shows while
// the data loads. Another page doesn't want it, so drop it right away there.
if (!/^#?(home)?(\?|$)/.test(location.hash)) document.querySelector('#view > .hero')?.remove();
// Styles only other pages use are in more.css (see app.css). Load it on the first visit to another page (route waits for
// it), or on the first touch, key, scroll, or mouse move here, so menus and hovers are styled by the time they're used.
let moreCss = null, moreCssDone = false;
const loadMoreCss = () => moreCss ||= new Promise(res => {
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/more.css';
  l.onload = l.onerror = () => { moreCssDone = true; res(); }; document.head.append(l);
});
for (const ev of ['pointermove', 'pointerdown', 'touchstart', 'keydown', 'focusin', 'wheel', 'scroll']) addEventListener(ev, loadMoreCss, { once: true, passive: true });
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const f1 = n => (Math.round(n * 10) / 10).toFixed(1);
const sgn = (n, d = 2) => (n > 0 ? '+' : '') + n.toFixed(d);
const pct = n => Math.round(n * 100) + '%';
const sum = (a, k) => a.reduce((s, x) => s + (typeof k === 'function' ? k(x) : (x[k] || 0)), 0);
const avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
const getJSON = async n => { const r = await fetch('data/' + n); if (!r.ok) throw new Error(n + ' ' + r.status); return r.json(); };
const ord = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
// Date and number formatters are slow to make (toLocaleString with options makes a new one each call), so
// make each kind once and reuse it: dtf('en-US', { month: 'short' }).format(date).
const DTF = {}, dtf = (loc, o) => DTF[loc + JSON.stringify(o)] ||= new Intl.DateTimeFormat(loc, o);
const NF0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const n0 = v => NF0.format(Math.round(v));
// which of the 64 history/careers/NN.json files holds a player (FNV-1a hash; same as scripts/build_history.py)
const shardOf = id => { let h = 2166136261; for (const c of id) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h % 64; };
const FR = { STL: 'LA', SD: 'LAC', OAK: 'LV', RAI: 'LV', RAM: 'LA', OIL: 'TEN', BLC: 'IND', SLC: 'ARI', PHO: 'ARI' }; // old team ids -> today's team (pre-1999 ones from build_pre1999.py)
const initials = name => name.split(' ').map(x => x[0]).slice(0, 2).join('');
const pLabel = p => `${p.name} (${p.pos}, ${p.team})`;
const FANT_KEY = { ppr: 'fantasy_points_ppr', half: 'half', std: 'fantasy_points', custom: 'fantasy_points_ppr' };
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('fumbull.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('fumbull.' + k, JSON.stringify(v)); } catch {} }
};
// Support link: Fumbull's Ko-fi page. The header and footer badges open it directly; #support explains it.
const SUPPORT_URL = 'https://ko-fi.com/fumbull';
const FMT = { ppr: 'PPR', half: 'Half PPR', std: 'Standard', custom: 'Custom' };
const POS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF']; // fantasy positions; DEF is a team defense (D/ST)
const SKILL = POS.slice(0, 4);
let fmt = store.get('fmt', 'ppr');
let follow = new Set(store.get('follow', []));
let D = null; // data
let LIVE = {}; // live scores by game id, from data/live.json (written every 15 to 30 seconds on game days by the server)
const ui = { pcat: '', tcat: '', scat: 'passing', ssort: '', sasc: false, spg: false, smode: 'players', sgrp: 'ALL', smin: 1, pos: 'ALL', q: '', sort: 'pg', ftab: 'startsit', fpos: 'RB', a: '', b: '' };

/* ---------- data ---------- */
async function load() {
  const [meta, teams, players] = await Promise.all([getJSON('meta.json'), getJSON('teams.json'), getJSON('players.json')]);
  const T = Object.fromEntries(teams.map(t => [t.id, t]));
  const P = Object.fromEntries(players.map(p => [p.id, p]));
  const lg = Object.fromEntries(POS.map(p => [p, avg(teams.map(t => t.allowed[p]))]));
  for (const p of players) for (const w of p.wk) Object.defineProperty(w, 'pos', { value: p.pos, enumerable: false, writable: true });
  D = { meta, teams, players, T, P, lg };
  if (brSeason() || meta.playoffs) await poLoad(); // playoff games: on the schedule from January, kept until the next season starts
  liveLoad();
  $('#built').textContent = builtLine(meta);
}

/* ---------- player maths ---------- */
/* ---------- custom league scoring ----------
   Picking "Custom" in the top bar scores every fantasy number with the rules on #scoring (saved in this
   browser as fumbull.scoring). Skill players start from nflverse standard points, which already count
   2-point conversions and return TDs, and add the difference for each rule; kickers and team defenses
   are scored from their stat lines. SC_DEF is standard scoring plus 1 point a catch. */
const SC_DEF = { pyd: 0.04, ptd: 4, int: -2, ryd: 0.1, rtd: 6, rec: 1, reyd: 0.1, retd: 6, fl: -2, tep: 0, rbrec: 0, fg0: 3, fg40: 4, fg50: 5, xp: 1, fgmiss: -1, xpmiss: -1, dsk: 1, dint: 2, fr: 2, sfty: 2, blk: 2, dtd: 6, pa: [10, 7, 4, 1, 0, -1, -4] };
let SCU = { ...SC_DEF, ...store.get('scoring', {}) };
const paTier = pa => pa === 0 ? 0 : pa <= 6 ? 1 : pa <= 13 ? 2 : pa <= 20 ? 3 : pa <= 27 ? 4 : pa <= 34 ? 5 : 6;
// Footer data line, shared wording with static.js: "2026 season, week 15. Data updated Dec 18, 8:30 AM ET."
function builtLine(m) {
  const wk = m.nextWeek && m.nextWeek > m.lastWeek ? m.nextWeek : m.lastWeek;
  const d = new Date(String(m.built).replace(' UTC', 'Z').replace(' ', 'T'));
  const at = isNaN(d) ? m.built : dtf('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }).format(d) + ' ET';
  return `${m.season} season, week ${wk}. Data updated ${at}.`;
}
function custPts(w) {
  const c = SCU, v = k => w[k] || 0;
  if (w.pos === 'K') { const short = v('fgm') - v('fg40') - v('fg50');
    // from the standard points, so blocked kicks are treated the same way as there
    return v('std') + short * (c.fg0 - 3) + v('fg40') * (c.fg40 - 4) + v('fg50') * (c.fg50 - 5) + v('xpm') * (c.xp - 1) + (v('fga') - v('fgm')) * (c.fgmiss + 1) + (v('xpa') - v('xpm')) * (c.xpmiss + 1); }
  if (w.pos === 'DEF') return v('dsk') * c.dsk + v('dint') * c.dint + v('fr') * c.fr + v('sfty') * c.sfty + v('blk') * c.blk + v('dtd') * c.dtd + (w.pa != null ? c.pa[paTier(w.pa)] : 0);
  return v('std') + v('pyd') * (c.pyd - 0.04) + v('ptd') * (c.ptd - 4) + v('int') * (c.int + 2) + v('ryd') * (c.ryd - 0.1) + v('rtd') * (c.rtd - 6)
    + v('rec') * (c.rec + (w.pos === 'TE' ? c.tep : w.pos === 'RB' ? c.rbrec : 0)) + v('yd') * (c.reyd - 0.1) + v('td') * (c.retd - 6) + v('fl') * (c.fl + 2);
}
// The same rules for season totals named as in nflverse (history, trends, draft kit). pos is optional.
const custTot = (x, pos) => { const v = k => x[k] || 0;
  return v('fantasy_points') + v('passing_yards') * (SCU.pyd - 0.04) + v('passing_tds') * (SCU.ptd - 4) + v('passing_interceptions') * (SCU.int + 2) + v('rushing_yards') * (SCU.ryd - 0.1) + v('rushing_tds') * (SCU.rtd - 6)
    + v('receptions') * (SCU.rec + (pos === 'TE' ? SCU.tep : pos === 'RB' ? SCU.rbrec : 0)) + v('receiving_yards') * (SCU.reyd - 0.1) + v('receiving_tds') * (SCU.retd - 6) + v('fumbles_lost_total') * (SCU.fl + 2); };
// points from season totals in the chosen format: std, ppr and receptions, plus the raw totals for custom
const fpOf = (std, ppr, rec, x, pos) => fmt === 'ppr' ? ppr : fmt === 'half' ? std + rec / 2 : fmt === 'custom' && x ? custTot(x, pos) : std;
const scoringSet = o => { SCU = { ...SC_DEF, ...o }; store.set('scoring', o); };
const pts = w => fmt === 'custom' ? custPts(w) : w[fmt] ?? 0;
const games = p => p.wk.length;
const ppg = p => sum(p.wk, pts) / Math.max(1, games(p));
const lastN = (p, n) => avg(p.wk.slice(-n).map(pts));
const nextGame = team => D.T[team]?.games.find(g => g.wk === D.meta.nextWeek);
// a team's game in one week, playoff rounds included
const teamGame = (team, wk) => { if (wk <= 18) return D.T[team]?.games.find(g => g.wk === wk);
  const g = poSched().find(x => x.wk === wk && (x.a === team || x.h === team)); return g && { wk, opp: g.a === team ? g.h : g.a, home: g.h === team, gid: g.gid, date: g.day }; };
// Is he still on p.team? The daily build sets "gone" on a player who left without joining another roster: '' for no team,
// or the team whose practice squad he's on. Lists of a team's players now, and of players to start or pick up, use this.
const here = p => p.gone == null;
const goneTxt = p => p.gone ? `${esc(D.T[p.gone]?.name || p.gone)} practice squad` : 'Not on a team';
const injState = p => {
  const i = p.inj; if (!i || !here(p)) return null;
  if (i.status) return { label: i.status, cls: /out|ir/i.test(i.status) ? 'out' : 'q', note: i.injury };
  if (/did not/i.test(i.practice || '') && i.week >= D.meta.nextWeek) return { label: 'DNP', cls: 'q', note: `${i.injury || ''}, did not practice` };
  if (/limited/i.test(i.practice || '') && i.week >= D.meta.nextWeek) return { label: 'Limited', cls: 'q', note: i.injury };
  if (i.lastStatus === 'Out') return { label: 'Out last wk', cls: 'q', note: i.injury };
  return null;
};
// Fumbull projection (simple, transparent): half recent form, half season average, scaled by how many
// points the opponent allows to the position compared with the league, capped at plus or minus 15%.
// The same formula, week by week, powers the trade calculator (rosValue). Injuries only zero out next week.
function project(p, wk = D.meta.nextWeek, ros = false) {
  if (!here(p)) return { stale: true, gone: true, pts: 0, wk };
  const g = teamGame(p.team, wk);
  if (!g) return { bye: true, pts: 0, wk };
  if (!ros && D.meta.lastWeek - p.wk[p.wk.length - 1].wk > 2) return { stale: true, pts: 0, g, wk };
  const base = 0.5 * lastN(p, 4) + 0.5 * ppg(p);
  const opp = D.T[g.opp];
  const m = Math.min(1.15, Math.max(0.85, opp.allowed[p.pos] / D.lg[p.pos]));
  const st = injState(p);
  const risk = (wk === D.meta.nextWeek || wk > 18) && st && st.cls === 'out' ? 0 : 1;
  return { pts: base * m * risk, base, m, g, opp, st, wk };
}
const usage = (w, k) => w.filter(x => x[k] != null);
function seasonLine(p) {
  const w = p.wk, att = sum(w, 'att'), sk = sum(w, 'sk'), car = sum(w, 'car'), tgt = sum(w, 'tgt');
  return {
    g: w.length, pts: sum(w, pts), ppg: ppg(p), att, cmp: sum(w, 'cmp'), pyd: sum(w, 'pyd'), ptd: sum(w, 'ptd'), int: sum(w, 'int'),
    car, ryd: sum(w, 'ryd'), rtd: sum(w, 'rtd'), tgt, rec: sum(w, 'rec'), yd: sum(w, 'yd'), td: sum(w, 'td'), ay: sum(w, 'ay'), yac: sum(w, 'yac'),
    epaDb: att + sk ? sum(w, 'pepa') / (att + sk) : null,
    cpoe: att ? sum(w, x => (x.cpoe || 0) * (x.att || 0)) / att : null,
    epaCar: car ? sum(w, 'repa') / car : null,
    epaTgt: tgt ? sum(w, 'cepa') / tgt : null,
    ts: avg(usage(w, 'ts').map(x => x.ts)), snap: avg(usage(w, 'snap').map(x => x.snap)),
    adot: tgt ? sum(w, 'ay') / tgt : null,
  };
}

/* ---------- small renderers ---------- */
// Player names: full everywhere, but table cells on phones show "J. Allen" (CSS swaps .nf/.ns under 600px).
const shortName = n => { const w = String(n || '').trim().split(/\s+/); return w.length < 2 || / D\/ST$/.test(n) ? n : `${w[0][0]}. ${w.slice(1).join(' ')}`; };
const nm = n => { const s = shortName(n); return s === n ? esc(n) : `<span class="nf">${esc(n)}</span><span class="ns" aria-hidden="true">${esc(s)}</span>`; };
const pName = nm;
const pLink = p => `<a href="#p-${esc(p.id)}">${p.pos === 'DEF' ? esc(p.name) : nm(p.name)}</a>`;
// Team badges: our own mark for each team, the abbreviation in the team's colours with a slant and two jersey stripes
// (never a real logo). Colours are the .tmb-<team> rules in app.css; old team ids use today's team's colours.
// alone: the badge stands in for the team's name (so it is read out); otherwise it sits before the name, and its letters are
// drawn by the CSS (data-t) so they stay out of screen readers, page titles, and copied text.
const tmb = (id, alone) => { const k = FR[id] || id; return D?.T[k] ? alone ? `<span class="tmb tmb-${esc(k)}" title="${esc(D.T[k].name)}">${esc(id)}</span>` : `<span class="tmb tmb-${esc(k)}" aria-hidden="true" data-t="${esc(id)}"></span>` : alone ? esc(id) : ''; };
const tLink = id => `<a href="#t-${esc(id)}">${tmb(id, 1)}</a>`;
const injPill = p => { const s = injState(p); return s ? ` <span class="pill ${s.cls}" title="${esc(s.note || '')}">${esc(s.label)}</span>` : ''; };
const star = p => `<button class="btn ${follow.has(p.id) ? 'on' : ''}" data-follow="${esc(p.id)}" aria-pressed="${follow.has(p.id)}">${follow.has(p.id) ? '★ Following' : '☆ Follow'}</button>`;
// Segmented control: one button per value, sending data-<key>.
const seg = (key, vals, cur, label) => `<div class="seg" role="group" aria-label="${esc(label)}">${vals.map(x => { const [v, l] = Array.isArray(x) ? x : [x, x === 'ALL' ? 'All' : x]; return `<button data-${key}="${esc(v)}" class="${String(cur) === String(v) ? 'on' : ''}" aria-pressed="${String(cur) === String(v)}">${esc(l)}</button>`; }).join('')}</div>`;
// Team nickname for tight tables: "New York Giants" -> "Giants".
const nick = name => /Football Team$/.test(name) ? 'Football Team' : name.split(' ').pop();
const wlt = (w, l, t) => `${w}-${l}${t ? '-' + t : ''}`; // a win-loss record as text, with ties only when there are any
const rec = t => wlt(t.w, t.l, t.t);
const gameTxt = (p, g) => here(p) ? matchTxt(g) : goneTxt(p);
const matchTxt = g => g ? `<span class="mt-at">${g.home ? 'vs' : '@'}</span> ${tmb(g.opp, 1)}` : 'Bye';
const dateTxt = d => { const [y, m, dd] = d.split('-').map(Number); return dtf(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(y, m - 1, dd)); };
// Kickoff as a date and time in the viewer's own timezone (g.ko is UTC); falls back to the ET game day when there's no time yet.
// "2027-01-10" + "16:30" in US Eastern -> UTC ISO time (for data that only lists ET kickoffs).
const etKo = (day, hm) => { const g = new Date(`${day}T${hm}:00Z`), p = tz => Date.parse(g.toLocaleString('en-US', { timeZone: tz })); return new Date(g.getTime() + p('UTC') - p('America/New_York')).toISOString(); };
// Today's date (or d's) in US Eastern time, "2026-12-20": NFL game dates are Eastern.
const etDay = (d = new Date()) => dtf('en-CA', { timeZone: 'America/New_York' }).format(d);
// URL piece from a name: "Andy Reid" -> "andy-reid" (accents dropped). Coach, referee, and fourth down pages use it.
const slug = n => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// Timeout pips: n filled, the rest of 3 hollow (the live field and the home ticker)
const pips = n => { const k = Math.max(0, Math.min(3, n | 0)); return '<i></i>'.repeat(k) + '<i class="u"></i>'.repeat(3 - k); };
const koTxt = g => { if (!g.ko) return dateTxt(g.date); const d = new Date(g.ko); return dtf(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(d) + ', ' + dtf(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(d); };

function bars(vals, labels, opts = {}) {
  const max = Math.max(1, ...vals.map(v => v ?? 0));
  const best = vals.indexOf(Math.max(...vals.map(v => v ?? -1)));
  return `<div class="bars" role="img" aria-label="${esc(opts.aria || '')}">${vals.map((v, i) => v == null
    ? `<div class="c dim" data-tip="${esc(labels[i])}: ${esc(opts.none || 'no game')}"><i data-s="height:2px"></i></div>`
    : `<div class="c" data-tip="${esc(labels[i])}: ${esc(opts.fmt ? opts.fmt(v) : f1(v))}"><em class="${i === best || i === vals.length - 1 ? '' : 'hide'}">${esc(opts.fmt ? opts.fmt(v) : f1(v))}</em><i data-s="height:${Math.max(1, v / max * 100)}%"></i></div>`).join('')}</div>
    <div class="axis">${labels.map(l => `<span>${esc(l)}</span>`).join('')}</div>`;
}
function hrows(items, max) {
  max = max || Math.max(1, ...items.map(x => x.v));
  return items.map(x => `<div class="hrow"><span>${x.label}</span><span class="t"><i data-s="width:${Math.max(0, x.v / max * 100)}%"></i></span><b>${esc(x.txt ?? f1(x.v))}</b></div>`).join('');
}

/* ---------- views ---------- */
function home() {
  const m = D.meta, cw = curWk(), over = m.lastWeek >= 18;
  const lead = [...D.teams].sort((a, b) => (b.w - b.l) - (a.w - a.l) || (b.pf - b.pa) - (a.pf - a.pa))[0];
  const slate = allGames().filter(g => g.wk === cw).sort((a, b) => (a.ko || a.date).localeCompare(b.ko || b.date));
  // The hero follows the current week: once its first game (usually Thursday night) is played,
  // it talks about that week so far; before then it looks back at the last finished week.
  const weekOf = w => D.players.map(p => ({ p, w: p.wk.find(x => x.wk === w) })).filter(x => x.w).sort((a, b) => pts(b.w) - pts(a.w));
  const played = slate.filter(g => g.pf != null).length, curPts = m.nextWeek > m.lastWeek && played ? weekOf(m.nextWeek) : [];
  const now = curPts.length > 0, wk = now ? m.nextWeek : m.lastWeek, sofar = now && played < slate.length;
  const weekPts = now ? curPts : weekOf(wk);
  const star1 = weekPts[0];
  const left = slate.length - played;
  const crumb = !now ? `week ${wk} is in the books` : sofar ? `week ${wk} is under way, ${played} of ${slate.length} games played` : `week ${wk} is in the books`;
  const slateTxt = over ? (cw < 19 || !left ? '' : cw === 22 ? 'The Super Bowl is next.' : `${left} ${wkGames(cw, left)} to go.`) : !now ? `Week ${m.nextWeek} has ${slate.length} games on the slate.` : sofar ? `${left} more ${left === 1 ? 'game' : 'games'} to go this week.` : '';
  const mine = D.players.filter(p => follow.has(p.id));
  const bestOff = [...D.teams].sort((a, b) => b.offEpa - a.offEpa)[0];
  return `
  <section class="hero"><div class="wrap">
    <span class="crumb">${m.season} season · ${crumb}</span>
    <h1>${esc(lead.name)} ${over ? 'finished with the best record,' : 'lead the league at'} <span class="nw">${rec(lead)}</span></h1>
    <p>Week ${wk}'s top fantasy score ${sofar ? 'so far is' : 'was'} ${esc(star1.p.name)} with ${f1(pts(star1.w))} ${FMT[fmt]} points. ${slateTxt}</p>
    <div class="figs">
      <div class="fig"><b>${f1(pts(star1.w))}</b><span>Top score in week ${wk}${sofar ? ' so far' : ''}</span><small>${esc(star1.p.name)}, ${esc(star1.p.pos)}</small></div>
      <div class="fig"><b>${sgn(bestOff.offEpa)}</b><span>Best offense, EPA per play</span><small>${esc(bestOff.name)}</small></div>
      <div class="fig"><b>${lead.pf - lead.pa > 0 ? '+' : ''}${lead.pf - lead.pa}</b><span>${esc(lead.id)} point differential</span><small>${lead.pf} scored, ${lead.pa} allowed</small></div>
      <div class="fig"><b>${D.players.filter(p => injState(p)).length}</b><span>Fantasy players on injury watch</span><small>Latest reports, week ${m.nextWeek} practice included</small></div>
    </div>
  </div></section>
  <section class="sec"><div class="wrap stack">
    ${slot('home')}
    <div data-jnsec><div class="head"><h2 data-jnh>${cw > 18 ? cap(wkGames(cw)) : `Week ${cw} games`}</h2><a class="more" href="#picks">All picks</a></div>
      <div class="games rail">${slate.map(g => gameCard(g, { implied: true })).join('')}</div>
      <p class="note">Points are the implied team totals from the betting line in the nflverse schedule. ${cw > 18 ? 'Fumbull\'s picks cover the regular season only.' : 'Picks come from the Fumbull model.'}</p></div>
    ${follow.size ? alertsCard() : ''}
    <div class="grid2">
      <div class="card"><h2>Your players</h2>${mine.length ? `<div class="scroll"><table><thead><tr><th class="l">Player</th><th class="l">${wkName(cw)}</th><th>Proj</th><th>Last 3</th></tr></thead><tbody>${mine.map(p => { const pr = project(p, cw), lv = liveOfPlayer(p.id); return `<tr><td class="l">${pLink(p)} <span class="mute small">${esc(p.pos)} ${esc(p.team)}</span>${injPill(p)}</td><td class="l">${gameTxt(p, pr.g)}</td><td>${lv ? `<b class="live" title="Live ${FMT[fmt]} points">${f1(livePts(lv.s))}</b> <span class="small live">live</span>` : pr.bye || pr.stale ? '–' : f1(pr.pts)}</td><td>${f1(lastN(p, 3))}</td></tr>`; }).join('')}</tbody></table></div>`
        : empty('No players followed yet', 'Tap ☆ Follow on any player page. They show up here with their next matchup, projection, and injury news, and you get alerts when something changes.', '<a class="btn" href="#players">Browse players</a>')}</div>
      <div class="card"><h2>Week ${wk} top performers${sofar ? ' so far' : ''}</h2><div class="tops">${POS.map(pos => { const b = weekPts.filter(x => x.p.pos === pos).slice(0, 3); return `<div><h3>${pos}</h3>${hrows(b.map(x => ({ label: pLink(x.p), v: pts(x.w) })), pts(weekPts[0].w))}</div>`; }).join('')}</div></div>
    </div>
  </div></section>`;
}

// Season fantasy rankings and the way into every player page. (This used to be duplicated as a Rankings tab in the fantasy hub.)
function playersView() {
  const q = ui.q.toLowerCase();
  const rows = D.players.filter(p => (ui.pos === 'ALL' || p.pos === ui.pos) && tfOk(p.team) && (!q || p.name.toLowerCase().includes(q) || p.team.toLowerCase() === q))
    .map(p => ({ p, tot: sum(p.wk, pts), pg: ppg(p), l3: lastN(p, 3), best: Math.max(...p.wk.map(pts)), g: games(p) }))
    .filter(r => q || tfOn() || r.g >= 3);
  rows.sort((a, b) => b[ui.sort] - a[ui.sort]);
  const th = (k, t) => `<th><button data-sort="${k}" class="${ui.sort === k ? 'on' : ''}">${t}</button></th>`;
  return `<section class="hero ink"><div class="wrap"><h1>Players</h1><p>Season fantasy rankings for every quarterback, running back, receiver, tight end, kicker, and team defense (D/ST). Click a name for weekly splits, usage, efficiency, and every stat.</p><p class="mt pl-links"><a class="btn" href="#news"><span class="bi" aria-hidden="true">📰</span>Player news</a> <a class="btn" href="#trends">Trends: who's up and down vs past seasons</a> <a class="btn on" href="#minigames"><span class="bi" aria-hidden="true">🎮</span>Mini games: ten daily games</a> <a class="btn" href="#trivia"><span class="bi" aria-hidden="true">🏈</span>Daily trivia: guess the player</a> <a class="btn" href="#clutch"><span class="bi" aria-hidden="true">🧊</span>Clutch ratings</a> <a class="btn" href="#vs"><span class="bi" aria-hidden="true">🛡️</span>Player vs. defense history</a> <a class="btn" href="#era"><span class="bi" aria-hidden="true">⏳</span>Era adjuster</a> <a class="btn" href="#halltracker"><span class="bi" aria-hidden="true">🎯</span>Hall of Fame tracker</a> <a class="btn" href="#milestones"><span class="bi" aria-hidden="true">🏆</span>Records and milestones</a> <a class="btn" href="#numbers"><span class="bi" aria-hidden="true">🎽</span>Jersey numbers</a> <a class="btn" href="#rookies"><span class="bi" aria-hidden="true">🌱</span>Rookie tracker</a> <a class="btn" href="#awards"><span class="bi" aria-hidden="true">🏅</span>Awards race</a> <a class="btn" href="#agecurves"><span class="bi" aria-hidden="true">📈</span>Age curves</a> <a class="btn" href="#drafthits"><span class="bi" aria-hidden="true">🎯</span>Draft pick hit rates</a> <a class="btn" href="#rookieclasses"><span class="bi" aria-hidden="true">🎓</span>Rookie class comparisons</a> <a class="btn" href="#careers"><span class="bi" aria-hidden="true">📊</span>Compare careers</a></p></div></section>
  <section class="sec"><div class="wrap">
    <div class="controls">
      <input type="search" id="q" placeholder="Filter by name or team (e.g. KC)" value="${esc(ui.q)}" aria-label="Filter players">
      ${seg('pos', ['ALL', ...POS], ui.pos, 'Position')}
    </div>
    ${tfPicker()}
    <div class="card flush scroll"><table><thead><tr><th>#</th><th class="l stk">Player</th><th>Pos</th><th>Team</th><th>G</th>${th('tot', 'Total')}${th('pg', 'Per game')}${th('l3', 'Last 3')}${th('best', 'Best week')}</tr></thead>
    <tbody>${rows.slice(0, 150).map((r, i) => `<tr class="${follow.has(r.p.id) ? 'me' : ''}"><td>${i + 1}</td><td class="l stk">${pLink(r.p)}${injPill(r.p)}</td><td>${esc(r.p.pos)}</td><td>${tLink(r.p.team)}</td><td>${r.g}</td><td>${f1(r.tot)}</td><td>${f1(r.pg)}</td><td class="${r.l3 > r.pg * 1.2 ? 'good' : r.l3 < r.pg * 0.8 ? 'bad' : ''}">${f1(r.l3)}</td><td>${f1(r.best)}</td></tr>`).join('') || `<tr><td colspan="9" class="empty">No players match “${esc(ui.q)}”.</td></tr>`}</tbody></table></div>
    <p class="note">${FMT[fmt]} fantasy points; change scoring in the top bar. Last 3 is green when it beats the season average by 20%, red when it trails by 20%. Players with fewer than 3 games are hidden unless you search. Showing the top 150.</p>
  </div></section>`;
}

// Birthdays and zodiac signs. born is "YYYY-MM-DD"; signs use the usual Western (tropical) dates.
const ZODIAC = [[120, '♑', 'Capricorn'], [219, '♒', 'Aquarius'], [321, '♓', 'Pisces'], [420, '♈', 'Aries'], [521, '♉', 'Taurus'],
  [621, '♊', 'Gemini'], [723, '♋', 'Cancer'], [823, '♌', 'Leo'], [923, '♍', 'Virgo'], [1023, '♎', 'Libra'], [1122, '♏', 'Scorpio'],
  [1222, '♐', 'Sagittarius'], [1300, '♑', 'Capricorn']];
const zodiac = born => { const md = +born.slice(5, 7) * 100 + +born.slice(8, 10), z = ZODIAC.find(x => md < x[0]); return { sym: z[1], name: z[2] }; };
const ageOn = (born, d = new Date()) => { const [y, m, dd] = born.split('-').map(Number); return d.getFullYear() - y - ((d.getMonth() + 1) * 100 + d.getDate() < m * 100 + dd ? 1 : 0); };
const isBday = (born, d = new Date()) => born.slice(5) === `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const bornDate = born => dtf('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(born + 'T12:00:00'));
// Facts-line pieces: "Born Dec 20, 1994 (age 32)", "♐ Sagittarius", and a birthday pill on the day. Age only for current players.
function bornFacts(born, { age = true } = {}) {
  if (!born || !/^\d{4}-\d\d-\d\d/.test(born)) return [];
  const z = zodiac(born), bd = isBday(born);
  return [`Born ${esc(bornDate(born))}${age ? ` (age ${ageOn(born)})` : ''}`, `<span title="Zodiac sign"><span aria-hidden="true">${z.sym}</span> ${z.name}</span>`,
    bd && `<span class="pill bday">🎂 ${age ? `Turns ${ageOn(born)} today` : 'Birthday today'}</span>`].filter(Boolean);
}

// Shared header for every player page (fantasy positions and everyone else).
function playerHero(p, { crumb, follow: canFollow, figs = '' }) {
  const t = D.T[p.team], fp = D.P[p.id], st = fp ? injState(fp) : null, inj = fp?.inj || {};
  const facts = [`${esc(p.pos)}${p.jersey ? ` <a href="#number-${esc(p.jersey)}">#${esc(p.jersey)}</a>` : ''}, <a href="#t-${esc(p.team)}">${tmb(p.team)}${esc(t?.name || p.team)}</a>${here(p) ? '' : ` <span class="mute">(left; ${p.gone ? goneTxt(p) : 'not on a team now'})</span>`}`,
    ...(p.born ? bornFacts(p.born) : [p.age && `Age ${esc(p.age)}`]), p.ht && `${Math.floor(p.ht / 12)}′${p.ht % 12}″, ${esc(p.wt)} lb`, p.college && esc(p.college), p.draft && esc(p.draft)].filter(Boolean);
  return `<section class="hero"><div class="wrap">
    <a class="crumb" href="${crumb[0]}">← ${crumb[1]}</a>
    <div class="ph"><div class="avatar" aria-hidden="true">${esc(initials(p.name))}</div>
      <div class="who-t"><h1>${esc(p.name)}</h1><div class="facts">${facts.map(f => `<span>${f}</span>`).join('')}</div>
        ${st ? `<p class="injline"><span class="pill ${st.cls}">${esc(st.label)}</span> ${esc(inj.injury || 'Injury report')}${inj.practice ? `. Latest practice: ${esc(inj.practice)}` : ''}${inj.lastStatus ? `. Week ${D.meta.lastWeek} status: ${esc(inj.lastStatus)}` : ''}.</p>` : ''}</div>
      <div class="acts">${canFollow ? star(p) : ''}<button class="btn" data-cmp-p="${esc(p.id)}">Compare</button>${shareBtn(p.id)}<a class="btn" href="#c-${esc(p.id)}">Career</a>${slot('playerActs', p)}</div></div>
    ${figs}
  </div></section>`;
}

function playerView(id) {
  const p = D.P[id];
  if (!p) return notFound();
  const s = seasonLine(p), pr = project(p), st = injState(p);
  const weeks = Array.from({ length: D.meta.lastWeek }, (_, i) => i + 1);
  const byWk = Object.fromEntries(p.wk.map(w => [w.wk, w]));
  const posRank = D.players.filter(x => x.pos === p.pos).sort((a, b) => sum(b.wk, pts) - sum(a.wk, pts)).findIndex(x => x.id === p.id) + 1;
  const isQB = p.pos === 'QB', isK = p.pos === 'K', isDEF = p.pos === 'DEF';
  const rush = w => w.car ? `${w.car} for ${w.ryd || 0}` : '–';
  const cols = isK ? [['FG', w => `${w.fgm || 0}/${w.fga || 0}`], ['40-49', w => w.fg40 || 0], ['50+', w => w.fg50 || 0], ['Long', w => w.fglng || '–'], ['XP', w => `${w.xpm || 0}/${w.xpa || 0}`]]
    : isDEF ? [['Pts allowed', w => w.pa ?? '–'], ['Sacks', w => w.dsk || 0], ['INT', w => w.dint || 0], ['Fum rec', w => w.fr || 0], ['TD', w => w.dtd || 0], ['Safety', w => w.sfty || 0], ['Blocks', w => w.blk || 0]]
    : isQB
    ? [['Cmp/Att', w => w.att ? `${w.cmp || 0}/${w.att}` : '–'], ['Pass yds', w => w.pyd || 0], ['TD', w => w.ptd || 0], ['INT', w => w.int || 0], ['EPA', w => w.pepa != null ? sgn(w.pepa, 1) : '–'], ['CPOE', w => w.cpoe != null ? sgn(w.cpoe, 1) : '–'], ['Rushing', rush]]
    : [['Snap %', w => w.snap ?? '–'], ['Rushing', rush], ['Tgt', w => w.tgt || 0], ['Tgt %', w => w.ts ? pct(w.ts) : '–'], ['Rec', w => w.rec || 0], ['Rec yds', w => w.yd || 0], ['TD', w => (w.rtd || 0) + (w.td || 0)]];
  const usageVals = weeks.map(k => byWk[k] ? (isK ? (byWk[k].fga || 0) : isDEF ? (byWk[k].pa ?? null) : isQB ? (byWk[k].att || 0) : (byWk[k].snap ?? null)) : null);
  const usageTitle = isK ? 'Field goal attempts' : isDEF ? 'Points allowed' : isQB ? 'Pass attempts' : 'Snap share';
  const l3 = lastN(p, 3);
  const figs = `<div class="figs">
      <div class="fig"><b>${f1(s.pts)}</b><span>${FMT[fmt]} points</span><small>${esc(p.pos)}${posRank} this season</small></div>
      <div class="fig"><b>${f1(s.ppg)}</b><span>Per game</span><small>${s.g} games played</small></div>
      <div class="fig"><b>${f1(l3)}</b><span>Last 3 games</span><small>${l3 >= s.ppg ? 'Trending up' : 'Trending down'}</small></div>
      <div class="fig"><b>${pr.bye ? 'Bye' : pr.stale ? '–' : f1(pr.pts)}</b><span>Week ${D.meta.nextWeek} projection</span><small>${pr.g ? matchTxt(pr.g) : pr.gone ? goneTxt(p) : ''}${st ? ' · ' + esc(st.label) : ''}</small></div>
    </div>`;
  const log = `<div class="scroll"><table><thead><tr><th class="l">Week</th><th class="l">Opp</th><th>${FMT[fmt]}</th>${cols.map(c => `<th>${c[0]}</th>`).join('')}</tr></thead>
    <tbody>${p.wk.map(w => `<tr><td class="l">${w.wk}</td><td class="l">${tLink(w.opp)}</td><td><b>${f1(pts(w))}</b></td>${cols.map(c => `<td>${esc(c[1](w))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const sp = SX?.byId[p.id];
  return `${playerHero(p, { crumb: ['#players', 'All players'], follow: true, figs })}
  <section class="sec"><div class="wrap stack">
    <div class="grid2">
      <div class="card"><h2>${FMT[fmt]} points by week</h2>${bars(weeks.map(k => byWk[k] ? pts(byWk[k]) : null), weeks.map(String), { aria: 'Fantasy points by week', none: 'did not play' })}<p class="note">Grey stubs are byes or missed games.</p></div>
      <div class="card"><h2>${usageTitle} by week</h2>${bars(usageVals, weeks.map(String), { aria: usageTitle + ' by week', fmt: v => isQB || isK || isDEF ? String(v) : v + '%', none: 'no data' })}<p class="note">${isK ? 'Field goal tries per game. More tries means more chances to score.' : isDEF ? 'Points the opponent scored. Fewer is better for a fantasy defense.' : isQB ? 'Attempts per game.' : 'Share of the offense’s snaps, from nflverse snap counts.'}</p></div>
    </div>
    ${trendCard(p, weeks, byWk)}
    ${seasonsCard(p)}
    ${slot('player', p)}
    ${draftCard(p.id, p.college)}
    ${collegeCard(p.id)}
    ${effCard(p, s)}
    ${splitsCard(p)}
    ${sp ? statBlock(sp, log) : `<div class="card"><h2>Game log</h2>${log}</div>`}
  </div></section>`;
}

// Weekly trend lines on player pages: usage shares for RB/WR/TE, passing efficiency for QBs.
function trendCard(p, weeks, byWk) {
  const g = k => byWk[k], tipX = i => { const w = g(weeks[i]); return `Week ${weeks[i]}${w ? ' vs ' + w.opp : ''}`; };
  const x = weeks.map(String), pc = v => Math.round(v) + '%';
  if (p.pos === 'QB') {
    const ep = weeks.map(k => g(k)?.pepa ?? null), cp = weeks.map(k => g(k)?.cpoe ?? null);
    const avg = a => { const v = a.filter(x => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
    const ea = avg(ep), ca = avg(cp);
    if (ea == null) return '';
    return `<div class="grid2">
      <div class="card"><h2>Passing EPA by week</h2>${lineChart({ aria: `${p.name} passing expected points added by week`, x, tipX, zero: true, fmt: v => sgn(v, 1), series: [{ name: 'Passing EPA', vals: ep }], ref: { v: ea, label: `Avg ${sgn(ea, 1)}` } })}
        <p class="note">Expected points added on passing plays. Above 0 means the passing game added points beyond what the down, distance, and field position expected.</p></div>
      ${ca != null ? `<div class="card"><h2>Completion % over expected</h2>${lineChart({ aria: `${p.name} completion percentage over expected by week`, x, tipX, zero: true, fmt: v => sgn(v, 1), series: [{ name: 'CPOE', vals: cp }], ref: { v: ca, label: `Avg ${sgn(ca, 1)}` } })}
        <p class="note">How much more (or less) often passes were caught than expected, given how hard each throw was.</p></div>` : ''}
    </div>`;
  }
  if (!['RB', 'WR', 'TE'].includes(p.pos)) return '';
  const series = [
    { name: 'Snap share', vals: weeks.map(k => g(k)?.snap ?? null) },
    { name: 'Target share', vals: weeks.map(k => g(k) ? (g(k).ts ?? 0) * 100 : null) },
    { name: 'Air-yard share', vals: weeks.map(k => g(k) ? (g(k).ays ?? 0) * 100 : null) },
  ].filter(se => se.vals.some(v => v));
  if (!series.length) return '';
  return `<div class="card"><h2>Usage trends</h2>${lineChart({ aria: `${p.name} snap share, target share, and air-yard share by week`, x, tipX, zero: series.some(se => se.vals.some(v => v < 0)), yMin: 0, fmt: pc, series })}
    <p class="note">Snap share: the share of the team's offensive plays the player was on the field for. Target share: the share of team targets thrown their way. Air-yard share: their share of the team's yards thrown downfield. Rising lines usually come before bigger fantasy weeks.</p></div>`;
}
// Efficiency and usage: each number with where it ranks among the position. Falls back to plain numbers
// for players with too few games to rank.
function effCard(p, s) {
  if (p.pos === 'K' || p.pos === 'DEF') {
    const w = p.wk, g = Math.max(1, w.length);
    const eff = p.pos === 'K' ? [
      ['Field goals', `${sum(w, 'fgm')} of ${sum(w, 'fga')}`, sum(w, 'fga') ? pct(sum(w, 'fgm') / sum(w, 'fga')) + ' made' : ''],
      ['From 50+', sum(w, 'fg50'), `${sum(w, 'fg40')} more from 40-49`],
      ['Longest', Math.max(0, ...w.map(x => x.fglng || 0)) || '–', 'yards'],
      ['Extra points', `${sum(w, 'xpm')} of ${sum(w, 'xpa')}`, ''],
      ['FG tries per game', f1(sum(w, 'fga') / g), 'Volume drives kicker scoring'],
    ] : [
      ['Points allowed', f1(sum(w, 'pa') / g), 'per game'],
      ['Sacks', sum(w, 'dsk'), `${f1(sum(w, 'dsk') / g)} per game`],
      ['Takeaways', sum(w, 'dint') + sum(w, 'fr'), `${sum(w, 'dint')} INT, ${sum(w, 'fr')} fumbles`],
      ['TDs', sum(w, 'dtd'), 'defense and special teams'],
      ['Safeties and blocks', sum(w, 'sfty') + sum(w, 'blk'), ''],
    ];
    return `<div class="card"><h2>${p.pos === 'K' ? 'Kicking' : 'Defense'} profile</h2><div class="kv">${eff.map(([k, v, n]) => `<div><span>${k}</span><b>${esc(v)}</b><small>${esc(n)}</small></div>`).join('')}</div>
      <p class="note">${p.pos === 'K' ? 'Scoring: field goals of 0-39 yards 3, 40-49 4, 50+ 5, extra points 1, misses -1.' : 'Scoring: sack 1, interception, fumble recovery, safety, or blocked kick 2, touchdown 6, plus points allowed (0: 10, 1-6: 7, 7-13: 4, 14-20: 1, 21-27: 0, 28-34: -1, 35+: -4).'} Same in every format.</p></div>`;
  }
  const rows = percentileRows(p);
  if (rows.length) return `<div class="card"><h2>Efficiency and usage</h2><p class="mute small sub">How ${esc(p.name.split(' ').slice(-1)[0])} ranks among ${esc(p.pos)}s. 100 is the best.</p>
    <div class="pcts">${rows.map(r => `<div class="pc" data-tip="Better than ${r.pc}% of ${r.n} qualifying ${esc(p.pos)}s"><span>${esc(r.label)}</span><em>${esc(r.shown)}</em><span class="pt"><i data-s="width:${Math.max(2, r.pc)}%;background:${r.pc >= 67 ? 'var(--good)' : r.pc >= 34 ? 'var(--warn)' : 'var(--bad)'}"></i></span><b>${r.pc}</b></div>`).join('')}</div>
    <p class="note">Percentile among ${esc(p.pos)}s with 4 or more games. Rates only count players with at least a quarter of the leader's volume. For interceptions and sacks, fewer is better.</p></div>`;
  const isQB = p.pos === 'QB', isRB = p.pos === 'RB';
  const eff = isQB ? [
    ['EPA per dropback', s.epaDb != null ? sgn(s.epaDb) : '–', 'Expected points added per pass attempt or sack'],
    ['CPOE', s.cpoe != null ? sgn(s.cpoe, 1) + '%' : '–', 'Completion % over expected'],
    ['Comp %', s.att ? pct(s.cmp / s.att) : '–', `${s.cmp} of ${s.att}`],
    ['Pass TD / INT', `${s.ptd} / ${s.int}`, `${s.pyd.toLocaleString()} yards`],
    ['Rush yards', s.ryd, `${s.car} carries, ${s.rtd} TD`],
  ] : [
    ['Snap share', s.snap ? Math.round(s.snap) + '%' : '–', 'Average share of offensive snaps'],
    ['Target share', s.ts ? pct(s.ts) : '–', `${s.tgt} targets`],
    isRB ? ['EPA per carry', s.epaCar != null ? sgn(s.epaCar) : '–', `${s.car} carries, ${s.ryd} yards`] : ['EPA per target', s.epaTgt != null ? sgn(s.epaTgt) : '–', 'Expected points added when targeted'],
    isRB ? ['Rush TD', s.rtd, `${s.car ? f1(s.ryd / s.car) : '–'} yards per carry`] : ['aDOT', s.adot != null ? f1(s.adot) : '–', 'Average depth of target, yards'],
    ['Receiving', `${s.rec}-${s.yd}-${s.td}`, 'Catches, yards, TDs'],
  ];
  return `<div class="card"><h2>Efficiency and usage</h2><div class="kv">${eff.map(([k, v, n]) => `<div><span>${k}</span><b>${esc(v)}</b><small>${esc(n)}</small></div>`).join('')}</div>
    <p class="note">Position ranks appear once a player has 4 or more games.</p></div>`;
}

function teamsView() {
  // The team filter narrows the standings to a conference or division; a picked team shows its division, highlighted.
  const divs = [...new Set(D.teams.map(t => t.conf + ' ' + t.div))].filter(d => !tfOn() || (TF.team ? D.T[TF.team].conf + ' ' + D.T[TF.team].div === d : D.teams.some(t => t.conf + ' ' + t.div === d && tfOk(t.id))));
  return `<section class="hero ink"><div class="wrap"><h1>Who's good, really?</h1><p>Each team's offense and defense measured by expected points added per play. Up and to the right is good on both sides of the ball. Click a team for its page: every season since 1999, and this one.</p><p class="mt pl-links"><a class="btn" href="#analytics"><span class="bi" aria-hidden="true">🧮</span>Advanced analytics</a> <a class="btn" href="#playoffs"><span class="bi" aria-hidden="true">📈</span>Playoff odds and simulator</a> <a class="btn" href="#oddstracker"><span class="bi" aria-hidden="true">📉</span>Playoff odds week by week</a> <a class="btn" href="#predict-standings"><span class="bi" aria-hidden="true">🔮</span>Predict the standings</a> <a class="btn" href="#winsbyday"><span class="bi" aria-hidden="true">📅</span>Wins by day of the week</a> <a class="btn" href="#stadiums"><span class="bi" aria-hidden="true">🏟️</span>Stadium guide</a> <a class="btn" href="#franchises"><span class="bi" aria-hidden="true">📜</span>Franchise timelines</a> <a class="btn" href="#alltime"><span class="bi" aria-hidden="true">⭐</span>All-time team builder</a> <a class="btn" href="#h2h"><span class="bi" aria-hidden="true">⚔️</span>Head-to-head history</a> <a class="btn" href="#rivalries"><span class="bi" aria-hidden="true">🔥</span>Rivalries since 1920</a> <a class="btn" href="#fourth"><span class="bi" aria-hidden="true">🎲</span>Fourth down grades</a> <a class="btn" href="#refs"><span class="bi" aria-hidden="true">🦓</span>Referee crew stats</a> <a class="btn" href="#tendencies"><span class="bi" aria-hidden="true">📋</span>Play-calling tendencies</a> <a class="btn" href="#special"><span class="bi" aria-hidden="true">🦵</span>Special teams</a> <a class="btn" href="#twins"><span class="bi" aria-hidden="true">👯</span>Season twins</a> <a class="btn" href="#defense"><span class="bi" aria-hidden="true">🛡️</span>Defense deep dive</a> <a class="btn" href="#needs"><span class="bi" aria-hidden="true">🧩</span>Offseason needs</a> <a class="btn" href="#sos"><span class="bi" aria-hidden="true">🗓️</span>Next season's schedule strength</a> <a class="btn" href="#offseason"><span class="bi" aria-hidden="true">📝</span>Offseason hub: free agents and cap room</a> <a class="btn" href="#pickvalue"><span class="bi" aria-hidden="true">💱</span>Draft pick trade value chart</a></p>
    <div class="card chart-card"><svg class="scatter" id="scatter" role="group" aria-label="Offense EPA per play against defense EPA per play for all 32 teams"></svg></div></div></section>
  <section class="sec"><div class="wrap"><div class="head"><h2>Standings</h2></div>${tfPicker()}${TF.team ? `<p class="mt0"><a class="btn" href="#t-${esc(TF.team)}">Open the ${esc(D.T[TF.team].name)} page</a></p>` : ''}<div class="grid4">${divs.map(d => {
    const ts = D.teams.filter(t => t.conf + ' ' + t.div === d).sort((a, b) => (b.w + b.t / 2) / (b.w + b.l + b.t) - (a.w + a.t / 2) / (a.w + a.l + a.t) || (b.pf - b.pa) - (a.pf - a.pa));
    return `<div class="card stand-card"><h3>${esc(d)}</h3><table class="stand"><thead><tr><th>Team</th><th>W-L</th><th>Diff</th><th>Off EPA</th></tr></thead><tbody>${ts.map(t => `<tr class="${TF.team === t.id ? 'me' : ''}"><td><a href="#t-${esc(t.id)}" title="${esc(t.name)}">${tmb(t.id)}${esc(nick(t.name))}</a></td><td>${rec(t)}</td><td class="${t.pf > t.pa ? 'good' : 'bad'}">${t.pf - t.pa > 0 ? '+' : ''}${t.pf - t.pa}</td><td>${sgn(t.offEpa)}</td></tr>`).join('')}</tbody></table></div>`;
  }).join('')}</div></div></section>
  <section class="sec"><div class="wrap"><div class="card"><h2>Pass or run? Every team</h2>
    <p class="mute small">Pass rate over expected for the season: how much more often each team throws than an average team would in the same situations.</p>
    ${divBars(D.teams.filter(t => proe(t) != null).sort((a, b) => proe(b) - proe(a)).map(t => ({ label: t.id, href: '#t-' + t.id, v: proe(t) * 100, on: tfOn() && tfOk(t.id), tip: `${t.name}: ${sgn(proe(t) * 100, 1)}% pass rate over expected (passes ${pct(t.tot.pbp_db / t.tot.pbp_plays)} of plays)` })), { fmt: v => sgn(v, 1) + '%', legend: ['Run-heavy', 'Pass-heavy'] })}
  </div></div></section>`;
}

function drawScatter() {
  const svg = $('#scatter'); if (!svg) return;
  const W = svg.clientWidth, H = svg.clientHeight, pad = { l: 46, r: 18, t: 18, b: 40 };
  if (W < 120) return;
  const xs = D.teams.map(t => t.offEpa), ys = D.teams.map(t => -t.defEpa);
  const ext = a => { const m = Math.max(...a.map(Math.abs)) * 1.12; return [-m, m]; };
  const [x0, x1] = ext(xs), [y0, y1] = ext(ys);
  const X = v => pad.l + (v - x0) / (x1 - x0) * (W - pad.l - pad.r), Y = v => H - pad.b - (v - y0) / (y1 - y0) * (H - pad.t - pad.b);
  const small = W < 520;
  svg.innerHTML = `
    <line x1="${X(0)}" x2="${X(0)}" y1="${pad.t}" y2="${H - pad.b}" stroke="var(--line)"/>
    <line x1="${pad.l}" x2="${W - pad.r}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--line)"/>
    <text x="${W - pad.r}" y="${H - 10}" text-anchor="end">Better offense →</text>
    <text x="14" y="${pad.t}" transform="rotate(-90 14 ${pad.t})" text-anchor="end">Better defense →</text>
    ${(() => { const placed = [], out = [];
      for (const t of [...D.teams].sort((a, b) => b.offEpa - a.offEpa)) {
        const cx = X(t.offEpa), cy = Y(-t.defEpa), w = t.id.length * 8 + 4;
        const tries = [[cx + 8, cy + 4, 'start'], [cx - 8, cy + 4, 'end'], [cx, cy - 9, 'middle'], [cx, cy + 17, 'middle']];
        const box = ([x, y, a]) => { const x0 = a === 'start' ? x : a === 'end' ? x - w : x - w / 2; return [x0, y - 11, x0 + w, y + 2]; };
        const hit = b => placed.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
        const pick = tries.find(tr => !hit(box(tr))) || tries[0];
        placed.push(box(pick));
        out.push(`<a href="#t-${esc(t.id)}" data-tip="${esc(t.name)} (${rec(t)}): offense ${sgn(t.offEpa)}, defense ${sgn(t.defEpa)} EPA per play">
      <circle cx="${cx}" cy="${cy}" r="${small ? 5 : 6}" fill="var(--bar)" stroke="var(--card)" stroke-width="2"/>
      <text class="lbl" x="${pick[0]}" y="${pick[1]}" text-anchor="${pick[2]}">${esc(t.id)}</text>
      <circle cx="${cx}" cy="${cy}" r="14" fill="transparent"/></a>`);
      }
      return out.join(''); })()}`;
}

// This season's page for a team, and the team a route is that page for ('' when it isn't one; past seasons are teamseason.js).
const tNow = id => `#ts-${esc(id)}-${D.meta.season}`;
const nowTeam = h => { const m = h.match(/^ts-([a-z]{2,3})-(\d{4})$/i), id = m?.[1].toUpperCase(); return m && +m[2] === D.meta.season ? FR[id] || id : ''; };
function teamView(id) {
  const t = D.T[id];
  if (!t) return notFound();
  const played = t.games.filter(g => g.res), upcoming = t.games.filter(g => !g.res);
  const roster = D.players.filter(p => p.team === id).sort((a, b) => sum(b.wk, pts) - sum(a.wk, pts));
  const divRank = D.teams.filter(x => x.conf === t.conf && x.div === t.div).sort((a, b) => b.w - a.w || (b.pf - b.pa) - (a.pf - a.pa)).findIndex(x => x.id === id) + 1;
  return `<section class="hero"><div class="wrap">
    <a class="crumb" href="#t-${esc(id)}">← ${esc(t.name)}, all seasons</a><p class="pv-k">${D.meta.season} season</p>
    <div class="ph"><div class="tmb-big">${tmb(t.id)}</div><div class="who-t"><h1>${esc(t.name)}</h1></div><div class="acts"><a class="btn on" href="#t-${esc(id)}">All seasons</a>${slot('teamActs', t, 'now')}<button class="btn" data-cmp-t="${esc(t.id)}">Compare</button></div></div><p>${rec(t)}, ${ord(divRank)} in the ${esc(t.conf)} ${esc(t.div)}. They score ${f1(t.pf / Math.max(1, played.length))} and allow ${f1(t.pa / Math.max(1, played.length))} points a game.</p>
    <div class="figs">
      <div class="fig"><b>${sgn(t.offEpa)}</b><span>Offense EPA per play</span><small>${ord(t.offEpaRank)} in the NFL</small></div>
      <div class="fig"><b>${sgn(t.defEpa)}</b><span>Defense EPA per play allowed</span><small>${ord(t.defEpaRank)} in the NFL (lower is better)</small></div>
      <div class="fig"><b>${t.tot.pbp_plays ? pct(t.tot.pbp_succ / t.tot.pbp_plays) : '–'}</b><span>Success rate</span><small>Pass rate ${pct(t.passRate)}</small></div>
      <div class="fig"><b>${f1(t.ypg)}</b><span>Yards per game</span><small>Passing plus rushing</small></div>
    </div></div></section>${slot('teamTop', t)}
  <section class="sec"><div class="wrap stack"><div class="grid2">
    ${teamResults(played)}
    <div class="card"><h2>Still to play</h2>${upcoming.length ? `<div class="scroll"><table><thead><tr><th>Week</th><th class="l">Opponent</th><th>Date</th><th>Line</th></tr></thead><tbody>${upcoming.map(g => `<tr><td>${g.wk}</td><td class="l">${g.home ? 'vs' : '@'} <a href="${tNow(g.opp)}">${tmb(g.opp, 1)}</a> <span class="mute small">${rec(D.T[g.opp])}</span></td><td>${dateTxt(g.date)}</td><td>${g.spread != null ? (g.spread > 0 ? `${esc(id)} -${g.spread}` : g.spread < 0 ? `${esc(g.opp)} ${g.spread}` : 'Pick') : '–'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="mute">Regular season complete.</p>'}
      <h3 class="mt">Fantasy points allowed per game</h3>
      ${teamAllowed(t)}</div>
  </div>
  ${teamTrends(t)}
  <div class="card"><h2>Skill players</h2>
    <div class="scroll"><table><thead><tr><th class="l">Player</th><th>Pos</th><th>G</th><th>${FMT[fmt]}</th><th>Per game</th><th>Snap %</th><th>Tgt share</th></tr></thead><tbody>
    ${roster.slice(0, 20).map(p => { const s = seasonLine(p); return `<tr><td class="l">${pLink(p)}${injPill(p)}${here(p) ? '' : ' <span class="mute small">Left the team</span>'}</td><td>${esc(p.pos)}</td><td>${s.g}</td><td>${f1(s.pts)}</td><td>${f1(s.ppg)}</td><td>${s.snap ? Math.round(s.snap) + '%' : '–'}</td><td>${s.ts ? pct(s.ts) : '–'}</td></tr>`; }).join('')}
    </tbody></table></div></div>${slot('teamRoster', id, D.meta.season)}${teamStatBlock(t)}${slot('team', t)}
  </div></section>`;
}

// Pieces of a season's team page, shared with the past seasons in teamseason.js (F.teamParts). They take a team shaped
// like teams.json's, with games as {wk, home, opp, res, pf, pa, gid} and, for playoff games, rd (the round).
const wkTxt = g => g.rd || `Week ${g.wk}`;
function teamResults(played) {
  const mx = Math.max(7, ...played.map(g => Math.abs(g.pf - g.pa)));
  return `<div class="card"><h2>Results</h2><div class="strip">${played.map(g => `<a class="${g.res}" href="${g.href || gHash(g.gid)}" data-tip="${wkTxt(g)}: ${g.home ? 'vs' : 'at'} ${esc(g.opp)}, ${g.pf}-${g.pa}"><span>${g.home ? 'vs' : '@'} ${esc(g.opp)}</span><b>${g.pf}-${g.pa}</b></a>`).join('')}</div>
      <h3 class="mt">Margin by game</h3>
      <div class="div">${played.map(g => { const m = g.pf - g.pa, h = Math.abs(m) / mx * 100, bar = `<i data-s="height:${m ? h + '%' : '10px'};background:${m > 0 ? 'var(--good)' : m ? 'var(--bad)' : 'var(--tie)'}"></i>`; return `<div class="c" data-tip="${wkTxt(g)} ${g.home ? 'vs' : 'at'} ${esc(g.opp)}: ${m ? (m > 0 ? '+' : '') + m : 'tie'}"><span class="up">${m >= 0 ? bar : ''}</span><span class="dn">${m < 0 ? bar : ''}</span></div>`; }).join('')}</div>
      <div class="axis">${played.map(g => `<span>${g.rd ? 'P' : g.wk}</span>`).join('')}</div></div>`;
}
const teamAllowed = t => `${hrows(POS.map(pos => ({ label: `To ${pos}s`, v: t.allowed[pos], txt: `${f1(t.allowed[pos])}` })))}
      <p class="note">${POS.map(pos => `${pos}: ${ord(t.allowedRank[pos])} toughest`).join(' · ')}. Always PPR.</p>`;

// Team page: offense and defense EPA per play by week, and pass rate over expected by week.
const proe = t => t.tot.pbp_xpass_n ? t.tot.pbp_db / t.tot.pbp_plays - t.tot.pbp_xpass / t.tot.pbp_xpass_n : null;
function teamTrends(t) {
  const gs = t.games.filter(g => g.oe != null);
  if (gs.length < 2) return '';
  const x = gs.map(g => String(g.wk)), tipX = i => `Week ${gs[i].wk} ${gs[i].home ? 'vs' : 'at'} ${gs[i].opp} (${gs[i].res} ${gs[i].pf}-${gs[i].pa})`;
  const pr = proe(t), hasPr = gs.some(g => g.proe != null); // nflverse has no expected pass rate for 1999 and 2000
  return `<div class="${hasPr ? 'grid2' : 'stack'}">
    <div class="card"><h2>Efficiency by week</h2>${lineChart({ aria: `${t.name} offense and defense EPA per play by week`, x, tipX, zero: true, fmt: v => sgn(v, 2), series: [{ name: 'Offense', vals: gs.map(g => g.oe) }, { name: 'Defense allowed', vals: gs.map(g => g.de) }] })}
      <p class="note">Expected points added per play. For the offense, higher is better. For the defense, it's what opponents gained, so lower is better.</p></div>
    ${hasPr ? `<div class="card"><h2>Pass or run?</h2>${lineChart({ aria: `${t.name} pass rate over expected by week`, x, tipX, zero: true, fmt: v => sgn(v, 0) + '%', series: [{ name: 'Pass rate over expected', vals: gs.map(g => g.proe == null ? null : g.proe * 100) }] })}
      <p class="note">How much more often they passed than an average team would in the same down, distance, field position, and score. Above 0 is pass-heavy, below 0 is run-heavy.${pr != null ? ` Season: ${sgn(pr * 100, 1)}%.` : ''}</p></div>` : ''}
  </div>`;
}
/* ---------- Sleeper league sync ----------
   Talks to Sleeper's free public API straight from the browser (no sign-in, no key). The league
   choice is kept in this browser only. Players are matched through the Sleeper ids in nflverse's
   roster file (players.json "sl"). */
const SL_API = 'https://api.sleeper.app/v1';
let SL = store.get('sleeper', null); // { user, uid, lid, lname, fmt }
const SLD = { rosters: null, users: null, league: null, tpicks: null, found: null, err: '', busy: false, map: null };
const slMap = () => SLD.map ||= Object.fromEntries(D.players.filter(p => p.sl).map(p => [p.sl, p]));
async function slGet(path) {
  const r = await fetch(SL_API + path);
  if (!r.ok) throw new Error(`Sleeper answered ${r.status}`);
  return r.json();
}
const slRun = async fn => { SLD.busy = true; SLD.err = ''; route(true); try { await fn(); } catch (e) { SLD.err = e.message === 'Failed to fetch' ? 'Couldn\'t reach Sleeper. Check your connection and try again.' : e.message; } SLD.busy = false; route(true); };
const slFind = name => slRun(async () => {
  const u = await slGet('/user/' + encodeURIComponent(name.trim()));
  if (!u) throw new Error(`No Sleeper user called "${name.trim()}".`);
  const leagues = await slGet(`/user/${u.user_id}/leagues/nfl/${D.meta.season}`);
  SLD.found = { u, leagues: leagues || [] };
  if (!SLD.found.leagues.length) throw new Error(`${u.display_name} has no ${D.meta.season} NFL leagues on Sleeper.`);
});
const slLink = lid => slRun(async () => {
  const { u, leagues } = SLD.found, L = leagues.find(x => x.league_id === lid);
  const rec = L?.scoring_settings?.rec ?? 1;
  SL = { user: u.display_name || u.username, uid: u.user_id, lid, lname: L?.name || 'League', fmt: rec >= 1 ? 'ppr' : rec >= 0.5 ? 'half' : 'std', slots: L?.roster_positions || [], sc: L?.scoring_settings || null };
  store.set('sleeper', SL); SLD.found = null; SLD.rosters = null;
  fmt = SL.fmt; store.set('fmt', fmt); $('#fmt').value = fmt;
  FB.sfFromLeague?.(L);
  await slLoad();
});
async function slLoad() {
  // the league itself and its traded picks only feed draft-pick ownership, so a failure there doesn't stop the sync
  const [rosters, users, league, tpicks] = await Promise.all([slGet(`/league/${SL.lid}/rosters`), slGet(`/league/${SL.lid}/users`),
    slGet(`/league/${SL.lid}`).catch(() => null), slGet(`/league/${SL.lid}/traded_picks`).catch(() => null)]);
  SLD.rosters = rosters || []; SLD.users = users || []; SLD.league = league; SLD.tpicks = tpicks;
}
const slUnlink = () => { SL = null; store.set('sleeper', null); SLD.rosters = SLD.users = SLD.found = null; };
// League state, once loaded: my roster, everyone's rostered players, team names.
function slState() {
  if (!SL || !SLD.rosters) return null;
  const M = slMap(), mine = SLD.rosters.find(r => r.owner_id === SL.uid || (r.co_owners || []).includes(SL.uid));
  const name = r => { const u = SLD.users.find(x => x.user_id === r.owner_id); return u?.metadata?.team_name || u?.display_name || `Team ${r.roster_id}`; };
  const taken = new Set(SLD.rosters.flatMap(r => r.players || []));
  return { mine, name, taken, M, teams: SLD.rosters.filter(r => r !== mine), picks: slPicks,
    ids: r => (r?.players || []).map(id => M[id]?.id).filter(Boolean), unmatched: r => (r?.players || []).filter(id => !M[id]).length };
}
// The rookie draft picks a roster owns for the next three drafts, as Dynasty Dealer pick ids: its own picks unless
// traded away, plus the ones it got in trades. Next year's picks are early, mid, or late by the original team's
// place in the current standings (fewest wins picks first); later years count as mid. Rounds 1 to 4 only.
function slPicks(r) {
  if (!r || !SLD.rosters) return [];
  const season = +(SLD.league?.season || D.meta.season), rounds = Math.min(4, SLD.league?.settings?.draft_rounds || 4);
  const owner = new Map((SLD.tpicks || []).map(t => [`${t.season}-${t.round}-${t.roster_id}`, t.owner_id]));
  const order = SLD.rosters.slice().sort((x, y) => (x.settings?.wins || 0) - (y.settings?.wins || 0) || (x.settings?.fpts || 0) - (y.settings?.fpts || 0)).map(x => x.roster_id);
  const n = order.length || 12, tier = (y, orig) => { if (y !== season + 1) return 'mid'; const i = order.indexOf(orig); return i < n / 3 ? 'early' : i < n * 2 / 3 ? 'mid' : 'late'; };
  const out = [];
  for (let y = season + 1; y <= season + 3; y++) for (let rd = 1; rd <= rounds; rd++) for (const o of SLD.rosters) {
    if ((owner.get(`${y}-${rd}-${o.roster_id}`) ?? o.roster_id) === r.roster_id) out.push(`pick_${y}_${rd}_${tier(y, o.roster_id)}`);
  }
  return out;
}
const slTaken = p => { const s = slState(); return !!(s && p.sl && s.taken.has(p.sl)); };
const slMine = p => { const s = slState(); return !!(s?.mine && p.sl && (s.mine.players || []).includes(p.sl)); };
// Best lineup from projections, slot by slot: fixed positions first, then the flex spots.
const SLOT_OK = { QB: ['QB'], RB: ['RB'], WR: ['WR'], TE: ['TE'], FLEX: ['RB', 'WR', 'TE'], WRRB_FLEX: ['RB', 'WR'], REC_FLEX: ['WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'], K: ['K'], DEF: ['DEF'] };
function slLineup(s) {
  const roster = (s.mine.players || []).map(id => s.M[id]).filter(Boolean).map(p => ({ p, pr: project(p) }));
  const slots = (SL.slots || []).filter(x => SLOT_OK[x]).sort((a, b) => SLOT_OK[a].length - SLOT_OK[b].length);
  const used = new Set(), lineup = slots.map(slot => {
    const best = roster.filter(x => !used.has(x.p.id) && SLOT_OK[slot].includes(x.p.pos) && !x.pr.bye).sort((a, b) => b.pr.pts - a.pr.pts)[0];
    if (best) used.add(best.p.id);
    return { slot, x: best };
  });
  return { lineup, bench: roster.filter(x => !used.has(x.p.id)).sort((a, b) => b.pr.pts - a.pr.pts) };
}
function leagueTab() {
  const wk = D.meta.nextWeek;
  if (!SL) {
    const f = SLD.found;
    return `<div class="card"><h2>Connect your Sleeper league</h2>
      <p class="mute">Enter your Sleeper username. Start or sit, waivers, and the trade calculator will then use your real roster and your league's free agents. Fumbull asks Sleeper directly and keeps the choice in this browser only.</p>
      <div class="controls"><label class="grow">Sleeper username <input id="sl-user" autocomplete="off" placeholder="e.g. fumbullfan" value="${esc(f?.u?.username || '')}"></label><button class="btn" data-slfind="1" ${SLD.busy ? 'disabled' : ''}>${SLD.busy ? 'Looking…' : 'Find my leagues'}</button></div>
      ${SLD.err ? `<p class="bad">${esc(SLD.err)}</p>` : ''}
      ${f?.leagues.length ? `<h3>Pick a league</h3><div class="leagues">${f.leagues.map(L => `<button class="btn ghost" data-sllink="${esc(L.league_id)}"><b>${esc(L.name)}</b><span class="mute small">${esc(L.total_rosters)} teams · ${(L.scoring_settings?.rec ?? 1) >= 1 ? 'PPR' : (L.scoring_settings?.rec ?? 1) >= 0.5 ? 'Half PPR' : 'Standard'}</span></button>`).join('')}</div>` : ''}
      <p class="note">Only Sleeper for now. Sleeper's API is free for non-commercial use, which Fumbull is.</p></div>`;
  }
  const s = slState();
  if (!s) { if (!SLD.busy && !SLD.err) { SLD.busy = true; setTimeout(() => slRun(slLoad)); } return `<div class="card">${SLD.err ? `<p class="bad">${esc(SLD.err)}</p><button class="btn" data-slreload="1">Try again</button>` : loadingHTML()}</div>`; }
  if (!s.mine) return `<div class="card"><h2>${esc(SL.lname)}</h2><p>We couldn't find a team for ${esc(SL.user)} in this league.</p><button class="btn" data-slunlink="1">Pick another league</button></div>`;
  const { lineup, bench } = slLineup(s), starters = new Set(s.mine.starters || []);
  const status = p => starters.has(p.sl) ? '<span class="pill">Starting</span>' : '<span class="mute small">Bench</span>';
  const swaps = lineup.filter(x => x.x && !starters.has(x.x.p.sl)).map(x => x.x.p);
  const sits = bench.filter(x => starters.has(x.p.sl)).map(x => x.p);
  const gain = sum(swaps, p => project(p).pts) - sum(sits, p => project(p).pts);
  const row = (label, x) => x ? `<tr class="${follow.has(x.p.id) ? 'me' : ''}"><td class="l">${label}</td><td class="l">${pLink(x.p)}${injPill(x.p)} <span class="mute small">${esc(x.p.pos)} ${esc(x.p.team)}</span></td><td class="l">${gameTxt(x.p, x.pr.g)}</td><td><b>${x.pr.bye ? 'Bye' : x.pr.stale ? '–' : f1(x.pr.pts)}</b></td><td>${status(x.p)}</td></tr>` : `<tr><td class="l">${label}</td><td class="l mute" colspan="4">No one available</td></tr>`;
  const other = s.unmatched(s.mine);
  return `<div class="stack"><div class="card"><div class="head"><h2>${esc(s.name(s.mine))}</h2><span class="mute small">${esc(SL.lname)} · ${FMT[SL.fmt]} · <a href="#leaguehistory">League history</a> · <button class="linkbtn" data-slreload="1">Refresh</button> · <button class="linkbtn" data-slunlink="1">Disconnect</button></span></div>
      ${swaps.length ? `<p class="verdict">Start ${swaps.map(p => esc(p.name)).join(' and ')}${sits.length ? ` over ${sits.map(p => esc(p.name)).join(' and ')}` : ''}. That lineup projects ${f1(gain)} more points.</p>` : `<p class="verdict">Your Sleeper lineup matches the best projected lineup for week ${wk}.</p>`}
    </div>
    <div class="card flush scroll"><h2>Best lineup for week ${wk}</h2><table><thead><tr><th class="l">Slot</th><th class="l">Player</th><th class="l">Matchup</th><th>Proj</th><th>In Sleeper</th></tr></thead><tbody>${lineup.map(x => row(x.slot.replace('WRRB_FLEX', 'W/R').replace('REC_FLEX', 'W/T').replace('SUPER_FLEX', 'SF'), x.x)).join('')}</tbody></table></div>
    <div class="card flush scroll"><h2>Bench</h2><table><thead><tr><th class="l"></th><th class="l">Player</th><th class="l">Matchup</th><th>Proj</th><th>In Sleeper</th></tr></thead><tbody>${bench.map(x => row('BN', x)).join('')}</tbody></table>
      <p class="note">Same weekly projection as Start or sit. ${other ? `${other} roster spot${other > 1 ? 's' : ''} (individual defenders or players we don't track) aren't shown. ` : ''}Waivers now only list players free in your league, and the trade calculator can pull from any roster.</p></div></div>`;
}

function fantasyView() {
  const wk = D.meta.nextWeek, tabs = { league: SL ? 'My league' : 'Sleeper league', startsit: 'Start or sit', waivers: 'Waiver risers', inj: 'Injuries', match: 'Matchups', sched: 'Schedule', trade: 'Trade calculator' };
  let body = '';
  const posSeg = seg('fpos', POS, ui.fpos, 'Position');
  const pool = D.players.filter(p => p.pos === ui.fpos && p.wk.length >= 3 && tfOk(p.team));
  if (ui.ftab === 'rank') ui.ftab = 'startsit'; // the old Rankings tab now lives on the Players page
  if (ui.ftab === 'league') {
    body = leagueTab();
  } else if (ui.ftab === 'startsit') {
    const proj = pool.map(p => ({ p, pr: project(p) })).filter(x => !x.pr.bye && !x.pr.stale).sort((a, b) => b.pr.pts - a.pr.pts).slice(0, 40);
    const side = id => { const p = D.P[id]; if (!p) return ''; const pr = project(p);
      return `<div class="ss"><h3>${pLink(p)}${injPill(p)}</h3><div class="kv"><div><span>Week ${wk}</span><b>${pr.bye ? 'Bye' : pr.stale ? '–' : f1(pr.pts)}</b><small>${gameTxt(p, pr.g)}</small></div><div><span>Matchup</span><b>${pr.m ? (pr.m >= 1 ? '+' : '') + Math.round((pr.m - 1) * 100) + '%' : '–'}</b><small>${pr.opp ? `${esc(pr.opp.id)} allow ${f1(pr.opp.allowed[p.pos])} to ${esc(p.pos)}s` : ''}</small></div><div><span>Last 4 avg</span><b>${f1(lastN(p, 4))}</b><small>Season ${f1(ppg(p))}</small></div></div>${slot('ssSide', p)}</div>`; };
    let verdict = '';
    if (D.P[ui.a] && D.P[ui.b]) {
      const A = D.P[ui.a], B = D.P[ui.b], pa = project(A).pts, pb = project(B).pts, w = pa >= pb ? A : B, gap = Math.abs(pa - pb);
      verdict = `<p class="verdict">Start ${esc(w.name)}. ${gap < 1.5 ? 'It is close, so go with your gut or the injury news.' : `Projected ${f1(gap)} points better.`}</p>`;
    } else verdict = `<p class="note">Type two names to get a call. The projection below explains the numbers.</p>`;
    body = `<div class="stack"><div class="card"><h2>Who should I start?</h2>${playerList('flist', D.players.filter(p => p.wk.length >= 2))}
      <div class="vs"><div>${pickerInput('ss-a', 'Player A', D.P[ui.a] ? pLabel(D.P[ui.a]) : '', 'flist', true)}${side(ui.a)}</div><div class="mid">vs</div><div>${pickerInput('ss-b', 'Player B', D.P[ui.b] ? pLabel(D.P[ui.b]) : '', 'flist', true)}${side(ui.b)}</div></div>${verdict}</div>
    <div><div class="controls">${posSeg}</div>${tfPicker()}<div class="card flush scroll"><h2>Week ${wk} projections: ${ui.fpos}</h2><table class="fproj"><thead><tr><th>#</th><th class="l stk">Player</th><th>Team</th><th class="l">Matchup</th><th>Opp rank</th><th>Last 4</th><th>Proj</th></tr></thead><tbody>
    ${proj.map((x, i) => `<tr class="${follow.has(x.p.id) || slMine(x.p) ? 'me' : ''}"><td>${i + 1}</td><td class="l stk">${pLink(x.p)}${injPill(x.p)}${slMine(x.p) ? ' <span class="pill">Mine</span>' : ''}</td><td>${tLink(x.p.team)}</td><td class="l">${matchTxt(x.pr.g)}</td><td class="${x.pr.opp.allowedRank[ui.fpos] > 24 ? 'good' : x.pr.opp.allowedRank[ui.fpos] <= 8 ? 'bad' : ''}">${x.pr.opp.allowedRank[ui.fpos]}</td><td>${f1(lastN(x.p, 4))}</td><td><b>${f1(x.pr.pts)}</b></td></tr>`).join('')}</tbody></table>
    <p class="note">Projection: half the last 4 games, half the season average, nudged up to 15% by how many points the opponent allows to the position. Players ruled out get 0. Opp rank 1 is the toughest defense for the position, 32 the easiest. Season rankings are on the <a href="#players">Players</a> page.</p></div></div></div>`;
  } else if (ui.ftab === 'waivers') {
    const posRank = {};
    POS.forEach(pos => D.players.filter(p => p.pos === pos).sort((a, b) => sum(b.wk, 'ppr') - sum(a.wk, 'ppr')).forEach((p, i) => posRank[p.id] = i + 1));
    const starters = { QB: 14, RB: 30, WR: 40, TE: 14, K: 12, DEF: 12 };
    const lg = slState();
    const cand = D.players.filter(p => here(p) && (lg ? !slTaken(p) : posRank[p.id] > starters[p.pos]) && tfOk(p.team) && p.wk.length >= 2 && p.wk[p.wk.length - 1].wk >= D.meta.lastWeek - 1 && injState(p)?.cls !== 'out').map(p => {
      const recent = p.wk.slice(-2), before = p.wk.slice(0, -2);
      const r = avg(recent.map(pts)), b = before.length ? avg(before.map(pts)) : 0;
      const sn = avg(usage(recent, 'snap').map(x => x.snap)) - (before.length ? avg(usage(before, 'snap').map(x => x.snap)) : 0);
      const ts = avg(recent.map(x => x.ts || 0)) - (before.length ? avg(before.map(x => x.ts || 0)) : 0);
      return { p, r, d: r - b, sn, ts, score: (r - b) + sn / 8 + ts * 40 + r / 3 };
    }).sort((a, b) => b.score - a.score).slice(0, 25);
    body = `${tfPicker()}<div class="card flush scroll"><h2>${lg ? `Free agents in ${esc(SL.lname)}` : `Waiver risers for week ${wk}`}</h2><table><thead><tr><th class="l">Player</th><th>Pos</th><th>Team</th><th>Last 2 avg</th><th>Change</th><th>Snap % change</th><th>Target share change</th><th>Week ${wk}</th></tr></thead><tbody>
    ${cand.map(x => `<tr><td class="l">${pLink(x.p)}${injPill(x.p)}</td><td>${esc(x.p.pos)}</td><td>${tLink(x.p.team)}</td><td><b>${f1(x.r)}</b></td><td class="${x.d > 0 ? 'good' : 'bad'}">${x.d > 0 ? '+' : ''}${f1(x.d)}</td><td class="${x.sn > 0 ? 'good' : ''}">${x.sn ? (x.sn > 0 ? '+' : '') + Math.round(x.sn) : '–'}</td><td class="${x.ts > 0 ? 'good' : ''}">${x.ts ? (x.ts > 0 ? '+' : '') + Math.round(x.ts * 100) + ' pts' : '–'}</td><td>${matchTxt(nextGame(x.p.team))}</td></tr>`).join('')}</tbody></table>
    <p class="note">${lg ? `Players nobody in ${esc(SL.lname)} has rostered,` : `Players outside the season's top ${starters.QB} QBs, ${starters.RB} RBs, ${starters.WR} WRs, ${starters.TE} TEs, ${starters.K} kickers and ${starters.DEF} defenses whose last two games beat their earlier form,`} ranked by points, snap share, and target share gains. ${lg ? '' : 'Connect your Sleeper league in the first tab to see only players who are actually free.'}</p></div>`;
    // Streaming: kickers and defenses change hands weekly, so rank next week's best options outside the top 12 (or free in your league).
    const stream = pos => D.players.filter(p => p.pos === pos && tfOk(p.team) && (lg ? !slTaken(p) : posRank[p.id] > starters[pos]))
      .map(p => ({ p, pr: project(p) })).filter(x => !x.pr.bye && !x.pr.stale).sort((a, b) => b.pr.pts - a.pr.pts).slice(0, 6);
    body += `<div class="grid2 mt">${['DEF', 'K'].map(pos => `<div class="card flush scroll"><h2>Stream a ${pos === 'K' ? 'kicker' : 'defense'}</h2><table><thead><tr><th class="l">${pos === 'K' ? 'Kicker' : 'Defense'}</th><th class="l">Week ${wk}</th><th>Opp rank</th><th>Proj</th></tr></thead><tbody>${stream(pos).map(x => `<tr><td class="l">${pLink(x.p)}</td><td class="l">${matchTxt(x.pr.g)}</td><td>${x.pr.opp.allowedRank[pos]}</td><td><b>${f1(x.pr.pts)}</b></td></tr>`).join('')}</tbody></table>
      <p class="note">${lg ? 'Free in your league.' : `Outside the season's top ${starters[pos]}.`} Opp rank 32 is the matchup that gives up the most points to ${pos === 'K' ? 'kickers' : 'defenses'}.</p></div>`).join('')}</div>`;
  } else if (ui.ftab === 'trade') {
    body = tradeTab();
  } else if (ui.ftab === 'sched') {
    body = scheduleTab();
  } else if (ui.ftab === 'inj') {
    const list = D.players.filter(p => injState(p) && tfOk(p.team)).sort((a, b) => sum(b.wk, pts) - sum(a.wk, pts)).slice(0, 60);
    body = `${tfPicker()}<div class="card flush scroll"><h2>Injury report: fantasy-relevant players</h2><table><thead><tr><th class="l">Player</th><th>Pos</th><th>Team</th><th>Status</th><th class="l">Injury</th><th class="l">Latest practice</th><th>Per game</th></tr></thead><tbody>
    ${list.map(p => `<tr><td class="l">${pLink(p)}</td><td>${esc(p.pos)}</td><td>${tLink(p.team)}</td><td>${injPill(p)}</td><td class="l">${esc(p.inj.injury || '–')}</td><td class="l">${esc(p.inj.practice || '–')} <span class="mute small">wk ${esc(p.inj.week)}</span></td><td>${f1(ppg(p))}</td></tr>`).join('')}</tbody></table>
    <p class="note">From the official injury reports in nflverse. Game statuses for week ${wk} appear once teams file them, usually by Friday.</p></div>${slot('fantasyInj', tfOk)}`;
  } else {
    const ts = [...D.teams].sort((a, b) => a.id.localeCompare(b.id));
    const cell = (t, pos) => { const r = t.allowedRank[pos], a = Math.abs(r - 16.5) / 15.5, c = r > 16 ? 'var(--good)' : 'var(--bad)';
      return `<td data-s="background:color-mix(in srgb,${c} ${Math.round(a * 45)}%,transparent)" data-tip="${esc(t.id)} allow ${f1(t.allowed[pos])} PPR to ${pos}s (${r} of 32)">${f1(t.allowed[pos])}</td>`; };
    body = `<div class="card flush scroll"><h2>Points allowed by position</h2><table><thead><tr><th class="l">Defense</th>${POS.map(p => `<th>${p}</th>`).join('')}<th>Week ${wk} opponent</th></tr></thead><tbody>
    ${ts.map(t => { const g = t.games.find(x => x.wk === wk); return `<tr><td class="l"><a href="#t-${esc(t.id)}">${tmb(t.id)}${esc(t.name)}</a></td>${POS.map(p => cell(t, p)).join('')}<td>${matchTxt(g)}</td></tr>`; }).join('')}</tbody></table>
    <p class="note">Average PPR points per game each defense allows to the position. Green cells are soft matchups to target, red are tough ones.</p></div>`;
  }
  return `<section class="hero ink"><div class="wrap">${FB.modeBar ? FB.modeBar('redraft') : ''}<h1>Fantasy hub, week ${wk}</h1><p>Start or sit calls, waiver risers, injuries, matchups, the rest-of-season schedule, and a trade calculator, all in ${FMT[fmt]} scoring. </p><p class="mt pl-links"><a class="btn" href="#scoreboard"><span class="bi" aria-hidden="true">📺</span>Live league scoreboard</a> <a class="btn" href="#power"><span class="bi" aria-hidden="true">💪</span>League power rankings</a> <a class="btn" href="#leaguehistory"><span class="bi" aria-hidden="true">📜</span>League history</a> <a class="btn" href="#waiver"><span class="bi" aria-hidden="true">🧲</span>Waiver wire assistant</a> <a class="btn" href="#planner"><span class="bi" aria-hidden="true">🏆</span>Playoff planner</a> <a class="btn" href="#playbook"><span class="bi" aria-hidden="true">📼</span>Fumbull ${D.meta.season} Season Playbook</a> <a class="btn" href="#movers"><span class="bi" aria-hidden="true">📈</span>Waiver value tracker</a> <a class="btn" href="#byes"><span class="bi" aria-hidden="true">🗓️</span>Bye week planner</a> <a class="btn" href="#consistency"><span class="bi" aria-hidden="true">🎢</span>Weekly consistency</a> <a class="btn" href="#players"><span class="bi" aria-hidden="true">📊</span>Season rankings</a> <a class="btn" href="#scoring"><span class="bi" aria-hidden="true">⚙️</span>Custom league scoring</a> <a class="btn" href="#weather"><span class="bi" aria-hidden="true">🌧️</span>Weather and venue splits</a> <a class="btn" href="#draft"><span class="bi" aria-hidden="true">📋</span>${D.meta.season + 1} draft kit</a> <a class="btn" href="#mockdraft"><span class="bi" aria-hidden="true">🤖</span>Mock draft against bots</a> <a class="btn" href="#bestball"><span class="bi" aria-hidden="true">⭐</span>Leagues</a> <a class="btn" href="#dynasty"><span class="bi" aria-hidden="true">🔑</span>Dynasty and keeper tools</a></p></div></section>
  <section class="sec"><div class="wrap"><div class="tabs" role="tablist">${Object.entries(tabs).map(([k, v]) => `<button role="tab" aria-selected="${ui.ftab === k}" data-ftab="${k}" class="${ui.ftab === k ? 'on' : ''}">${v}</button>`).join('')}</div>${body}${disclaimer('fantasy')}</div></section>`;
}

/* ---------- every stat (lazy-loaded) ---------- */
const GRPS = ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'DB', 'K', 'P'];
let SX = null, sxLoading = null;
function loadStats() {
  if (SX) return Promise.resolve(SX);
  return sxLoading ||= (async () => {
    const [cat, raw] = await Promise.all([getJSON('catalog.json'), getJSON('stats.json')]);
    const players = raw.map(p => ({ ...p, wk: p.wk.map(([wk, opp, s]) => { const v = {}; for (const i in s) v[cat.keys[i]] = s[i]; return { wk, opp, v }; }) }));
    SX = { cats: cat.cats, players, byId: Object.fromEntries(players.map(p => [p.id, p])) };
    return SX;
  })();
}
// value of one catalog stat over a list of stat objects (one per game, or a season total for teams)
function agg(vs, s) {
  if (s.t) return vs.map(v => v[s.k]).filter(Boolean).join('; ') || null;
  const lin = (terms, v) => terms.reduce((a, [k, c]) => a + (v[k] || 0) * c, 0);
  if (s.n) {
    const n = sum(vs, v => lin(s.n, v));
    if (!s.dn) return n;
    const dn = sum(vs, v => lin(s.dn, v));
    return dn ? n / dn : null;
  }
  const have = vs.filter(v => v[s.k] != null);
  if (s.a === 'max') return have.length ? Math.max(...have.map(v => v[s.k])) : null;
  if (s.a === 'avg') return have.length ? avg(have.map(v => v[s.k])) : null;
  if (s.a === 'w') { const w = sum(vs, v => v[s.by] || 0); return w ? sum(vs, v => (v[s.k] || 0) * (v[s.by] || 0)) / w : null; }
  return sum(vs, v => v[s.k] || 0);
}
const showStat = (s, x) => x == null || x === '' ? '–' : s.t ? x : s.pct ? (x * 100).toFixed(s.d ?? 1) + '%' : (s.d ? (+x).toFixed(s.d) : Math.round(x * 100) / 100).toLocaleString();
const isRate = s => s.dn || s.a;
const catHas = (c, vs) => c.stats.some(s => { const x = agg(vs, s); return x != null && x !== 0 && x !== ''; });

// Every stat for one player, by category, with season totals, and a by-game table.
// Fantasy positions get their fantasy game log as the first tab.
function statBlock(sp, log) {
  const vs = sp.wk.map(w => w.v);
  const cats = SX.cats.filter(c => catHas(c, vs));
  if (!cats.length && !log) return '';
  const pref = { QB: 'passing', RB: 'rushing', WR: 'receiving', TE: 'receiving', DL: 'defense', LB: 'defense', DB: 'defense', K: 'kicking', P: 'punting' }[sp.grp];
  const showLog = log && (!ui.pcat || ui.pcat === 'log');
  const c = showLog ? null : cats.find(c => c.id === ui.pcat) || cats.find(c => c.id === pref) || cats.find(c => c.id !== 'snaps') || cats[0];
  const tabs = `<div class="tabs" role="tablist">${log ? `<button role="tab" aria-selected="${showLog}" data-pcat="log" class="${showLog ? 'on' : ''}">Game log</button>` : ''}${cats.map(x => `<button role="tab" aria-selected="${x === c}" data-pcat="${x.id}" class="${x === c ? 'on' : ''}">${esc(x.label)}</button>`).join('')}</div>`;
  if (showLog) return `<div class="card" id="allstats"><h2>Game log and every stat</h2>${tabs}${log}</div>`;
  const stats = c.stats.filter(s => sp.wk.some(w => { const x = agg([w.v], s); return x != null && x !== 0 && x !== ''; }));
  return `<div class="card" id="allstats">
    <h2>${log ? 'Game log and every stat' : 'Every stat'}</h2>
    ${tabs}
    <div class="kv">${stats.filter(s => !s.t).map(s => `<div><span>${esc(s.l)}</span><b>${esc(showStat(s, agg(vs, s)))}</b>${!isRate(s) && vs.length > 1 ? `<small>${esc(showStat({ ...s, d: 1 }, agg(vs, s) / vs.length))} per game</small>` : ''}</div>`).join('')}</div>
    <h3 class="mt">${esc(c.label)} by game</h3>
    <div class="scroll"><table><thead><tr><th class="l">Week</th><th class="l">Opp</th>${stats.map(s => `<th title="${esc(s.l)}">${esc(s.l)}</th>`).join('')}</tr></thead>
    <tbody>${sp.wk.map(w => `<tr><td class="l">${w.wk}</td><td class="l">${tLink(w.opp)}</td>${stats.map(s => `<td>${esc(showStat(s, agg([w.v], s)))}</td>`).join('')}</tr>`).join('')}
    <tr class="tot"><td class="l"><b>Season</b></td><td></td>${stats.map(s => `<td><b>${esc(showStat(s, agg(vs, s)))}</b></td>`).join('')}</tr></tbody></table></div>
  </div>`;
}

function genericPlayerView(id) {
  const sp = SX.byId[id];
  if (!sp) return notFound();
  return `${playerHero(sp, { crumb: ['#stats', 'Stats'], figs: '' })}<section class="sec"><div class="wrap stack">${draftCard(id, sp.college)}${collegeCard(id)}${statBlock(sp) || empty('No stats yet', 'This player has not recorded a stat this season.')}</div></section>`;
}

function teamStatBlock(t, teams = D.teams, all = SX.cats) {
  const cats = all.filter(c => !['snaps', 'fantasy'].includes(c.id));
  const c = cats.find(c => c.id === ui.tcat) || cats[0];
  const stats = c.stats.filter(s => !s.t && s.a !== 'avg' && s.a !== 'w' && s.a !== 'max' && (agg([t.tot], s) || agg([t.opp], s)));
  const rank = (s, side) => { const me = agg([t[side]], s) ?? 0; return 1 + teams.filter(o => (agg([o[side]], s) ?? 0) > me).length; };
  return `<div class="card">
    <h2>Every team stat</h2>
    <div class="tabs">${cats.map(x => `<button data-tcat="${x.id}" class="${x.id === c.id ? 'on' : ''}">${esc(x.label)}</button>`).join('')}</div>
    ${stats.length ? `<div class="scroll"><table><thead><tr><th class="l">Stat</th><th>${esc(t.id)}</th><th>Per game</th><th>NFL rank</th><th>Opponents</th><th>Per game</th><th>NFL rank</th></tr></thead><tbody>
    ${stats.map(s => { const a = agg([t.tot], s), b = agg([t.opp], s), pg = x => isRate(s) || x == null ? '' : showStat({ ...s, d: 1 }, x / Math.max(1, t.gp));
      return `<tr><td class="l">${esc(s.l)}</td><td><b>${esc(showStat(s, a))}</b></td><td>${esc(pg(a))}</td><td class="mute">${rank(s, 'tot')}</td><td>${esc(showStat(s, b))}</td><td>${esc(pg(b))}</td><td class="mute">${rank(s, 'opp')}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="note">Rank 1 is the highest number in the league, which isn't always the best (for example interceptions thrown). Opponents means what this team allowed.</p>` : '<p class="mute">No stats in this group yet.</p>'}
  </div>`;
}

/* Saved views for Stats: name a combination of category, sort, totals/per game, players/teams, position,
   min games and team filter, and get it back in one click. Kept in this browser's local storage only
   (fumbull.statviews, no cookies, never sent anywhere). The starred view opens when you come to Stats
   with no filters in the link. "Clear saved views" deletes them all. */
let sortEff = ''; // the column the Stats table is actually ranked by (ui.ssort is '' for the category default)
const SV_KEYS = ['scat', 'ssort', 'sasc', 'spg', 'smode', 'sgrp', 'smin'];
let svViews = store.get('statviews', []), svArm = false, svDone = false;
const svSave = () => store.set('statviews', svViews);
const svNow = () => ({ ...Object.fromEntries(SV_KEYS.map(k => [k, ui[k]])), div: TF.div, team: TF.team });
const svSame = (a, b) => [...SV_KEYS, 'div', 'team'].every(k => (a[k] ?? '') === (b[k] ?? ''));
function svName(v) {
  const c = SX.cats.find(x => x.id === v.scat) || SX.cats[0], st = c.stats.find(x => x.k === v.ssort) || c.stats.find(x => !x.t);
  return [c.label, st ? st.l + (v.sasc ? ' (low first)' : '') : '', v.smode === 'players' ? (v.sgrp !== 'ALL' ? v.sgrp : '') : v.smode === 'allowed' ? 'Team allowed' : 'Team offense',
    v.spg ? 'Per game' : '', v.smode === 'players' && v.smin > 1 ? `${v.smin}+ games` : '', v.team || v.div].filter(Boolean).join(' · ');
}
function svApply(v) {
  for (const k of SV_KEYS) if (k in v) ui[k] = v[k];
  TF.div = v.div || ''; TF.team = v.team || ''; TF.q = '';
  tfWrite(); route(true);
}
// first visit to Stats in this page load: open the starred view, unless the link already says what to show
function svOpenDefault(qs) {
  if (svDone) return; svDone = true;
  const d = svViews.find(v => v.def);
  if (d && !qs) { for (const k of SV_KEYS) if (k in d.s) ui[k] = d.s[k]; TF.div = d.s.div || ''; TF.team = d.s.team || ''; tfWrite(); }
}
function svBar() {
  const now = svNow(), cur = svViews.findIndex(v => svSame(v.s, now)), v = svViews[cur];
  const tip = 'Saves the category, sort, position, team filter, and totals or per game. Saved in this browser only, no cookies. The ★ makes a view open whenever you come to Stats.';
  const pick = svViews.length ? `<select data-svsel aria-label="Saved views"><option value="">${cur < 0 ? 'Saved views…' : ''}</option>${svViews.map((x, i) => `<option value="${i}" ${i === cur ? 'selected' : ''}>${x.def ? '★ ' : ''}${esc(x.n)}</option>`).join('')}</select>` : '';
  const acts = v ? `<button class="sv-ic" data-svdef="${cur}" aria-pressed="${!!v.def}" title="${v.def ? 'Opens when you come to Stats (click to stop)' : 'Open this view whenever you come to Stats'}" aria-label="${v.def ? 'Stop opening' : 'Open'} ${esc(v.n)} by default">${v.def ? '★' : '☆'}</button><button class="sv-ic" data-svdel="${cur}" title="Delete this view" aria-label="Delete ${esc(v.n)}">×</button>` : '';
  const add = cur < 0 ? `<span class="sv-tipw"><button class="btn ghost sv-add" data-svadd aria-describedby="sv-tip">＋ Save view</button><span class="sv-tip" id="sv-tip" role="tooltip">${tip}</span></span>` : '';
  return `<div class="sv">${pick ? `<div class="sv-pick"><span class="sv-h">Saved views</span><div class="sv-row">${pick}${acts}</div></div>` : ''}${add}${svViews.length > 1 ? `<button class="link sv-clear" data-svclear>${svArm ? 'Click again to delete all' : 'Clear all'}</button>` : ''}</div>`;
}

function statsView() {
  const cats = SX.cats;
  const c = cats.find(c => c.id === ui.scat) || cats[0];
  const stats = c.stats.filter(s => !s.t);
  const sortS = stats.find(s => s.k === ui.ssort) || stats[0]; sortEff = sortS.k;
  const teamMode = ui.smode !== 'players';
  const sq = normQ(TF.q), nameHit = nm => normQ(nm).includes(sq);
  let head, body, n = 0, hits = [], missed = [];
  if (!teamMode) {
    const rows = SX.players.filter(p => (ui.sgrp === 'ALL' || p.grp === ui.sgrp) && tfOk(p.team)).map(p => {
      const vs = p.wk.map(w => w.v), g = vs.length;
      const val = s => { const x = agg(vs, s); return x != null && ui.spg && !isRate(s) ? x / g : x; };
      return { p, g, val, key: val(sortS) };
    }).filter(r => r.g >= ui.smin && r.key != null && r.key !== 0);
    if (sortS.dn) { // a rate only counts with enough volume: at least a quarter of the leader's denominator
      const den = r => sum(r.p.wk, w => sortS.dn.reduce((a, [k, c]) => a + (w.v[k] || 0) * c, 0));
      const top = Math.max(0, ...rows.map(den));
      rows.splice(0, rows.length, ...rows.filter(r => den(r) >= top / 4));
    }
    rows.sort((a, b) => ui.sasc ? a.key - b.key : b.key - a.key);
    rows.forEach((r, i) => { r.rank = i + 1; });
    n = rows.length;
    if (sq) { // name search: every match, wherever it ranks; players who match but aren't ranked get a line saying why
      hits = rows.filter(r => nameHit(r.p.name));
      missed = SX.players.filter(p => nameHit(p.name) && !hits.some(r => r.p === p)).slice(0, 5);
    }
    head = `<th>#</th><th class="l stk">Player</th><th>Pos</th><th>Team</th><th>G</th>`;
    body = (sq ? hits : rows.slice(0, 100)).map(r => `<tr${sq ? ' class="hl"' : ''}><td>${r.rank}</td><td class="l stk"><a href="#p-${esc(r.p.id)}">${nm(r.p.name)}</a></td><td>${esc(r.p.pos)}</td><td>${tLink(r.p.team)}</td><td>${r.g}</td>${stats.map(s => `<td class="${s === sortS ? 'srt' : ''}">${esc(showStat(ui.spg && !isRate(s) ? { ...s, d: 1 } : s, r.val(s)))}</td>`).join('')}</tr>`).join('');
  } else {
    const side = ui.smode === 'allowed' ? 'opp' : 'tot';
    const rows = D.teams.filter(t => tfOk(t.id)).map(t => { const val = s => { const x = agg([t[side]], s); return x != null && ui.spg && !isRate(s) ? x / Math.max(1, t.gp) : x; }; return { t, val, key: val(sortS) ?? 0 }; });
    rows.sort((a, b) => ui.sasc ? a.key - b.key : b.key - a.key);
    rows.forEach((r, i) => { r.rank = i + 1; });
    n = rows.length;
    if (sq) hits = rows.filter(r => nameHit(r.t.name) || nameHit(r.t.id));
    head = `<th>#</th><th class="l stk">Team</th><th>G</th>`;
    body = (sq ? hits : rows).map(r => `<tr${sq ? ' class="hl"' : ''}><td>${r.rank}</td><td class="l stk"><a href="#t-${esc(r.t.id)}">${tmb(r.t.id)}${esc(r.t.name)}</a></td><td>${r.t.gp}</td>${stats.map(s => `<td class="${s === sortS ? 'srt' : ''}">${s.a === 'avg' || s.a === 'w' || s.a === 'max' ? '–' : esc(showStat(ui.spg && !isRate(s) ? { ...s, d: 1 } : s, r.val(s)))}</td>`).join('')}</tr>`).join('');
  }
  return `<section class="hero ink"><div class="wrap"><h1>Stats</h1><p>Every stat the league tracks for players and teams: passing, rushing, receiving, snaps, defense, fumbles, returns, kicking, punting, and fantasy. Click any column to rank by it.</p><p class="mt pl-links"><a class="btn" href="#analytics"><span class="bi" aria-hidden="true">🧮</span>Advanced analytics</a> <a class="btn" href="#passing"><span class="bi" aria-hidden="true">🎯</span>Passing by distance</a> <a class="btn" href="#runlanes"><span class="bi" aria-hidden="true">🏃</span>Run lanes</a> <a class="btn" href="#targetmap"><span class="bi" aria-hidden="true">🙌</span>Receiver target map</a> <a class="btn" href="#kick"><span class="bi" aria-hidden="true">🥅</span>Kick from anywhere</a> <a class="btn" href="#matchup"><span class="bi" aria-hidden="true">🛡️</span>QB vs. defense matchups</a> <a class="btn" href="#finder"><span class="bi" aria-hidden="true">🔎</span>Game finder since 1999</a></p></div></section>
  <section class="sec"><div class="wrap">
    <div class="controls">
      ${seg('smode', [['players', 'Players'], ['team', 'Team offense'], ['allowed', 'Team allowed']], ui.smode, 'Show')}
      ${seg('spg', [['0', 'Totals'], ['1', 'Per game']], ui.spg ? '1' : '0', 'Totals or per game')}
    </div>
    ${tfPicker()}
    ${svBar()}
    <label class="tfsearch"><span class="vh">Find a ${teamMode ? 'team' : 'player'}</span><input id="sq" type="search" value="${esc(TF.q)}" placeholder="Find a ${teamMode ? 'team' : 'player'} by name" autocomplete="off" aria-describedby="sq-n"></label>
    <div class="tabs">${cats.map(x => `<button data-scat="${x.id}" class="${x.id === c.id ? 'on' : ''}">${esc(x.label)}</button>`).join('')}</div>
    ${teamMode ? '' : `<div class="controls">${seg('sgrp', ['ALL', ...GRPS], ui.sgrp, 'Position')}
      <label class="small">Min games <select id="smin">${[1, 3, 5, 8, 10].map(m => `<option ${ui.smin === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label></div>`}
    <div class="card flush scroll"><table class="wide"><thead><tr>${head}${stats.map(s => `<th${s === sortS ? ` aria-sort="${ui.sasc ? 'ascending' : 'descending'}"` : ''}><button data-ssort="${s.k}" class="${s === sortS ? 'on' + (ui.sasc ? ' up' : '') : ''}" title="Rank by ${esc(s.l)}">${esc(s.l)}</button></th>`).join('')}</tr></thead>
    <tbody>${body || `<tr><td colspan="${stats.length + (teamMode ? 3 : 5)}" class="empty">${sq ? `No ${teamMode ? 'team' : 'ranked player'} matches “${esc(TF.q)}” here.` : 'Nobody has recorded this stat yet.'}</td></tr>`}</tbody></table></div>
    ${sq ? `<p class="note" id="sq-n" role="status">${hits.length ? `${hits.length} match${hits.length > 1 ? 'es' : ''} for “${esc(TF.q)}”, shown at their rank out of ${n}. ` : ''}${missed.map(p => `<a href="#p-${esc(p.id)}">${esc(p.name)}</a>`).join(', ')}${missed.length ? ` ${missed.length > 1 ? 'aren’t' : 'isn’t'} ranked in ${esc(sortS.l)} with these filters (position, min games, or too few attempts for a rate).` : ''}${missed.length === 1 ? (() => { const vs = missed[0].wk.map(w => w.v), has = x => x.id !== c.id && x.id !== 'snaps' && x.stats.some(st => !st.t && agg(vs, st)), pref = { QB: 'passing', RB: 'rushing', WR: 'receiving', TE: 'receiving', K: 'kicking', P: 'punting' }[missed[0].grp] || 'defense', alt = cats.find(x => x.id === pref && has(x)) || cats.find(has); return alt ? ` Try <button class="link" data-scat="${alt.id}">${esc(alt.label)}</button>.` : ''; })() : ''} <button class="link" data-sqclear>Clear search</button></p>` : ''}
    <p class="note">Ranked by ${esc(sortS.l)}${ui.sasc ? ', lowest first' : ''}. Click the same column again to flip the order. ${teamMode ? '' : `Showing the top ${Math.min(100, n)} of ${n}. `}Rates (percentages, per-carry, and per-target numbers) use season totals, and to rank by one a player needs at least a quarter of the league leader's volume.</p>
  </div></section>`;
}

/* ---------- games, game centre, picks ---------- */
const GC = {}; let PR = null;
const gHash = gid => (+gid.slice(0, 4) < D.meta.season ? '#hg-' : '#g-') + gid.replace(/_/g, '-'); // past seasons' games have their own page (history.js)
const gLoad = async gid => { const wk = String(+gid.split('_')[1]).padStart(2, '0'); const all = await fetch(`data/games/week-${wk}.json`).then(r => r.ok ? r.json() : {}).catch(() => ({})); Object.assign(GC, all); if (!(gid in GC)) GC[gid] = null; };
const prLoad = async () => PR ??= await fetch('data/predictions.json').then(r => r.json());
const allGames = () => { const seen = {}; D.teams.forEach(t => t.games.forEach(g => { if (!seen[g.gid]) seen[g.gid] = g.home ? { ...g, homeT: t.id, awayT: g.opp } : { ...g, homeT: g.opp, awayT: t.id, pf: g.pa, pa: g.pf, spread: g.spread != null ? -g.spread : null }; })); return [...Object.values(seen), ...poSched().filter(g => g.day).map(g => ({ wk: g.wk, gid: g.gid, rd: g.rd, date: g.day, ko: g.ko, homeT: g.h, awayT: g.a, spread: g.spread, total: g.total,
  ...(g.nfl || (g.st === 'final' && !LIVE[g.gid]) ? { pf: g.hs, pa: g.as, res: g.hs > g.as ? 'W' : 'L' } : {}) }))]; };

/* ---------- playoff games ----------
   teams.json is the regular season only. Playoff games come from two lists, matched by nflverse game id: data/po.json
   (nflverse: lines, and final scores the morning after) and the bracket challenge's field (F.brField, from ESPN: the
   next round's matchups and kickoff times sooner). Weeks 19 to 22 are the four rounds, as nflverse numbers them. */
const PO_WK = { WC: 19, DIV: 20, CON: 21, SB: 22 };
const PO_NAME = { 19: 'Wild card round', 20: 'Divisional round', 21: 'Conference title games', 22: 'Super Bowl' };
const wkName = (w, one) => one && w === 21 ? 'Conference title game' : PO_NAME[w] || `Week ${w}`; // one: for a single game
const wkGames = (w, n = 2) => w === 22 ? 'Super Bowl' : `${{ 19: 'wild card', 20: 'divisional round', 21: 'conference title' }[w]} ${n === 1 ? 'game' : 'games'}`;
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
let poL = [], poAt = 0, bfWait = null;
const poSched = () => poL;
const brSeason = () => { const y = (D?.meta.season || new Date().getFullYear() - 1) + 1, t = Date.now(); return t > Date.UTC(y, 0, 2) && t < Date.UTC(y, 1, 20); };
const freshJSON = n => fetch('data/' + n, { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null);
// The bracket challenge's field and results (scripts/build_bracket.py), the copy built last. The server's own copy only
// exists in January and February, so it's only asked for then.
const brField = fresh => (!fresh && bfWait) || (bfWait = Promise.all([freshJSON('bracket.json'), brSeason() ? freshJSON('bracket-live.json') : null])
  .then(L => L.filter(b => b && (!D || b.season === D.meta.season)).sort((a, b) => b.built.localeCompare(a.built))[0] || null));
async function poLoad(fresh) {
  poAt = Date.now();
  const [rows, b] = await Promise.all([freshJSON('po.json'), brField(fresh)]), M = {};
  for (const [rd, gid, day, time, a, h, as, hs, spread, total] of rows || [])
    if (+gid.slice(0, 4) === D.meta.season) M[gid] = { gid, rd, wk: PO_WK[rd], a, h, day, ko: day && time ? etKo(day, time) : null, as, hs, st: hs != null ? 'final' : 'scheduled', win: hs == null ? null : hs > as ? h : a, spread: spread ?? null, total: total ?? null, nfl: hs != null };
  for (const g of b?.set ? b.games : []) {
    const x = M[g.gid];
    if (!x) M[g.gid] = { ...g, wk: PO_WK[g.rd], spread: null, total: null };
    else if (!x.nfl) Object.assign(x, { ko: g.ko || x.ko, day: g.day || x.day, as: g.as, hs: g.hs, st: g.st, win: g.win });
  }
  const next = Object.values(M).sort((a, b) => a.wk - b.wk || (a.ko || a.day || '').localeCompare(b.ko || b.day || '')), changed = JSON.stringify(next) !== JSON.stringify(poL);
  if (rows || b) poL = next; // a failed fetch keeps what's there
  return changed;
}
// The week the site is on: the first playoff round with a game left once the regular season is over, else the usual week.
const curWk = () => { if (D.meta.lastWeek < 18 || !poL.length) return D.meta.nextWeek;
  const P = allGames().filter(g => g.wk > 18), left = P.filter(g => g.res == null).map(g => g.wk); return left.length ? Math.min(...left) : Math.max(18, ...P.map(g => g.wk)); };
// Picks are graded by the data build once nflverse posts the final, which can lag by hours. Until then a final
// score from data/live.json grades the pick in the browser, with predict.py's rules. The locked pick never changes.
const gradeLive = p => { const L = p && p.hs == null && LIVE[p.gid]; if (!L || L.st !== 'final' || L.hs == null || L.as == null) return p;
  const m = L.hs - L.as, q = { ...p, hs: L.hs, as: L.as, liveFinal: true, win: m === 0 ? null : p.pick === (m > 0 ? p.home : p.away), err: Math.round(Math.abs(m - p.pred) * 10) / 10 };
  if (p.spread != null) { q.vegasErr = Math.round(Math.abs(m - p.spread) * 10) / 10; if (p.ats) { const c = m - p.spread; q.atsWin = c === 0 ? null : p.ats === (c > 0 ? p.home : p.away); } }
  return q; };
const pickOf = gid => gradeLive(PR?.games.find(x => x.gid === gid));
const spot = (yl, pos, opp) => yl == null ? '' : yl === 50 ? 'midfield' : yl > 50 ? `${pos} ${100 - yl}` : `${opp} ${yl}`;
const ddTxt = (d, t) => d ? `${['', '1st', '2nd', '3rd', '4th'][d]} & ${t}` : '';

/* ---------- live scores ---------- */
// data/live.json comes from scripts/live_scores.py on the server. It only exists on fumbull.com,
// so a missing file just means no live scores. Final nflverse results always win over it.
const liveOf = g => { const L = g.res == null && LIVE[g.gid]; return L && L.st !== 'scheduled' && L.hs != null ? L : null; };
// Team with the ball inside the opponent's 20 in a live game, or null. Prefers field position from BALLDONTLIE's play
// by play ("drive", GOAT plan), else ESPN's red zone flag ("sit", red zone only). Skips the moment after a score and
// kickoffs or extra points (no down and distance), when the last spot isn't a real red zone trip.
const redZone = L => { if (L?.st !== 'in_progress') return null; const d = L.drive, s = L.sit;
  if (d) return d.pos && d.ytg > 0 && d.ytg <= 20 && d.dd && !d.plays?.[0]?.sc ? d.pos : null;
  return s?.rz && s.pos && s.dd ? s.pos : null; };
const liveTxt = L => L.st === 'final' ? 'Final' : L.st === 'in_progress' ? (L.status || 'Live') : (L.status || L.st);
// Live player rows (ALL-STAR plan only). Fantasy points use the usual scoring, without 2-point conversions.
const liveRows = () => Object.values(LIVE).flatMap(L => L.box || []);
const livePts = s => { const v = k => s[k] || 0, ppr = { ppr: 1, half: 0.5, std: 0, custom: SCU.rec }[fmt];
  if (fmt === 'custom') return v('pyd') * SCU.pyd + v('ptd') * SCU.ptd + v('int') * SCU.int + v('ryd') * SCU.ryd + v('rtd') * SCU.rtd + v('reyd') * SCU.reyd + v('retd') * SCU.retd + (v('krtd') + v('prtd')) * 6 + v('rec') * SCU.rec + v('fl') * SCU.fl;
  return v('pyd') * 0.04 + v('ptd') * 4 - v('int') * 2 + (v('ryd') + v('reyd')) * 0.1 + (v('rtd') + v('retd') + v('krtd') + v('prtd')) * 6 + v('rec') * ppr - v('fl') * 2; };
const liveOfPlayer = id => liveRows().find(r => r.id === id);
// Live box score parts fold open and shut; the shut ones are remembered in this browser (fumbull.bxshut).
const bxShut = () => store.get('bxshut', []);
document.addEventListener('toggle', e => {
  const t = e.target; if (!t.matches?.('details[data-bx]')) return;
  const s = new Set(bxShut()); t.open ? s.delete(t.dataset.bx) : s.add(t.dataset.bx); store.set('bxshut', [...s]);
}, true);
function liveBox(L) {
  if (!L.box?.length) return '';
  const nm = r => r.id && D.P[r.id] ? pLink(D.P[r.id]) : r.id ? `<a href="#p-${esc(r.id)}">${pName(r.n)}</a>` : esc(r.n);
  const sec = (title, has, cols, sort) => {
    const rows = L.box.filter(r => has(r.s)).sort((a, b) => sort(b.s) - sort(a.s));
    if (!rows.length) return '';
    return `<details class="bx-d" data-bx="${title}" data-jnsub="${title}"${bxShut().includes(title) ? '' : ' open'}><summary><h3 class="bx">${title}</h3></summary><table><thead><tr><th class="l">Player</th><th class="l">Team</th>${cols.map(c => `<th>${c[0]}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr><td class="l">${nm(r)} <span class="mute small">${esc(r.pos)}</span></td><td class="l">${esc(r.t)}</td>${cols.map(c => `<td>${esc(c[1](r.s))}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;
  };
  const z = (s, k) => s[k] || 0;
  const fant = L.box.filter(r => ['QB', 'RB', 'WR', 'TE'].includes(r.pos)).map(r => ({ r, p: livePts(r.s) })).sort((a, b) => b.p - a.p).slice(0, 8);
  return `<section class="sec"><div class="wrap grid2">
    <div class="card flush scroll"><h2>Live box score</h2>
      ${sec('Passing', s => s.att, [['C/Att', s => `${z(s, 'cmp')}/${z(s, 'att')}`], ['Yds', s => z(s, 'pyd')], ['TD', s => z(s, 'ptd')], ['Int', s => z(s, 'int')]], s => z(s, 'pyd'))}
      ${sec('Rushing', s => s.car, [['Car', s => z(s, 'car')], ['Yds', s => z(s, 'ryd')], ['TD', s => z(s, 'rtd')], ['Long', s => z(s, 'rlng') || '–']], s => z(s, 'ryd'))}
      ${sec('Receiving', s => s.rec || s.tgt, [['Rec/Tgt', s => `${z(s, 'rec')}/${z(s, 'tgt')}`], ['Yds', s => z(s, 'reyd')], ['TD', s => z(s, 'retd')], ['Long', s => z(s, 'relng') || '–']], s => z(s, 'reyd'))}
      ${sec('Defense', s => s.tkl || s.dsk || s.dint || s.pd, [['Tkl', s => z(s, 'tkl')], ['Sacks', s => z(s, 'dsk')], ['TFL', s => z(s, 'tfl')], ['Int', s => z(s, 'dint')], ['PD', s => z(s, 'pd')]], s => z(s, 'tkl') + 3 * z(s, 'dsk') + 4 * z(s, 'dint'))}
      ${sec('Kicking', s => s.fga || s.xpm, [['FG', s => `${z(s, 'fgm')}/${z(s, 'fga')}`], ['Long', s => z(s, 'fglng') || '–'], ['XP', s => z(s, 'xpm')]], s => z(s, 'fgm'))}
    </div>
    <div class="card flush scroll"><h2>Live fantasy leaders</h2><table><thead><tr><th class="l">Player</th><th class="l">Team</th><th>${FMT[fmt]} pts</th></tr></thead><tbody>${fant.map(x => `<tr class="${follow.has(x.r.id) ? 'me' : ''}"><td class="l">${nm(x.r)} <span class="mute small">${esc(x.r.pos)}</span></td><td class="l">${esc(x.r.t)}</td><td><b>${f1(x.p)}</b></td></tr>`).join('')}</tbody></table>
      <p class="note">Live stats from BALLDONTLIE, updated every 15 seconds. Points leave out 2-point conversions until the official numbers land after the game.</p></div>
  </div></section>`;
}
async function liveLoad() {
  const j = await fetch('data/live.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
  // a failed fetch keeps what's showing and tries again in 3 seconds, up to 3 times (the 15-second check carries on after)
  if (!j) { liveLoad.n = (liveLoad.n || 0) + 1; if (liveLoad.n <= 3) { clearTimeout(liveLoad.retry); liveLoad.retry = setTimeout(liveLoad, 3000); } return; }
  liveLoad.n = 0;
  const next = j.games || {}, changed = JSON.stringify(next) !== JSON.stringify(LIVE);
  LIVE = next;
  if (changed && /^#?(home|games|picks|playoffs|g-|redzone|bingo|scorigami)/.test(location.hash || '#home')) route(true);
}
// Re-check every 15 seconds on game days (a game dated today or yesterday that isn't final yet), while the tab is visible.
setInterval(() => {
  if (!D || document.hidden) return;
  const now = new Date(), days = [etDay(now), etDay(new Date(now - 864e5))];
  if (allGames().some(g => g.res == null && days.includes(g.date))) liveLoad();
  // the next round's games and times, every 10 minutes during the playoffs
  if (brSeason() && now - poAt > 6e5) poLoad(true).then(ch => { if (ch && /^#?(home|games|playoffs|redzone)/.test(location.hash || '#home')) route(true); });
}, 15000);

// One card for a game everywhere it appears (home slate, games list, picks). g comes from allGames().
const lineTxt = g => g.spread == null ? '' : g.spread === 0 ? 'Pick’em' : g.spread > 0 ? `${g.homeT} −${g.spread}` : `${g.awayT} −${-g.spread}`;
// Game-time weather for outdoor games ("wx" in live.json: AccuWeather via ESPN's public scoreboard, read by the
// server on game days; never for domes or closed roofs). Short on cards ("☁️ 39°"), longer on game pages.
const WXI = [[/thunder|storm/i, '⛈️'], [/snow|flurr|sleet|ice/i, '🌨️'], [/rain|shower|drizzle/i, '🌧️'], [/fog|haze|mist/i, '🌫️'], [/partly|intermittent|mostly sunny/i, '⛅'], [/cloud|overcast/i, '☁️'], [/sun|clear/i, '☀️'], [/wind/i, '💨']];
const wxLong = wx => [wx.t != null ? wx.t + '°F' : '', (wx.c || '').toLowerCase(), wx.g ? `wind gusts to ${wx.g} mph` : ''].filter(Boolean).join(', ');
function wxTxt(wx, long) {
  if (!wx || (wx.t == null && !wx.c)) return '';
  const ic = WXI.find(([re]) => re.test(wx.c || ''))?.[1] || '🌡️', full = wxLong(wx);
  return long ? `<span class="wx">${ic} ${esc(full.charAt(0).toUpperCase() + full.slice(1))}</span>`
    : `<span class="wx" title="Game-time weather: ${esc(full)}" aria-label="Weather: ${esc(full)}">${ic}${wx.t != null ? ` ${wx.t}°` : ''}${wx.g >= 20 ? ' 💨' : ''}</span>`;
}

// mine: the team you took in pick'em (Games page only, from account.js). Once the game is final the card's border turns
// green for a right pick, red for a wrong one, and yellow for a tie, with the result in words too.
function gameCard(g, { implied, mine } = {}) {
  const L = liveOf(g);
  if (L) g = { ...g, pf: L.hs, pa: L.as };
  const done = g.res != null || !!L, p = pickOf(g.gid), fin = g.res != null || L?.st === 'final', hw = fin && g.pf > g.pa, aw = fin && g.pa > g.pf, tied = fin && g.pf === g.pa;
  const imp = implied && !done && g.total != null && g.spread != null ? [(g.total - g.spread) / 2, (g.total + g.spread) / 2] : null; // away, home
  const side = (id, score, won, i) => `<div class="row${tied ? ' tied' : fin && !won ? ' lost' : ''}"><span>${i ? '<i class="at">@</i>' : ''}<b>${tmb(id)}${esc(nick(D.T[id].name))}</b> <span class="mute small">${rec(D.T[id])}</span></span><span class="${done ? 'sc' : 'mute small'}">${done ? score : imp ? f1(imp[i]) + ' pts' : ''}</span></div>`;
  const rz = L && redZone(L), on = rz ? `<span class="live rz-tag">● ${esc(rz)} in the red zone</span>` : '<span class="live">● Live</span>';
  const my = !mine ? '' : !fin ? 'wait' : tied ? 'tie' : mine === (hw ? g.homeT : g.awayT) ? 'good' : 'bad', by = my ? 'Fumbull’s pick' : 'Pick'; // say whose pick is whose
  const foot = L && L.st !== 'final' ? (p ? `<span>${by} ${esc(p.pick)}</span>${L.st === 'in_progress' ? on : ''}` : (L.st === 'in_progress' ? on : ''))
    : done
    ? (p ? `<span>${by} ${esc(p.pick)}</span>${tied ? '<span class="tie">Tie</span>' : p.win == null ? '' : `<span class="${p.win ? 'good' : 'bad'}">${p.win ? '✓ Right' : '✗ Wrong'}</span>`}` : tied ? '<span class="tie">Tie</span>' : '')
    : `<span>${esc(lineTxt(g))}${g.total ? ` · O/U ${g.total}` : ''}</span>${p ? `<span>${by} <b>${esc(p.pick)}</b> ${Math.round(Math.max(p.wp, 1 - p.wp) * 100)}%</span>` : ''}`;
  const tv = !fin && LIVE[g.gid]?.tv, wx = !fin && LIVE[g.gid]?.wx; // national TV channel and outdoor weather on game day (ESPN's scoreboard)
  const href = !done && FB.pages.some(x => x.id === 'preview') ? '#preview-' + g.gid.replace(/_/g, '-') : gHash(g.gid); // upcoming games open the matchup preview
  return `<a class="game glink${rz ? ' rz' : ''}${my ? ` my-${my}` : ''}" href="${href}"${rz ? ` title="${esc(rz)} is inside the opponent’s 20"` : ''}><div class="when">${done ? dateTxt(g.date) : koTxt(g)}${L ? ' · ' + esc(liveTxt(L)) : done ? ' · Final' : ''}${tv ? ` · <span class="tv">${esc(tv)}</span>` : ''}${wx ? ' · ' + wxTxt(wx) : ''}</div>
    ${side(g.awayT, g.pa, aw, 0)}${side(g.homeT, g.pf, hw, 1)}
    ${my ? `<div class="gfoot my"><span>Your pick <b>${esc(mine)}</b></span>${{ good: '<b class="good">✓ Right</b>', bad: '<b class="bad">✗ Wrong</b>', tie: '<b class="tie">Tie</b>', wait: '' }[my]}</div>` : ''}${foot ? `<div class="gfoot">${foot}</div>` : ''}</a>`;
}

function gamesView() {
  const cur = curWk(), wk = ui.gwk || (allGames().some(g => g.wk === cur) ? cur : D.meta.lastWeek); // open on the current week
  const list = allGames().filter(g => g.wk === wk && (tfOk(g.homeT) || tfOk(g.awayT))).sort((a, b) => (a.ko || a.date).localeCompare(b.ko || b.date));
  const weeks = [...Array.from({ length: 18 }, (_, i) => i + 1), ...new Set(poL.map(g => g.wk))], short = { 19: 'WC', 20: 'Div', 21: 'Conf', 22: 'SB' };
  return `<section class="hero ink"><div class="wrap"><h1>Games, ${wk === 22 ? 'Super Bowl' : wkName(wk).toLowerCase()}</h1><p>Every game with its drive chart, win probability swings, and full play by play. Upcoming games show the line and the Fumbull pick.</p><p class="pl-links">${FB.pages.some(x => x.id === 'redzone') ? `<a class="btn" href="#redzone">${Object.values(LIVE).some(L => L.st === 'in_progress') ? '<span class="live">●</span> ' : ''}Red Zone: watch every live game</a> ` : ''}<a class="btn" href="#playoffs"><span class="bi" aria-hidden="true">🏆</span>Playoffs and Super Bowl</a></p></div></section>
  <section class="sec"><div class="wrap">${slot('gamesTop', wk)}
    <div class="controls"><div class="weeks" role="group" aria-label="Week">${weeks.map(w => `<button data-gwk="${w}" class="${w === wk ? 'on' : ''}${w === cur ? ' next' : ''}${w > 18 ? ' wide' : ''}" aria-pressed="${w === wk}" title="${wkName(w)}">${short[w] || w}</button>`).join('')}</div></div>
    ${tfPicker()}${slot('games', wk)}
    ${list.length ? `<div class="games">${list.map(g => gameCard(g, { mine: FB.myPick?.(g.gid) })).join('')}</div>` : empty(tfOn() ? 'No games for this pick' : 'No games this week', tfOn() ? (wk > 18 ? 'That team has no game this round. Pick another week.' : 'That team has a bye this week, or pick another week above.') : 'Pick another week above.')}
  </div></section>`;
}

const pickTxt = p => p ? `Fumbull ${p.kind === 'backtest' ? 'backtest pick' : 'pick'}: ${esc(p.pick)} by ${f1(Math.abs(p.pred))}${p.win === true ? ', correct' : p.win === false ? ', wrong' : ''}.` : '';

function gameView(gid) {
  const g = GC[gid], meta = allGames().find(x => x.gid === gid);
  if (!meta) return notFound();
  const H = meta.homeT, A = meta.awayT, p = pickOf(gid);
  const pickLine = pickTxt(p);
  if (!g) { // preview
    const ta = D.T[A], th = D.T[H], adv = SX ? SX.cats.find(c => c.id === 'advanced') : null;
    const cmp = [['Record', rec(ta), rec(th)], ['Points per game', f1(ta.pf / Math.max(1, ta.gp)), f1(th.pf / Math.max(1, th.gp))], ['Allowed per game', f1(ta.pa / Math.max(1, ta.gp)), f1(th.pa / Math.max(1, th.gp))], ['Offense EPA per play', sgn(ta.offEpa), sgn(th.offEpa)], ['Defense EPA per play', sgn(ta.defEpa), sgn(th.defEpa)]];
    if (adv) adv.stats.filter(s => ['succ_rate', 'third_pct', 'rz_td', 'expl_rate'].includes(s.k)).forEach(s => cmp.push([s.l, showStat(s, agg([ta.tot], s)), showStat(s, agg([th.tot], s))]));
    const L = liveOf(meta);
    // each team's points by quarter under its own score (OT as a fifth when played)
    const qs = arr => (arr || []).some(x => x != null) ? `<div class="qs" aria-label="Points by quarter">${arr.map((x, i) => x == null ? '' : `<span><small>${i > 3 ? 'OT' : 'Q' + (i + 1)}</small>${x}</span>`).join('')}</div>` : '';
    const liveScore = L ? `<div class="score"><div><a href="${tNow(A)}">${tmb(A)}${esc(D.T[A].name)}</a><b class="${L.st !== 'final' ? '' : L.as < L.hs ? 'lose' : L.as === L.hs ? 'tie' : ''}">${L.as}</b>${qs(L.aq)}</div><span>${esc(liveTxt(L))}</span><div><a href="${tNow(H)}">${tmb(H)}${esc(D.T[H].name)}</a><b class="${L.st !== 'final' ? '' : L.hs < L.as ? 'lose' : L.as === L.hs ? 'tie' : ''}">${L.hs}</b>${qs(L.hq)}</div></div>
      ${L.st !== 'final' && L.wx ? `<p class="wx-line">${wxTxt(L.wx, true)} <span class="small">at the stadium now, from AccuWeather via ESPN</span></p>` : ''}
      <p class="note">${L.st === 'final' ? 'Final score. The full box score and play by play arrive with the next data update.' : 'Live score, updated every few seconds.'}${L.st === 'in_progress' && FB.sources && FB.pages.some(x => x.id === 'redzone') ? ' <a href="#redzone">Watch every live game on the Red Zone page</a>.' : ''}</p>` : '';
    return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#games">← Games</a>
      ${liveScore}<h1>${tmb(A)}${esc(D.T[A].name)} ${meta.wk === 22 ? 'vs.' : 'at'} ${tmb(H)}${esc(D.T[H].name)}</h1>${FB.pages.some(x => x.id === 'preview') ? `<p><a class="btn" href="#preview-${gid.replace(/_/g, '-')}">Full matchup preview</a> ${slot('gameActs', gid)}</p>` : ''}<p>${wkName(meta.wk, 1)}, ${dateTxt(meta.date)}. ${!L && LIVE[gid]?.wx ? `Forecast at kickoff: ${esc(wxLong(LIVE[gid].wx))}. ` : ''}${meta.spread != null ? `${meta.spread > 0 ? esc(H) : esc(A)} favoured by ${Math.abs(meta.spread)}, total ${meta.total}.` : ''} ${pickLine}</p>
      ${p ? `<div class="figs"><div class="fig"><b>${Math.round((1 - p.wp) * 100)}%</b><span>${esc(A)} win chance</span><small>Fumbull model</small></div><div class="fig"><b>${Math.round(p.wp * 100)}%</b><span>${esc(H)} win chance</span><small>Fumbull model</small></div><div class="fig"><b>${esc(p.pick)}</b><span>Pick to win</span><small>by ${f1(Math.abs(p.pred))} points</small></div><div class="fig"><b>${esc(p.ats || '–')}</b><span>Against the spread</span><small>${p.made ? 'Locked ' + esc(p.made) : ''}</small></div></div>` : ''}
    </div></section>
    ${L ? slot('gameLive', gid, L, A, H) + liveBox(L) : ''}
    <section class="sec"><div class="wrap"><div class="card flush scroll"><h2>Tale of the tape</h2><table><thead><tr><th class="l">Stat</th><th>${tLink(A)}</th><th>${tLink(H)}</th></tr></thead><tbody>${cmp.map(r => `<tr><td class="l">${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join('')}</tbody></table>
    <p class="note">The full game centre (drive chart, win probability, play by play) fills in once the game's play-by-play data is published, usually the morning after.</p></div></div></section>`;
  }
  const winner = g.hs > g.as ? H : g.as > g.hs ? A : null, x = gameParts(g, A, H, id => D.T[id].name);
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#games">← Games</a>
    <h1 class="vh">${esc(D.T[A].name)} ${g.as}, ${esc(D.T[H].name)} ${g.hs}: final</h1>
    <div class="score"><div><a href="${tNow(A)}">${tmb(A)}${esc(D.T[A].name)}</a><b class="${winner === A ? '' : winner ? 'lose' : 'tie'}">${g.as}</b></div><span>Final${g.plays.some(x => x[0] > 4) ? ' (OT)' : ''}</span><div><a href="${tNow(H)}">${tmb(H)}${esc(D.T[H].name)}</a><b class="${winner === H ? '' : winner ? 'lose' : 'tie'}">${g.hs}</b></div></div>
    <p>${wkName(g.week, 1)}, ${dateTxt(g.date)}${g.stadium ? ', ' + esc(g.stadium) : ''}. ${pickLine}</p>${(x => x ? `<div class="acts">${x}</div>` : '')(slot('gameActs', gid))}</div></section>${x.replay}
  ${x.flow}
  ${x.drives}
  ${x.big}
  ${x.plays}`;
}

// A finished game's sections from its play by play, for this season's game page and past ones (#hg-, history.js).
// g is a game from data/games/ or data/pastgames/; nm(id) gives a team's name that season.
function gameParts(g, A, H, nm) {
  const b = g.box, rate = (t, n, d) => b[t]?.[d] ? pct(b[t][n] / b[t][d]) : '–';
  const rows = [['Total yards', t => b[t]?.yds ?? 0], ['Plays', t => b[t]?.pbp_plays ?? 0], ['Yards per play', t => f1((b[t]?.yds || 0) / Math.max(1, b[t]?.pbp_plays || 1))],
    ['EPA per play', t => sgn((b[t]?.pbp_epa || 0) / Math.max(1, b[t]?.pbp_plays || 1))], ['Success rate', t => rate(t, 'pbp_succ', 'pbp_plays')],
    ['Pass rate', t => rate(t, 'pbp_db', 'pbp_plays')], ['3rd down', t => `${b[t]?.pbp_3rd_conv || 0} of ${b[t]?.pbp_3rd || 0}`], ['4th down', t => `${b[t]?.pbp_4th_conv || 0} of ${b[t]?.pbp_4th || 0}`],
    ['Red zone TDs', t => `${b[t]?.rz_td || 0} of ${b[t]?.rz_trips || 0}`], ['Explosive plays', t => b[t]?.pbp_expl || 0], ['Drives', t => b[t]?.drives || 0], ['Scoring drives', t => b[t]?.score_drives || 0]];
  const big = [...g.plays].filter(x => x[15]).sort((a, c) => Math.abs(c[15]) - Math.abs(a[15])).slice(0, 5);
  const qs = [...new Set(g.plays.map(x => x[0]))];
  const q = qs.includes(ui.gq) ? ui.gq : 0;
  const drives = g.drives.filter(d => d.team);
  const playRow = x => { const opp = x[2] === H ? A : H, sc = x[6] && /touchdown|field goal is good|safety/i.test(x[10]) && !/no good|nullified|reversed/i.test(x[10]);
    return `<tr class="${sc ? 'me' : ''}"><td class="l">${qLbl(x[0])} ${esc(x[1])}</td><td class="l">${x[2] ? tmb(x[2], 1) : ''}</td><td class="l">${esc(ddTxt(x[3], x[4]))}${x[5] != null && x[3] ? ` at ${esc(spot(x[5], x[2], opp))}` : ''}</td><td class="l wrapc">${esc(x[10])}</td><td>${x[8] ? sgn(x[8], 1) : ''}</td><td>${x[9] != null ? Math.round(x[9] * 100) + '%' : ''}</td></tr>`; };
  return {
    replay: slot('gameReplay', g, A, H), // the replay and the fourth down calls
    flow: `<section class="sec"><div class="wrap"><div class="card"><h2>Game flow</h2>${flowSummary(g)}
    <div class="lcleg flowleg"><span><i class="s0"></i>${esc(nm(H))}</span><span><i class="s1"></i>${esc(nm(A))}</span></div>
    <h3 class="flowh">Score</h3><svg class="wp flow" id="flowchart" role="img" aria-label="Score of both teams through the game"></svg>
    <h3 class="flowh">Win probability</h3><svg class="wp" id="wpchart" role="img" aria-label="${esc(H)} win probability through the game"></svg>
    <p class="note">Score after every play, and the chance that ${esc(H)} wins, from the nflverse win probability model. Hover either chart to see the play.</p></div></div></section>`,
    drives: `<section class="sec"><div class="wrap grid2">
    ${FB.driveChart(drives.map(d => [d.team === H ? 'h' : 'a', d.q, (d.clock || '').replace(/^0(\d:)/, '$1'), d.start, /touchdown/i.test(d.res) && !/opp/i.test(d.res) ? 100 : d.end, d.plays, null, d.top || '', d.res || '', d.score ? 1 : 0]), A, H, { as: g.as, hs: g.hs })}
    <div class="card"><h2>Team stats</h2><table><thead><tr><th class="l">Stat</th><th>${tmb(A, 1)}</th><th>${tmb(H, 1)}</th></tr></thead><tbody>${rows.map(([l, fn]) => `<tr><td class="l">${l}</td><td>${esc(fn(A))}</td><td>${esc(fn(H))}</td></tr>`).join('')}</tbody></table></div>
  </div></section>`,
    big: `<section class="sec"><div class="wrap"><div class="card flush scroll"><h2>Biggest plays</h2><table><thead><tr><th class="l">When</th><th class="l">Team</th><th class="l">Situation</th><th class="l">Play</th><th>EPA</th><th>${esc(H)} win %</th></tr></thead><tbody>${big.map(playRow).join('')}</tbody></table><p class="note">The five plays that moved win probability the most.</p></div></div></section>`,
    plays: `<section class="sec"><div class="wrap"><details class="card flush scroll pbp" id="pbp"${ui.pbpOpen ? ' open' : ''}><summary><h2>Play by play</h2><span class="mute small">${g.plays.length} plays</span></summary>
    <div class="tabs">${[0, ...qs].map(x => `<button data-gq="${x}" class="${q === x ? 'on' : ''}">${x === 0 ? 'All' : qLbl(x)}</button>`).join('')}</div>
    <table><thead><tr><th class="l">When</th><th class="l">Team</th><th class="l">Situation</th><th class="l">Play</th><th>EPA</th><th>${esc(H)} win %</th></tr></thead><tbody>${g.plays.filter(x => !q || x[0] === q).map(playRow).join('')}</tbody></table>
    <p class="note">Highlighted rows are scoring plays.</p></details></div></section>`,
  };
}

// Game flow: lead changes, biggest leads, the winner's low point, and how much win probability swung.
// Seconds into the game. Overtime was 15 minutes before 2017 and still is in the playoffs, where a few games went to a second one.
const playT = (x, g) => { if (x[0] <= 4) return 3600 - x[16]; const n = g.otLen ||= g.plays.some(p => p[0] > 4 && p[16] > 600) ? 900 : 600; return 3600 + (g.otOne ? 0 : x[0] - 5) * n + n - x[16]; };
const qLbl = q => q > 5 ? q - 4 + 'OT' : q > 4 ? 'OT' : 'Q' + q;
// Running score after each play. Scores only go up, so a running max hides rows (timeouts) that carry a stale score.
const flowPts = g => { let h = 0, a = 0; return g.plays.map(x => ({ t: playT(x, g), h: h = Math.max(h, x[11] || 0), a: a = Math.max(a, x[12] || 0), x })); };
function flowSummary(g) {
  let changes = 0, ties = 0, lead = 0, was = 0, big = { [g.home]: 0, [g.away]: 0 }, swing = 0, cross = 0, prevWp = null;
  for (const { h, a, x } of flowPts(g)) {
    const d = h - a, l = Math.sign(d);
    if (l && lead && l !== lead) changes++;
    if (!l && lead && was) ties++; // count each time the game becomes tied, not every play while it stays tied
    if (l) lead = l;
    was = l;
    if (d > big[g.home]) big[g.home] = d; if (-d > big[g.away]) big[g.away] = -d;
    if (x[9] != null) { if (prevWp != null) { swing += Math.abs(x[9] - prevWp); if ((x[9] - .5) * (prevWp - .5) < 0) cross++; } prevWp = x[9]; }
  }
  const win = g.hs > g.as ? g.home : g.as > g.hs ? g.away : null;
  const wps = g.plays.filter(x => x[9] != null).map(x => win === g.home ? x[9] : 1 - x[9]), low = win && wps.length ? Math.min(...wps) : null;
  const tag = swing > 4 ? 'Thriller' : swing > 2.5 ? 'Back and forth' : swing > 1.5 ? 'Competitive' : 'One-sided';
  const { fig } = FB;
  return `<div class="figs flowfigs">${fig(tag, 'Game feel', `Win chance crossed 50% ${cross} time${cross === 1 ? '' : 's'}`)}${fig(changes, `Lead change${changes === 1 ? '' : 's'}`, ties ? `Tied ${ties} time${ties === 1 ? '' : 's'} after the first score` : 'Never tied after the first score')}
    ${fig(`${big[g.home]} / ${big[g.away]}`, 'Biggest lead', `${esc(g.home)} / ${esc(g.away)}`)}${low != null ? fig(`${Math.round(low * 100)}%`, `${esc(win)}'s lowest win chance`, low < .2 ? 'A comeback win' : low < .4 ? 'Had to battle back' : 'Never in real trouble') : ''}</div>`;
}
function drawFlow() {
  const svg = $('#flowchart'), gid = (location.hash.match(/^#h?g-(.+)/) || [])[1]?.replace(/-/g, '_'), g = GC[gid] || FB.chartGame?.(); // chartGame: college game pages (cfb.js)
  if (!svg || !g) return;
  const W = svg.clientWidth, Hh = svg.clientHeight, pad = { l: 44, r: 12, t: 14, b: 24 };
  if (W < 120) return;
  const pts = [{ t: 0, h: 0, a: 0, x: null }, ...flowPts(g)];
  const T = Math.max(3600, ...pts.map(p => p.t)), M = Math.max(7, g.hs, g.as);
  const X = t => pad.l + t / T * (W - pad.l - pad.r), Y = v => pad.t + (1 - v / M) * (Hh - pad.t - pad.b);
  const step = k => pts.map((p, i) => i ? `H${X(p.t).toFixed(1)}V${Y(p[k]).toFixed(1)}` : `M${X(0)},${Y(0)}`).join('') + `H${X(T)}`;
  const ticks = niceTicks(0, M, 4).filter(v => v <= M);
  const scores = pts.filter((p, i) => i && (p.h !== pts[i - 1].h || p.a !== pts[i - 1].a)).map(p => { const i = pts.indexOf(p); return { p, home: p.h !== pts[i - 1].h }; });
  svg.innerHTML = `${ticks.map(v => `<line x1="${pad.l}" x2="${W - pad.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${pad.l - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join('')}
    ${[900, 1800, 2700, ...(T > 3600 ? [3600] : [])].map(t => `<line x1="${X(t)}" x2="${X(t)}" y1="${pad.t}" y2="${Hh - pad.b}" stroke="var(--line)"/>`).join('')}
    ${['Q1', 'Q2', 'Q3', 'Q4', ...(T > 3600 ? ['OT'] : [])].map((q, i) => `<text x="${X(i > 3 ? (3600 + T) / 2 : i * 900 + 450)}" y="${Hh - 6}" text-anchor="middle">${q}</text>`).join('')}
    <path d="${step('a')}" class="fa" fill="none" stroke-width="2"/><path d="${step('h')}" class="fh" fill="none" stroke-width="2"/>
    ${scores.map(({ p, home }) => `<circle cx="${X(p.t)}" cy="${Y(home ? p.h : p.a)}" r="4" class="${home ? 'fh' : 'fa'}" stroke="var(--card)" stroke-width="2"/>`).join('')}
    <line id="flx" y1="${pad.t}" y2="${Hh - pad.b}" stroke="var(--ink)" stroke-width="1" visibility="hidden"/>
    <rect x="${pad.l}" y="0" width="${W - pad.l - pad.r}" height="${Hh}" fill="transparent" id="flhit"/>`;
  const hit = $('#flhit');
  hit.onpointermove = e => { const r = svg.getBoundingClientRect(), t = (e.clientX - r.left - pad.l) / (W - pad.l - pad.r) * T;
    let best = pts[1] || pts[0]; for (const p of pts) if (p.x && p.t <= t + 1) best = p;
    $('#flx').setAttribute('x1', X(best.t)); $('#flx').setAttribute('x2', X(best.t)); $('#flx').setAttribute('visibility', 'visible');
    if (best.x) { tip.textContent = `${best.x[0] > 4 ? 'OT' : 'Q' + best.x[0]} ${best.x[1]} · ${g.away} ${best.a}, ${g.home} ${best.h} · ${best.x[10]}`; tip.hidden = false; } };
  hit.onpointerleave = () => { tip.hidden = true; $('#flx').setAttribute('visibility', 'hidden'); };
}
function drawWP() {
  drawFlow();
  const svg = $('#wpchart'), gid = (location.hash.match(/^#h?g-(.+)/) || [])[1]?.replace(/-/g, '_'), g = GC[gid] || FB.chartGame?.();
  if (!svg || !g) return;
  const W = svg.clientWidth, Hh = svg.clientHeight, pad = { l: 44, r: 12, t: 14, b: 24 };
  if (W < 120) return;
  const pts = g.plays.filter(x => x[9] != null).map(x => ({ t: playT(x, g), wp: x[9], x }));
  const T = Math.max(3600, ...pts.map(p => p.t));
  const X = t => pad.l + t / T * (W - pad.l - pad.r), Y = v => pad.t + (1 - v) * (Hh - pad.t - pad.b);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p.wp).toFixed(1)}`).join('');
  svg.innerHTML = `${[900, 1800, 2700, ...(T > 3600 ? [3600] : [])].map(t => `<line x1="${X(t)}" x2="${X(t)}" y1="${pad.t}" y2="${Hh - pad.b}" stroke="var(--line)"/>`).join('')}
    <line x1="${pad.l}" x2="${W - pad.r}" y1="${Y(.5)}" y2="${Y(.5)}" stroke="var(--line)" stroke-dasharray="4 4"/>
    ${['Q1', 'Q2', 'Q3', 'Q4', ...(T > 3600 ? ['OT'] : [])].map((q, i) => `<text x="${X(i > 3 ? (3600 + T) / 2 : i * 900 + 450)}" y="${Hh - 6}" text-anchor="middle">${q}</text>`).join('')}
    <text x="${pad.l - 6}" y="${Y(1) + 4}" text-anchor="end" class="lbl">${esc(g.home)}</text><text x="${pad.l - 6}" y="${Y(0) + 4}" text-anchor="end" class="lbl">${esc(g.away)}</text><text x="${pad.l - 6}" y="${Y(.5) + 4}" text-anchor="end">50%</text>
    <path d="${path}" fill="none" stroke="var(--bar)" stroke-width="2" stroke-linejoin="round"/>
    <line id="wpx" y1="${pad.t}" y2="${Hh - pad.b}" stroke="var(--ink)" stroke-width="1" visibility="hidden"/><circle id="wpd" r="5" fill="var(--bar)" stroke="var(--card)" stroke-width="2" visibility="hidden"/>
    <rect x="${pad.l}" y="0" width="${W - pad.l - pad.r}" height="${Hh}" fill="transparent" id="wphit"/>`;
  const hit = $('#wphit');
  hit.onpointermove = e => { const r = svg.getBoundingClientRect(), t = (e.clientX - r.left - pad.l) / (W - pad.l - pad.r) * T;
    let best = pts[0]; for (const p of pts) if (Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
    $('#wpx').setAttribute('x1', X(best.t)); $('#wpx').setAttribute('x2', X(best.t)); $('#wpx').setAttribute('visibility', 'visible');
    $('#wpd').setAttribute('cx', X(best.t)); $('#wpd').setAttribute('cy', Y(best.wp)); $('#wpd').setAttribute('visibility', 'visible');
    tip.textContent = `${best.x[0] > 4 ? 'OT' : 'Q' + best.x[0]} ${best.x[1]} · ${g.away} ${best.x[12]}, ${g.home} ${best.x[11]} · ${g.home} ${Math.round(best.wp * 100)}% · ${best.x[10]}`; tip.hidden = false; };
  hit.onpointerleave = () => { tip.hidden = true; $('#wpx').setAttribute('visibility', 'hidden'); $('#wpd').setAttribute('visibility', 'hidden'); };
}

// Plain-language advice and betting notice for Picks and the fantasy tools. Full text on /terms/.
const HELPLINE = '<a href="tel:18006973738">1-800-MY-RESET</a> (1-800-697-3738)';
const disclaimer = kind => `<aside class="disclaimer" role="note"><b>${kind === 'picks' ? 'Just for fun, not betting advice.' : 'Advice, not a guarantee.'}</b> ${kind === 'picks'
  ? `Fumbull's picks come from a simple model and are for entertainment and information only. They aren't betting or financial advice, nothing is guaranteed, and the record so far, including the backtest, doesn't predict future results. If you bet, you must be of legal age where you live. If gambling stops being fun, call ${HELPLINE} for free, confidential help.`
  : `Projections and start or sit calls come from simple formulas and are for fun and information only. Football is unpredictable, so use your own judgement. If you play paid fantasy contests, you must be of legal age where you live. If it stops being fun, call ${HELPLINE}.`} <a href="/terms/">More</a></aside>`;
function picksView() {
  const gs = PR.games.map(gradeLive), done = gs.filter(x => x.win != null), live = gs.filter(x => x.kind === 'locked'), upcoming = live.filter(x => x.hs == null);
  const w = done.filter(x => x.win).length, ats = gs.filter(x => x.atsWin != null), aw = ats.filter(x => x.atsWin).length;
  const merr = avg(done.map(x => x.err)), verr = avg(done.filter(x => x.vegasErr != null).map(x => x.vegasErr));
  const weeks = [...new Set(done.map(x => x.wk))].sort((a, b) => a - b);
  const byWk = weeks.map(k => { const g = done.filter(x => x.wk === k); return { k, w: g.filter(x => x.win).length, n: g.length }; });
  const liveDone = live.filter(x => x.win != null);
  const wk = ui.pwk || String(weeks[weeks.length - 1] ?? 'all');
  const shown = done.filter(x => wk === 'all' || x.wk === +wk).sort((a, b) => b.wk - a.wk || a.date.localeCompare(b.date));
  const rmax = Math.max(...PR.ratings.map(r => Math.abs(r.r)));
  // Pick cards for any week: the next week's locked picks by default, or any earlier week with its results.
  const pkWeeks = [...new Set(gs.map(x => x.wk))].sort((a, b) => a - b);
  const cw = pkWeeks.includes(ui.pkwk) ? ui.pkwk : (pkWeeks.includes(D.meta.nextWeek) ? D.meta.nextWeek : pkWeeks[pkWeeks.length - 1]);
  const cPicks = gs.filter(x => x.wk === cw), cDone = cPicks.filter(x => x.win != null), cW = cDone.filter(x => x.win).length;
  const cRec = cDone.length ? `: ${cW}-${cDone.length - cW}` : '', cMade = cPicks.find(x => x.made)?.made;
  const cGames = cPicks.map(p => allGames().find(g => g.gid === p.gid)).filter(Boolean).sort((a, b) => a.date.localeCompare(b.date));
  return `<section class="hero"><div class="wrap"><h1>Fumbull picks every game. ${w}-${done.length - w} so far.</h1>
    <p>A small, open model rates every team in points and picks a winner and a side against the spread. Every result is public, wins and losses. Weeks 1 to ${D.meta.lastWeek} are a backtest: the model only used results from before each game. From week ${D.meta.nextWeek} on, picks are locked when made and never edited.</p><p><a class="btn on" href="#pickem">Think you can do better? Play pick'em</a></p>
    <div class="figs">
      <div class="fig"><b>${pct(w / Math.max(1, done.length))}</b><span>Winners picked</span><small>${w} of ${done.length} games</small></div>
      <div class="fig"><b>${aw}-${ats.length - aw}</b><span>Against the spread</span><small>${pct(aw / Math.max(1, ats.length))}, pushes left out</small></div>
      <div class="fig"><b>${f1(merr)}</b><span>Average miss, points</span><small>Vegas spread misses by ${f1(verr)}</small></div>
      <div class="fig"><b>${liveDone.length ? `${liveDone.filter(x => x.win).length}-${liveDone.filter(x => !x.win).length}` : upcoming.length}</b><span>${liveDone.length ? 'Locked picks record' : 'Locked picks waiting'}</span><small>Week ${D.meta.nextWeek} and later</small></div>
    </div></div></section>
  <section class="sec"><div class="wrap stack">
    <div class="controls"><div class="weeks" role="group" aria-label="Week">${pkWeeks.map(k => `<button data-pkwk="${k}" class="${k === cw ? 'on' : ''}${k === D.meta.nextWeek ? ' next' : ''}" aria-pressed="${k === cw}" title="Week ${k}">${k}</button>`).join('')}</div></div>
    ${disclaimer('picks')}
    <div><div class="head"><h2>Week ${cw} picks${cRec}</h2>${cMade ? `<span class="mute small">Locked ${esc(cMade)}</span>` : cw <= D.meta.lastWeek ? '<span class="mute small">Backtest</span>' : ''}</div>
      ${cGames.length ? `<div class="games">${cGames.map(g => gameCard(g)).join('')}</div>` : empty('No picks this week', cw === D.meta.nextWeek ? 'Picks for the next week appear here once the schedule is set.' : 'Pick another week.')}</div>
    <div class="grid2">
    <div class="card"><h2>Winners picked by week</h2>${bars(byWk.map(x => x.w / x.n * 100), byWk.map(x => String(x.k)), { fmt: v => Math.round(v) + '%', aria: 'Share of winners picked each week' })}<p class="note">Share of games where the pick won. Coin-flipping would hover around 50%.</p></div>
    <div class="card"><h2>Power ratings</h2><div class="pr">${PR.ratings.map(r => `<div class="hrow pr"><a href="#t-${esc(r.team)}">${tmb(r.team)}${esc(D.T[r.team]?.name || r.team)}</a><span class="dv"><i data-s="${r.r >= 0 ? `left:50%;width:${r.r / rmax * 50}%;background:var(--good)` : `right:50%;width:${-r.r / rmax * 50}%;background:var(--bad)`}"></i></span><b>${r.r > 0 ? '+' : ''}${f1(r.r)}</b></div>`).join('')}</div><p class="note">Points better or worse than an average team on a neutral field.</p></div>
    </div>
    <div class="card"><div class="head"><h2>Every pick</h2>
    <label class="small">Week <select id="pwk"><option value="all" ${wk === 'all' ? 'selected' : ''}>All weeks</option>${weeks.map(k => `<option value="${k}" ${String(k) === String(wk) ? 'selected' : ''}>Week ${k}</option>`).join('')}</select></label></div>
    <div class="scroll"><table><thead><tr><th>Week</th><th class="l">Game</th><th>Pick</th><th>Win %</th><th>Predicted</th><th>Final</th><th>Result</th><th>ATS</th></tr></thead><tbody>
    ${shown.map(p => `<tr><td>${p.wk}</td><td class="l"><a href="${gHash(p.gid)}">${esc(p.away)} at ${esc(p.home)}</a></td><td><b>${esc(p.pick)}</b></td><td>${Math.round(Math.max(p.wp, 1 - p.wp) * 100)}%</td><td>${esc(p.pick)} by ${f1(Math.abs(p.pred))}</td><td>${esc(p.away)} ${p.as}, ${esc(p.home)} ${p.hs}</td><td class="${p.win ? 'good' : 'bad'}">${p.win ? 'Right' : 'Wrong'}</td><td class="${p.atsWin ? 'good' : p.atsWin === false ? 'bad' : ''}">${p.ats ? esc(p.ats) + (p.atsWin ? ' ✓' : p.atsWin === false ? ' ✗' : ' push') : '–'}</td></tr>`).join('')}</tbody></table></div></div>
    <details class="card"><summary><b>How the model works</b></summary><p>Every team has a rating in points. The predicted margin is the home rating minus the away rating, plus 1.5 points for home field. After each game both ratings move 10% of the way toward the actual result. Ratings carry over from 2025, pulled a third of the way back to average. Win chance assumes a typical NFL game swings about 13.5 points either way.</p></details>
  </div></section>`;
}

/* ---------- head-to-head ---------- */
// Stats where a smaller number is better. (Sack yards lost is stored as a negative number, so it isn't here.)
const LOWER = new Set(['passing_interceptions', 'int_pct', 'sacks_suffered', 'sack_fumbles', 'sack_fumbles_lost', 'rushing_fumbles', 'rushing_fumbles_lost', 'receiving_fumbles', 'receiving_fumbles_lost', 'fumbles_total', 'fumbles_lost_total', 'fumbles_not_forced', 'penalties', 'penalty_yards', 'fg_missed', 'pat_missed', 'fg_blocked', 'pat_blocked', 'pt_blocked', 'pt_return_yards', 'pt_return_tds', 'gwfg_missed', 'gwfg_blocked', 'fg_missed_0_19', 'fg_missed_20_29', 'fg_missed_30_39', 'fg_missed_40_49', 'fg_missed_50_59', 'fg_missed_60_', 'pt_touchback']);
const cmpState = () => ui.cmp ||= { mode: 'players', a: '', b: '', ta: '', tb: '', cat: '', pg: false };
// Type-ahead player and team pickers, shared by start or sit, compare, and the trade calculator.
function pickerInput(id, label, val, listId, light) {
  return `<label class="pick${light ? ' light' : ''}"><span>${label}</span><input id="${id}" list="${listId}" value="${esc(val)}" placeholder="Type a name" autocomplete="off"></label>`;
}
const playerList = (id, ps) => `<datalist id="${id}">${ps.map(p => `<option value="${esc(pLabel(p))}">`).join('')}</datalist>`;
const byLabel = (ps, v) => ps.find(p => pLabel(p) === v);
function cmpRows(stats, va, vb, ga, gb, pg) {
  return stats.map(s => {
    let a = va(s), b = vb(s);
    if (pg && !isRate(s)) { a = a == null ? a : a / ga; b = b == null ? b : b / gb; }
    const shown = x => showStat(pg && !isRate(s) ? { ...s, d: s.d ?? 1 } : s, x);
    const better = a == null || b == null || a === b ? 0 : (a > b) !== LOWER.has(s.k) ? -1 : 1;
    const mx = Math.max(Math.abs(a || 0), Math.abs(b || 0)) || 1;
    return `<tr><td class="${better < 0 ? 'win' : ''}">${esc(shown(a))}</td><td class="mid"><div class="tug"><span><i class="ta" data-s="width:${Math.abs(a || 0) / mx * 100}%"></i></span><span><i class="tb" data-s="width:${Math.abs(b || 0) / mx * 100}%"></i></span></div><span class="lab">${esc(s.l)}</span></td><td class="${better > 0 ? 'win' : ''} l">${esc(shown(b))}</td></tr>`;
  }).join('');
}
// Same numbers as cmpRows, as plain data for the share card.
function cmpData(stats, va, vb, ga, gb, pg) {
  return stats.map(s => {
    let a = va(s), b = vb(s);
    if (pg && !isRate(s)) { a = a == null ? a : a / ga; b = b == null ? b : b / gb; }
    const sh = pg && !isRate(s) ? { ...s, d: s.d ?? 1 } : s;
    return { l: s.l + (pg && !isRate(s) ? ' per game' : ''), a: showStat(sh, a), b: showStat(sh, b), better: a == null || b == null || a === b ? 0 : (a > b) !== LOWER.has(s.k) ? -1 : 1 };
  });
}
function compareView() {
  const c = cmpState(), pmode = c.mode === 'players';
  const byName = Object.fromEntries(SX.players.map(p => [pLabel(p), p]));
  const lists = `${playerList('plist', SX.players.filter(p => p.wk.length))}<datalist id="tlist">${D.teams.map(t => `<option value="${esc(t.name)}">`).join('')}</datalist>`;
  const tByName = Object.fromEntries(D.teams.map(t => [t.name, t]));
  const head = `<section class="hero ink"><div class="wrap"><h1>Head to head</h1><p>Put two players or two teams side by side on every stat we track. The better number in each row is highlighted. To line up two whole careers by age or season, try <a href="#careers">Compare careers</a>.</p>
    <div class="controls mt">${seg('cmode', [['players', 'Players'], ['teams', 'Teams']], c.mode, 'Compare')}
    ${seg('cpg', [['0', 'Totals'], ['1', 'Per game']], c.pg ? '1' : '0', 'Totals or per game')}</div>
    <div class="picks2">${pmode ? pickerInput('cmp-pa', 'Player A', c.a, 'plist') + pickerInput('cmp-pb', 'Player B', c.b, 'plist') : pickerInput('cmp-ta', 'Team A', c.ta, 'tlist') + pickerInput('cmp-tb', 'Team B', c.tb, 'tlist')}</div>${lists}</div></section>`;
  if (pmode) {
    const A = byName[c.a], B = byName[c.b];
    if (!A || !B) {
      const sugg = SKILL.map(pos => D.players.filter(p => p.pos === pos).sort((a, b) => b.tot - a.tot).slice(0, 2)).filter(x => x.length === 2);
      return head + `<section class="sec"><div class="wrap">${empty('Pick two players', 'Type names in the boxes above, or start with one of these. The Compare button on any player page fills in the first one.',
        `<div class="acts">${sugg.map(([x, y]) => `<button class="btn" data-cpair="${esc(pLabel(x))}|${esc(pLabel(y))}">${esc(x.name)} vs ${esc(y.name)}</button>`).join('')}</div>`)}</div></section>`;
    }
    const va = A.wk.map(w => w.v), vb = B.wk.map(w => w.v);
    const cats = SX.cats.filter(x => catHas(x, va) || catHas(x, vb));
    const cat = cats.find(x => x.id === c.cat) || cats.find(x => x.id === { QB: 'passing', RB: 'rushing', WR: 'receiving', TE: 'receiving', K: 'kicking', P: 'punting' }[A.grp]) || cats.find(x => x.id === 'defense') || cats[0];
    const stats = cat.stats.filter(s => !s.t && (agg(va, s) || agg(vb, s)));
    const weeks = Array.from({ length: D.meta.lastWeek }, (_, i) => i + 1);
    const fp = (p, k) => { if (fmt === 'custom') { const w = D.P[p.id]?.wk.find(x => x.wk === k); return w ? custPts(w) : null; } const w = p.wk.find(x => x.wk === k); return w ? agg([w.v], SX.cats.find(x => x.id === 'fantasy').stats.find(s => s.k === FANT_KEY[fmt])) : null; };
    const fa = weeks.map(k => fp(A, k)), fb = weeks.map(k => fp(B, k)), mx = Math.max(1, ...fa, ...fb);
    const card = (p, cls) => { const pr = D.P[p.id] ? project(D.P[p.id]) : null; return `<div class="card who ${cls}"><h3><a href="#p-${esc(p.id)}">${esc(p.name)}</a>${D.P[p.id] ? injPill(D.P[p.id]) : ''}</h3><p class="mute small">${esc(p.pos)}, ${tmb(p.team)}${esc(D.T[p.team]?.name || p.team)} · ${p.wk.length} games</p>${pr && !pr.bye ? `<p class="small">Week ${D.meta.nextWeek}: ${gameTxt(D.P[p.id], pr.g)}${pr.gone ? ', no projection' : pr.stale ? ', no projection (hasn\'t played lately)' : `, projected <b>${f1(pr.pts)}</b>`}</p>` : pr?.bye ? `<p class="small">Bye in week ${D.meta.nextWeek}</p>` : ''}</div>`; };
    const fs = SX.cats.find(x => x.id === 'fantasy')?.stats.find(s => s.k === FANT_KEY[fmt]);
    const frow = fmt === 'custom' && D.P[A.id] && D.P[B.id] ? cmpData([{ ...fs, k: 'custom', l: 'Custom points' }], () => sum(D.P[A.id].wk, pts), () => sum(D.P[B.id].wk, pts), va.length, vb.length, c.pg) : fs ? cmpData([{ ...fs, l: `${FMT[fmt]} points` }], s => agg(va, s), s => agg(vb, s), va.length, vb.length, c.pg) : [];
    cmpShare = compareShare({ kicker: `${seasonKicker()}${c.pg ? ' · per game' : ''}`,
      a: { name: A.name, team: A.team, sub: `${A.pos}, ${D.T[A.team]?.name || A.team}` }, b: { name: B.name, team: B.team, sub: `${B.pos}, ${D.T[B.team]?.name || B.team}` },
      rows: [...(frow[0] && (frow[0].a !== '–' || frow[0].b !== '–') ? frow : []), ...cmpData(stats, s => agg(va, s), s => agg(vb, s), va.length, vb.length, c.pg)] });
    return head + `<section class="sec"><div class="wrap stack">
      <div class="vs2">${card(A, 'a')}<div class="mid">vs</div>${card(B, 'b')}</div>
      <div class="acts end">${shareBtn('cmp', 'Share this matchup')}</div>
      ${fa.some(x => x) || fb.some(x => x) ? `<div class="card"><h2>${FMT[fmt]} points by week</h2><div class="legend"><span><i class="ta"></i>${esc(A.name)}</span><span><i class="tb"></i>${esc(B.name)}</span></div>
        <div class="bars2">${weeks.map((k, i) => `<div class="c" data-tip="Week ${k}: ${esc(A.name)} ${fa[i] == null ? 'no game' : f1(fa[i])}, ${esc(B.name)} ${fb[i] == null ? 'no game' : f1(fb[i])}"><i class="ta" data-s="height:${(fa[i] || 0) / mx * 100}%"></i><i class="tb" data-s="height:${(fb[i] || 0) / mx * 100}%"></i></div>`).join('')}</div>
        <div class="axis">${weeks.map(k => `<span>${k}</span>`).join('')}</div></div>` : ''}
      <div class="card"><div class="tabs">${cats.map(x => `<button data-ccat="${x.id}" class="${x.id === cat.id ? 'on' : ''}">${esc(x.label)}</button>`).join('')}</div>
      <table class="h2h"><thead><tr><th>${esc(A.name)}</th><th class="mid">${esc(cat.label)}</th><th class="l">${esc(B.name)}</th></tr></thead><tbody>${cmpRows(stats, s => agg(va, s), s => agg(vb, s), va.length, vb.length, c.pg)}</tbody></table></div>
    </div></section>`;
  }
  const A = tByName[c.ta], B = tByName[c.tb];
  if (!A || !B) {
    const top = (PR?.ratings || []).slice(0, 4).map(r => D.T[r.team]).filter(Boolean);
    const sugg = top.length >= 4 ? [[top[0], top[1]], [top[2], top[3]]] : [];
    return head + `<section class="sec"><div class="wrap">${empty('Pick two teams', 'Type team names in the boxes above, or start with the top of the power ratings. The Compare button on any team page fills in the first one.',
      sugg.length ? `<div class="acts">${sugg.map(([x, y]) => `<button class="btn" data-cpair="${esc(x.name)}|${esc(y.name)}">${esc(x.name)} vs ${esc(y.name)}</button>`).join('')}</div>` : '')}</div></section>`;
  }
  const cats = SX.cats.filter(x => !['snaps', 'fantasy'].includes(x.id));
  const cat = cats.find(x => x.id === c.cat) || cats.find(x => x.id === 'advanced');
  const side = ui.cside || 'tot';
  const stats = cat.stats.filter(s => !s.t && !['avg', 'w', 'max'].includes(s.a) && (agg([A[side]], s) || agg([B[side]], s)));
  const rating = t => PR?.ratings.find(r => r.team === t.id)?.r;
  const meet = A.games.filter(g => g.opp === B.id);
  const card = (t, cls) => `<div class="card who ${cls}"><h3><a href="#t-${esc(t.id)}">${tmb(t.id)}${esc(t.name)}</a></h3><p class="mute small">${rec(t)} · ${t.pf - t.pa > 0 ? '+' : ''}${t.pf - t.pa} point differential${rating(t) != null ? ` · power rating ${rating(t) > 0 ? '+' : ''}${f1(rating(t))}` : ''}</p></div>`;
  cmpShare = compareShare({ kicker: `${seasonKicker()} · ${side === 'opp' ? 'allowed' : 'offense'}${c.pg ? ' per game' : ''}`,
    a: { name: A.name, team: A.id, sub: `${rec(A)} · ${cat.label}` }, b: { name: B.name, team: B.id, sub: `${rec(B)} · ${cat.label}` },
    rows: cmpData(stats, s => agg([A[side]], s), s => agg([B[side]], s), A.gp, B.gp, c.pg) });
  return head + `<section class="sec"><div class="wrap stack">
    <div class="vs2">${card(A, 'a')}<div class="mid">vs</div>${card(B, 'b')}</div>
    <div class="acts end">${shareBtn('cmp', 'Share this matchup')}</div>
    ${cmpTeamTrends(A, B)}
    ${meet.length ? `<p class="note">They meet ${meet.map(g => g.res ? `in week ${g.wk} (<a href="${gHash(g.gid)}">${esc(A.id)} ${g.pf}-${g.pa} ${g.res === 'W' ? 'win' : g.res === 'L' ? 'loss' : 'tie'}</a>)` : `in week ${g.wk} (<a href="${gHash(g.gid)}">preview</a>)`).join(' and ')}.</p>` : ''}
    <div class="card"><div class="controls">${seg('cside', [['tot', 'Their offense'], ['opp', 'What they allow']], side, 'Side')}</div>
    <div class="tabs">${cats.map(x => `<button data-ccat="${x.id}" class="${x.id === cat.id ? 'on' : ''}">${esc(x.label)}</button>`).join('')}</div>
    <table class="h2h"><thead><tr><th>${esc(A.id)}</th><th class="mid">${esc(cat.label)}${side === 'opp' ? ' allowed' : ''}</th><th class="l">${esc(B.id)}</th></tr></thead><tbody>${cmpRows(stats, s => agg([A[side]], s), s => agg([B[side]], s), A.gp, B.gp, c.pg)}</tbody></table>
    ${side === 'opp' ? '<p class="note">For what a defense allows, a lower number is usually better, even where the bold says otherwise.</p>' : ''}</div>
  </div></section>`;
}

function cmpTeamTrends(A, B) {
  const weeks = Array.from({ length: D.meta.lastWeek }, (_, i) => i + 1), v = (t, k, key) => t.games.find(g => g.wk === k)?.[key] ?? null;
  if (!weeks.some(k => v(A, k, 'oe') != null)) return '';
  const chart = (key, title, aria) => lineChart({ aria, x: weeks.map(String), tipX: i => `Week ${weeks[i]}`, none: 'bye', zero: true, fmt: x => sgn(x, 2), series: [{ name: A.id, vals: weeks.map(k => v(A, k, key)) }, { name: B.id, vals: weeks.map(k => v(B, k, key)) }] });
  return `<div class="grid2">
    <div class="card"><h2>Offense EPA per play</h2>${chart('oe', 'Offense', `${A.name} and ${B.name} offense EPA per play by week`)}<p class="note">Higher is better.</p></div>
    <div class="card"><h2>Defense EPA per play allowed</h2>${chart('de', 'Defense', `${A.name} and ${B.name} defense EPA per play allowed by week`)}<p class="note">Lower is better.</p></div>
  </div>`;
}
/* ---------- splits ---------- */
function splitsCard(p) {
  const t = D.T[p.team], div = t ? t.conf + t.div : '';
  const info = w => { const tm = D.T[p.team]?.games.find(g => g.wk === w.wk && g.opp === w.opp) || D.T[w.opp]?.games.find(g => g.wk === w.wk); const own = D.T[p.team]?.games.find(g => g.wk === w.wk && g.opp === w.opp);
    const o = D.T[w.opp]; return { home: own ? own.home : tm ? !tm.home : null, res: own?.res, div: o && (o.conf + o.div) === div }; };
  const ws = p.wk.map(w => ({ w, ...info(w) }));
  const isQB = p.pos === 'QB', isRB = p.pos === 'RB';
  const groups = [['Season', ws], ['Home', ws.filter(x => x.home === true)], ['Away', ws.filter(x => x.home === false)], ['In wins', ws.filter(x => x.res === 'W')], ['In losses', ws.filter(x => x.res === 'L')],
    ['Vs division', ws.filter(x => x.div)], ['Vs others', ws.filter(x => !x.div)], ['Last 4 games', ws.slice(-4)], [`Weeks 1-${Math.ceil(D.meta.lastWeek / 2)}`, ws.filter(x => x.w.wk <= Math.ceil(D.meta.lastWeek / 2))], [`Weeks ${Math.ceil(D.meta.lastWeek / 2) + 1}-${D.meta.lastWeek}`, ws.filter(x => x.w.wk > Math.ceil(D.meta.lastWeek / 2))]].filter(g => g[1].length);
  const noSnap = p.pos === 'K' || p.pos === 'DEF';
  const cols = p.pos === 'K' ? [['FG made', w => w.fgm], ['FG tries', w => w.fga], ['50+ made', w => w.fg50], ['XP made', w => w.xpm]]
    : p.pos === 'DEF' ? [['Pts allowed', w => w.pa], ['Sacks', w => w.dsk], ['Takeaways', w => (w.dint || 0) + (w.fr || 0)], ['TD', w => w.dtd]]
    : isQB ? [['Pass yds', w => w.pyd], ['Pass TD', w => w.ptd], ['INT', w => w.int], ['Rush yds', w => w.ryd]]
    : isRB ? [['Carries', w => w.car], ['Rush yds', w => w.ryd], ['Catches', w => w.rec], ['Rec yds', w => w.yd], ['TD', w => (w.rtd || 0) + (w.td || 0)]]
    : [['Targets', w => w.tgt], ['Catches', w => w.rec], ['Rec yds', w => w.yd], ['TD', w => (w.td || 0) + (w.rtd || 0)]];
  const base = avg(ws.map(x => pts(x.w)));
  return `<div class="card"><h2>Splits</h2><div class="scroll"><table><thead><tr><th class="l">Split</th><th>G</th><th>${FMT[fmt]} per game</th>${cols.map(c => `<th>${c[0]} per game</th>`).join('')}${noSnap ? '' : '<th>Snap %</th>'}</tr></thead><tbody>
  ${groups.map(([l, g]) => { const a = avg(g.map(x => pts(x.w))); return `<tr><td class="l">${l}</td><td>${g.length}</td><td class="${l !== 'Season' && a > base * 1.15 ? 'good' : l !== 'Season' && a < base * 0.85 ? 'bad' : ''}"><b>${f1(a)}</b></td>${cols.map(c => `<td>${f1(avg(g.map(x => c[1](x.w) || 0)))}</td>`).join('')}${noSnap ? '' : `<td>${(s => s.length ? Math.round(avg(s)) + '%' : '–')(g.map(x => x.w.snap).filter(v => v != null))}</td>`}</tr>`; }).join('')}
  </tbody></table></div><p class="note">Green and red mark splits at least 15% above or below the season average.</p></div>`;
}

/* ---------- alerts for followed players ---------- */
function alertsFor() {
  const seen = store.get('seen', {}), out = [];
  for (const p of D.players.filter(p => follow.has(p.id))) {
    const s = seen[p.id], st = injState(p), label = st ? st.label : '';
    if (!s) { if (st) out.push({ p, kind: 'inj', txt: `is on the injury report: ${st.label}${st.note ? ' (' + st.note + ')' : ''}` }); continue; }
    if (label !== s.inj) out.push({ p, kind: 'inj', txt: label ? `injury status is now ${label}${st.note ? ' (' + st.note + ')' : ''}` : 'is off the injury report' });
    for (const w of p.wk.filter(w => w.wk > s.wk)) {
      const avgp = ppg(p), x = pts(w);
      if (x >= Math.max(10, avgp * 1.5)) out.push({ p, kind: 'big', txt: `had a big game in week ${w.wk}: ${f1(x)} ${FMT[fmt]} points vs ${w.opp}` });
      else if (avgp >= 8 && x <= avgp * 0.5) out.push({ p, kind: 'dud', txt: `was held to ${f1(x)} points in week ${w.wk} vs ${w.opp}` });
      if (w.snap != null && s.snap != null && w.snap <= s.snap - 15) out.push({ p, kind: 'snap', txt: `played only ${w.snap}% of snaps in week ${w.wk}, down from about ${s.snap}%` });
    }
  }
  return out;
}
function markSeen() {
  const seen = {};
  for (const p of D.players.filter(p => follow.has(p.id))) { const st = injState(p); const sn = p.wk.slice(-3).map(w => w.snap).filter(v => v != null); seen[p.id] = { inj: st ? st.label : '', wk: p.wk[p.wk.length - 1]?.wk || 0, snap: sn.length ? Math.round(avg(sn)) : null }; }
  store.set('seen', seen);
}
function alertsCard() {
  if (!follow.size) return '';
  const a = alertsFor();
  return `<div class="card alerts"><h2>Alerts${a.length ? ` <span class="pill out">${a.length}</span>` : ''}</h2>${a.length ? `<ul>${a.map(x => `<li class="${x.kind}">${pLink(x.p)} ${esc(x.txt)}</li>`).join('')}</ul><p><button class="btn" data-seen="1">Mark all as seen</button></p>` : '<p class="mute">Nothing new for your players since you last checked.</p>'}
    <p class="note">Alerts cover injury status changes, big games, quiet games, and snap drops for players you follow, and they're saved in this browser.</p>${slot('alerts')}</div>`;
}

/* ---------- rest-of-season schedule ---------- */
function scheduleTab() {
  const wk = D.meta.nextWeek, po = [15, 16, 17].filter(w => w >= wk);
  const ease = (t, weeks) => { const gs = t.games.filter(g => !g.res && weeks.includes(g.wk)); return { gs, v: Object.fromEntries(POS.map(pos => [pos, gs.length ? avg(gs.map(g => D.T[g.opp].allowed[pos] / D.lg[pos])) : null])) }; };
  const rem = Array.from({ length: 18 - wk + 1 }, (_, i) => wk + i);
  const rows = D.teams.map(t => ({ t, all: ease(t, rem), po: ease(t, po) })).sort((a, b) => (b.po.v[ui.fpos] ?? 0) - (a.po.v[ui.fpos] ?? 0));
  const cell = v => v == null ? '<td>–</td>' : `<td data-s="background:color-mix(in srgb,${v >= 1 ? 'var(--good)' : 'var(--bad)'} ${Math.round(Math.min(1, Math.abs(v - 1) / 0.25) * 45)}%,transparent)">${v >= 1 ? '+' : ''}${Math.round((v - 1) * 100)}%</td>`;
  return `<div class="controls">${seg('fpos', POS, ui.fpos, 'Position')}</div>
  <div class="card flush scroll"><h2>Rest-of-season schedule for ${ui.fpos}s</h2><table><thead><tr><th class="l stk">Team</th>${po.length ? `<th>Fantasy playoffs (weeks ${po.join(', ')})</th>` : ''}<th>Rest of season</th><th class="l">Upcoming opponents</th></tr></thead><tbody>
  ${rows.map(r => `<tr><td class="l stk"><a href="#t-${esc(r.t.id)}">${tmb(r.t.id)}${esc(r.t.name)}</a></td>${po.length ? cell(r.po.v[ui.fpos]) : ''}${cell(r.all.v[ui.fpos])}<td class="l small">${r.all.gs.map(g => `${g.home ? '' : '@'}${esc(g.opp)}`).join(', ')}</td></tr>`).join('')}</tbody></table>
  <p class="note">How many more ${ui.fpos} fantasy points than average each team's remaining opponents allow (PPR). Green is an easier run, red a tougher one. Sorted by the fantasy playoff weeks, when most leagues are decided.</p></div>`;
}

/* ---------- search ---------- */
/* ---------- search: players, teams, stats, and pages, with typo tolerance ---------- */
const lev = (a, b, max) => { // Damerau-Levenshtein (adjacent swaps count once), gives up past max
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let p2 = null, p = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const c = [i]; let lo = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (p2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
      c.push(v); lo = Math.min(lo, v);
    }
    if (lo > max) return max + 1;
    p2 = p; p = c;
  }
  return p[b.length];
};
const tol = n => n >= 8 ? 2 : n >= 4 ? 1 : 0;
const tokHit = (q, t) => t === q ? 3 : t.startsWith(q) ? 2.5 : q.length >= 4 && (lev(q, t, tol(q.length)) <= tol(q.length) || (t.length > q.length && lev(q, t.slice(0, q.length), 1) <= 1)) ? 1 : 0;
// How well a normalised query matches a normalised text: 100 exact, 75-92 for substrings, 40-55 for typo matches, 0 for none.
function fuzzy(q, text) {
  if (!q || !text) return 0;
  if (text === q) return 100;
  if (text.startsWith(q)) return 92;
  if (text.includes(' ' + q)) return 85;
  if (text.includes(q)) return 75;
  if (q.length < 3) return 0;
  const qt = q.split(' '), tt = text.split(' ');
  let s = 0;
  for (const a of qt) { let best = 0; for (const b of tt) { best = Math.max(best, tokHit(a, b)); if (best === 3) break; } if (!best) return 0; s += best; }
  return 40 + 15 * s / (3 * qt.length);
}
const TEAM_ALIAS = { SF: 'niners', NE: 'pats', TB: 'bucs', JAX: 'jags', ARI: 'cards', MIA: 'fins phins', SEA: 'hawks', GB: 'pack', NYG: 'gmen big blue', LAC: 'bolts', PHI: 'birds', DAL: 'boys', CLE: 'dawgs', LV: 'raiders', WAS: 'commies', IND: 'colts', KC: 'chiefs kingdom' };
const PAGES = [['home', 'Home', 'front page today'], ['games', 'Games', 'scores schedule scoreboard results week'], ['players', 'Players', 'rankings season fantasy'], ['teams', 'Teams', 'epa scatter'],
  ['stats', 'Stats', 'leaderboards leaders'], ['compare', 'Compare players', 'versus side by side'], ['fantasy', 'Fantasy hub', 'start sit waivers injuries matchups'], ['picks', 'Picks', 'predictions spread betting'],
  ['history', 'History', 'seasons since 1999 past champions'], ['college', 'College football', 'ncaa cfb'], ['playoffs', 'Playoff odds', 'playoff picture simulator seeds bracket'], ['trends', 'Trends', 'risers fallers breakout'],
  ['glossary', 'Stat glossary', 'definitions what is epa cpoe'], ['support', 'Support Fumbull', 'donate ko-fi'], ['recap', 'Weekly recap', 'review summary'], ['trade', 'Trade calculator', 'trade value']];
function searchResults(q0) {
  const raw = String(q0 || '').trim().toLowerCase(), q = normQ(q0); if (q.length < 2 && !/^\d$/.test(q)) return []; // one digit is a jersey number
  const out = new Map(), add = (score, r) => { if (score > 0 && !window.FumbullApp?.off(r.href) && !(out.get(r.href)?.score >= score)) out.set(r.href, { ...r, score }); };
  for (const t of D.teams) {
    const nick = normQ(t.name.split(' ').pop()), al = (TEAM_ALIAS[t.id] || '').split(' ').filter(Boolean);
    const ts = Math.max(fuzzy(q, normQ(t.name)), fuzzy(q, nick), t.id.toLowerCase() === q ? 100 : 0, ...al.map(a => fuzzy(q, a)));
    if (ts) add(ts + 3, { href: '#t-' + t.id, l: t.name, s: `Team · ${rec(t)}` });
  }
  const src = SX ? SX.players : D.players;
  for (const p of src) {
    const sc = fuzzy(q, normQ(p.name)); if (!sc) continue;
    add(sc + Math.min(2.5, (D.P[p.id]?.tot || 0) / 120) + Math.min(.5, p.wk.length / 34), { href: '#p-' + p.id, l: p.name, s: `${p.pos} · ${p.team}` });
  }
  if (SX) for (const c of SX.cats) for (const st of c.stats) {
    if (st.t) continue;
    const sc = fuzzy(q, normQ(st.l)); if (sc) add(sc, { href: `#stats?cat=${c.id}&sort=${st.k}`, l: st.l, s: `Stat · ${c.label} leaders` });
  }
  for (const [id, l, kw] of PAGES) add(Math.max(fuzzy(q, normQ(l)), ...kw.split(' ').map(k => fuzzy(q, k) * .9)) - 1, { href: '#' + id, l, s: 'Page' });
  const seen = new Set([...out.keys()].filter(h => h.startsWith('#p-')).map(h => h.slice(3)));
  FB.search.flatMap(f => { try { return f(raw, seen) || []; } catch { return []; } }).forEach(r => { const f = fuzzy(q, normQ(r.l)); add(r.score ?? (f ? f + 2 : 52), r); }); // keyword-only hits rank below real name matches
  // Typo matches only show when nothing matches properly, so a correct search never gets cluttered.
  let res = [...out.values()].sort((a, b) => b.score - a.score);
  if (res.some(r => r.score >= 70)) res = res.filter(r => r.score >= 58);
  return res.slice(0, 8);
}

/* ---------- percentile ranks vs position ---------- */
const PCT_SET = {
  QB: [['fant', 'Fantasy points per game'], ['passing_yards', 'Pass yards per game', 'pg'], ['epa_db'], ['cpoe_w'], ['db_succ'], ['td_pct'], ['int_pct', null, 'low'], ['sack_rate', 'Sack rate', 'low'], ['rushing_yards', 'Rush yards per game', 'pg']],
  RB: [['fant', 'Fantasy points per game'], ['carries', 'Carries per game', 'pg'], ['rushing_yards', 'Rush yards per game', 'pg'], ['ypc'], ['epa_car'], ['rush_succ'], ['targets', 'Targets per game', 'pg'], ['off_pct'], ['pbp_rz_car', 'Red zone carries per game', 'pg']],
  WR: [['fant', 'Fantasy points per game'], ['targets', 'Targets per game', 'pg'], ['target_share'], ['receiving_yards', 'Receiving yards per game', 'pg'], ['catch_pct'], ['ypt'], ['adot'], ['yac_rec'], ['epa_tgt'], ['off_pct']],
};
PCT_SET.TE = PCT_SET.WR;
function percentileRows(p) {
  const set = PCT_SET[p.pos]; if (!set || !SX) return [];
  const all = SX.cats.flatMap(c => c.stats), find = k => all.find(s => s.k === k);
  const fantKey = FANT_KEY[fmt];
  const peers = D.players.filter(x => x.pos === p.pos && x.wk.length >= 4 && SX.byId[x.id]);
  if (!peers.some(x => x.id === p.id)) return [];
  const val = (id, key, mode) => {
    const sp = SX.byId[id], vs = sp.wk.map(w => w.v), g = vs.length;
    if (key === 'fant') return fmt === 'custom' && D.P[id] ? sum(D.P[id].wk, pts) / Math.max(1, D.P[id].wk.length) : agg(vs, find(fantKey)) / g;
    if (key === 'sack_rate') { const sk = sum(vs, v => v.sacks_suffered || 0), a = sum(vs, v => v.attempts || 0); return a + sk ? sk / (a + sk) : null; }
    if (key === 'cpoe_w') return agg(vs, find('passing_cpoe'));
    const s = find(key), x = agg(vs, s);
    return x == null ? null : mode === 'pg' ? x / g : x;
  };
  const vol = (id, key) => { const s = find(key); if (!s?.dn) return 1; const vs = SX.byId[id].wk.map(w => w.v); return sum(vs, v => s.dn.reduce((a, [k, c]) => a + (v[k] || 0) * c, 0)); };
  const rows = set.map(([key, label, mode]) => {
    const s = find(key === 'cpoe_w' ? 'passing_cpoe' : key);
    label = label || s?.l || key;
    const top = Math.max(0, ...peers.map(x => vol(x.id, key)));
    const pool = peers.filter(x => vol(x.id, key) >= top / 4).map(x => ({ id: x.id, v: val(x.id, key, mode) })).filter(x => x.v != null);
    const me = pool.find(x => x.id === p.id);
    if (!me || pool.length < 5) return null;
    const low = mode === 'low' || LOWER.has(key);
    const below = pool.filter(x => low ? x.v > me.v : x.v < me.v).length, eq = pool.filter(x => x.v === me.v).length - 1;
    const pc = Math.round((below + eq / 2) / (pool.length - 1) * 100);
    const shown = key === 'fant' || mode === 'pg' ? f1(me.v) : key === 'sack_rate' ? (me.v * 100).toFixed(1) + '%' : key === 'cpoe_w' ? sgn(me.v, 1) : showStat(s, me.v);
    return { label, pc, shown, n: pool.length };
  }).filter(Boolean);
  return rows;
}

/* ---------- trade calculator ---------- */
const FANTASY_END = 17;
const rosValue = p => Array.from({ length: Math.max(0, FANTASY_END - D.meta.nextWeek + 1) }, (_, i) => project(p, D.meta.nextWeek + i, true));
// Lineup impact: best weekly lineup (same greedy fill as the Sleeper tab) summed over the rest of the season.
const TR_SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF'], TR_POS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'];
function rosLineup(ids, cache) {
  const ps = ids.map(id => D.P[id]).filter(Boolean), rv = p => cache[p.id] ||= rosValue(p);
  const slots = ((SL?.slots || []).filter(x => SLOT_OK[x]).length ? SL.slots.filter(x => SLOT_OK[x]) : TR_SLOTS).slice().sort((a, b) => SLOT_OK[a].length - SLOT_OK[b].length);
  let tot = 0; const byPos = {};
  const weeks = ps.length ? rv(ps[0]).map(x => x.wk) : [];
  weeks.forEach((wk, i) => {
    const used = new Set();
    for (const slot of slots) {
      const best = ps.filter(p => !used.has(p.id) && SLOT_OK[slot].includes(p.pos)).map(p => ({ p, pts: rv(p)[i]?.pts || 0 })).sort((a, b) => b.pts - a.pts)[0];
      if (!best) continue;
      used.add(best.p.id); tot += best.pts;
      if (SLOT_OK[slot].length === 1) byPos[best.p.pos] = (byPos[best.p.pos] || 0) + best.pts; // fixed slots only, so flex doesn't blur position strength
    }
  });
  return { tot, byPos };
}
function tradeImpact(lg, t, other) {
  if (!lg?.mine && (FB.fantasy || tradeFrom())) return ''; // your league is here on Fumbull, not on Sleeper
  if (!lg?.mine) return `<div class="card mt"><h3>Lineup impact and thin spots</h3><p class="mute">Connect your Sleeper league to see how your weekly starting lineup changes after the trade, and which positions each team is thin at.</p><button class="btn" data-ftab="league">Connect Sleeper</button></div>`;
  if (!t.a.length && !t.b.length) return '';
  const cache = {}, mineIds = lg.ids(lg.mine), otherIds = other ? lg.ids(other) : [];
  const after = (ids, out, inn) => ids.filter(id => !out.includes(id)).concat(inn.filter(id => !ids.includes(id)));
  const theirsOk = other && t.b.every(id => otherIds.includes(id)) && t.a.every(id => mineIds.includes(id));
  const all = lg.teams.concat(lg.mine).map(r => ({ r, ids: lg.ids(r) }));
  const base = new Map(all.map(x => [x.r, rosLineup(x.ids, cache)]));
  const meB = base.get(lg.mine), meA = rosLineup(after(mineIds, t.a, t.b), cache);
  const thB = theirsOk ? base.get(other) : null, thA = theirsOk ? rosLineup(after(otherIds, t.b, t.a), cache) : null;
  const rank = (who, pos, v) => 1 + all.filter(x => x.r !== who && (base.get(x.r).byPos[pos] || 0) > v).length;
  const n = all.length, thin = r => r > n * 2 / 3;
  const posRows = (who, B, A) => TR_POS.map(pos => {
    const b = rank(who, pos, B.byPos[pos] || 0), a = rank(who, pos, A.byPos[pos] || 0);
    return `<tr><td class="l">${pos === 'DEF' ? 'D/ST' : pos}</td><td>${ord(b)}${thin(b) ? ' <span class="pill out">Thin</span>' : ''}</td><td>${ord(a)}${thin(a) ? ' <span class="pill out">Thin</span>' : ''}</td><td>${a < b ? '<span class="good">Better</span>' : a > b ? '<span class="bad">Worse</span>' : '<span class="mute">Same</span>'}</td></tr>`;
  }).join('');
  const delta = (B, A) => { const d = A.tot - B.tot; return `<p class="verdict small">${Math.abs(d) < 1 ? 'Starting lineup barely changes' : d > 0 ? `Starting lineup gains ${f1(d)} points` : `Starting lineup loses ${f1(-d)} points`} over weeks ${D.meta.nextWeek}-${FANTASY_END} (${f1(B.tot)} → ${f1(A.tot)}).</p>`; };
  const card = (title, who, B, A) => `<div class="card flush scroll"><h3>${esc(title)}</h3>${delta(B, A)}<table><thead><tr><th class="l">Position</th><th>Starters now</th><th>After trade</th><th></th></tr></thead><tbody>${posRows(who, B, A)}</tbody></table></div>`;
  return `<h2 class="mt">Lineup impact and thin spots</h2><div class="grid2">${card(`You (${lg.name(lg.mine)})`, lg.mine, meB, meA)}${theirsOk ? card(lg.name(other), other, thB, thA) : `<div class="card"><h3>${esc(other ? lg.name(other) : 'Their side')}</h3><p class="mute">Add players only from your roster to "You give" and from ${esc(other ? lg.name(other) : 'their')} roster to "You get" to see their side too.</p></div>`}</div>
    <p class="note">Each week's best lineup from the same projections, using your league's starting slots, added up through week ${FANTASY_END}. Bench players only count when they'd start. Position ranks compare each team's starters at that position with the other ${n - 1} teams in ${esc(SL.lname)} (1st is best). Thin means bottom third.</p>`;
}
function tradeTab() {
  const t = ui.trade ||= { a: [], b: [] };
  if (FB.mvLoad && !FB.mvReady()) FB.mvLoad().then(() => route(true));
  if (SL && !SLD.rosters && !SLD.busy && !SLD.err) { SLD.busy = true; setTimeout(() => slRun(slLoad)); }
  const opts = D.players.filter(p => p.wk.length >= 2).sort((a, b) => b.tot - a.tot);
  const side = k => {
    const ps = t[k].map(id => D.P[id]).filter(Boolean), tot = sum(ps, p => sum(rosValue(p), 'pts'));
    return { ps, tot, html: `<div class="card"><h2>${k === 'a' ? 'You give' : 'You get'}</h2>
      ${pickerInput('trade-' + k, 'Add a player', '', 'trade-list', true)}
      ${ps.length ? `<table class="trd"><thead><tr><th class="l">Player</th><th title="Projected points, weeks ${D.meta.nextWeek} to ${FANTASY_END}">Wk ${D.meta.nextWeek}-${FANTASY_END}</th><th title="Redraft trade value from Dynasty Dealer">Value</th><th><span class="vh">Remove</span></th></tr></thead><tbody>${ps.map(p => { const r = rosValue(p); return `<tr><td class="l">${pLink(p)}${injPill(p)} <span class="mute small">${esc(p.pos)} ${esc(p.team)}</span><div class="small mute trd-wk">${r.map(x => `<span class="nw">${x.bye ? `Wk ${x.wk} bye` : `Wk ${x.wk} ${matchTxt(x.g)} ${f1(x.pts)}`}</span>`).join('')}</div></td><td><b>${f1(sum(r, 'pts'))}</b></td><td>${FB.mvTxt ? FB.mvTxt(FB.mvRed(p.id)) : '–'}</td><td><button class="btn sm" data-trade-rm="${k}:${esc(p.id)}" aria-label="Remove ${esc(p.name)}">✕</button></td></tr>`; }).join('')}</tbody></table>` : '<p class="mute small">No players yet. Type a name above.</p>'}
      ${ps.length ? `<p class="verdict small">Total: ${f1(tot)} projected points</p>` : ''}</div>` };
  };
  const A = side('a'), B = side('b');
  let verdict = '';
  if (A.ps.length && B.ps.length) {
    const d = B.tot - A.tot, pctd = d / Math.max(1, A.tot) * 100;
    verdict = `<p class="verdict">${Math.abs(pctd) < 5 ? 'About even. Make the trade for roster fit, not points.' : d > 0 ? `You win this trade by ${f1(d)} projected points (${Math.round(pctd)}%).` : `You lose this trade by ${f1(-d)} projected points (${Math.round(-pctd)}%).`}</p>
    ${(() => { const mv = ps => ps.reduce((x, p) => x + Math.pow((FB.mvRed?.(p.id) || 0) / 100, 1.5) * 100, 0), ma = mv(A.ps), mb = mv(B.ps), md = mb - ma, mp = md / Math.max(1, ma, mb) * 100;
      return ma + mb ? `<p class="small">Market check (rest-of-season trade values): ${Math.abs(mp) < 5 ? 'about even' : md > 0 ? `you win by ${Math.round(mp)}%` : `you lose by ${Math.round(-mp)}%`} (${FB.mvTxt(ma)} vs ${FB.mvTxt(mb)}, stars weighted up). ${FB.mvCredit?.() || ''}</p>${evenOut(md, t, A.ps, B.ps)}` : ''; })()}
    ${A.ps.length !== B.ps.length ? `<p class="note">One side has more players. The side getting fewer players frees a roster spot, which is worth something this tool doesn't count.</p>` : ''}`;
  }
  const lg = slState();
  let chips = '';
  if (lg?.mine) {
    const other = lg.teams.find(r => String(r.roster_id) === String(ui.slTeam)) || lg.teams[0];
    const chip = (k, id) => { const p = D.P[id]; return p && !t.a.includes(id) && !t.b.includes(id) ? `<button class="chip" data-tadd="${k}:${esc(id)}">${esc(p.name)} <span class="mute">${esc(p.pos)}</span></button>` : ''; };
    chips = `<div class="grid2" data-s="margin-bottom:var(--gap)"><div class="card"><h2>Your roster</h2><div class="chips">${lg.ids(lg.mine).map(id => chip('a', id)).join('')}</div></div>
      <div class="card"><h2><label>Trade with <select id="sl-team">${lg.teams.map(r => `<option value="${esc(r.roster_id)}" ${r === other ? 'selected' : ''}>${esc(lg.name(r))}</option>`).join('')}</select></label></h2><div class="chips">${other ? lg.ids(other).map(id => chip('b', id)).join('') : ''}</div></div></div>`;
  }
  return `${playerList('trade-list', opts)}${chips}
    <div class="grid2">${A.html}${B.html}</div>${verdict}${tradeImpact(lg, t, lg?.mine ? lg.teams.find(r => String(r.roster_id) === String(ui.slTeam)) || lg.teams[0] : null)}
    <p class="note">Rest-of-season value through week ${FANTASY_END}, using the same weekly projection as start or sit, with each week's opponent, and byes. Players ruled out lose this week only. ${FMT[fmt]} scoring.</p>`;
}
// Players worth at or just under the market gap, for the side that's short, so adding one evens the trade without
// tipping it the other way. With a Sleeper league, picks come from the roster that would add them.
function evenOut(md, t, ap, bp) {
  const ma = Math.max(1, ...[ap, bp].map(ps => ps.reduce((x, p) => x + Math.pow((FB.mvRed?.(p.id) || 0) / 100, 1.5) * 100, 0)));
  if (Math.abs(md) / ma < 0.05) return '';
  const gap = Math.abs(md), k = md > 0 ? 'a' : 'b', lg = slState();
  const other = lg?.mine ? lg.teams.find(r => String(r.roster_id) === String(ui.slTeam)) || lg.teams[0] : null;
  const pool = lg?.mine ? (k === 'a' ? lg.ids(lg.mine) : other ? lg.ids(other) : []).map(id => D.P[id]).filter(Boolean) : D.players;
  const opts = pool.filter(p => !t.a.includes(p.id) && !t.b.includes(p.id)).map(p => ({ p, e: Math.pow((FB.mvRed?.(p.id) || 0) / 100, 1.5) * 100, v: FB.mvRed?.(p.id) }))
    .filter(x => x.v && x.e <= gap).sort((x, y) => y.e - x.e).slice(0, 8);
  return opts.length ? `<h3>To even it out, ${k === 'a' ? 'you add' : 'they add'} one of</h3><div class="chips">${opts.map(x => `<button class="chip" data-tadd="${k}:${esc(x.p.id)}">${esc(x.p.name)} <span class="mute">${esc(x.p.pos)} · ${FB.mvTxt(x.v)}</span></button>`).join('')}</div><p class="note">Redraft values shown. Each one is worth no more than the gap, so adding any single player closes it without tipping the trade the other way. Closest first${lg?.mine ? `, from ${k === 'a' ? 'your' : 'their'} roster` : ''}.</p>` : '';
}
// A trade filled in by a link, from a fantasy league's trade helper: #trade?give=<ids>&get=<ids>&fmt=half&sf=1&lg=<league code>, or #dynasty with
// the same. The league's scoring and superflex setting only last until you leave, so your own settings stay as they were.
let tradeLink = '';
function tradeRead(h, qs) {
  const on = (h === 'trade' || h === 'dynasty') && /(^|&)give=/.test(qs || '') ? h + qs : '';
  if (on === tradeLink) return;
  if (tradeLink) { fmt = store.get('fmt', 'ppr'); $('#fmt').value = fmt; FB.lendSf(null); }
  tradeLink = on; if (!on) return;
  const u = new URLSearchParams(qs), ids = k => (u.get(k) || '').split(',').filter(Boolean).slice(0, 20), t = { a: ids('give'), b: ids('get') };
  if (['ppr', 'half', 'std'].includes(u.get('fmt'))) { fmt = u.get('fmt'); $('#fmt').value = fmt; }
  if (u.has('sf')) FB.lendSf(u.get('sf') === '1');
  if (h === 'dynasty') FB.dynTrade?.(t); else ui.trade = { a: t.a.filter(id => D.P[id]), b: t.b.filter(id => D.P[id]) };
}
// The calculator on its own, with the way back to the league: how Fumbull Fantasy shows it, and any trade opened from a league
const tradeFrom = () => /^[A-Z0-9]{6,12}$/i.test(hashQ().get('lg') || '') ? hashQ().get('lg').toUpperCase() : '';
const tradePage = (body, foot = '') => `<section class="hero ink"><div class="wrap">${tradeFrom() ? `<a class="crumb" href="#league-${tradeFrom()}-trades">← Back to your league</a>` : ''}<h1>Trade calculator</h1><p>${tradeFrom() ? 'Filled in from your league, with its scoring. Change anything you like. It won\'t change the offer in your league.' : 'Weigh a trade before you send it.'}</p></div></section><section class="sec"><div class="wrap">${body}${foot}</div></section>`;
function tradeAdd(k, v) {
  const p = byLabel(D.players, v);
  if (!p) return false;
  const t = ui.trade ||= { a: [], b: [] };
  if (!t.a.includes(p.id) && !t.b.includes(p.id)) t[k].push(p.id);
  return true;
}

function supportView() {
  return `<section class="hero"><div class="wrap"><h1>Fumbull is free. Help keep it that way.</h1>
    <p>No paywall, no ads in the way. If Fumbull helps you win your league or settle an argument, you can chip in on Ko-fi to cover data, hosting, and new features. One-off tips or monthly, whatever suits you.</p>
    <p class="mt">${SUPPORT_URL ? `<a class="btn support" href="${esc(SUPPORT_URL)}" target="_blank" rel="noopener"><span class="bi" aria-hidden="true">♥</span>Support Fumbull on Ko-fi</a>` : '<span class="btn support" aria-disabled="true"><span class="bi" aria-hidden="true">♥</span>Support link coming soon</span>'}</p></div></section>
  <section class="sec"><div class="wrap"><div class="card"><h2>Where support goes</h2><p>Keeping the stats fresh every week, paying for live scores, and player stats on game days, and building new tools like league sync and alerts. Fumbull stays free for everyone either way.</p></div></div></section>`;
}

// One look for every empty state: a title, a line of help, and an optional action.
const empty = (title, text, action = '') => `<div class="empty"><b>${esc(title)}</b><p>${text}</p>${action}</div>`;
// Loading: the bull stamps its lifted leg (bull-stamp.svg moves by itself; people who ask for less motion get bull-still.svg).
// index.html has the same markup for the first load, so change both. Leave txt out unless the wait needs explaining. more is extra HTML after the text, such as a percentage.
const loadingHTML = (txt = 'Charging…', more = '') => `<div class="wrap loading" role="status"><picture><source media="(prefers-reduced-motion: reduce)" srcset="/bull-still.svg"><img src="/bull-stamp.svg" width="152" height="100" alt="Loading"></picture><span>${esc(txt)}${more}</span></div>`;
// Page not found. scripts/build_pages.py (not_found_page) draws the same thing for mistyped addresses, so change both.
// The art is one file, bull-lost.svg, so the football hops exactly when the bull stamps.
const notFound = (text = 'That link doesn\'t match a player, team, or game on Fumbull. Search for it, or pick up the ball from here.') => `<section class="hero nf"><div class="wrap"><div class="nf-txt"><span class="crumb">Page not found</span><h1>You fumbled the link</h1><p>${text}</p>
    <form class="nf-find" action="/" method="get" role="search"><input name="q" type="search" placeholder="Player, team, or stat" aria-label="Search Fumbull" autocomplete="off" required><button class="btn on">Search</button></form>
    <p class="acts"><a class="btn" href="#home">Home</a><a class="btn" href="#games">Games</a><a class="btn" href="#players">Players</a></p></div>
    <picture class="nf-art"><source media="(prefers-reduced-motion: reduce)" srcset="/bull-lost-still.svg"><img src="/bull-lost.svg" width="526" height="290" alt=""></picture></div></section>`;

/* ---------- add-ons (web/history.js, web/push.js) ---------- */
// Other scripts add pages and bits of pages here, so app.js stays the one router.
// page: { match(h) -> bool, nav, need(h) -> Promise|null (data to load first), view(h) -> html }
// slots: named places in a page that add-ons can fill, e.g. slots.alerts = [() => html]
const JSONC = {};
let rrT = 0;
const hashQ = () => new URLSearchParams(location.hash.split('?')[1] || '');
// Suggestions for a "Type a name" box with a <datalist>: every player with stats since 1999 plus this season's, 25 at a
// time. is(el) says if an input is one of the page's boxes, list is the datalist's id, idx/load the career index (history.js),
// ok(pos, last season) which players the page can use, and pick(id, input) runs when one is chosen.
function playerPicker({ is, list, idx, load, ok = () => true, pick }) {
  const LAB = new Map(); // every suggestion shown so far: label -> player id
  const label = r => `${r[1]} (${r[2]}, ${r[3] === r[4] ? r[3] : r[3] + '–' + r[4]})`;
  const fill = inp => {
    const v = inp.value.trim().toLowerCase(), dl = document.getElementById(list); if (!dl || v.length < 2 || LAB.has(inp.value.trim())) return;
    if (!idx()) { load().then(() => { if (document.contains(inp)) fill(inp); }); return; }
    const y = D.meta.season, seen = new Set(), out = [];
    for (const r of idx()) if (r[1].toLowerCase().includes(v) && ok(r[2], r[4])) { seen.add(r[0]); out.push(D.P[r[0]] ? [r[0], r[1], r[2], r[3], y, r[5], r[6] + 1e6] : r); }
    for (const p of D.players) if (!seen.has(p.id) && p.pos !== 'DEF' && ok(p.pos, y) && p.name.toLowerCase().includes(v)) out.push([p.id, p.name, p.pos, y, y, p.team, 0]);
    out.sort((a, b) => (b[1].toLowerCase().startsWith(v) - a[1].toLowerCase().startsWith(v)) || b[6] - a[6]);
    const top = out.slice(0, 25); top.forEach(r => LAB.set(label(r), r[0]));
    dl.innerHTML = top.map(r => `<option value="${esc(label(r))}"></option>`).join('');
  };
  document.addEventListener('input', e => { if (is(e.target)) fill(e.target); });
  document.addEventListener('change', e => {
    if (!is(e.target)) return;
    const v = e.target.value.trim(), id = LAB.get(v) || [...LAB].find(([k]) => k.toLowerCase().startsWith(v.toLowerCase() + ' ('))?.[1];
    if (id) pick(id, e.target);
  });
}

const FB = window.Fumbull = { pages: [], slots: {}, search: [],
  inApp: !!document.documentElement.dataset.app, // open in the Android app, which leaves some pages out (appmode.js)
  sources: window.FumbullApp?.sources ?? true, // whether ESPN's and OverTheCap's data is here: always on the website, and in the apps while SOURCES in appmode.js is on
  fantasy: document.documentElement.dataset.app === 'fantasy', // on Fumbull Fantasy (fantasy.fumbull.com, fantasy.js)
  // a team's two pages: #t-<team> spans every season (teamhist.js), #ts-<team>-<this season> is this season (teamView)
  tNow, onTeam: (id, now) => location.hash === tNow(id) || (!now && location.hash === '#t-' + id),
  getJSON: n => JSONC[n] ||= fetch('data/' + n).then(r => r.ok ? r.json() : null).catch(() => null).then(d => { if (d == null) delete JSONC[n]; return d; }), // shared, de-duplicated loader for add-ons: null if missing
  get D() { return D; }, get SX() { return SX; }, get fmt() { return fmt; }, get follow() { return follow; },
  loadStats, route: keep => { if (D) route(keep); }, // before the data lands there's nothing to redraw: the first draw comes after it
  // Redraw once data an add-on was waiting for arrives. Calls in the same moment become one redraw, so a page
  // that several add-ons fill in isn't rebuilt (and laid out) once per add-on.
  reroute: () => { rrT ||= setTimeout(() => { rrT = 0; if (D) route(true); }); }, // before the data lands there's nothing to redraw: the first draw comes after it
  // Home-page add-ons push the promise for their data here while the page loads; the first home draw waits
  // for them (briefly), so home is drawn once instead of once per card.
  homeWait: [],
  esc, f1, sgn, empty, notFound, loadingHTML, seg, bars, tLink, tmb, store, FMT, ui,
  lineChart: (...a) => lineChart(...a), redraw: () => { drawScatter(); drawWP(); drawCharts(); }, divBars: (...a) => divBars(...a), pct: n => pct(n), collegeCard: id => collegeCard(id), flowSummary: g => flowSummary(g),
  teamParts: { results: g => teamResults(g), allowed: t => teamAllowed(t), trends: t => teamTrends(t), stats: (t, teams, cats) => teamStatBlock(t, teams, cats) },
  // shared helpers for add-on pages (myteam.js, preview.js, draftkit.js)
  get PR() { return PR; }, prLoad, pickOf, allGames, poSched, poLoad, brSeason, brField, curWk, wkName, wkGames, gameCard, wxTxt, gHash, dateTxt, koTxt, etKo, lineTxt, pickTxt, gameParts: (g, A, H, nm) => gameParts(g, A, H, nm), addGames: gs => Object.assign(GC, gs), liveOf, liveTxt, redZone, here, injState, injPill, pLink, project, pts, ppg, rec, ord, sum, avg, share: sd => openShare(sd), cardKit: { frame: (...a) => cardFrame(...a), fit: (...a) => fitFont(...a), badge: (...a) => badge(...a), get SC() { return SC; }, get RUB() { return RUB; }, get INT() { return INT; } }, poRun: () => poRun(), poPct: (x, n) => poPct(x, n), get LIVE() { return LIVE; }, nm, shortName,
  dtf, etDay, slug, pips, zodiac, ageOn, isBday, bornDate, bornFacts,
  // small helpers most add-ons need: the page name and the ?settings in the address, team names, records
  page: () => location.hash.slice(1).split('?')[0], hashQ,
  hashWith: (page, o) => { const p = hashQ(); for (const [k, v] of Object.entries(o)) v == null || v === '' ? p.delete(k) : p.set(k, v); return '#' + page + (p.toString() ? '?' + p : ''); }, // the address with some settings changed
  // building blocks for stat pages: a banner number, a labeled dropdown (attr is the data- attribute its page listens for), a packed row as
  // {key: value}, and a table cell's color: teal above zero, orange below, strongest at `full`
  fig: (v, l, s = '') => `<div class="fig"><b>${v}</b><span>${l}</span>${s === '' ? '' : `<small>${s}</small>`}</div>`,
  select: (attr, label, opts, cur) => `<label class="small">${label} <select ${attr}>${opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`,
  named: (keys, row) => Object.fromEntries(keys.map((k, i) => [k, row[i]])),
  tint: (v, full) => { const a = Math.min(1, Math.abs(v || 0) / full) * 42; return a < 4 ? '' : ` data-s="background-color:color-mix(in srgb, var(${v > 0 ? '--c0' : '--c1'}) ${a.toFixed(0)}%, transparent)"`; },
  onPlayer: id => ['p-' + id, 'c-' + id].includes(FB.page()), // on this player's page (this season's or career)
  teamName: id => D?.T[id]?.name || id, nick: id => FB.teamName(id).split(' ').pop(), wlt,
  and: xs => xs.length > 2 ? `${xs.slice(0, -1).join(', ')}, and ${xs.at(-1)}` : xs.join(' and '), // "a", "a and b", or "a, b, and c"
  // a fantasy roster's short name: "J. Allen", or "Bills D/ST" for "Buffalo Bills D/ST"
  rosterName: (name, pos) => pos === 'DEF' ? `${name.split(' ').at(-2)} D/ST` : shortName(name),
  // Copy some text, then resolve to what to tell people: ok, or if copying isn't allowed, no (the text itself unless given)
  copy: (text, ok, no = text) => (navigator.clipboard?.writeText(text) || Promise.reject()).then(() => ok, () => no),
  site: document.documentElement.dataset.app === 'fantasy' ? location.origin : 'https://fumbull.com', // where a league's links should open
  phiN: x => phiN(x), shardKey: id => String(shardOf(id)).padStart(2, '0'), playerPicker: o => playerPicker(o),
  n0, shardOf, FR, trLoad: () => trLoad(), tfPicker: () => tfPicker(), tfOk: id => tfOk(id),
  matchTxt, POS, fpOf, scoringSet, SC_DEF, get SCU() { return SCU; }, setFmt: f => { fmt = f; store.set('fmt', f); $('#fmt').value = f; route(true); }, slState: () => slState(), slTaken: p => slTaken(p), slMine: p => slMine(p), get SL() { return SL; },
  poKit: { games: () => poGames(), setup: g => poSetup(g), records: (S, r, b) => poRecords(S, r, b), seed: (S, Q, rnd, k) => poSeed(S, Q, rnd, k) }, seasonLine: p => seasonLine(p), SLOT_OK, TR_SLOTS, get SLOTS() { return (SL?.slots || []).filter(x => SLOT_OK[x]); },
  tradePage, tradeFrom,
  slReload: () => { if (SL && !SLD.busy) slRun(slLoad); }, get SLD() { return SLD; },
  slEnsure: () => { if (SL && !SLD.rosters && !SLD.busy && !SLD.err) { SLD.busy = true; setTimeout(() => slRun(slLoad)); } } };
const slot = (k, ...a) => (FB.slots[k] || []).map(f => { try { return f(...a) || ''; } catch (e) { console.error(e); return ''; } }).join('');

/* ---------- playoff picture and simulator ----------
   
   Plays out every remaining regular-season game thousands of times with the Fumbull rating model
   (the same one behind #picks), seeds each conference with the NFL's format (4 division winners,
   3 wild cards) and a simplified version of the NFL tiebreakers, and counts how often each team
   gets in. "What if" picks lock a game's winner and re-run the odds. */

const PO = { N: 5000, wf: {}, cache: null, key: '' };

// Win chance for the home team, from predictions.json ratings: Phi((home - away + 1.5) / 13.5).
const phiN = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989423 * Math.exp(-x * x / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
function poGames() {
  const R = Object.fromEntries((PR?.ratings || []).map(r => [r.team, r.r]));
  return allGames().filter(g => g.wk <= 18).map(g => ({ gid: g.gid, wk: g.wk, h: g.homeT, a: g.awayT, date: g.date,
    done: g.res != null, hs: g.pf, as: g.pa, ph: phiN(((R[g.homeT] || 0) - (R[g.awayT] || 0) + 1.5) / 13.5) }));
}

// Records live in flat typed arrays indexed by team, so thousands of simulated seasons stay fast.
// The schedule (who plays whom) is fixed; only results change from one simulation to the next.
function poSetup(games) {
  const ids = D.teams.map(t => t.id), ix = Object.fromEntries(ids.map((id, i) => [id, i])), n = ids.length;
  const div = D.teams.map(t => t.conf + ' ' + t.div), conf = D.teams.map(t => t.conf);
  const opp = ids.map(() => []);
  games.forEach(g => { opp[ix[g.h]].push(ix[g.a]); opp[ix[g.a]].push(ix[g.h]); });
  return { ids, ix, n, div, conf, opp };
}
// R: [w, l, t, dw, dl, dt, cw, cl, ct] per team (9n), H: [w, l, t] per ordered pair (3n²).
function poRecords(S, results, base) {
  const n = S.n, R = new Float64Array(9 * n), H = new Int16Array(3 * n * n);
  if (base) { R.set(base.R); H.set(base.H); }
  for (const [x, y, tie] of results) {
    const sd = S.div[x] === S.div[y], sc = S.conf[x] === S.conf[y];
    if (tie) { for (const z of [x, y]) { R[9 * z + 2]++; if (sd) R[9 * z + 5]++; if (sc) R[9 * z + 8]++; } H[3 * (x * n + y) + 2]++; H[3 * (y * n + x) + 2]++; continue; }
    R[9 * x]++; R[9 * y + 1]++; H[3 * (x * n + y)]++; H[3 * (y * n + x) + 1]++;
    if (sd) { R[9 * x + 3]++; R[9 * y + 4]++; } if (sc) { R[9 * x + 6]++; R[9 * y + 7]++; }
  }
  return { R, H };
}
const wpct = (w, l, t) => (w + l + t) ? (w + t / 2) / (w + l + t) : 0;
const poPctOf = (Q, i, o = 0) => wpct(Q.R[9 * i + o], Q.R[9 * i + o + 1], Q.R[9 * i + o + 2]);

// Simplified NFL tiebreakers: head-to-head, division record (division ties), common games,
// conference record, strength of victory, strength of schedule, then a coin flip.
function poBreak(S, Q, ids, isDiv, rnd) {
  const n = S.n, H = Q.H;
  const vs = (i, list) => { let w = 0, l = 0, t = 0; list.forEach(o => { if (o !== i) { const k = 3 * (i * n + o); w += H[k]; l += H[k + 1]; t += H[k + 2]; } }); return wpct(w, l, t); };
  const allPlayed = isDiv || ids.every(a => ids.every(b => a === b || S.opp[a].includes(b)));
  let common = null;
  const commonOpp = () => common ??= [...new Set(S.opp[ids[0]])].filter(o => ids.every(i => S.opp[i].includes(o)));
  const sov = i => { let s = 0, c = 0; for (let o = 0; o < n; o++) { const w = H[3 * (i * n + o)]; if (w) { s += w * poPctOf(Q, o); c += w; } } return c ? s / c : 0; };
  const sos = i => avg(S.opp[i].map(o => poPctOf(Q, o)));
  const steps = [...(allPlayed ? [i => vs(i, ids)] : []), ...(isDiv ? [i => poPctOf(Q, i, 3)] : []),
    i => isDiv || commonOpp().length >= 4 ? vs(i, commonOpp()) : 0, i => poPctOf(Q, i, 6), sov, sos, () => rnd()];
  let set = ids;
  for (const f of steps) {
    const v = set.map(f), best = Math.max(...v), next = set.filter((_, k) => v[k] >= best - 1e-9);
    if (next.length === 1) return next[0];
    if (next.length < set.length) return poBreak(S, Q, next, isDiv, rnd); // NFL rule: start over with fewer teams
  }
  return set[0];
}
// Order teams best first (only the first k places), breaking ties one pick at a time.
function poRank(S, Q, list, isDiv, rnd, k = list.length) {
  const out = [], left = [...list];
  while (left.length && out.length < k) {
    const p = left.map(i => poPctOf(Q, i)), best = Math.max(...p);
    let tied = left.filter((_, j) => p[j] >= best - 1e-9);
    if (!isDiv && tied.length > 1) { // wild card: keep only the best team from each division first
      const byDiv = {}; tied.forEach(i => (byDiv[S.div[i]] ??= []).push(i));
      tied = Object.values(byDiv).map(g => g.length > 1 ? poBreak(S, Q, g, true, rnd) : g[0]);
    }
    const pick = tied.length > 1 ? poBreak(S, Q, tied, isDiv, rnd) : tied[0];
    out.push(pick); left.splice(left.indexOf(pick), 1);
  }
  return out;
}
// Seeds for each conference: 4 division winners, then k wild cards (3 make it; more for the "first out" list).
function poSeed(S, Q, rnd, k = 3) {
  const seeds = {};
  ['AFC', 'NFC'].forEach(c => {
    const all = S.ids.map((_, i) => i).filter(i => S.conf[i] === c), divs = [...new Set(all.map(i => S.div[i]))];
    const winners = divs.map(d => poRank(S, Q, all.filter(i => S.div[i] === d), true, rnd, 1)[0]);
    seeds[c] = [...poRank(S, Q, winners, false, rnd), ...poRank(S, Q, all.filter(i => !winners.includes(i)), false, rnd, k)].map(i => S.ids[i]);
  });
  return seeds;
}

function poRun() {
  const games = poGames(), key = JSON.stringify(PO.wf) + (PR?.built || '');
  if (PO.cache && PO.key === key) return PO.cache;
  let s = 12345; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648; // seeded, so odds don't jitter between renders
  const S = poSetup(games), ix = S.ix;
  const played = games.filter(g => g.done).map(g => g.hs === g.as ? [ix[g.h], ix[g.a], true] : g.hs > g.as ? [ix[g.h], ix[g.a]] : [ix[g.a], ix[g.h]]);
  const left = games.filter(g => !g.done), base = poRecords(S, played);
  const C = Object.fromEntries(D.teams.map(t => [t.id, { po: 0, div: 0, top: 0, w: 0, nw: 0, pw: 0, nl: 0, pl: 0 }]));
  // each team's next game, to split its playoff odds by a win or a loss there ("what each team needs")
  const nextK = Object.fromEntries(D.teams.map(t => [t.id, left.map((g, k) => [g, k]).filter(([g]) => g.h === t.id || g.a === t.id).sort((a, b) => a[0].date.localeCompare(b[0].date))[0]?.[1]]));
  for (let i = 0; i < PO.N; i++) {
    const res = left.map(g => { const f = PO.wf[g.gid]; return (f ? f === g.h : rnd() < g.ph) ? [ix[g.h], ix[g.a]] : [ix[g.a], ix[g.h]]; });
    const Q = poRecords(S, res, base), seeds = poSeed(S, Q, rnd), inPo = new Set();
    Object.values(seeds).forEach(list => list.forEach((id, k) => { if (k < 7) { C[id].po++; inPo.add(id); } if (k < 4) C[id].div++; if (k === 0) C[id].top++; }));
    for (const id in nextK) { const k = nextK[id]; if (k == null) continue; const c = C[id], won = res[k][0] === ix[id] && !res[k][2]; if (won) { c.nw++; if (inPo.has(id)) c.pw++; } else { c.nl++; if (inPo.has(id)) c.pl++; } }
    S.ids.forEach((id, j) => C[id].w += Q.R[9 * j] + Q.R[9 * j + 2] / 2);
  }
  const now = poSeed(S, base, () => 0.5, 5);
  PO.cache = { C, now, left, n: PO.N, nextK }; PO.key = key;
  return PO.cache;
}

const poPct = (x, n) => { const p = x / n * 100; return x === n ? '>99.9%' : p > 99 ? '>99%' : p === 0 ? '–' : p < 1 ? '<1%' : Math.round(p) + '%'; };
function playoffsView() {
  const { C, now, left, n } = poRun();
  const picked = Object.keys(PO.wf).length;
  const confTable = c => {
    const ts = D.teams.filter(t => t.conf === c).sort((a, b) => C[b.id].po - C[a.id].po || C[b.id].div - C[a.id].div || C[b.id].w - C[a.id].w);
    return `<div class="card flush scroll"><h2>${c}</h2><table><thead><tr><th class="l stk">Team</th><th>Playoffs</th><th>Division</th><th>No. 1 seed</th><th>Now</th><th>Proj. wins</th></tr></thead><tbody>${ts.map(t => {
      const s = now[c].indexOf(t.id), p = C[t.id].po / n;
      return `<tr><td class="l stk"><a href="#t-${esc(t.id)}">${tmb(t.id)}${esc(t.name)}</a> <span class="mute small">${rec(t)}</span></td><td><span class="pobar"><i data-s="width:${p * 100}%"></i></span><b>${poPct(C[t.id].po, n)}</b></td><td>${poPct(C[t.id].div, n)}</td><td>${poPct(C[t.id].top, n)}</td><td>${s >= 0 && s < 7 ? `<b>${s + 1}</b>` : '<span class="mute">–</span>'}</td><td>${f1(C[t.id].w / n)}</td></tr>`;
    }).join('')}</tbody></table></div>`;
  };
  const bracket = c => `<div class="card"><h3>${c} if the season ended today</h3><ol class="seeds">${now[c].slice(0, 7).map((id, k) => `<li><b>${k + 1}</b> <a href="#t-${esc(id)}">${tmb(id)}${esc(D.T[id].name)}</a> <span class="mute small">${rec(D.T[id])}${k < 4 ? ', division leader' : ', wild card'}${k === 0 ? ', bye' : ''}</span></li>`).join('')}</ol>
    <p class="note">First out: ${now[c].slice(7, 9).map(tLink).join(', ')}</p></div>`;
  const weeks = [...new Set(left.map(g => g.wk))].sort((a, b) => a - b);
  const wk = weeks.includes(ui.powk) ? ui.powk : weeks[0];
  const btn = (g, side) => { const id = side === 'a' ? g.a : g.h, on = PO.wf[g.gid] === id; return `<button class="${on ? 'on' : ''}" data-wf="${g.gid}|${id}" aria-pressed="${on}">${esc(id)}${on ? ' ✓' : ''}</button>`; };
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#teams">← Teams</a><h1>Playoff picture</h1>
    <p>Every remaining game played out ${n.toLocaleString()} times with the Fumbull rating model. Pick winners below to see how the odds change.</p></div></section>
  ${slot('playoffsTop')}
  <section class="sec"><div class="wrap grid2">${bracket('AFC')}${bracket('NFC')}</div></section>
  <section class="sec"><div class="wrap stack">${confTable('AFC')}${confTable('NFC')}</div>
    <div class="wrap"><p class="note">Playoffs, Division, and No. 1 seed: share of simulations. Now: the seed each team would get today. Proj. wins: average final wins across the simulations. Tiebreakers follow the NFL's order in simplified form (head-to-head, division, common games, conference, strength of victory, and schedule, then a coin toss).</p></div></section>
  ${weeks.length ? `<section class="sec"><div class="wrap"><div class="card"><div class="head"><h2>What if?</h2>${picked ? `<button class="btn" data-wfclear="1">Clear ${picked} pick${picked > 1 ? 's' : ''}</button>` : ''}</div>
    <p class="mute small">Tap a team to make it win that game. Tap again to undo. Games you leave alone use the model's odds.</p>
    <div class="tabs">${weeks.map(w => `<button data-powk="${w}" class="${w === wk ? 'on' : ''}">Week ${w}</button>`).join('')}</div>
    <div class="wfgrid">${left.filter(g => g.wk === wk).sort((a, b) => a.date.localeCompare(b.date)).map(g => `<div class="wf"><span class="mute small">${dateTxt(g.date)} · ${esc(g.h)} ${Math.round(g.ph * 100)}%</span><div class="seg">${btn(g, 'a')}<span class="mute">at</span>${btn(g, 'h')}</div></div>`).join('')}</div>
  </div></div></section>` : ''}`;
}

/* ---------- line charts ----------
   lineChart() returns a placeholder plus a "Show as table" view; drawCharts() draws every placeholder
   at its real width after each render and on resize. Up to 3 series, colours in fixed order (.s0-.s2),
   a legend for 2+ series and end labels when there's room, a dashed zero line, gaps for byes, and a
   crosshair tooltip per week. */
const CH = {}; let chN = 0;
function lineChart(o) {
  const id = 'lc' + (++chN); CH[id] = o;
  const f = o.fmt || f1, multi = o.series.length > 1;
  const legend = multi ? `<div class="lcleg">${o.series.map((s, i) => `<span><i class="s${i}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
  const table = `<details class="lctab"><summary>Show as table</summary><div class="scroll"><table><thead><tr><th class="l">${esc(o.xName || 'Week')}</th>${o.series.map(s => `<th>${esc(s.name)}</th>`).join('')}</tr></thead>
    <tbody>${o.x.map((x, i) => `<tr><td class="l">${esc(x)}</td>${o.series.map(s => `<td>${s.vals[i] == null ? '–' : esc(f(s.vals[i]))}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
  return `<div class="lcw">${legend}<svg class="lc" id="${id}" role="img" aria-label="${esc(o.aria)}"></svg>${table}</div>`;
}
function niceTicks(lo, hi, n = 5) {
  const span = hi - lo || 1, raw = span / n, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(m => span / m <= n) || raw;
  const out = []; for (let v = Math.floor(lo / step + 1e-9) * step; v < Math.ceil(hi / step - 1e-9) * step + step / 2; v += step) out.push(+v.toFixed(10));
  return out;
}
// A chart is drawn again when its own width changes, such as when the side panel or On this page list appears.
const chRO = new ResizeObserver(es => { if (es.some(e => e.target.isConnected && e.target.clientWidth !== e.target.drawnW)) drawCharts(); });
function drawCharts() {
  for (const k in CH) if (!document.getElementById(k)) delete CH[k];
  document.querySelectorAll('svg.lc').forEach(svg => {
    const o = CH[svg.id]; if (!o) return;
    const W = svg.clientWidth, H = svg.clientHeight; svg.drawnW = W; chRO.observe(svg); if (W < 120) return;
    const f = o.fmt || f1, n = o.x.length, multi = o.series.length > 1, ends = multi && W >= 520;
    const all = o.series.flatMap(s => s.vals).filter(v => v != null); if (!all.length) return;
    let lo = Math.min(...all, ...(o.zero ? [0] : []), ...(o.yMin != null ? [o.yMin] : [])), hi = Math.max(...all, ...(o.zero ? [0] : []), ...(o.yMax != null ? [o.yMax] : []));
    if (lo === hi) { lo -= 1; hi += 1; }
    const ticks = niceTicks(lo, hi); lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
    const pad = { l: o.padL || 46, r: ends ? 18 + 7.4 * Math.max(...o.series.map(x => x.name.length)) : 14, t: 12, b: 26 };
    const X = i => pad.l + (n === 1 ? (W - pad.l - pad.r) / 2 : i / (n - 1) * (W - pad.l - pad.r)), Y = v => pad.t + (hi - v) / (hi - lo) * (H - pad.t - pad.b);
    const step = n > 1 ? (W - pad.l - pad.r) / (n - 1) : W, every = Math.ceil((o.labelW || 28) / step);
    const path = vals => vals.map((v, i) => v == null ? '' : `${i && vals[i - 1] != null ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join('');
    // end labels: last value of each series, nudged apart vertically
    const lab = ends ? o.series.map((s, i) => { const j = s.vals.map((v, k) => v == null ? -1 : k).filter(k => k >= 0).pop(); return { i, y: j == null ? null : Y(s.vals[j]), name: s.name }; }).filter(l => l.y != null).sort((a, b) => a.y - b.y) : [];
    lab.forEach((l, k) => { if (k && l.y - lab[k - 1].y < 14) l.y = lab[k - 1].y + 14; });
    svg.innerHTML = `${ticks.map(t => `<line class="${t === 0 && o.zero ? 'z' : 'g'}" x1="${pad.l}" x2="${W - pad.r}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${pad.l - 6}" y="${Y(t) + 4}" text-anchor="end">${esc(f(t))}</text>`).join('')}
      ${o.x.map((x, i) => i % every ? '' : `<text x="${X(i)}" y="${H - 8}" text-anchor="middle">${esc(x)}</text>`).join('')}
      ${o.ref ? `<line class="ref" x1="${pad.l}" x2="${W - pad.r}" y1="${Y(o.ref.v)}" y2="${Y(o.ref.v)}"/><text class="reft" x="${W - pad.r}" y="${Y(o.ref.v) - 5}" text-anchor="end">${esc(o.ref.label)}</text>` : ''}
      ${o.series.map((s, i) => `<path class="s${i}" d="${path(s.vals)}"/>${s.vals.map((v, k) => v == null || (o.noDots && (s.vals[k - 1] != null || s.vals[k + 1] != null)) ? '' : `<circle class="s${i}" cx="${X(k)}" cy="${Y(v)}" r="4"/>`).join('')}`).join('')}
      ${lab.map(l => `<text class="end s${l.i}t" x="${W - pad.r + 10}" y="${l.y + 4}">${esc(l.name)}</text>`).join('')}
      <line class="cx" y1="${pad.t}" y2="${H - pad.b}" visibility="hidden"/>
      ${o.x.map((x, i) => `<rect class="hit" data-i="${i}" x="${X(i) - step / 2}" y="0" width="${step}" height="${H}"/>`).join('')}`;
    const cx = svg.querySelector('.cx');
    svg.onpointermove = e => { const r = e.target.closest('rect.hit'); if (!r) return; const i = +r.dataset.i;
      cx.setAttribute('x1', X(i)); cx.setAttribute('x2', X(i)); cx.setAttribute('visibility', 'visible');
      tip.innerHTML = multi ? `<b>${esc(o.tipX ? o.tipX(i) : o.x[i])}</b>${o.series.map((s, k) => `<span class="tiprow"><i class="s${k}"></i>${esc(s.name)} <b>${esc(s.vals[i] == null ? (o.none || 'no game') : f(s.vals[i]))}</b></span>`).join('')}` : esc(`${o.tipX ? o.tipX(i) : o.x[i]} · ${o.series.map(s => `${s.name} ${s.vals[i] == null ? (o.none || 'no game') : f(s.vals[i])}`).join(' · ')}`); tip.hidden = false; };
    svg.onpointerleave = () => { cx.setAttribute('visibility', 'hidden'); tip.hidden = true; };
  });
}
// Diverging bars (one row per item) around a zero midline: positive to the right, negative to the left.
function divBars(rows, o = {}) {
  const mx = Math.max(1e-9, ...rows.map(r => Math.abs(r.v ?? 0))), f = o.fmt || (v => sgn(v, 1));
  return `<div class="dvb" role="list">${rows.map(r => { const w = r.v == null ? 0 : Math.abs(r.v) / mx * 50;
    return `<div class="dvr${r.on ? ' on' : ''}" role="listitem" data-tip="${esc(r.tip || `${r.label}: ${r.v == null ? '–' : f(r.v)}`)}"><span class="dl">${r.href ? `<a href="${r.href}">${esc(r.label)}</a>` : esc(r.label)}</span><span class="dt"><i class="${r.v >= 0 ? 'p' : 'n'}" data-s="${r.v >= 0 ? 'left:50%' : `left:${50 - w}%`};width:${w}%"></i></span><b>${r.v == null ? '–' : esc(f(r.v))}</b></div>`; }).join('')}</div>
    ${o.legend ? `<div class="dvleg"><span>← ${esc(o.legend[0])}</span><span>${esc(o.legend[1])} →</span></div>` : ''}`;
}

/* ---------- draft and combine (data/bio.json from scripts/build_bio.py, nflverse) ---------- */
let BIO = null, bioBusy = null;
const bioLoad = () => bioBusy ||= fetch('data/bio.json').then(r => r.ok ? r.json() : {}).catch(() => ({})).then(d => (BIO = d));
const CMB = [['forty', '40-yard dash', v => v.toFixed(2) + ' s'], ['vertical', 'Vertical jump', v => v + '″'], ['broad_jump', 'Broad jump', v => `${Math.floor(v / 12)}′${v % 12}″`],
  ['bench', 'Bench press', v => v + ' reps'], ['cone', '3-cone drill', v => v.toFixed(2) + ' s'], ['shuttle', 'Shuttle', v => v.toFixed(2) + ' s']];
function draftCard(id, college) {
  if (!BIO) { bioLoad().then(() => { if (FB.onPlayer(id)) route(true); }); return ''; }
  const b = BIO[id]; if (!b && !college) return '';
  const dr = b?.dr, c = b?.cmb || {}, pc = b?.pc || {};
  const rows = CMB.filter(([k]) => c[k] != null);
  const draft = dr ? `${dr[0]} draft, round ${dr[1]}, pick ${dr[2]}${D.T[dr[3]] ? ` by the ${esc(D.T[dr[3]].name)}` : dr[3] ? ` (${esc(dr[3])})` : ''}` : b?.cyr ? `Undrafted in ${b.cyr}` : '';
  const facts = [college && `<span><b>College</b> ${esc(college)}</span>`, draft && `<span><b>Draft</b> ${draft}</span>`,
    c.ht && `<span><b>Combine size</b> ${Math.floor(c.ht / 12)}′${c.ht % 12}″${c.wt ? `, ${c.wt} lb` : ''}</span>`].filter(Boolean);
  if (!facts.length && !rows.length) return '';
  return `<div class="card"><h2>College, draft, and combine</h2><div class="bfacts">${facts.join('')}</div>
    ${rows.length ? `<h3 class="mt">${b.cyr ? b.cyr + ' ' : ''}NFL combine</h3><div class="pcts">${rows.map(([k, l, f]) => { const p = pc[k];
      return `<div class="pc" data-tip="${p != null ? `Better than ${p}% of ${esc(b.cpos)}s at the combine since 2000` : 'No position comparison'}"><span>${esc(l)}</span><em>${esc(f(c[k]))}</em><span class="pt">${p != null ? `<i data-s="width:${Math.max(2, p)}%;background:${p >= 67 ? 'var(--good)' : p >= 34 ? 'var(--warn)' : 'var(--bad)'}"></i>` : ''}</span><b>${p ?? '–'}</b></div>`; }).join('')}</div>
      <p class="note">The number on the right is the percentile among ${esc(b.cpos)}s at the combine since 2000: 100 is the best. Drills the player skipped aren't shown.</p>` : ''}
  </div>`;
}
/* ---------- college stat lines (data/college.json, CollegeFootballData.com via scripts/build_college.py) ---------- */
let COL = null, colBusy = null;
const colLoad = () => colBusy ||= fetch('data/college.json').then(r => r.ok ? r.json() : null).catch(() => null).then(d => (COL = d || { players: {}, cats: {} }));
const COL_CAT = { passing: 'Passing', rushing: 'Rushing', receiving: 'Receiving', defensive: 'Defense', interceptions: 'Interceptions', kicking: 'Kicking', punting: 'Punting' };
const COL_ST = { COMPLETIONS: 'Cmp', ATT: 'Att', YDS: 'Yds', TD: 'TD', INT: 'INT', CAR: 'Car', REC: 'Rec', TOT: 'Tackles', SOLO: 'Solo', TFL: 'TFL', SACKS: 'Sacks', PD: 'PD', FGM: 'FGM', FGA: 'FGA', XPM: 'XPM', XPA: 'XPA', LONG: 'Long', NO: 'Punts' };
function collegeCard(id) {
  if (!COL) { colLoad().then(() => { if (FB.onPlayer(id)) route(true); }); return ''; }
  const rows = COL.players[id]; if (!rows?.length) return '';
  const cats = Object.keys(COL.cats).filter(c => rows.some(r => r[2][c]));
  const tbl = c => { const cols = COL.cats[c].filter(k => rows.some(r => r[2][c]?.[k] != null));
    return `<h3 class="mt">${esc(COL_CAT[c] || c)}</h3><div class="scroll"><table><thead><tr><th class="l">Season</th><th class="l">School</th>${cols.map(k => `<th>${esc(COL_ST[k] || k)}</th>`).join('')}</tr></thead>
      <tbody>${rows.filter(r => r[2][c]).map(r => `<tr><td class="l">${r[0]}</td><td class="l">${esc(r[1])}</td>${cols.map(k => `<td>${r[2][c][k] ?? '–'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`; };
  return `<div class="card"><h2>College stats</h2>${cats.map(tbl).join('')}
    <p class="note">College stats: data provided by <a href="https://collegefootballdata.com" rel="noopener">CollegeFootballData.com</a>. Not official NCAA data. Regular season and bowl games, from ${COL.first} on.</p></div>`;
}
/* ---------- trends: this season against each player's past seasons ----------
   Past seasons come from data/history/trends.json (scripts/build_trends.py, from the history build);
   this season comes from players.json. Per-game numbers so part seasons compare fairly. */
let TR = null, trBusy = null;
const trLoad = () => trBusy ||= fetch('data/history/trends.json').then(r => r.ok ? r.json() : null).catch(() => null).then(d => { TR = d || { players: {}, cols: [] }; return TR; });
const trPast = id => {
  const r = TR?.players[id]; if (!r) return [];
  const ix = Object.fromEntries(TR.cols.map((c, i) => [c, i + 2]));
  return r[2].filter(x => x[0] < D.meta.season).map(x => {
    const g = x[ix.games] || 0, std = x[ix.fantasy_points], ppr = x[ix.fantasy_points_ppr], rec = x[ix.receptions];
    const fp = fpOf(std, ppr, rec, fmt === 'custom' ? Object.fromEntries(TR.cols.map(c => [c, x[ix[c]]])) : null, D.P[id]?.pos);
    return { season: x[0], team: x[1], g, fp, ppg: g ? fp / g : 0, tgt: x[ix.targets], car: x[ix.carries], att: x[ix.attempts] };
  });
};
// touches per game: what a player gets to do. QBs: dropbacks and runs; RBs: carries and targets; WR/TE: targets.
const trTouch = (pos, x) => pos === 'QB' ? (x.att || 0) + (x.car || 0) : pos === 'RB' ? (x.car || 0) + (x.tgt || 0) : x.tgt || 0;
const trNow = p => { const g = games(p); return { season: D.meta.season, team: p.team, g, fp: sum(p.wk, pts), ppg: ppg(p), tgt: sum(p.wk, 'tgt'), car: sum(p.wk, 'car'), att: sum(p.wk, 'att'), now: true }; };
function trBase(past, vs) {
  const ok = past.filter(x => x.g >= 4);
  if (!ok.length) return null;
  if (vs === 'last') { const l = ok[ok.length - 1]; return l.season >= D.meta.season - 2 ? { ppg: l.ppg, tpg: null, x: l, label: String(l.season) } : null; }
  const g = sum(ok, 'g');
  return { ppg: sum(ok, 'fp') / g, g, x: null, label: ok.length === 1 ? String(ok[0].season) : `${ok[0].season}–${String(ok[ok.length - 1].season).slice(2)}` };
}
function trSpark(seasons) {
  const v = seasons.map(s => s.ppg), mx = Math.max(1, ...v), w = 96, h = 26, n = v.length;
  if (n < 2) return '';
  const X = i => 3 + i / (n - 1) * (w - 6), Y = x => h - 3 - x / mx * (h - 6);
  return `<svg class="tspark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><polyline points="${v.map((x, i) => `${X(i).toFixed(1)},${Y(x).toFixed(1)}`).join(' ')}"/><circle cx="${X(n - 1)}" cy="${Y(v[n - 1])}" r="3"/></svg>`;
}
function trendsView() {
  const vs = ui.trvs || 'career', pos = ui.trpos || 'ALL';
  const rows = D.players.filter(p => SKILL.includes(p.pos) && (pos === 'ALL' || p.pos === pos) && tfOk(p.team) && games(p) >= 4).map(p => {
    const past = trPast(p.id), base = trBase(past, vs); if (!base) return null;
    const now = trNow(p), ok = past.filter(x => x.g >= 4), cmp = vs === 'last' ? [base.x] : ok;
    const tNow = trTouch(p.pos, now) / now.g, tThen = sum(cmp, x => trTouch(p.pos, x)) / Math.max(1, sum(cmp, 'g'));
    return { p, now, base, d: now.ppg - base.ppg, tNow, tThen, arc: [...past, now] };
  }).filter(Boolean);
  const up = [...rows].sort((a, b) => b.d - a.d).filter(r => r.d > 0).slice(0, 20), down = [...rows].sort((a, b) => a.d - b.d).filter(r => r.d < 0).slice(0, 20);
  const mx = Math.max(1, ...rows.map(r => Math.abs(r.d)));
  const thenTh = vs === 'last' ? 'Last season' : 'Career';
  const tbl = list => list.length ? `<div class="scroll"><table class="trt"><thead><tr><th class="l stk">Player</th><th>Pos</th><th>This season</th><th>${thenTh}</th><th class="l">Change</th><th>Touches/g</th><th class="l">Seasons</th></tr></thead><tbody>
    ${list.map(r => `<tr><td class="l stk">${pLink(r.p)}${injPill(r.p)}<div class="mute small">${tLink(r.p.team)} · ${r.now.g} games</div></td><td>${esc(r.p.pos)}</td><td><b>${f1(r.now.ppg)}</b></td><td>${f1(r.base.ppg)}<div class="mute small">${esc(r.base.label)}</div></td>
      <td class="l"><span class="tchg ${r.d >= 0 ? 'p' : 'n'}"><i data-s="width:${Math.max(3, Math.abs(r.d) / mx * 100)}%"></i><b>${sgn(r.d, 1)}</b></span></td>
      <td data-tip="Touches per game: ${r.p.pos === 'QB' ? 'pass attempts plus carries' : r.p.pos === 'RB' ? 'carries plus targets' : 'targets'}. ${thenTh}: ${f1(r.tThen)}">${f1(r.tNow)} <span class="mute small">${r.tNow >= r.tThen ? '▲' : '▼'} ${f1(Math.abs(r.tNow - r.tThen))}</span></td>
      <td class="l" data-tip="${esc(r.arc.map(s => `${s.season}: ${f1(s.ppg)}`).join(' · '))}">${trSpark(r.arc)}</td></tr>`).join('')}</tbody></table></div>`
    : `<p class="mute">Nobody here yet with these filters.</p>`;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#players">← Players</a><h1>Trends</h1><p>Who's playing above or below their usual level? Each player's ${FMT[fmt]} points per game this season against ${vs === 'last' ? 'last season' : 'their career before this season'}, with how much work they're getting. Past seasons go back to ${TR.first}.</p>
    <div class="controls mt">${seg('trvs', [['career', 'vs career average'], ['last', 'vs last season']], vs, 'Compare with')}${seg('trpos', ['ALL', ...SKILL], pos, 'Position')}</div></div></section>
  <section class="sec"><div class="wrap stack">
    ${tfPicker()}
    <div class="card"><h2>Rising</h2><p class="mute small">Scoring more per game than ${vs === 'last' ? 'last season' : 'their career average'}.</p>${tbl(up)}</div>
    <div class="card"><h2>Falling</h2><p class="mute small">Scoring less per game than ${vs === 'last' ? 'last season' : 'their career average'}.</p>${tbl(down)}</div>
    <p class="note">At least 4 games this season, compared with seasons of 4 or more games. Rookies and players without past seasons aren't listed. Touches per game shows whether a change comes from more work or better work. Hover a sparkline for each season's points per game.</p>
  </div></section>`;
}
// Player page card: points per game by season, this season included, against the career average before it.
function seasonsCard(p) {
  if (!SKILL.includes(p.pos)) return '';
  if (!TR) { trLoad().then(() => { if (FB.page() === 'p-' + p.id) route(true); }); return ''; }
  const past = trPast(p.id).filter(x => x.g), arc = [...past, trNow(p)];
  if (arc.length < 2) return '';
  const base = trBase(past, 'career'), d = base ? arc[arc.length - 1].ppg - base.ppg : null;
  return `<div class="card"><div class="head"><h2>Season by season</h2><a class="more" href="#c-${esc(p.id)}">Full career</a></div>
    ${lineChart({ aria: `${p.name} ${FMT[fmt]} points per game by season`, xName: 'Season', x: arc.map(s => "'" + String(s.season).slice(2)), tipX: i => `${arc[i].season}${arc[i].now ? ' so far' : ''}, ${arc[i].team}, ${arc[i].g} games`, yMin: 0, fmt: f1,
      series: [{ name: `${FMT[fmt]} points per game`, vals: arc.map(s => s.ppg) }], ref: base ? { v: base.ppg, label: `Career avg ${f1(base.ppg)}` } : null })}
    <p class="note">${base ? `This season: ${f1(arc[arc.length - 1].ppg)} per game, ${d >= 0 ? `${f1(d)} above` : `${f1(-d)} below`} the career average before it (${f1(base.ppg)} over ${base.g} games). ` : ''}<a href="#trends">See who's trending</a></p></div>`;
}
/* ---------- team filter: conference, division, team ----------
   One picker shared by Players, Stats, the fantasy lists, and Games. The choice lives in the link
   (e.g. #players?div=afc-west&team=kc) so a filtered page can be shared. */
const TF = { div: '', team: '', q: '' };
const tfDivs = () => [...new Set(D.teams.map(t => t.conf + ' ' + t.div))].sort();
const tfSlug = x => x.toLowerCase().replace(/\s+/g, '-');
function tfRead(qs) {
  const q = new URLSearchParams(qs || ''), d = (q.get('div') || '').toLowerCase(), t = (q.get('team') || '').toUpperCase();
  TF.div = ['afc', 'nfc'].includes(d) ? d.toUpperCase() : tfDivs().find(x => tfSlug(x) === d) || '';
  TF.team = D.T[t] ? t : '';
  TF.q = (q.get('q') || '').slice(0, 60);
  if (TF.team && !TF.div) TF.div = D.T[TF.team].conf + ' ' + D.T[TF.team].div;
}
function tfWrite() {
  const [h] = location.hash.slice(1).split('?'), q = new URLSearchParams();
  if (TF.div) q.set('div', tfSlug(TF.div)); if (TF.team) q.set('team', TF.team.toLowerCase()); if (TF.q && h.split('?')[0] === 'stats') q.set('q', TF.q);
  history.replaceState(null, '', '#' + (h || 'home') + (q.toString() ? '?' + q : ''));
}
// Does a team pass the filter? Picking a team narrows to that team; a division or conference to its teams.
const tfOk = id => { const t = D.T[id]; if (!t || (!TF.div && !TF.team)) return true; if (TF.team) return id === TF.team; return TF.div.includes(' ') ? t.conf + ' ' + t.div === TF.div : t.conf === TF.div; };
const tfOn = () => !!(TF.div || TF.team);
function tfPicker() {
  const conf = TF.div.split(' ')[0];
  const chip = (attr, val, label, on, title = '') => `<button data-${attr}="${esc(val)}" class="${on ? 'on' : ''}" aria-pressed="${on}"${title ? ` title="${esc(title)}"` : ''}>${esc(label)}</button>`;
  const divs = conf ? tfDivs().filter(d => d.startsWith(conf)) : [];
  const teams = TF.div ? D.teams.filter(t => (TF.div.includes(' ') ? t.conf + ' ' + t.div === TF.div : t.conf === TF.div)).sort((a, b) => a.id.localeCompare(b.id)) : [];
  const pick = `<label class="tfpick"><select id="tf-team" aria-label="Pick a team"><option value="">Pick a team…</option>${tfDivs().map(d => `<optgroup label="${esc(d)}">${D.teams.filter(t => t.conf + ' ' + t.div === d).sort((a, b) => a.name.localeCompare(b.name)).map(t => `<option value="${t.id}" ${TF.team === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>`;
  return `<div class="tf" role="group" aria-label="Filter by team">
    ${pick}${slot('tfExtra', TF)}
    <div class="seg">${chip('tfdiv', '', 'All teams', !TF.div)}${chip('tfdiv', 'AFC', 'AFC', conf === 'AFC')}${chip('tfdiv', 'NFC', 'NFC', conf === 'NFC')}</div>
    ${divs.length ? `<div class="seg">${divs.map(d => chip('tfdiv', d, d.split(' ')[1], TF.div === d, d)).join('')}</div>` : ''}
    ${teams.length ? `<div class="seg tfteams">${teams.map(t => chip('tfteam', t.id, t.id, TF.team === t.id, t.name)).join('')}</div>` : ''}
  </div>`;
}

/* ---------- router ---------- */
function loadFail(err) { $('#view').innerHTML = `<section class="sec"><div class="wrap">${empty('Couldn\'t load the data', `${esc(err.message)}. Check your connection and try again.`, '<button class="btn" id="reload-btn">Reload</button>')}</div></section>`; $('#reload-btn')?.addEventListener('click', () => location.reload()); }
let statLink = '';
let lastY = scrollY; addEventListener('scroll', () => { lastY = scrollY; }, { passive: true });
// Team and player pages: every full-width card folds shut from its heading. The shut ones are remembered in this
// browser by heading (fumbull.tmshut), so folding "Skill players" on one team folds it on every team.
// Player pages (this season, careers, and college) do the same, with their own list (fumbull.plshut), and so do the special teams pages (fumbull.spshut).
const FOLDPAGE = /^((ts?|p|c|college-p)-|special(-|$))/;
// On phones every page with four or more cards folds, and from the fourth card on they start folded when there are six or more,
// so a team page isn't 20 screens long. Cards marked data-phshut (a mini game's stats and rules) fold and start folded on any page.
// What a visitor opens or folds is remembered by kind of page and heading (fumbull.phfold).
const PHONE = matchMedia('(max-width:700px)');
const NOPHFOLD = /^(home|college|play-.*|minigames.*|trivia|pickem|bracket|props|squares.*|bingo.*|survivor|playoff-fantasy|predict-standings|trade|fantasy|mockdraft|bestball.*|leagues?|league-.*|scoring|account|notifications|signin|install|embed|alltime-.*|u-.*)$/;
const phKind = h => h.replace(/^(college-[a-z]+|[a-z0-9]+)-.*/, '$1');
function foldPhone(root, h) {
  const kind = phKind(h), saved = store.get('phfold', {})[kind] || {};
  const cs = [...root.querySelectorAll('section.sec .card:not(details)')].filter(c => !c.parentElement.closest('.card')).map(c => [c, c.querySelector(':scope > h2, :scope > .head > h2')]).filter(x => x[1]);
  const all = !NOPHFOLD.test(h) && cs.length >= 4;
  cs.forEach(([c, hd], i) => {
    const asked = c.hasAttribute('data-phshut'); if (!all && !asked) return;
    const key = c.dataset.fold || foldKey(hd); if (!key) return;
    foldable(c, hd, key, saved[key] ?? (asked || (cs.length >= 6 && i >= 3)));
  });
}
const foldStore = () => location.hash.startsWith('#t') ? 'tmshut' : location.hash.startsWith('#special') ? 'spshut' : 'plshut';
// A card whose heading changes (career chart: points, yards, tackles) names itself with data-fold.
const foldKey = h => [...h.childNodes].filter(n => n.nodeType === 3 || n.tagName === 'SPAN').map(n => n.textContent).join('').trim();
function foldWide(root) {
  if (foldStore() === 'plshut') root.querySelector('.wrap.stack')?.setAttribute('data-jnall', ''); // short player pages get the Expand | Collapse switch too (jumpnav.js)
  const shut = new Set(store.get(foldStore(), []));
  for (const c of root.querySelectorAll(foldStore() === 'spshut' ? '.wrap > .stack > .card' : '.wrap.stack > .card')) {
    const h = c.querySelector(':scope > h2, :scope > .head > h2');
    if (!h || h.querySelector('.fold-b')) continue;
    const key = c.dataset.fold || foldKey(h); if (!key) continue;
    foldable(c, h, key, shut.has(key));
  }
}
function foldable(c, h, key, shut) {
  (h.parentElement === c ? h : h.parentElement).classList.add('fold-h');
  c.classList.add('foldable'); c.dataset.fold = key;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'fold-b';
  h.prepend(b); setFold(c, shut);
}
function setFold(c, shut) {
  c.classList.toggle('shut', shut);
  const b = c.querySelector('.fold-b');
  b.setAttribute('aria-expanded', String(!shut)); b.setAttribute('aria-label', `${shut ? 'Open' : 'Fold'} ${c.dataset.fold}`);
}
document.addEventListener('click', e => {
  const h = e.target.closest?.('.foldable .fold-h'); if (!h) return;
  if (!e.target.closest('.fold-b') && e.target.closest('a, button, select, input, details, label')) return; // links and controls in the heading keep working
  const c = h.closest('.foldable'), shut = !c.classList.contains('shut');
  if (PHONE.matches) { const all = store.get('phfold', {}), k = phKind(location.hash.slice(1).split('?')[0]); (all[k] ||= {})[c.dataset.fold] = shut; store.set('phfold', all); }
  else { const s = new Set(store.get(foldStore(), [])); shut ? s.add(c.dataset.fold) : s.delete(c.dataset.fold); store.set(foldStore(), [...s]); }
  setFold(c, shut);
  if (!shut) drawCharts();
});

function route(keepScroll) {
  const [h0, qs] = location.hash.slice(1).split('?'), h = h0 || 'home';
  tfRead(qs); tradeRead(h, qs);
  const gid = h.startsWith('g-') ? h.slice(2).replace(/-/g, '_') : null;
  if (gid && +gid.slice(0, 4) < D.meta.season) { location.replace(gHash(gid)); return; } // an old link to a season that's over
  const waits = [], ext = FB.pages.find(x => x.match(h));
  if (h !== 'home' && !moreCssDone) waits.push(loadMoreCss());
  if (ext?.need) { const w = ext.need(h); if (w) waits.push(w); }
  if ((h.startsWith('p-') || nowTeam(h) || h === 'stats' || h === 'compare' || gid) && !SX) waits.push(loadStats());
  if (h === 'stats' && SX && !svDone) { svOpenDefault(qs); return route(keepScroll); }
  if (h === 'stats' && SX && qs && /(^|&)(cat|sort)=/.test(qs) && statLink !== location.hash) { // a search result points at one stat
    statLink = location.hash; const u = new URLSearchParams(qs), c = SX.cats.find(x => x.id === u.get('cat'));
    if (c) { ui.scat = c.id; ui.ssort = c.stats.some(x => x.k === u.get('sort')) ? u.get('sort') : ''; ui.sasc = false; }
  }
  if ((h === 'picks' || h === 'playoffs' || h === 'games' || h === 'home' || h === 'compare' || gid) && !PR) waits.push(prLoad());
  if (gid && !(gid in GC)) waits.push(gLoad(gid));
  if (h === 'trends' && !TR) waits.push(trLoad());
  if (waits.length) {
    if (!$('#view > .hero[data-shell]')) $('#view').innerHTML = loadingHTML(); // keep the pre-drawn home banner up while it waits
    Promise.all(waits).then(() => route(keepScroll)).catch(loadFail);
    return;
  }
  let html, nav = h;
  if (ext) { html = ext.view(h); nav = ext.nav; }
  else if (h.startsWith('p-')) { const id = h.slice(2); html = D.P[id] ? playerView(id) : genericPlayerView(id); nav = D.P[id] ? 'players' : 'stats'; }
  else if (nowTeam(h)) { html = teamView(nowTeam(h)); nav = 'teams'; }
  else if (gid) { html = gameView(gid); nav = 'games'; }
  else if (h === 'playoffs') { html = playoffsView(); nav = 'teams'; }
  else if (h === 'trends') { html = trendsView(); nav = 'players'; }
  else if (h === 'trade') { ui.ftab = 'trade'; html = FB.fantasy || tradeFrom() ? tradePage(tradeTab(), disclaimer('fantasy')) : fantasyView(); nav = 'fantasy'; }
  else html = ({ home, players: playersView, teams: teamsView, fantasy: fantasyView, stats: statsView, games: gamesView, picks: picksView, playoffs: playoffsView, trends: trendsView, support: supportView, compare: compareView }[h] || notFound)();
  const y = lastY; // kept up to date by a scroll listener: reading scrollY here, right after other DOM changes, forced a layout
  // First home render: keep the pre-drawn banner (build_shell.py) when it already says the same thing, so the
  // browser doesn't paint it twice, and add the rest of the page under it.
  const view = $('#view'), shell = view.querySelector(':scope > .hero[data-shell]');
  if (shell) {
    shell.removeAttribute('data-shell');
    const t = document.createElement('template'), flat = s => s.replace(/>\s+</g, '><').replace(/\s+/g, ' ').trim();
    t.innerHTML = html;
    const fresh = t.content.firstElementChild;
    if (fresh?.matches('.hero') && flat(fresh.innerHTML) === flat(shell.innerHTML)) { fresh.remove(); [...view.children].forEach(c => c !== shell && c.remove()); shell.after(t.content); }
    else view.innerHTML = html;
  } else view.innerHTML = html;
  document.querySelectorAll('[data-nav]').forEach(a => { const on = a.dataset.nav === nav; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  requestAnimationFrame(() => setTimeout(() => { const nv = $('.nav'), on = nv?.querySelector('a.on'); if (nv && on && nv.scrollWidth > nv.clientWidth) nv.scrollLeft = on.offsetLeft - (nv.clientWidth - on.offsetWidth) / 2; })); // keep the current page's tab centred when the nav scrolls (just after the next paint, when the layout is already done, so reading sizes doesn't force one)
  document.body.classList.remove('sopen'); $('#sbtn').setAttribute('aria-expanded', 'false');
  drawScatter(); drawWP(); drawCharts();
  if (PHONE.matches) foldPhone(view, h); else if (FOLDPAGE.test(h)) foldWide(view);
  // Only scroll when there's somewhere to go: scrollTo right after the new page went in forces a layout.
  if (keepScroll ? y : lastY) scrollTo(0, keepScroll ? y : 0);
  lastY = keepScroll ? y : 0; // the scroll event lands later; a redraw before it must not jump back to where the last page was
  const yr = h.match(/^ts-\w+-(\d{4})$/)?.[1], name = (yr ? yr + ' ' : '') + ($('#view h1')?.textContent || '');
  document.title = FB.fantasy ? (name && h !== 'home' ? `${name} · ` : '') + 'Fumbull Fantasy' : name && h !== 'home' ? `${name} · Fumbull` : 'Fumbull: Free NFL Stats, Fantasy Tools, and Live Scores';
}

FB.search.push(q => /trade/.test(q) ? [{ href: '#trade', l: 'Trade calculator', s: 'Rest-of-season trade values and lineup impact' }] : []);

/* ---------- events ---------- */
addEventListener('hashchange', () => { ui.pcat = ''; ui.gq = 0; route(false); });
$('#fmt').value = fmt;
$('#fmt').addEventListener('change', e => { fmt = e.target.value; store.set('fmt', fmt); if (fmt === 'custom' && !localStorage.getItem('fumbull.scoring') && location.hash !== '#scoring') { location.hash = '#scoring'; return; } route(true); });
$('#view').addEventListener('toggle', e => { if (e.target.id === 'pbp') ui.pbpOpen = e.target.open; }, true);
$('#view').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.seen) { markSeen(); route(true); updBadge(); return; }
  if (d.follow) { follow.has(d.follow) ? follow.delete(d.follow) : follow.add(d.follow); store.set('follow', [...follow]); updBadge(); dispatchEvent(new CustomEvent('fumbull:follow', { detail: [...follow] })); }

  if (d.share) { openShare(d.share === 'cmp' ? cmpShare : playerShare(d.share)); return; }
  if (d.follow) { /* toggled above */ }
  else if (d.pos) ui.pos = d.pos;
  else if (d.trvs) ui.trvs = d.trvs;
  else if (d.trpos) ui.trpos = d.trpos;
  else if (d.sort) ui.sort = d.sort;
  else if (d.ftab) { ui.ftab = d.ftab; const h = location.hash.split('?')[0]; if (h === '#trade' || h === '#fantasy') history.replaceState(null, '', d.ftab === 'trade' ? '#trade' : '#fantasy'); }
  else if (d.fpos) ui.fpos = d.fpos;
  else if (d.pcat) ui.pcat = d.pcat;
  else if (d.tcat) ui.tcat = d.tcat;
  else if (d.scat) { ui.scat = d.scat; ui.ssort = ''; ui.sasc = false; }
  else if (d.ssort) { ui.sasc = (ui.ssort || sortEff) === d.ssort ? !ui.sasc : false; ui.ssort = d.ssort; }
  else if (d.smode) { ui.smode = d.smode; ui.sasc = false; }
  else if (d.spg) ui.spg = d.spg === '1';
  else if (d.sgrp) ui.sgrp = d.sgrp;
  else if (d.gq) ui.gq = +d.gq;
  else if (d.gwk) ui.gwk = +d.gwk;
  else if (d.pkwk) ui.pkwk = +d.pkwk;
  else if (d.slfind) { const v = $('#sl-user')?.value || ''; if (v.trim()) slFind(v); return; }
  else if (d.sllink) { slLink(d.sllink); return; }
  else if (d.slunlink) slUnlink();
  else if (d.slreload) { SLD.rosters = null; SLD.err = ''; }
  else if (d.tadd) { const [k, id] = d.tadd.split(':'); const t = ui.trade ||= { a: [], b: [] }; if (!t.a.includes(id) && !t.b.includes(id)) t[k].push(id); }
  else if (d.tfdiv !== undefined) { TF.div = d.tfdiv; TF.team = ''; tfWrite(); }
  else if (d.tfteam) { TF.team = TF.team === d.tfteam ? '' : d.tfteam; tfWrite(); }
  else if (d.tradeRm) { const [k, id] = d.tradeRm.split(':'); ui.trade[k] = ui.trade[k].filter(x => x !== id); }
  else if (d.cmode) { cmpState().mode = d.cmode; cmpState().cat = ''; }
  else if (d.cpg) cmpState().pg = d.cpg === '1';
  else if (d.ccat) cmpState().cat = d.ccat;
  else if (d.cpair) { const [x, y] = d.cpair.split('|'); Object.assign(cmpState(), cmpState().mode === 'players' ? { a: x, b: y } : { ta: x, tb: y }); }
  else if (d.cside) ui.cside = d.cside;
  else if (d.cmpP) { const p = SX.byId[d.cmpP]; Object.assign(cmpState(), { mode: 'players', a: pLabel(p), cat: '' }); location.hash = 'compare'; return; }
  else if (d.cmpT) { Object.assign(cmpState(), { mode: 'teams', ta: D.T[d.cmpT].name, cat: '' }); location.hash = 'compare'; return; }
  else return;
  route(true);
});
$('#view').addEventListener('change', e => {
  if (e.target.id === 'trade-a' || e.target.id === 'trade-b') { if (tradeAdd(e.target.id.slice(-1), e.target.value)) route(true); return; }
  if (/^cmp-(pa|pb|ta|tb)$/.test(e.target.id)) { const k = { 'cmp-pa': 'a', 'cmp-pb': 'b', 'cmp-ta': 'ta', 'cmp-tb': 'tb' }[e.target.id]; cmpState()[k] = e.target.value; route(true); return; }
  if (e.target.id === 'pwk') { ui.pwk = e.target.value; route(true); return; }
  if (e.target.id === 'tf-team') { const t = D.T[e.target.value]; TF.team = t ? t.id : ''; TF.div = t ? t.conf + ' ' + t.div : ''; tfWrite(); route(true); return; }
  if (e.target.id === 'sl-team') { ui.slTeam = e.target.value; route(true); return; }
  if (e.target.id === 'smin') { ui.smin = +e.target.value; route(true); return; }
  if (e.target.id === 'ss-a' || e.target.id === 'ss-b') { const p = byLabel(D.players, e.target.value); if (p || !e.target.value) { ui[e.target.id.slice(3)] = p ? p.id : ''; route(true); } }
});
$('#view').addEventListener('keydown', e => { if (e.target.id === 'sl-user' && e.key === 'Enter' && e.target.value.trim()) slFind(e.target.value); });
let qt, sqt;
const normQ = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, '').replace(/\s+/g, ' ').trim();
$('#view').addEventListener('input', e => {
  if (e.target.id !== 'sq') return;
  clearTimeout(sqt);
  sqt = setTimeout(() => { TF.q = e.target.value.slice(0, 60); tfWrite(); route(true); const q = $('#sq'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }, 150);
});
$('#view').addEventListener('click', e => { if (e.target.closest('[data-sqclear]')) { TF.q = ''; tfWrite(); route(true); } });
$('#view').addEventListener('click', e => {
  const b = e.target.closest('[data-svgo],[data-svdef],[data-svdel],[data-svadd],[data-svclear]'); if (!b) return;
  const d = b.dataset, i = +(d.svgo ?? d.svdef ?? d.svdel ?? -1);
  if (!('svclear' in d)) svArm = false;
  if (d.svgo != null) return svApply(svViews[i].s);
  if (d.svadd != null) { const s = svNow(); svViews.push({ n: svName(s), s, def: !svViews.length }); }
  else if (d.svdef != null) { const on = !svViews[i].def; svViews.forEach(v => { v.def = false; }); svViews[i].def = on; }
  else if (d.svdel != null) svViews.splice(i, 1);
  else if (d.svclear != null) { if (!svArm) { svArm = true; route(true); return; } svArm = false; svViews = []; store.set('statviews', []); try { localStorage.removeItem('fumbull.statviews'); } catch {} route(true); return; }
  svSave(); route(true);
});
$('#view').addEventListener('change', e => { const s = e.target.closest('[data-svsel]'); if (s && s.value !== '') { svArm = false; svApply(svViews[+s.value].s); } });
$('#view').addEventListener('input', e => {
  if (e.target.id !== 'q') return;
  clearTimeout(qt);
  qt = setTimeout(() => { ui.q = e.target.value; route(true); const q = $('#q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 150);
});
/* ---------- shareable stat cards: drawn on a canvas in the browser, shared or saved as a PNG ---------- */
const SC = { ink: '#0E2F36', card: '#15414A', line: '#2B5A63', teal: '#1E6C7B', teal2: '#5FB8C6', amber: '#C9533A', amberT: '#E0907F', cream: '#F4F2EC', mute: '#A9BEC2' };
let shareLogo = null;
const loadLogo = () => shareLogo ??= new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = 'icon-192.png'; });
const fileSlug = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function fitFont(ctx, txt, weight, size, family, maxW, min = 20) {
  for (; size > min; size -= 2) { ctx.font = `${weight} ${size}px ${family}`; if (ctx.measureText(txt).width <= maxW) break; }
  return size;
}
// A team badge on a card, the same design as .tmb in app.css. team is an NFL id (colors read from the .tmb-<team> rule)
// or a college team { abbr, school, color, alt }. x is the left edge, or the right edge with right = true. Returns the
// badge's width, or 0 when there is no such team, so text beside it can make room.
const badgeLook = team => {
  if (team && typeof team === 'object') {
    const c = team.color || SC.teal, lum = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const ink = 1.05 / (lum(c) + 0.05) >= (lum(c) + 0.05) / (lum('#16181d') + 0.05) ? '#fff' : '#16181d';
    return { s: (team.abbr || team.school.slice(0, 3)).slice(0, 4).toUpperCase(), c, d: team.alt || ink, i: ink };
  }
  const k = FR[team] || team; if (!D?.T[k]) return null;
  const el = document.createElement('i'); el.className = `tmb tmb-${k}`; el.hidden = true; document.body.append(el);
  const cs = getComputedStyle(el), v = n => cs.getPropertyValue(n).trim(), out = { s: team, c: v('--c'), d: v('--d'), i: v('--i') };
  el.remove(); return out;
};
function badge(ctx, team, x, y, h, right = false) {
  const b = badgeLook(team); if (!b) return 0;
  const w = h * 2.3; if (right) x -= w;
  // stripes run along the CSS gradient's 108 degree line: t is the share of the way across
  const sin = Math.sin(108 * Math.PI / 180), cos = -Math.cos(108 * Math.PI / 180), len = w * sin + h * cos;
  const at = (t, yy) => x + w / 2 + ((t - 0.5) * len - (yy - y - h / 2) * cos) / sin;
  const band = (a, z) => { ctx.beginPath(); ctx.moveTo(at(a, y), y); ctx.lineTo(at(z, y), y); ctx.lineTo(at(z, y + h), y + h); ctx.lineTo(at(a, y + h), y + h); ctx.fill(); };
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, h * 0.24); ctx.save(); ctx.clip();
  ctx.fillStyle = b.c; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = b.d; band(-1, 0.19); band(0.765, 0.805); band(0.845, 0.885);
  ctx.restore();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, h * 0.24); ctx.strokeStyle = 'rgba(169,190,194,.6)'; ctx.lineWidth = 2; ctx.stroke();
  const sz = h * (b.s.length > 3 ? 0.41 : 0.47);
  ctx.font = `800 ${sz}px ${RUB}`; ctx.fillStyle = b.i; ctx.textAlign = 'center'; ctx.fillText(b.s, x + w * 0.5 - h * 0.05, y + h / 2 + sz * 0.35);
  ctx.restore();
  return w;
}
const RUB = 'Rubik, Inter, system-ui, sans-serif', INT = 'Inter, system-ui, sans-serif';
function cardFrame(ctx, logo, kicker) {
  const W = 1200, H = 630;
  ctx.fillStyle = SC.ink; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = SC.amber; ctx.fillRect(0, H - 10, W, 10);
  if (logo) { ctx.save(); ctx.beginPath(); ctx.roundRect(60, 44, 60, 60, 14); ctx.clip(); ctx.drawImage(logo, 60, 44, 60, 60); ctx.restore(); }
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  ctx.font = `800 38px ${RUB}`; ctx.fillStyle = SC.cream; ctx.fillText('fumbu', 136, 80);
  const w = ctx.measureText('fumbu').width; ctx.fillStyle = SC.amber; ctx.fillText('ll', 136 + w, 80);
  ctx.font = `600 15px ${INT}`; ctx.fillStyle = SC.mute; ctx.fillText('NEVER FUMBLE THE STATS', 137, 102);
  ctx.textAlign = 'right'; ctx.font = `700 18px ${INT}`; ctx.fillStyle = SC.amberT; ctx.fillText(kicker.toUpperCase(), W - 60, 80);
  ctx.font = `600 20px ${INT}`; ctx.fillStyle = SC.mute; ctx.fillText('Free NFL stats and fantasy tools', W - 60, H - 38);
  ctx.textAlign = 'left'; ctx.font = `800 24px ${RUB}`; ctx.fillStyle = SC.cream; ctx.fillText('fumbull.com', 60, H - 38);
}
const seasonKicker = () => `${D.meta.season} season · through week ${D.meta.lastWeek}`;
const nfmt = v => v == null ? '–' : typeof v === 'number' ? (Number.isInteger(v) ? v.toLocaleString() : v.toFixed(1)) : String(v);

// Player card: the season stat line for their position, fantasy totals, and points by week.
function playerShare(id) {
  const fp = D.P[id], sp = SX?.byId[id], p = fp || sp;
  if (!p) return null;
  let tiles = [], fant = null, weekly = null;
  if (fp) {
    const s = seasonLine(fp);
    tiles = {
      QB: [['Pass yards', s.pyd], ['Pass TD', s.ptd], ['INT', s.int], ['Rush yards', s.ryd]],
      RB: [['Rush yards', s.ryd], ['Rush TD', s.rtd], ['Receptions', s.rec], ['Scrimmage yds', s.ryd + s.yd]],
    }[fp.pos] || [['Receptions', s.rec], ['Rec yards', s.yd], ['Rec TD', s.td], ['Targets', s.tgt]];
    const rank = D.players.filter(x => x.pos === fp.pos).sort((a, b) => sum(b.wk, pts) - sum(a.wk, pts)).findIndex(x => x.id === fp.id) + 1;
    fant = { pts: s.pts, ppg: s.ppg, rank: `${fp.pos}${rank}` };
    const byWk = Object.fromEntries(fp.wk.map(w => [w.wk, pts(w)]));
    weekly = Array.from({ length: D.meta.lastWeek }, (_, i) => byWk[i + 1] ?? null);
  } else {
    const vs = sp.wk.map(w => w.v);
    const pref = { QB: 'passing', RB: 'rushing', WR: 'receiving', TE: 'receiving', K: 'kicking', P: 'punting' }[sp.grp] || 'defense';
    const cat = SX.cats.find(c => c.id === pref && catHas(c, vs)) || SX.cats.find(c => c.id !== 'snaps' && catHas(c, vs));
    tiles = (cat?.stats || []).filter(s => !s.t && !isRate(s)).map(s => [s.l, agg(vs, s)]).filter(([, v]) => v).slice(0, 4);
  }
  const team = D.T[p.team]?.name || p.team, games = p.wk.length;
  return {
    file: `fumbull-${fileSlug(p.name)}.png`, title: `${p.name} on Fumbull`,
    draw(ctx, logo) {
      cardFrame(ctx, logo, seasonKicker());
      const bw0 = badge(ctx, p.team, 1140, 146, 64, true), sz = fitFont(ctx, p.name, 800, 76, RUB, 1080 - (bw0 && bw0 + 28), 40);
      ctx.fillStyle = SC.cream; ctx.fillText(p.name, 60, 206);
      ctx.font = `500 26px ${INT}`; ctx.fillStyle = SC.mute; ctx.fillText(`${p.pos} · ${team} · ${games} game${games === 1 ? '' : 's'}`, 60, 206 + Math.max(42, sz * 0.62));
      const n = Math.max(1, tiles.length), gap = 20, tw = (1080 - gap * (n - 1)) / n, ty = 290;
      tiles.forEach(([l, v], i) => {
        const x = 60 + i * (tw + gap);
        ctx.fillStyle = SC.card; ctx.beginPath(); ctx.roundRect(x, ty, tw, 136, 18); ctx.fill();
        fitFont(ctx, nfmt(v), 800, 58, RUB, tw - 48); ctx.fillStyle = SC.cream; ctx.fillText(nfmt(v), x + 24, ty + 78);
        fitFont(ctx, l, 600, 22, INT, tw - 48, 14); ctx.fillStyle = SC.mute; ctx.fillText(l, x + 24, ty + 112);
      });
      if (fant) {
        const y = 520;
        ctx.font = `800 52px ${RUB}`; ctx.fillStyle = SC.amber; const a = f1(fant.pts); ctx.fillText(a, 60, y);
        let x = 60 + ctx.measureText(a).width + 12;
        ctx.font = `600 22px ${INT}`; ctx.fillStyle = SC.cream; ctx.fillText(`${FMT[fmt]} points`, x, y - 22);
        ctx.fillStyle = SC.mute; ctx.fillText(`${f1(fant.ppg)} per game · ${fant.rank} this season`, x, y + 2);
        // points by week
        const bx = 640, bw = 500, bh = 76, by = y + 4, mx = Math.max(1, ...weekly.filter(v => v != null)), cw = bw / weekly.length;
        weekly.forEach((v, i) => {
          const h = v == null ? 4 : Math.max(4, v / mx * bh);
          ctx.fillStyle = v == null ? SC.line : SC.teal2; ctx.beginPath(); ctx.roundRect(bx + i * cw + cw * 0.15, by - h, cw * 0.7, h, 3); ctx.fill();
        });
        ctx.font = `600 14px ${INT}`; ctx.fillStyle = SC.mute; ctx.textAlign = 'right'; ctx.fillText('Points by week', bx + bw, by - bh - 10); ctx.textAlign = 'left';
      }
    }
  };
}

// Compare card: two names and the rows the compare page shows, better number highlighted.
function compareShare(c) {
  return {
    file: `fumbull-${fileSlug(c.a.name)}-vs-${fileSlug(c.b.name)}.png`, title: `${c.a.name} vs ${c.b.name} on Fumbull`,
    draw(ctx, logo) {
      cardFrame(ctx, logo, c.kicker);
      const half = 470;
      const room = w => w && w + 20, wa = room(badge(ctx, c.a.team, 60, 158, 54)), wb = room(badge(ctx, c.b.team, 1140, 158, 54, true));
      fitFont(ctx, c.a.name, 800, 50, RUB, half - wa, 24); ctx.fillStyle = SC.cream; ctx.textAlign = 'left'; ctx.fillText(c.a.name, 60 + wa, 186);
      fitFont(ctx, c.b.name, 800, 50, RUB, half - wb, 24); ctx.textAlign = 'right'; ctx.fillText(c.b.name, 1140 - wb, 186);
      ctx.font = `800 30px ${RUB}`; ctx.fillStyle = SC.amber; ctx.textAlign = 'center'; ctx.fillText('vs', 600, 182);
      ctx.font = `500 20px ${INT}`; ctx.fillStyle = SC.mute; ctx.textAlign = 'left'; ctx.fillText(c.a.sub, 60 + wa, 214); ctx.textAlign = 'right'; ctx.fillText(c.b.sub, 1140 - wb, 214);
      ctx.fillStyle = SC.teal2; ctx.fillRect(60, 232, 120, 5); ctx.fillStyle = SC.cream; ctx.fillRect(1020, 232, 120, 5);
      const rows = c.rows.slice(0, 5), rh = 52;
      rows.forEach((r, i) => {
        const y = 288 + i * rh;
        if (i) { ctx.fillStyle = SC.line; ctx.fillRect(60, y - rh + 14, 1080, 1); }
        ctx.textAlign = 'center'; fitFont(ctx, r.l, 600, 21, INT, 420, 14); ctx.fillStyle = SC.mute; ctx.fillText(r.l, 600, y);
        ctx.font = `800 34px ${RUB}`;
        ctx.textAlign = 'left'; ctx.fillStyle = r.better < 0 ? SC.amber : SC.cream; ctx.fillText(r.a, 60, y + 4);
        ctx.textAlign = 'right'; ctx.fillStyle = r.better > 0 ? SC.amber : SC.cream; ctx.fillText(r.b, 1140, y + 4);
        if (r.better) { ctx.fillStyle = SC.amber; ctx.beginPath(); ctx.arc(r.better < 0 ? 44 : 1156, y - 7, 5, 0, 7); ctx.fill(); }
      });
      ctx.textAlign = 'left';
    }
  };
}

async function renderShare(sd) {
  await Promise.all([document.fonts?.load(`800 40px Rubik`), document.fonts?.load(`600 20px Inter`), document.fonts?.load(`500 20px Inter`)].map(p => p?.catch?.(() => {})));
  const logo = await loadLogo();
  const cv = document.createElement('canvas'); cv.width = 1200; cv.height = 630;
  const ctx = cv.getContext('2d'); sd.draw(ctx, logo);
  return new Promise(res => cv.toBlob(res, 'image/png'));
}
async function openShare(sd) {
  if (!sd) return;
  const blob = await renderShare(sd), url = URL.createObjectURL(blob), file = new File([blob], sd.file, { type: 'image/png' });
  const canShare = !!navigator.canShare?.({ files: [file] }), canCopy = !!(window.ClipboardItem && navigator.clipboard?.write);
  const m = document.createElement('div');
  m.className = 'share-modal';
  m.innerHTML = `<div class="share-box" role="dialog" aria-modal="true" aria-labelledby="share-h">
    <h2 id="share-h">Share this card</h2>
    <img src="${url}" alt="${esc(sd.title)}: stat card image" width="1200" height="630">
    <div class="acts">${canShare ? '<button class="btn on" data-sh="share">Share…</button>' : ''}<button class="btn ${canShare ? '' : 'on'}" data-sh="dl">Download image</button>${canCopy ? '<button class="btn" data-sh="copy">Copy image</button>' : ''}<button class="btn" data-sh="close">Close</button></div>
    <p class="note" role="status" id="share-st"></p></div>`;
  const prev = document.activeElement;
  const close = () => { m.remove(); URL.revokeObjectURL(url); removeEventListener('keydown', key); prev?.focus?.(); };
  const key = e => { if (e.key === 'Escape') close(); };
  addEventListener('keydown', key);
  m.addEventListener('click', async e => {
    if (e.target === m) return close();
    const k = e.target.closest('[data-sh]')?.dataset.sh, st = m.querySelector('#share-st');
    if (k === 'close') close();
    else if (k === 'dl') { const a = document.createElement('a'); a.href = url; a.download = sd.file; a.click(); st.textContent = 'Saved.'; }
    else if (k === 'copy') { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); st.textContent = 'Copied. Paste it into any post or chat.'; } catch { st.textContent = 'Your browser blocked copying. Try Download instead.'; } }
    else if (k === 'share') { try { await navigator.share({ files: [file], title: sd.title, text: `${sd.title} · https://fumbull.com/` }); } catch {} }
  });
  document.body.append(m);
  m.querySelector('[data-sh]').focus();
}
const shareBtn = (key, label = 'Share card') => `<button class="btn" data-share="${esc(key)}"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>${esc(label)}</button>`;
let cmpShare = null; // set by compareView for the pair on screen

/* ---------- colour theme: match system (default), light or dark ---------- */
const THEME_ICON = {
  auto: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>',
  light: '<circle cx="12" cy="12" r="4.5" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  dark: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" fill="currentColor"/>'
};
const THEME_TXT = { auto: 'match system', light: 'light', dark: 'dark' };
function setTheme(t) {
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else { delete document.documentElement.dataset.theme; t = 'auto'; }
  store.set('theme', t === 'auto' ? null : t);
  const b = $('#theme'); if (!b) return;
  const next = { auto: 'light', light: 'dark', dark: 'auto' }[t];
  b.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">${THEME_ICON[t]}</svg>`;
  b.setAttribute('aria-label', `Colour theme: ${THEME_TXT[t]}. Switch to ${THEME_TXT[next]}`);
  b.title = `Theme: ${THEME_TXT[t]}`;
  b.dataset.next = next;
}
setTheme(store.get('theme', 'auto'));
$('#theme')?.addEventListener('click', e => setTheme(e.currentTarget.dataset.next));

const tip = $('#tip');
addEventListener('pointerover', e => { const t = e.target.closest('[data-tip]'); if (!t) { tip.hidden = true; return; } tip.textContent = t.dataset.tip; tip.hidden = false; });
addEventListener('pointermove', e => { if (!tip.hidden) { tip.style.left = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8) + 'px'; tip.style.top = (e.clientY + 14) + 'px'; } });
function updBadge() { const n = D && follow.size ? alertsFor().length : 0, b = $('#alert-badge'); if (b) { b.textContent = n; b.hidden = !n; } }
{ const qi = $('#search'), box = $('#sresults'); let sel = -1, res = [];
  const paint = () => { const q = qi.value.trim(); box.innerHTML = res.length ? res.map((r, i) => `<a href="${esc(r.href)}" class="${i === sel ? 'on' : ''}" role="option"><b>${esc(r.l)}</b><span>${esc(r.s)}</span></a>`).join('') : `<p class="sempty">No matches for “${esc(q)}”. Try a last name, a team, or a stat like “rushing yards”.</p>`; box.hidden = !res.length && (q.length < 2 || document.activeElement !== qi); };
  qi.addEventListener('focus', () => { if (D) loadStats().catch(() => {}); });
  $('#sbtn').addEventListener('click', () => { const open = document.body.classList.toggle('sopen'); $('#sbtn').setAttribute('aria-expanded', open); if (open) qi.focus(); });
  qi.addEventListener('input', () => { if (!D) return; res = searchResults(qi.value); sel = res.length ? 0 : -1; paint(); });
  qi.addEventListener('keydown', e => { if (e.key === 'ArrowDown') { sel = Math.min(res.length - 1, sel + 1); paint(); e.preventDefault(); } else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); paint(); e.preventDefault(); } else if (e.key === 'Enter' && res[sel]) { location.hash = res[sel].href.slice(1); qi.value = ''; res = []; paint(); qi.blur(); } else if (e.key === 'Escape') { res = []; paint(); document.body.classList.remove('sopen'); qi.blur(); } });
  box.addEventListener('click', () => { qi.value = ''; res = []; setTimeout(paint, 0); });
  addEventListener('click', e => { if (!e.target.closest('.search, .nf-find')) { res = []; paint(); } });
  // The search box on the page not found hands over to the one in the header.
  $('#view').addEventListener('submit', e => { if (!e.target.matches('.nf-find')) return; e.preventDefault(); qi.value = e.target.q.value.slice(0, 60); document.body.classList.add('sopen'); $('#sbtn').setAttribute('aria-expanded', 'true'); loadStats().catch(() => {}).finally(() => { qi.focus(); qi.dispatchEvent(new Event('input')); }); });
  // A search sent from a pre-rendered page arrives as /?q=...: open the search box with it.
  const q0 = new URLSearchParams(location.search).get('q');
  if (q0) { history.replaceState(null, '', location.pathname + location.hash); qi.value = q0.slice(0, 60); document.body.classList.add('sopen');
    const go = () => { if (!D) return setTimeout(go, 200); loadStats().catch(() => {}).finally(() => { qi.focus(); qi.dispatchEvent(new Event('input')); }); }; go(); }
}
const sro = new ResizeObserver(() => { drawScatter(); drawWP(); drawCharts(); }); sro.observe(document.body);

document.querySelectorAll('[data-support]').forEach(a => { if (SUPPORT_URL) { a.href = SUPPORT_URL; a.target = '_blank'; a.rel = 'noopener'; } });
$('#view').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.wf) { const [gid, id] = d.wf.split('|'); PO.wf[gid] === id ? delete PO.wf[gid] : PO.wf[gid] = id; }
  else if (d.wfclear) PO.wf = {};
  else if (d.powk) ui.powk = +d.powk;
  else return;
  route(true);
});
// First draw waits for every add-on script too: the preloaded data can arrive while the browser is still fetching
// later <script> tags, and an add-on page drawn before its script registers showed "Page not found".
const domReady = document.readyState === 'loading' ? new Promise(r => addEventListener('DOMContentLoaded', r, { once: true })) : null;
const homeCards = () => /^#?(home)?$/.test(location.hash) && Promise.race([Promise.all(FB.homeWait.map(p => Promise.resolve(p).catch(() => {}))), new Promise(r => setTimeout(r, 2500))]);
Promise.all([load(), domReady]).then(homeCards).then(() => { route(false); updBadge(); }).catch(loadFail);
}
