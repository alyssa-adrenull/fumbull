/* Team looks, rivalry week, and the season wrap-up in full fantasy leagues (leagues.js draws the rest, and passes its helpers to F.leagueFun).
   - Looks: H.looks has [background, coat color, bull, horn color, gear color] for each team that picked one, by place in the draft order. Everyone else gets
     one from START. The names have to match COLORS and BULLS in accounts/league_fun.py. F.teamBadge draws a look anywhere.
   - Rivalry week (#league-<code>-rivals): H.rivals is who picked whom, and H.rivalry is {wk, pairs}: the week, and once it opens the
     matchups as [team, team, how many of them picked the other]. wk is 0 when there isn't one, or it's too late for one.
   - Wrap-up (#league-<code>-wrap): from /api/full/wrap, with a card to share. Before the season ends it's the season so far. */
{
const F = window.Fumbull, { esc } = F;

/* ---------- team looks: two colors and a bull ---------- */
const COLORS = { teal: ['Teal', '#1E6C7B'], navy: ['Navy', '#1B2F5B'], blue: ['Blue', '#2F6FD0'], sky: ['Sky', '#7FC4E8'], green: ['Green', '#2C7A45'], lime: ['Lime', '#A5CB45'], gold: ['Gold', '#F2B544'], orange: ['Orange', '#E57A2B'],
  rust: ['Rust', '#B0432B'], red: ['Red', '#C8283C'], pink: ['Pink', '#EE8FB1'], purple: ['Purple', '#6B4299'], brown: ['Brown', '#7A4F35'], black: ['Black', '#2B2D33'], silver: ['Silver', '#B4BCC4'], cream: ['Cream', '#F4EBD8'] };
// Each bull is a list of [paint, path] on a 64 by 64 square, back to front. Paints: c the coat (the team's second color), h horn, k ink,
// w white, g gold, r red, s steel, b brown, and two washes with no outline: d darkens what's under it, l lightens it. "o" is an open line in ink.
// "x" in front of a paint marks the bull's gear, which people can recolor, and "h" the horns. The third part of a bull is what its gear is called.
const PAINT = { h: '#F7EBCF', k: '#16181D', w: '#FFFFFF', g: '#F2B544', r: '#C8283C', s: '#C3CBD2', b: '#8A5A3B' }, INK = '#16181D';
const el = (x, y, a, b = a) => `M${x - a} ${y}a${a} ${b} 0 1 0 ${2 * a} 0a${a} ${b} 0 1 0 ${-2 * a} 0z`;
const both = f => [f(x => x), f(x => 64 - x)]; // a shape and its mirror image
const pair = (p, f) => both(f).map(d => [p, d]);
const HORNS = pair('h', m => `M${m(23)} 21C${m(14)} 21 ${m(8)} 16 ${m(9)} 6C${m(13)} 12 ${m(19)} 13 ${m(28)} 14z`);
const EARS = pair('c', m => `M${m(19)} 25C${m(12)} 21 ${m(7)} 23 ${m(4)} 28C${m(9)} 33 ${m(15)} 33 ${m(20)} 31z`);
const HEAD = ['c', 'M32 14C41 14 48 18 48 27C48 35 45 41 43 47C41 54 37 57 32 57C27 57 23 54 21 47C19 41 16 35 16 27C16 18 23 14 32 14z'];
const NOSE = [['l', 'M32 40.5C38 40.5 42.5 43 42 47.5C41 53 37 56 32 56C27 56 23 53 22 47.5C21.5 43 26 40.5 32 40.5z'], ...pair('k', m => el(m(27.5), 47, 1.9, 2.4))];
const MOUTH = ['o', 'M27 53C30 54.5 34 54.5 37 53'], EYES = [...pair('w', m => el(m(25), 31, 3.6)), ...pair('k', m => el(m(25.6), 31.6, 1.7))];
const MAD = [...EYES, ...pair('k', m => `M${m(19)} 25.5L${m(29.5)} 29L${m(29.5)} 31L${m(19)} 28.5z`)], TUFT = ['d', 'M25 15C27 21 30 23 32 25C34 23 37 21 39 15C35 13.5 29 13.5 25 15z'];
const FACE = [...HORNS, ...EARS, HEAD, TUFT, ...NOSE];
const BULLS = {
  stomper: ['Stomper', [...FACE.map(x => x === TUFT ? ['xd', TUFT[1]] : x), ...MAD, MOUTH], 'Forelock'],
  ringer: ['Ringer', [...FACE, ...EYES, ['oxg', 'M28.5 50C27 58 37 58 35.5 50']], 'Nose ring'],
  shaggy: ['Shaggy', [...HORNS, ...EARS, HEAD, ...NOSE, MOUTH, ['xc', 'M32 11C41 11 48 16 49 27L45 35L43 29L39 38L36 30L32 39L28 30L25 38L21 29L19 35L15 27C16 16 23 11 32 11z'], ['o', 'M27 17C25 21 24 24 24.5 28M37 17C39 21 40 24 39.5 28M32 16L32 29']], 'Hair'],
  wide: ['Wide load', [...pair('h', m => `M${m(24)} 22C${m(15)} 23 ${m(8)} 21 ${m(2)} 11C${m(9)} 14 ${m(16)} 15 ${m(27)} 14z`), ...EARS, HEAD, ['xw', 'M29 14.5C28 24 27 34 29 40L35 40C37 34 36 24 35 14.5z'], ...NOSE, ...EYES, MOUTH], 'Stripe'],
  blitz: ['Blitz', [...HORNS, HEAD, ...EYES, ['xc', 'M14 33C12 18 20 10 32 10C44 10 52 18 50 33L45 33C45 27 41 25 32 25C23 25 19 27 19 33z'], ['w', 'M29.5 10.5L29.5 25L34.5 25L34.5 10.5z'], ...NOSE.slice(0, 1), ['os', 'M16 33L17 47C22 55 42 55 47 47L48 33M17 40C24 44 40 44 47 40M32 43L32 53']], 'Helmet'],
  cool: ['Cool', [...FACE, MOUTH, ['xk', 'M16 27L48 27L47.5 32C47 37 36 38 34 31L30 31C28 38 17 37 16.5 32z'], ['l', 'M20 29L24 29L21 34L19.5 32z'], ['l', 'M37 29L41 29L38 34L36.5 32z']], 'Sunglasses'],
  king: ['King', [...HORNS, ...EARS, HEAD, ...NOSE, ...EYES, MOUTH, ['xg', 'M20 20L18 5L26 12L32 3L38 12L46 5L44 20C36 17 28 17 20 20z'], ['r', el(32, 13, 2)]], 'Crown'],
  rookie: ['Rookie', [...pair('h', m => `M${m(26)} 17C${m(21)} 17 ${m(18)} 13 ${m(20)} 8C${m(23)} 10 ${m(27)} 11 ${m(29)} 14z`), ...EARS, HEAD, ['xl', 'M37 24C44 21 48 26 46 34C43 39 35 38 34 32C33 28 34 25 37 24z'], ...NOSE, ...pair('w', m => el(m(25), 32, 5)), ...pair('k', m => el(m(25.6), 32.6, 3.1)), ...pair('w', m => el(m(25) - 1, 31, 1.1)).map(([, d]) => ['n', d]), MOUTH], 'Eye patch'],
  bot: ['Bullbot', [...pair('hs', m => `M${m(22)} 18L${m(12)} 18L${m(9)} 6L${m(14)} 6L${m(16)} 13L${m(22)} 13z`), ...pair('s', m => `M${m(17)} 26L${m(9)} 26L${m(9)} 34L${m(17)} 34z`), ['c', 'M18 14L46 14L48 18L48 38L44 42L44 57L20 57L20 42L16 38L16 18z'], ['k', 'M20 25L44 25L44 35L20 35z'], ...pair('xr', m => el(m(26), 30, 2.6)), ['s', 'M23 43L41 43L41 54L23 54z'], ['o', 'M27.5 43L27.5 54M32 43L32 54M36.5 43L36.5 54']], 'Eyes'],
  steam: ['Steam', [...FACE, ...MAD, ...pair('xw', m => `M${m(20)} 48C${m(16)} 45 ${m(13)} 47 ${m(13)} 49C${m(8)} 47 ${m(4)} 50 ${m(6)} 54C${m(4)} 58 ${m(10)} 60 ${m(13)} 57C${m(17)} 59 ${m(21)} 55 ${m(20)} 48z`)], 'Steam'],
  sheriff: ['Sheriff', [...HORNS, ...EARS, HEAD, ...NOSE, ...EYES, MOUTH, ['xb', 'M10 20C18 22 21 20 22 12C23 5 27 4 32 7C37 4 41 5 42 12C43 20 46 22 54 20C50 27 40 27 32 27C24 27 14 27 10 20z'], ['k', 'M21.5 16C28 19 36 19 42.5 16L43.5 20C36 23 28 23 20.5 20z'], ['g', el(32, 19.6, 2.2)]], 'Hat'],
  punk: ['Punk', [...HORNS, ...EARS, HEAD, ...NOSE, ...MAD, ['xg', 'M27 21L26 9L29 12L30 3L33 10L37 4L36 12L39 10L37 21C34 24 30 24 27 21z'], ['oxg', 'M28.5 50C27 58 37 58 35.5 50'], ['xg', el(18, 34, 1.6)]], 'Mohawk and rings'],
};
const START = [['teal', 'cream', 'stomper'], ['navy', 'gold', 'ringer'], ['red', 'silver', 'blitz'], ['green', 'cream', 'shaggy'], ['purple', 'gold', 'king'], ['orange', 'navy', 'steam'], ['black', 'red', 'cool'], ['sky', 'navy', 'rookie'],
  ['brown', 'cream', 'sheriff'], ['pink', 'purple', 'punk'], ['silver', 'blue', 'bot'], ['lime', 'black', 'wide'], ['gold', 'brown', 'stomper'], ['rust', 'sky', 'ringer']]; // one for every seat in the biggest league
const lookOf = (H, i) => H.looks?.[i] || START[i % START.length];
/* A look as drawing steps: [path, fill, opacity, line color, line width]. The page and the share card both draw from these. */
function steps([, trim, bull, horn, gear]) {
  const paint = p => COLORS[p === 'c' ? trim : '']?.[1] || PAINT[p];
  return (BULLS[bull] || BULLS.stomper)[1].flatMap(([p, d]) => {
    if (p === 'o') return [[d, '', 1, INK, 2]];
    const open = p[0] === 'o'; if (open) p = p.slice(1);
    const own = p[0] === 'x' ? gear : p[0] === 'h' ? horn : null; // someone's own color for the gear or horns
    if (p[0] === 'x' || p === 'hs') p = p.slice(1);
    const color = own ? COLORS[own]?.[1] : paint(p);
    if (open) return [[d, '', 1, INK, 4.6], [d, '', 1, color, 2.2]];
    if (!own && (p === 'd' || p === 'l')) return [[d, p === 'd' ? '#000' : '#fff', p === 'd' ? .22 : .45, '', 0]];
    return p === 'n' ? [[d, '#fff', 1, '', 0]] : p === 'l' || p === 'd' ? [[d, color, 1, '', 0]] : [[d, color, 1, INK, 2]];
  });
}
const drawn = new Map(); // the same few badges come up over and over
function teamBadge(look, px = 22) {
  const k = look.join() + px;
  if (!drawn.has(k)) drawn.set(k, `<svg class="fl-tb" width="${px}" height="${px}" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="${COLORS[look[0]]?.[1]}"/><g transform="translate(3.5 3.5) scale(.89)" stroke-linejoin="round" stroke-linecap="round">${steps(look).map(([d, f, o, s, w]) => `<path d="${d}" fill="${f || 'none'}"${o < 1 ? ` opacity="${o}"` : ''}${s ? ` stroke="${s}" stroke-width="${w}"` : ''}/>`).join('')}</g></svg>`);
  return drawn.get(k);
}
function drawBadge(ctx, look, x, y, size) {
  ctx.save(); ctx.translate(x, y); ctx.scale(size / 64, size / 64);
  ctx.beginPath(); ctx.roundRect(0, 0, 64, 64, 14); ctx.fillStyle = COLORS[look[0]][1]; ctx.fill(); ctx.strokeStyle = 'rgba(244,242,236,.5)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.translate(3.5, 3.5); ctx.scale(.89, .89); ctx.lineJoin = ctx.lineCap = 'round';
  for (const [d, f, o, s, w] of steps(look)) { const p = new Path2D(d); ctx.globalAlpha = o; if (f) { ctx.fillStyle = f; ctx.fill(p); } if (s) { ctx.strokeStyle = s; ctx.lineWidth = w; ctx.stroke(p); } }
  ctx.restore();
}
F.teamBadge = teamBadge;

/* K is leagues.js's side of things: S (its state), T, nm, link, f1, f2, rec, row, league (the lobby's copy of the league), weekGames, redraw, send, here, tab */
F.leagueFun = K => {
const { S, T, nm, link, f1, f2, rec, row } = K, X = { edit: null, W: null, wV: '', see: null, code: '' };
const mark = (i, px) => teamBadge(lookOf(S.H, i), px), tn = i => i == null ? nm(i) : `${mark(i)} ${nm(i)}`, color = i => COLORS[lookOf(S.H, i)[0]][1];
const fresh = () => { if (X.code !== S.code) Object.assign(X, { edit: null, see: null, code: S.code }); };

/* ---------- picking a look ---------- */
function lookCard() {
  fresh(); if (!X.edit) return '';
  const [m, t, b, horn, gear] = X.edit, dot = (part, k, on) => `<button type="button" class="fl-dot${on ? ' on' : ''}" id="fl-l-${part}-${k}" data-fllook="${part}" data-v="${k}" aria-pressed="${on}" aria-label="${COLORS[k][0]}" title="${COLORS[k][0]}"><svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="14" fill="${COLORS[k][1]}" stroke="#16181D" stroke-opacity=".35"/></svg></button>`;
  return `<div class="card fl-look" id="fl-look"><div class="head"><h2>Your team's look</h2><button class="btn sm ghost" data-fllook="close">Close</button></div>
    <div class="fl-lk">${teamBadge(X.edit, 120)}<div><h3>Background</h3><div class="fl-dots" role="group" aria-label="Background">${Object.keys(COLORS).map(k => dot('m', k, k === m)).join('')}</div><h3>Bull color</h3><div class="fl-dots" role="group" aria-label="Bull color">${Object.keys(COLORS).map(k => dot('t', k, k === t)).join('')}</div></div></div>
    <h3>Bull</h3><div class="fl-herd" role="group" aria-label="Bull">${Object.entries(BULLS).map(([k, [name]]) => `<button type="button" class="fl-pickb${k === b ? ' on' : ''}" id="fl-l-b-${k}" data-fllook="b" data-v="${k}" aria-pressed="${k === b}">${teamBadge([m, t, k, horn, gear], 60)}<span>${name}</span></button>`).join('')}</div>
    <div class="fl-lk fl-own">${ownRow('h', 'Horns', horn, dot)}${ownRow('g', BULLS[b][2], gear, dot)}</div>
    <div class="controls bb-acts nofilt"><button class="btn on" data-fllook="save">Save</button><button class="btn" data-fllook="any">Surprise me</button></div><p class="note">Everyone in the league sees it beside your team's name.</p></div>`;
}
const ownRow = (part, name, now, dot) => `<div><h3>${name}</h3><div class="fl-dots" role="group" aria-label="${name}"><button type="button" class="btn sm${now ? '' : ' on'}" id="fl-l-${part}-own" data-fllook="${part}" data-v="" aria-pressed="${!now}">Original</button>${Object.keys(COLORS).map(k => dot(part, k, k === now)).join('')}</div></div>`;
const lookButton = i => i === S.H.mine && S.as == null ? '<button class="btn" data-fllook="open">Change your look</button>' : '';

/* ---------- rivalry week ---------- */
const riv = () => S.H.rivalry || { wk: 0, pairs: null };
const pairOf = i => riv().pairs?.find(p => inIt(p, i)), callers = i => S.H.rivals.flatMap((r, k) => r === i ? [k] : []);
const inIt = (p, i) => p[0] === i || p[1] === i, gameOf = p => S.H.games.find(g => g[0] === riv().wk && inIt(p, g[1]) && inIt(p, g[2])); // p[2] is a count, not a team
const wonBy = g => !g?.[6] || g[4] === g[5] ? null : g[4] > g[5] ? g[1] : g[2];
const isRivalry = g => riv().pairs && g[0] === riv().wk;
const said = xs => xs.map(i => `<b>${nm(i)}</b>`).join(', ').replace(/, ([^,]*)$/, xs.length > 2 ? ', and $1' : ' and $1');
function past(i, j) { // this season's games between two teams, from the first one's side
  const r = { w: 0, l: 0, t: 0 };
  for (const g of S.H.games) if (g[6] && g[2] != null && (g[1] === i && g[2] === j || g[1] === j && g[2] === i)) { const [p, q] = g[1] === i ? [g[4], g[5]] : [g[5], g[4]]; r[p > q ? 'w' : p < q ? 'l' : 't']++; }
  return r;
}
function poster(p) {
  const h = S.H, g = gameOf(p), [a, b] = p[1] === h.mine ? [p[1], p[0]] : p, won = wonBy(g), pts = i => g?.[6] ? g[1] === i ? g[4] : g[5] : h.live && h.at === g?.[0] ? h.score[i] : null;
  const side = i => `<div class="${won === i ? 'won' : ''}">${mark(i, 72)}<b>${nm(i)}</b><small>${rec(row(i))}</small>${pts(i) != null ? `<em>${f2(pts(i))}</em>` : ''}${won === i ? '<span class="pill good">🏆 Won the trophy</span>' : ''}</div>`;
  return `<div class="fl-post${inIt(p, h.mine) ? ' mine' : ''}">${side(a)}<i aria-hidden="true">vs.</i>${side(b)}<p class="small mute">${p[2] === 2 ? 'They picked each other' : p[2] ? h.rivals[a] === b ? `${nm(a)} called out ${nm(b)}` : `${nm(b)} called out ${nm(a)}` : 'Drawn by the league'}${g?.[6] && won == null ? '. It ended in a tie, so nobody gets the trophy' : ''}</p></div>`;
}
function rivals() {
  const h = S.H, { wk, pairs } = riv(), i = h.mine, own = i == null ? null : h.rivals[i], prac = K.league().practice ? ' Practice leagues don\'t put trophies on profiles.' : '';
  if (!wk) return F.empty('No rivalry week', h.over ? 'This season didn\'t have one.' : h.owner ? 'You can set one in Settings, for any week that\'s still to come before the playoffs.' : 'The commissioner can set one for any week that\'s still to come before the playoffs.');
  if (pairs) {
    const done = weekDone(), mineP = i != null && pairOf(i), order = [...pairs].sort((a, b) => (b === mineP) - (a === mineP) || b[2] - a[2]);
    return `<div class="card"><h2>Rivalry week: week ${wk}</h2><p>${done ? 'The trophies are handed out. Pick your rival again next season.' : 'The matchups are set. Every winner gets a rivalry trophy for their profile.'}${prac}</p><div class="fl-posts">${order.map(poster).join('')}</div></div>`;
  }
  const by = i == null ? [] : callers(i), others = h.table.map(r => r.i).filter(k => k !== i), calls = h.rivals.flatMap((r, k) => r == null ? [] : [[k, r]]);
  return `${by.length ? `<div class="card fl-note"><p>${said(by)} called you out.${own != null && by.includes(own) ? ' You picked them too, so it\'s on.' : ''}</p></div>` : ''}
    <div class="card"><h2>${i == null ? `Rivalry week is week ${wk}` : own == null ? 'Pick your rival' : `Your rival: ${nm(own)}`}</h2><p>In week ${wk}, you play your rival, and the winner gets a trophy for their profile.${prac}</p>
      ${i == null ? '' : `<div class="fl-herd fl-foes">${others.map(k => { const r = past(i, k), n = r.w + r.l + r.t; return `<button type="button" class="fl-pickb${k === own ? ' on' : ''}" id="fl-foe-${k}" data-flrival="${k === own ? '' : k}" aria-pressed="${k === own}">${mark(k, 60)}<span>${nm(k)}</span><small>${n ? `You're ${rec(r)} against them` : `${rec(row(k))} this season`}</small>${by.includes(k) ? '<small class="good">Called you out</small>' : ''}</button>`; }).join('')}</div>`}
      <p class="note">Change your mind any time before week ${wk} opens. Two teams that pick each other always play. Then come one-sided picks, as many as fit, and anyone left over gets a matchup too. Only that week's schedule changes.</p></div>
    ${calls.length ? `<div class="card"><h2>Who's calling out whom</h2><ul class="fl-log">${calls.map(([a, b]) => `<li><span>${mark(a)} <b>${nm(a)}</b> called out ${mark(b)} <b>${nm(b)}</b></span>${h.rivals[b] === a ? '<small class="good">It\'s mutual</small>' : ''}</li>`).join('')}</ul></div>` : ''}`;
}
const weekDone = () => K.weekGames(riv().wk).every(g => g[6]);
// On league home: from the start of the season until the week after rivalry week
function rivalCard() {
  const h = S.H, i = h.mine, { wk, pairs } = riv(); if (!wk || i == null || h.over || h.wk > wk + 1) return '';
  const go = t => `<a class="btn${t === 'Pick your rival' ? ' on' : ''}" href="${link('rivals')}">${t}</a>`, wrapIt = (t, b) => `<div class="card fl-note fl-row"><p>${t}</p>${go(b)}</div>`;
  if (!pairs) {
    const own = h.rivals[i], by = callers(i).filter(k => k !== own);
    return wrapIt(`${by.length ? `${said(by)} called you out for rivalry week.` : own != null ? `You called out ${mark(own)} <b>${nm(own)}</b> for rivalry week, week ${wk}.${h.rivals[own] === i ? ' They picked you too.' : ''}` : `<b>Rivalry week is week ${wk}.</b> Beat your rival, and win a trophy.`}`, own == null ? 'Pick your rival' : 'See the callouts');
  }
  const p = pairOf(i); if (!p) return '';
  const foe = p[0] === i ? p[1] : p[0], g = gameOf(p), won = wonBy(g);
  return wrapIt(!g?.[6] ? `<b>It's rivalry week!</b> You play ${mark(foe)} <b>${nm(foe)}</b> for the trophy.` : won === i ? `<b>You won rivalry week!</b> ${nm(foe)} will hear about it all year. 🏆` : won == null ? `You and <b>${nm(foe)}</b> tied in rivalry week, so nobody gets the trophy.` : `<b>${nm(foe)}</b> won the rivalry week trophy. There's always next season.`, 'See every rivalry');
}
const logLine = (kind, i, d) => kind === 'rival' ? `<b>${nm(i)}</b> called out <b>${nm(d.to)}</b> for rivalry week` : kind === 'faceoff' ? 'Rivalry week is here, and the matchups are set' : '';

/* ---------- the season wrap-up ---------- */
async function loadWrap() { const v = S.code + S.H.v; X.W = (await F.account.api('full/wrap?code=' + S.code).catch(() => null))?.teams || null; X.wV = v; }
const needWrap = () => X.wV !== S.code + S.H.v ? loadWrap : null;
const seen = () => { fresh(); return X.see ?? S.H.mine ?? S.H.table[0].i; };
const team = i => `<b>${nm(i)}</b>`, plain = i => T(i).name;
function verdict(i) { // [a title for the season, one line about it]
  const h = S.H, x = X.W[i], a = x.awards, all = X.W, top = f => all.every(y => f(y) <= f(x)) && f(x) > 0, last = h.table.at(-1).i === i;
  if (x.place === 1) return ['League champion', 'Every horn in the pasture points to this team.'];
  if (x.place === 2) return ['Runner-up', 'One game short. That one will sting until August.'];
  if (x.place === 3) return ['Third place', 'Still on the podium, and still allowed to brag.'];
  if (h.last === i) return ['Last place', 'Lost the loser\'s bracket. Somebody had to, and somebody did.'];
  if ((a.tough || 0) > 1 && top(y => y.awards.tough || 0)) return ['Unluckiest team', `The toughest loss of the week, ${a.tough} times. The schedule has no heart.`];
  if (top(y => y.pf)) return ['Highest scorers', 'Nobody put up more points in the regular season.'];
  if (top(y => y.awards.sharp || 0)) return ['Sharpest manager', 'Nobody got more out of a roster, more often.'];
  if (last && h.over) return ['There\'s always next year', 'The grass is greener there. Probably.'];
  if (x.trophy) return ['Rivalry week winner', 'Some wins count for more than one.'];
  return h.over && T(i).seed <= h.rules.po ? ['Playoff team', 'Made the field, and made it interesting.'] : [`${F.ord(x.rank)} of ${all.length}`, h.over ? 'The lineup was set. The season was played.' : 'Plenty of pasture left to cover.'];
}
const benchLine = (x, B = '') => { const [w, on, p, off, q, , cost] = x.bench, b = B && '</b>'; return `Benched ${B}${esc(on)}${b} (${f2(p)}) for ${B}${esc(off)}${b} (${f2(q)}) in week ${w}${cost ? ', and it cost a win' : ''}`; };
const rivalRec = r => rec({ w: r[1], l: r[2], t: r[3] });
const AW = { best: ['🏆', 'Best lineup'], star: ['⭐', 'Top starter'], sharp: ['🧠', 'Sharpest manager'], rout: ['💥', 'Biggest win'], close: ['😅', 'Closest win'], tough: ['💔', 'Toughest loss'], bench: ['🪑', 'Most points benched'], worst: ['🥶', 'Worst lineup'] };
function wrap() {
  const h = S.H; if (!X.W) return F.empty('The wrap-up didn\'t load', 'Check your connection and reload the page.');
  const i = seen(), x = X.W[i], mine = i === h.mine; if (!x.best) return F.empty('Nothing to wrap up yet', 'Your season so far shows up here once the first week closes.');
  const [title, line] = verdict(i), tile = (ic, name, big, txt) => `<li class="fl-aw"><i aria-hidden="true">${ic}</i><div><small>${name}</small><b>${big}</b><span>${txt}</span></div></li>`, [w, p, o, q] = x.best, r = x.rival;
  return `<div class="card fl-wrap" data-s="--lk:${color(i)}">${mark(i, 96)}<div><small>${h.over ? `The ${h.season} season` : `The ${h.season} season so far`}</small><h2 data-jnno>${nm(i)}</h2><p class="fl-ver"><b>${title}</b> ${line}</p><p class="mute">${rec(x)}, ${f2(x.pf)} points in the regular season, ${F.ord(x.rank)} of ${X.W.length}</p><div class="controls bb-acts nofilt"><button class="btn on" data-flwrap="1"><span class="bi" aria-hidden="true">📣</span>Share the card</button></div></div></div>
    <div class="card"><h2>${mine ? 'Your season' : 'Their season'}</h2><ul class="fl-aws">${tile('🔥', 'Best week', f2(p), `Week ${w}, ${p > q ? 'beating' : p < q ? 'and still lost to' : 'tied with'} ${team(o)}, who had ${f2(q)}`)}
      ${x.bench ? tile('🪑', 'Worst benching', `${f2(x.bench[5])} left behind`, benchLine(x, '<b>')) : tile('🪑', 'Worst benching', 'None', 'Not one bench player outscored the starter ahead of them')}
      ${tile('⚔️', 'Biggest rival', `${mark(r[0])} ${nm(r[0])}`, `${rivalRec(r)} against them${r[4] ? ', rivalry week included' : ''}${x.trophy ? '. Won the rivalry trophy 🏆' : ''}`)}
      ${x.star ? tile('⭐', 'Most valuable player', esc(x.star[0]), `${f2(x.star[1])} points in ${x.star[2]} ${x.star[2] === 1 ? 'start' : 'starts'}`) : ''}
      ${x.smart != null ? tile('🧠', 'Lineup calls', `${x.smart}%`, 'Of the points the best possible lineups would have scored') : ''}</ul></div>
    ${Object.keys(x.awards).length ? `<div class="card"><h2>Weekly awards</h2><ul class="fl-tally">${Object.keys(AW).filter(k => x.awards[k]).map(k => `<li><span aria-hidden="true">${AW[k][0]}</span> ${AW[k][1]} <b>×${x.awards[k]}</b></li>`).join('')}</ul></div>` : ''}`;
}
function shareCard(i) {
  const h = S.H, x = X.W[i], C = F.cardKit, name = plain(i), [title] = verdict(i), [w, p, o, q] = x.best, L = K.league(), look = lookOf(h, i);
  const panels = [['Best week', f2(p), [`Week ${w}, ${p > q ? 'beat' : p < q ? 'lost to' : 'tied'}`, plain(o)]],
    x.bench ? ['Worst benching', f2(x.bench[5]), [`Week ${x.bench[0]}, sat ${F.shortName(x.bench[1])}`, `for ${F.shortName(x.bench[3])}`]] : ['Worst benching', 'None', ['Every bench call', 'was the right one']],
    ['Biggest rival', rivalRec(x.rival), ['Against', plain(x.rival[0])]]];
  return { title: `${name}, ${h.season} season wrap-up`, file: `fumbull-${F.slug(name)}-${h.season}.png`, draw(ctx, logo) {
    C.frame(ctx, logo, `${h.season} season ${h.over ? 'wrap-up' : 'so far'}${L.practice ? ', practice' : ''}`);
    drawBadge(ctx, look, 60, 132, 170); ctx.textAlign = 'left';
    C.fit(ctx, name, 800, 60, C.RUB, 880); ctx.fillStyle = C.SC.cream; ctx.fillText(name, 260, 186);
    const top = `${title}${x.place === 1 ? ' 🏆' : ''}`; C.fit(ctx, top, 700, 34, C.RUB, 880); ctx.fillStyle = C.SC.amberT; ctx.fillText(top, 260, 234);
    const sub = `${rec(x)}, ${F.ord(x.rank)} of ${X.W.length} in ${L.name}`; C.fit(ctx, sub, 600, 24, C.INT, 880, 14); ctx.fillStyle = C.SC.mute; ctx.fillText(sub, 260, 274);
    panels.forEach(([k, big, lines], n) => {
      const x0 = 60 + n * 365; ctx.beginPath(); ctx.roundRect(x0, 328, 350, 160, 16); ctx.fillStyle = C.SC.card; ctx.fill(); ctx.fillStyle = COLORS[look[0]][1]; ctx.fillRect(x0 + 20, 346, 40, 5);
      ctx.font = `700 18px ${C.INT}`; ctx.fillStyle = C.SC.mute; ctx.fillText(k, x0 + 20, 376);
      ctx.font = `800 40px ${C.RUB}`; ctx.fillStyle = C.SC.cream; ctx.fillText(big, x0 + 20, 420);
      lines.forEach((t, m) => { C.fit(ctx, t, 600, 20, C.INT, 310, 12); ctx.fillStyle = C.SC.cream; ctx.fillText(t, x0 + 20, 449 + m * 25); });
    });
    const foot = [x.star && `MVP: ${x.star[0]}, ${f1(x.star[1])} points`, x.awards.best && `${x.awards.best}× best lineup of the week`, x.trophy && 'Won rivalry week'].filter(Boolean).join('   ·   ');
    C.fit(ctx, foot, 700, 22, C.INT, 1080, 14); ctx.fillStyle = C.SC.amberT; ctx.fillText(foot, 60, 530);
  } };
}
const wrapCard = () => S.H.over && S.H.champ != null ? `<div class="card fl-note fl-row"><p><b>${S.H.mine != null ? 'Your season wrap-up is ready.' : 'The season wrap-up is ready.'}</b> Best week, worst benching, biggest rival, and a card to share.</p><a class="btn on" href="${link('wrap')}">See ${S.H.mine != null ? 'yours' : 'it'}</a></div>` : '';

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const b = e.target.closest?.('[data-fllook],[data-flrival],[data-flwrap]'); if (!b || !S.H || !K.here()) return;
  const d = b.dataset; S.msg = '';
  if (d.flwrap) return F.share(shareCard(seen()));
  if (d.flrival != null) return K.send('rival', { to: d.flrival === '' ? null : T(+d.flrival).id }, d.flrival === '' ? 'You took your pick back.' : `You called out ${plain(+d.flrival)}.`);
  const part = d.fllook, any = xs => xs[Math.floor(Math.random() * xs.length)];
  if (part === 'open') { X.code = S.code; X.edit = [...lookOf(S.H, S.H.mine)]; K.redraw(); document.getElementById('fl-look')?.scrollIntoView({ block: 'nearest' }); return; }
  if (part === 'save') { const [main, trim, bull, horn, gear] = X.edit; if (await K.send('look', { main, trim, bull, horn: horn || null, gear: gear || null }, 'Your new look is saved.')) { X.edit = null; K.redraw(); } return; }
  if (part === 'close') X.edit = null;
  else if (part === 'any') { const m = any(Object.keys(COLORS)); X.edit = [m, any(Object.keys(COLORS).filter(k => k !== m)), any(Object.keys(BULLS)), ...[0, 1].map(() => Math.random() < .5 ? null : any(Object.keys(COLORS)))]; }
  else { const n = 'mtbhg'.indexOf(part), was = X.edit[n]; if (n < 2 && X.edit[1 - n] === d.v) X.edit[1 - n] = was; X.edit[n] = d.v || null; } // picking the other one's color swaps them
  K.redraw();
});
document.addEventListener('change', e => { if (e.target.id === 'fl-ws' && S.H) { fresh(); X.see = +e.target.value; K.redraw(); } });
const wrapPick = () => F.select('id="fl-ws"', 'Team', S.H.table.map(r => [r.i, T(r.i).name]), seen());
return { mark, tn, color, lookCard, lookButton, rivals, rivalCard, isRivalry, pairOf, riv, gameOf, wonBy, logLine, needWrap, wrap, wrapPick, wrapCard };
};
}
