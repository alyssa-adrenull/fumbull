/* Super Bowl squares (#squares, and #squares-<code> for one grid).
   - A grid is 10 by 10: the AFC team's last digit across the top, the NFC team's down the side. The person who starts it
     shares the link; friends claim squares; the digits are drawn at random by the accounts server (/api/squares) once the
     owner says so, or at kickoff. Seeing a grid takes only the link, claiming a square takes an account, and the owner can
     add names for friends without one.
   - Winning squares come from the score at the end of each quarter (scripts/superbowl.py).
   - How often each square hits is counted from every game since 1999: data/squares.json (scripts/build_squares.py). */
{
const F = window.Fumbull, { esc } = F, A = F.account;
const STOPS = ['1st quarter', 'Halftime', '3rd quarter', 'Final'];
const SETS = { all: 'All NFL games', post: 'Playoff games', sb: 'Super Bowls' };
const S = { odds: null, g: null, code: '', err: '', mine: null, who: null, sel: null, msg: '', sure: '', guest: '', busy: null, stop: '4', set: 'all' };
const route = () => location.hash.slice(1).split('?')[0];
const codeNow = () => (/^squares-([A-Z0-9]{6,12})$/i.exec(route()) || [])[1]?.toUpperCase() || '';
const redraw = () => { if (/^squares/.test(route())) F.route(true); };
const nick = id => (F.D.T[id]?.name || id).split(' ').pop();
const pct = (n, d) => { const p = n / d * 100; return !n ? '0%' : p < 1 ? '<1%' : p < 10 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`; };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* ---------- loading ---------- */
async function loadGrid(code) {
  try { S.g = await A.api('squares?code=' + code); S.err = ''; }
  catch (e) { if (S.code !== code || e.code === 404) S.g = null; S.err = e.code === 404 && e.message === 'not found' ? 'Squares aren\'t on yet. Check back soon.' : e.message; }
  S.code = code;
}
async function loadMine() {
  S.who = A.me?.user?.name || '';
  try { S.mine = S.who ? (await A.api('squares/mine')).grids : []; } catch { S.mine = null; }
}
function need() {
  const code = codeNow(), w = [];
  if (!S.odds) w.push(F.getJSON('squares.json').then(j => { S.odds = j || { past: [] }; }));
  if (A.me === undefined) w.push(A.ensure());
  const go = () => { const who = A.me?.user?.name || '';
    if (code ? S.code !== code || S.gwho !== who : S.mine === null && !S.tried || S.who !== who) return S.busy ||= (code ? loadGrid(code).then(() => { S.gwho = who; }) : loadMine().then(() => { S.tried = true; })).finally(() => { S.busy = null; }); };
  if (w.length) return Promise.all(w).then(go);
  return go() || null;
}

/* ---------- one grid ---------- */
const ini = n => { const p = n.split(/[\s._-]+/).filter(Boolean); return (p.length > 1 ? p[0][0] + p[1][0] : n.slice(0, 2)).toUpperCase(); };
const teams = g => [g.sb.afc ? nick(g.sb.afc) : 'AFC champion', g.sb.nfc ? nick(g.sb.nfc) : 'NFC champion'];
// The square a score lands on, once the digits are drawn
const at = (g, s) => g.nfc.indexOf(String(s[1] % 10)) * 10 + g.afc.indexOf(String(s[0] % 10));
const holder = (g, i) => g.squares[i] == null ? null : g.names[g.squares[i]];
const oddsOf = (g, i) => { const O = S.odds?.all; return O && g.afc ? O.c.map(c => pct(c[+g.afc[i % 10] * 10 + +g.nfc[Math.floor(i / 10)]], O.n * 2)) : null; };
function results(g) {
  if (!g.afc) return { won: {}, now: null };
  const won = {}; g.sb.q.forEach((s, k) => { (won[at(g, s)] ||= []).push(k); });
  return { won, now: g.sb.st === 'live' && g.sb.score && g.sb.q.length < 4 ? at(g, g.sb.score) : null };
}
function gridHTML(g, R) {
  const [a, n] = teams(g), open = !g.afc && !g.sb.locked;
  const head = `<tr><td class="sq-x"></td>${[...Array(10).keys()].map(c => `<th scope="col">${g.afc ? g.afc[c] : '?'}</th>`).join('')}</tr>`;
  const rows = [...Array(10).keys()].map(r => `<tr><th scope="row">${g.nfc ? g.nfc[r] : '?'}</th>${[...Array(10).keys()].map(c => {
    const i = r * 10 + c, h = holder(g, i), w = R.won[i], cls = `sq-c${h ? h.me ? ' me' : ' on' : ''}${w ? ' win' : ''}${R.now === i ? ' now' : ''}${S.sel === i ? ' sel' : ''}`;
    const label = `${g.afc ? `${a} ${g.afc[c]}, ${n} ${g.nfc[r]}` : `Row ${r + 1}, column ${c + 1}`}: ${h ? h.me ? 'yours' : h.name : 'open'}${w ? `, hit at ${w.map(k => STOPS[k].toLowerCase()).join(' and ')}` : ''}${R.now === i ? ', the score right now' : ''}`;
    return `<td><button type="button" class="${cls}" data-sqi="${i}" aria-label="${esc(label)}" title="${esc(h ? h.name : 'Open')}">${h ? `<span class="sq-n" aria-hidden="true">${esc(h.name)}</span><span class="sq-i" aria-hidden="true">${esc(ini(h.name))}</span>` : open ? '<span class="sq-plus" aria-hidden="true">+</span>' : ''}${w ? `<i aria-hidden="true">${w.map(k => ['Q1', 'Half', 'Q3', 'Final'][k]).join(' ')}</i>` : ''}</button></td>`; }).join('')}</tr>`).join('');
  return `<div class="sq-wrap"><div class="sq-top">${g.sb.afc ? F.tmb(g.sb.afc) : ''}<b>${esc(a)}</b></div><div class="sq-side"><b>${esc(n)}</b></div><table class="sq-grid"><tbody>${head}${rows}</tbody></table></div>`;
}
function detail(g, R) {
  const i = S.sel, me = A.named(), open = !g.afc && !g.sb.locked;
  if (i == null) return open ? me ? 'Tap an open square to claim it.' : 'Sign in to claim squares.' : 'Tap a square to see whose it is and how often it hits.';
  const h = holder(g, i), o = oddsOf(g, i), [a, n] = teams(g);
  const who = h ? h.me ? '<b>Your square.</b>' : `<b>${esc(h.name)}</b>.` : '<b>Nobody has this one.</b>';
  const digits = g.afc ? ` ${esc(a)} ${g.afc[i % 10]}, ${esc(n)} ${g.nfc[Math.floor(i / 10)]}.` : '';
  const hit = R.won[i] ? ` Hit at ${R.won[i].map(k => STOPS[k].toLowerCase()).join(' and ')}!` : '';
  const btn = open && h && (h.me || g.owner) ? ` <button class="btn sm" data-sqclear="${i}">${h.me ? 'Give up this square' : 'Clear this square'}</button>` : '';
  return `${who}${digits}${hit}${o ? ` In NFL games since ${S.odds.from}, those digits come up ${o[0]} of the time after the 1st quarter, ${o[1]} at halftime, ${o[2]} after the 3rd, and ${o[3]} at the end.` : ''}${btn}`;
}
function gridView(code) {
  const g = S.code === code ? S.g : null;
  const hero = `<section class="hero ink"><div class="wrap"><a class="crumb" href="#squares">← Super Bowl squares</a><h1>${g ? esc(g.name) : 'Super Bowl squares'}</h1><p>${g ? `${g.host ? `Started by ${esc(g.host)}. ` : ''}${g.sb.locked ? '' : g.sb.ko ? `Kickoff ${esc(F.koTxt({ ko: new Date(g.sb.ko * 1000).toISOString() }))}. ` : ''}Just for fun: no entry fee and no prizes.` : 'A 10 by 10 grid to share with friends.'}</p></div></section>`;
  if (S.code !== code) return hero + F.loadingHTML('Loading the grid…');
  if (!g) return `${hero}<section class="sec"><div class="wrap">${F.empty('This grid didn\'t load', S.err || 'Check the link and try again.')}</div></section>`;
  const R = results(g), taken = g.squares.filter(x => x != null).length, open = !g.afc && !g.sb.locked, [a, n] = teams(g);
  const cnt = g.names.map((p, k) => ({ ...p, n: g.squares.filter(x => x === k).length, w: g.squares.reduce((t, x, i) => t + (x === k ? R.won[i]?.length || 0 : 0), 0) })).sort((x, y) => y.w - x.w || y.n - x.n || x.name.localeCompare(y.name));
  const mine = cnt.find(x => x.me)?.n || 0;
  const line = open ? `<b>${taken} of 100</b> squares taken${A.named() ? `. You have ${mine}${mine <= g.max ? ` of up to ${g.max}` : ''}` : ''}.` : g.sb.st === 'final' ? '<b>Final.</b> See who won below.' : g.sb.locked ? '<b>The game is on.</b> The outlined square is the score right now.' : '<b>The numbers are drawn.</b> Squares are locked until kickoff.';
  const boss = g.owner ? `<div class="card"><h2>Run your grid</h2>${open ? `
    <form id="sq-guest" class="ac-form" autocomplete="off"><label class="grow">Claim squares for a friend without an account <input id="sq-gn" maxlength="20" placeholder="Their name" value="${esc(S.guest)}"></label><button class="btn" type="submit">${S.guest ? 'Update name' : 'Use this name'}</button>${S.guest ? '<button class="btn ghost" type="button" data-sqself="1">Back to my squares</button>' : ''}</form>
    <div class="controls">${taken && taken < 100 ? '<button class="btn" data-sqdo="fill">Deal out the empty squares</button>' : ''}<button class="btn" data-sqdo="draw">Draw the numbers</button><button class="btn ghost" data-sqdo="delete">Delete grid</button></div>
    <p class="note">Dealing gives the empty squares out at random, as evenly as it can, to everyone on the grid. Drawing the numbers locks the squares and can't be undone. If you don't, they're drawn at kickoff.</p>` : '<div class="controls"><button class="btn ghost" data-sqdo="delete">Delete grid</button></div>'}</div>` : '';
  const wins = !open || g.sb.q.length ? `<div class="card"><h2>Winning squares</h2><div class="kv">${STOPS.map((t, k) => { const s = g.sb.q[k], i = s && g.afc ? at(g, s) : null, h = i == null ? null : holder(g, i);
    return `<div><span>${t}</span><b>${s ? h ? h.me ? 'You' : esc(h.name) : 'Nobody' : 'Not yet'}</b>${s ? `<small class="mute">${esc(a)} ${s[0]}, ${esc(n)} ${s[1]}</small>` : ''}</div>`; }).join('')}</div>${g.sb.st === 'live' && g.sb.score ? `<p class="note">Right now: ${esc(a)} ${g.sb.score[0]}, ${esc(n)} ${g.sb.score[1]}${R.now != null ? `, ${holder(g, R.now) ? esc(holder(g, R.now).name) : 'nobody'}'s square` : ''}. The final square includes overtime.</p>` : '<p class="note">The last digit of each team\'s score at the end of each quarter picks the square. The final square includes overtime.</p>'}</div>` : '';
  const people = cnt.length ? `<div class="card flush scroll"><h2>Players</h2><table><thead><tr><th class="l">Player</th><th>Squares</th>${g.sb.q.length ? '<th>Wins</th>' : ''}</tr></thead><tbody>${cnt.map(p => `<tr class="${p.me ? 'me' : ''}"><td class="l"><b class="sq-tag">${esc(ini(p.name))}</b> ${esc(p.name)}${p.me ? ' <span class="mute small">(you)</span>' : ''}</td><td>${p.n}</td>${g.sb.q.length ? `<td>${p.w}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '';
  return `${hero}<section class="sec"><div class="wrap stack">${S.msg ? `<p class="ac-ok" role="status">${esc(S.msg)}</p>` : ''}${open ? A.gate('Sign in to claim squares on this grid. It\'s free, and there\'s no password.') : ''}
    <div class="card sq-card"><div class="head"><h2>The grid</h2><button class="btn on" data-sqshare="1">Invite friends</button></div><p class="bc-stat">${line}${open && S.guest ? ` <b>Claiming for ${esc(S.guest)}.</b>` : ''}</p>${gridHTML(g, R)}<p class="sq-d" aria-live="polite">${detail(g, R)}</p></div>${wins}${boss}${people}</div></section>`;
}

/* ---------- the hub ---------- */
function heat() {
  const O = S.odds?.[S.set]; if (!O) return F.empty('The numbers didn\'t load', 'Check your connection and reload the page.');
  const all = S.stop === '4', c = all ? O.c[0].map((_, i) => O.c.reduce((t, x) => t + x[i], 0)) : O.c[+S.stop], den = O.n * 2 * (all ? 4 : 1), top = Math.max(...c);
  const best = c.map((v, i) => [v, i]).filter(([, i]) => Math.floor(i / 10) <= i % 10).map(([v, i]) => [i % 11 ? v * 2 : v, i]).sort((x, y) => y[0] - x[0]).slice(0, 5);
  const cell = i => { const v = c[i], k = Math.sqrt(v / top) * 100;
    return `<td class="sq-h${k > 82 ? ' hi' : ''}" data-s="--k:${k.toFixed(0)}%" title="${Math.floor(i / 10)} and ${i % 10}: ${pct(v, den)}">${pct(v, den).replace('%', '')}</td>`; };
  return `<div class="card sq-card"><h2>${all ? 'All four checkpoints' : STOPS[+S.stop]}, ${SETS[S.set].replace(/^A/, 'a').replace(/^P/, 'p')} since ${S.odds.from}</h2>
    <p>${all ? 'Best numbers to have' : `Most common ${S.stop === '3' ? 'final digits' : 'digits'}`}: ${best.map(([v, i]) => `<b>${Math.floor(i / 10)} and ${i % 10}</b> (${pct(v, den)})`).join(', ')}, either way round.</p>
    <div class="sq-wrap odds"><div class="sq-top"><b>One team's last digit</b></div><div class="sq-side"><b>The other team's</b></div><table class="sq-grid"><tbody><tr><td class="sq-x"></td>${[...Array(10).keys()].map(d => `<th scope="col">${d}</th>`).join('')}</tr>${[...Array(10).keys()].map(r => `<tr><th scope="row">${r}</th>${[...Array(10).keys()].map(k => cell(r * 10 + k)).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="note">Each number is the percent of ${all ? 'checkpoints' : 'games'} that landed on that one square, from ${O.n.toLocaleString('en-US')} ${S.set === 'sb' ? 'Super Bowls, so one game moves a square a lot' : 'games'}. An average square hits 1% of the time. A Super Bowl has no home team, so 7 and 0 counts the same as 0 and 7.</p></div>`;
}
function past() {
  const P = S.odds?.past || []; if (!P.length) return '';
  return `<div class="card flush scroll"><h2>Every Super Bowl's squares since the ${S.odds.from} season</h2><table><thead><tr><th class="l">Super Bowl</th><th class="l">AFC</th><th class="l">NFC</th>${STOPS.map(t => `<th>${t}</th>`).join('')}</tr></thead><tbody>${P.map(([n, y, a, h, q]) => `<tr><td class="l"><b>${esc(n)}</b> <span class="mute small">${y} season</span></td><td class="l">${F.tmb(a)}${esc(nick(a))}</td><td class="l">${F.tmb(h)}${esc(nick(h))}</td>${q.map(s => `<td><b>${s[0] % 10} and ${s[1] % 10}</b> <span class="mute small">${s[0]}-${s[1]}</span></td>`).join('')}</tr>`).join('')}</tbody></table><p class="note">AFC digit first. The score at each point is next to it.</p></div>`;
}
function hubView() {
  const gate = A.gate('Sign in to start a grid. Friends can open your link without an account, and you can add names for them.');
  const mine = S.mine?.length ? `<div class="card flush scroll"><h2>Your grids</h2><table><thead><tr><th class="l">Grid</th><th>Squares taken</th><th>Yours</th><th class="l">Numbers</th></tr></thead><tbody>${S.mine.map(g => `<tr><td class="l"><a href="#squares-${esc(g.code)}"><b>${esc(g.name)}</b></a>${g.owner ? ' <span class="mute small">(you run it)</span>' : ''}</td><td>${g.taken} of 100</td><td>${g.mine}</td><td class="l">${g.drawn ? 'Drawn' : 'Not drawn yet'}</td></tr>`).join('')}</tbody></table></div>` : '';
  const make = gate || `<div class="card"><h2>Start a grid</h2><form id="sq-new" class="ac-form" autocomplete="off"><label class="grow">Grid name <input id="sq-name" maxlength="40" minlength="3" required placeholder="Super Bowl party"></label><label>Most squares per person <input id="sq-max" type="number" inputmode="numeric" min="1" max="100" value="10" required></label><button class="btn on" type="submit">Start grid</button></form><p class="mute small" id="sq-msg" aria-live="polite">${esc(S.msg)}</p></div>`;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#playoffs">← Playoff picture</a><h1>Super Bowl squares</h1><p>Start a 10 by 10 grid, send friends the link, and watch the winning squares light up at the end of every quarter. Free, with no entry fee and no prizes.</p></div></section>
  <section class="sec"><div class="wrap stack">${make}${mine}<div class="card"><h2>How it works</h2><ul><li>Everyone claims squares before the numbers are drawn, so nobody knows which ones are good.</li><li>Each row and column then gets a random digit from 0 to 9, one set for each team.</li><li>At the end of each quarter and the game, the last digit of each team's score picks the winning square. Chiefs 17, Eagles 10 is 7 and 0.</li></ul><p class="note">You can start a grid before the teams are known: the AFC champion goes across the top and the NFC champion down the side. Want to pick more than numbers? Try the <a href="#props">Super Bowl prop sheet</a>.</p></div></div></section>
  <section class="sec"><div class="wrap"><div class="head"><h2>How often each square hits</h2></div><div class="controls">${F.seg('sqstop', [['4', 'All four'], ['0', '1st quarter'], ['1', 'Halftime'], ['2', '3rd quarter'], ['3', 'Final']], S.stop, 'Checkpoint')}${F.seg('sqset', Object.entries(SETS), S.set, 'Games')}</div><div class="stack">${heat()}${past()}</div></div></section>`;
}

/* ---------- events ---------- */
async function send(path, body) {
  try { S.g = await A.api('squares/' + path, { code: S.code, ...body }); S.msg = ''; }
  catch (e) { S.msg = e.message; if (e.code === 409) await loadGrid(S.code); }
  redraw();
}
document.addEventListener('click', async e => {
  const b = e.target.closest?.('[data-sqi],[data-sqclear],[data-sqshare],[data-sqdo],[data-sqself],[data-sqstop],[data-sqset]'); if (!b) return;
  const d = b.dataset, g = S.g;
  if (d.sqstop) { S.stop = d.sqstop; redraw(); return; }
  if (d.sqset) { S.set = d.sqset; redraw(); return; }
  if (!g) return;
  S.msg = '';
  if (d.sqi != null) {
    const i = +d.sqi; S.sel = i;
    if (!g.afc && !g.sb.locked && g.squares[i] == null && A.named()) await send('pick', { i, on: true, guest: S.guest || undefined }); else redraw();
    document.querySelector(`[data-sqi="${i}"]`)?.focus({ preventScroll: true });
  } else if (d.sqclear) { const i = +d.sqclear; S.sel = null; await send('pick', { i, on: false }); }
  else if (d.sqself) { S.guest = ''; redraw(); }
  else if (d.sqshare) {
    const url = `https://fumbull.com/#squares-${g.code}`;
    if (navigator.share) { navigator.share({ title: g.name, text: `Claim your squares on ${g.name}`, url }).catch(() => {}); return; }
    S.msg = await (navigator.clipboard?.writeText(url) || Promise.reject()).then(() => 'Link copied. Anyone who has it can see the grid.', () => url); redraw();
  } else if (d.sqdo) {
    const ask = { draw: 'Drawing the numbers locks every square and can\'t be undone. Press Draw the numbers again to go ahead.', delete: 'This deletes the grid for everyone on it. Press Delete grid again to go ahead.', fill: 'This gives every empty square to someone already on the grid. Press Deal out the empty squares again to go ahead.' };
    if (S.sure !== d.sqdo) { S.sure = d.sqdo; S.msg = ask[d.sqdo]; redraw(); return; }
    S.sure = '';
    if (d.sqdo !== 'delete') { await send(d.sqdo); return; }
    try { await A.api('squares/delete', { code: g.code }); S.g = null; S.code = ''; S.mine = null; S.tried = false; location.hash = 'squares'; } catch (err) { S.msg = err.message; redraw(); }
  }
});
document.addEventListener('submit', async e => {
  if (e.target.id === 'sq-guest') { e.preventDefault(); S.guest = document.getElementById('sq-gn').value.replace(/\s+/g, ' ').trim(); S.msg = S.guest ? `Squares you tap now go to ${S.guest}.` : ''; redraw(); return; }
  if (e.target.id !== 'sq-new') return;
  e.preventDefault();
  try { const r = await A.api('squares/create', { name: document.getElementById('sq-name').value, max: Math.round(+document.getElementById('sq-max').value) }); S.mine = null; S.tried = false; location.hash = 'squares-' + r.code; }
  catch (err) { const m = document.getElementById('sq-msg'); if (m) m.textContent = err.message; }
});
addEventListener('hashchange', () => { S.sel = null; S.msg = ''; S.sure = ''; S.guest = ''; S.code = ''; S.mine = null; S.tried = false; });
// Other people's claims and new scores, while the grid is on screen
setInterval(async () => {
  const code = codeNow(); if (!code || S.code !== code || !S.g || document.hidden || S.g.sb.st === 'final' || document.activeElement?.id === 'sq-gn') return;
  const was = JSON.stringify(S.g); await loadGrid(code);
  if (JSON.stringify(S.g) !== was) redraw();
}, 30000);

F.pages.push({ id: 'squares', match: h => h === 'squares' || /^squares-[A-Z0-9]{6,12}$/i.test(h), nav: 'play', need, view: () => codeNow() ? gridView(codeNow()) : hubView() });
F.search.push(q => /square|super ?bowl|pool|grid/.test(q) ? [{ href: '#squares', l: 'Super Bowl squares', s: 'Start a free grid, share the link, and see how often each square hits' }] : []);
}
