/* Shared by the pages that put a player on the field: passing.js (#passing), runlanes.js (#runlanes), targetmap.js (#targetmap), kick.js (#kick), and matchup.js (#matchup).
   F.field has the small helpers, the links between the five pages, zones (the 18 throwing zones past the line), and page(), which wires up a page's dropdowns, sortable headers, and player buttons:
     data-fsel="<setting>" on a select changes that setting in the address, data-fid="<player>" opens a player, data-fsort="<column>" sorts the last table. */
{
const F = window.Fumbull, { esc } = F, q = F.hashQ, busy = {};
const PAGES = [['passing', '🎯', 'Quarterbacks'], ['runlanes', '🏃', 'Runners'], ['targetmap', '🙌', 'Receivers'], ['kick', '🥅', 'Kickers'], ['matchup', '🛡️', 'QB vs. defense']];
const P1 = v => v == null ? '–' : v > 0 && v < 0.095 ? (v * 100).toFixed(1) + '%' : Math.round(v * 100) + '%';
const th = (attr, on, d, k, l, tip = '', c = '') => `<th${c}><button class="tdsort${on === k ? ' on' + (d > 0 ? ' up' : '') : ''}" ${attr}="${k}"${tip ? ` data-tip="${esc(tip)}"` : ''}>${l}</button></th>`;
// The 18 zones a pass can go to, numbered from short to long and left, middle, right in each, on a field that starts BACK yards behind the line and
// shows LONG yards. The offense attacks right, or up on phones. put() turns yards past the line and yards from the left sideline into the drawing.
const WIDE = 160 / 3, BACK = 12, LONG = 68, DIST = ['Behind the line', '0 to 10 yards', '11 to 20 yards', '21 to 30 yards', '31 to 40 yards', '41 or more yards'], SIDE = ['left', 'middle', 'right'];
const geo = () => innerWidth < 640 ? { W: 360, H: 480, up: true, k: 480 / LONG, kx: 360 / WIDE } : { W: 960, H: 420, up: false, k: 960 / LONG, kx: 420 / WIDE };
const put = (g, s, x) => g.up ? [x * g.kx, (LONG - BACK - s) * g.k] : [(s + BACK) * g.k, x * g.kx];
const zones = { DIST, geo, put, EDGE: [[-5, 0], [0, 10.5], [10.5, 20.5], [20.5, 30.5], [30.5, 40.5], [40.5, 55]], // where each distance is drawn
  name: z => `${DIST[z / 3 | 0]}, ${SIDE[z % 3]}`,
  bands: a => DIST.map((_, b) => a.slice(b * 3, b * 3 + 3).reduce(field.add)),
  box: (g, s0, s1, x0, x1) => { const [a, b] = put(g, s0, x0), [c, d] = put(g, s1, x1); return `x="${Math.min(a, c).toFixed(1)}" y="${Math.min(b, d).toFixed(1)}" width="${Math.abs(a - c).toFixed(1)}" height="${Math.abs(b - d).toFixed(1)}"`; },
  line: (g, s, c) => { const [a, b] = put(g, s, 0), [x, y] = put(g, s, WIDE); return `<line class="${c}" x1="${a}" y1="${b}" x2="${x}" y2="${y}"/>`; },
  marks: g => [10, 20, 30, 40, 50].map(s => { const [a, b] = put(g, s, 0); return `<text class="yn" x="${g.up ? g.W - 4 : a + 4}" y="${g.up ? b - 3 : g.H - 5}"${g.up ? ' text-anchor="end"' : ''}>+${s}</text>`; }).join(''),
  // the zone an arrow key moves to, or null for any other key
  arrow: (key, z) => { const up = geo().up, m = { ArrowRight: up ? [0, 1] : [1, 0], ArrowLeft: up ? [0, -1] : [-1, 0], ArrowUp: up ? [1, 0] : [0, -1], ArrowDown: up ? [-1, 0] : [0, 1] }[key];
    return m ? Math.max(0, Math.min(5, (z / 3 | 0) + m[0])) * 3 + Math.max(0, Math.min(2, z % 3 + m[1])) : null; } };
const field = F.field = {
  WIDE, zones, DOWN: ['1st down', '2nd down', '3rd down', '4th down'],
  total: a => a.reduce((s, x) => s + x, 0),
  named: (keys, row) => Object.fromEntries(keys.map((k, i) => [k, row[i]])),
  add: (a, b) => Object.fromEntries(Object.keys(b).map(k => [k, (a[k] || 0) + b[k]])),
  pc: (a, b) => b ? Math.round(a / b * 100) + '%' : '–', of: (a, b) => `${F.n0(a)} of ${F.n0(b)}`, P1, th,
  small: () => innerWidth < 640,
  stat: (l, v, s = '') => `<div class="tdsplit"><span>${l}</span><b>${v}</b><small class="mute">${s}</small></div>`,
  // a table cell's color: teal above the league, orange below, strongest at `full` away from it
  tint: (diff, full) => { const s = Math.min(1, Math.abs(diff) / full) * 42; return s < 4 ? '' : ` data-s="background-color:color-mix(in srgb, var(${diff > 0 ? '--c0' : '--c1'}) ${s.toFixed(0)}%, transparent)"`; },
  // under each page's heading: the player's own page, then the other fields
  links: (here, id, page) => `<div class="acts mt">${id && (F.D.P[id] || page) ? `<a class="btn" href="#${F.D.P[id] ? 'p' : 'c'}-${esc(id)}">Player page</a>` : ''}${PAGES.filter(p => p[0] !== here).map(([k, ic, l]) => `<a class="btn" href="#${k}"><span class="bi" aria-hidden="true">${ic}</span>${l}</a>`).join('')}</div>`,
  // a player's name after the first one, without Jr. or III
  last: n => n.replace(/ (Jr\.|Sr\.|I{2,3}|IV|V)$/, '').split(' ').pop(),
  // `size` characters at a time from a season's packed plays; n(i, k) reads k base-36 characters
  unpack: (s, size, f) => { const out = []; for (let i = 0; i < s.p.length; i += size) { const c = s.p.substr(i, size), n = (at, k = 1) => parseInt(c.substr(at, k), 36), [wk, tm, opp] = s.g[n(0)]; out.push({ wk, tm, opp, ...f(n, c) }); } return out; },
  bar: parts => `<div class="pbar" role="img" aria-label="${esc(parts.map(p => `${p[0]} ${P1(p[1])}`).join(', '))}">${parts.map(p => `<i class="${p[2]}" data-s="flex:${p[1].toFixed(4)}" data-tip="${esc(`${p[0]}: ${P1(p[1])}`)}"></i>`).join('')}</div>
    <ul class="pkey">${parts.map(p => `<li><i class="${p[2]}"></i>${p[0]} <b>${P1(p[1])}</b></li>`).join('')}</ul>`,

  /* One page. id: its address; dir: its folder in data/, and sub: where the players' own files are in it; reset: {setting: [other settings to clear when it changes]}; first: the last table's opening sort;
     pos and since: who the "Type a name" box offers. Loads <year>.json into Y and <sub>/<id>.json into ME. */
  page({ id, dir, sub = 'p', title, first, pos, since, need, view, unpack, reset = {} }) {
    const S = { sort: first, dir: -1 }, Y = {}, ME = {};
    const once = (k, f) => busy[id + k] ||= f();
    const loadY = y => once('y' + y, () => F.getJSON(`${dir}/${y}.json`).then(d => { Y[y] = d || null; }));
    const loadP = p => once('p' + p, () => F.getJSON(`${dir}/${sub}/${p}.json`).then(d => { ME[p] = d ? { ...d, years: Object.keys(d.s).map(Number).sort((a, b) => b - a), t: Object.entries(d.s).flatMap(([y, s]) => unpack(s, +y, d)) } : null; }));
    const here = () => F.page() === id;
    const go = o => { history.replaceState(null, '', F.hashWith(id, o)); F.route(true); };
    const open = p => { history.pushState(null, '', F.hashWith(id, { p, ...Object.fromEntries((reset.p || []).map(k => [k, ''])) })); F.route(); };
    F.pages.push({ id, match: h => h.split('?')[0] === id, nav: 'stats', view, need: () => {
      const p = q().get('p'); if (p && /^[\w-]+$/.test(p) && ME[p] === undefined) return loadP(p).then(() => need());
      return need();
    } });
    document.addEventListener('change', e => { const k = e.target.dataset?.fsel; if (k && here()) k === 'p' ? open(e.target.value) : go({ [k]: e.target.value, ...Object.fromEntries((reset[k] || []).map(x => [x, ''])) }); });
    document.addEventListener('click', e => {
      if (!here()) return;
      const p = e.target.closest('[data-fid]'), s = e.target.closest('[data-fsort]');
      if (p) open(p.dataset.fid);
      else if (s) { const k = s.dataset.fsort; S.dir = S.sort === k ? -S.dir : k === 'name' ? 1 : -1; S.sort = k; F.route(true); }
    });
    let idx = null;
    F.playerPicker({ is: el => el.id === id + '-in', list: id + '-names', idx: () => idx, load: () => once('idx', () => F.careerIndex().then(d => { idx = d.players; }).catch(() => { idx = []; })), ok: (ps, y) => pos.includes(ps) && y >= since, pick: open });
    const select = (k, label, opts, cur) => `<label class="small">${label} <select data-fsel="${k}">${opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
    return { S, Y, ME, loadY, loadP, here, go, once, select,
      // the player dropdown (this season's list, with the player open now added when he's not on it) and the box for anyone else
      who: (label, list, me) => select('p', label, [['', 'League average'], ...(me && !list.some(o => o[0] === me.id) ? [[me.id, me.name]] : []), ...list], me ? me.id : '')
        + `<label class="small">Any since ${since} <input list="${id}-names" id="${id}-in" placeholder="Type a name" autocomplete="off"></label><datalist id="${id}-names"></datalist>`,
      head: (k, l, tip, c) => th('data-fsort', S.sort, S.dir, k, l, tip, c),
      // rows sorted by a header: get(row, column) gives the value, names go A to Z first, and missing values stay last
      sorted: (rows, get) => rows.sort((a, b) => { const u = get(a, S.sort), v = get(b, S.sort); return u == null ? 1 : v == null ? -1 : (typeof u === 'string' ? u.localeCompare(v) : u - v) * S.dir; }),
      // the season dropdown's value: one the player has, or 'all'
      season: have => { const y = q().get('y'); return y === 'all' ? 'all' : have.includes(+y) ? +y : have[0]; },
      // redraws only the field card (#fb), so the page doesn't jump and the keyboard keeps its place on the field
      repaint(o, body) {
        if (o) history.replaceState(null, '', F.hashWith(id, o));
        const el = document.getElementById('fb'); if (!el) return;
        const key = el.contains(document.activeElement) && document.activeElement.id === 'ff', shut = [...el.querySelectorAll('details')].map(d => d.open);
        el.innerHTML = body(); el.querySelectorAll('details').forEach((d, i) => { d.open = !!shut[i]; });
        if (key) document.getElementById('ff').focus({ preventScroll: true });
      },
      // the card on a player's page, once his plays are in
      card(p, body) {
        if (ME[p] === undefined) { loadP(p).then(() => { if (ME[p] && F.onPlayer(p)) F.reroute(); }); return ''; }
        const m = ME[p]; if (!m) return '';
        const now = F.D?.P?.[p] && m.years.includes(F.D.meta.season) ? F.D.meta.season : 0;
        return `<div class="card"><div class="head"><h2>${title}</h2><a class="more" href="#${id}?p=${esc(p)}${now ? '' : '&y=all'}">Put him on the field</a></div>${body(now ? m.t.filter(t => t.y === now) : m.t, now ? 'this regular season' : `regular seasons since ${since}`, m)}</div>`;
      } };
  },
  // cards on player pages: active players say their position, and the career index knows everyone else's
  cards(pos, card) {
    (F.slots.player ||= []).push(p => pos.includes(p.pos) ? card(p.id) : '');
    const at = {}; let got = null;
    (F.slots.career ||= []).push(id => {
      if (F.D?.P?.[id]) return '';
      if (!got) { F.careerIndex().then(d => { for (const r of d.players) if (r[4] >= 1999) at[r[0]] = r[2]; got = at; if (pos.includes(at[id]) && F.onPlayer(id)) F.reroute(); }).catch(() => {}); return ''; }
      return pos.includes(at[id]) ? card(id) : '';
    });
  }
};
}
