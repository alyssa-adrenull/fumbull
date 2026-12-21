/* College trophies and awards (#college-awards): the Heisman back to 1935 and 14 other national awards (Maxwell,
   Walter Camp, Davey O'Brien, Doak Walker, Biletnikoff, Mackey, Outland, Rimington, Bednarik, Nagurski, Butkus,
   Thorpe, Groza, and Ray Guy). One award through the years, or every award in one season, plus the schools with
   the most winners. Winners from this season link to their college player pages, and winners who went on to play
   in the NFL since 1999 link to their NFL career pages.
   Data: data/legacy/cfbawards.json from scripts/build_legacy.py (scripts/facts/cfb_awards.txt). */
{
const F = window.Fumbull, { esc } = F;
let A = null, busy = null;
const load = () => busy ||= F.getJSON('legacy/cfbawards.json').then(d => { A = d || { awards: [], w: [] }; F.route(true); });
const S = { view: 'award', aw: 'heisman', yr: null, pos: 'ALL', q: '' };
const POS = [['ALL', 'Any position'], ['QB', 'Quarterbacks'], ['RB', 'Running backs'], ['WR', 'Receivers and tight ends'], ['OL', 'Offensive line'], ['DL', 'Defensive line'], ['LB', 'Linebackers'], ['DB', 'Defensive backs'], ['KP', 'Kickers and punters']];
const POSG = { QB: ['QB'], RB: ['RB', 'HB', 'FB'], WR: ['WR', 'TE', 'E', 'CB/WR'], OL: ['OT', 'T', 'G', 'C', 'C/LB', 'G/LB'], DL: ['DE', 'DT', 'MG'], LB: ['LB', 'C/LB', 'G/LB'], DB: ['CB', 'S', 'DB', 'CB/WR'], KP: ['K', 'P'] };
const posOk = p => S.pos === 'ALL' || POSG[S.pos].includes(p);
const sel = (key, label, opts, cur) => `<label class="small">${label} <select data-cawsel="${key}">${opts.map(([v, l]) => `<option value="${esc(v)}"${String(cur) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
const school = s => A.schools?.[s] ? `<a href="#college-t-${esc(A.schools[s])}">${esc(s)}</a>` : esc(s);
const year = y => (A.hist || []).includes(y) ? `<a href="#college-history-${y}">${y}</a>` : String(y);
function who(r) {
  const nm = r[6] ? `<a href="#college-p-${esc(r[6])}">${esc(r[2])}</a>` : esc(r[2]);
  return `${nm}${r[5] ? ` <a class="small" href="#c-${esc(r[5])}" title="NFL career">NFL</a>` : ''}`;
}

function view() {
  const q = S.q.trim().toLowerCase();
  const years = [...new Set(A.w.map(r => r[1]))].sort((a, b) => b - a);
  S.yr ||= years[0];
  const hit = r => posOk(r[3]) && (!q || r[2].toLowerCase().includes(q) || r[4].toLowerCase().includes(q));
  let body;
  if (S.view === 'award') {
    const aw = A.awards.find(a => a.id === S.aw) || A.awards[0];
    const rows = A.w.filter(r => r[0] === aw.id && hit(r)).sort((a, b) => b[1] - a[1]);
    const first = Math.min(...A.w.filter(r => r[0] === aw.id).map(r => r[1]));
    const sch = {}; for (const r of A.w) if (r[0] === aw.id) sch[r[4]] = (sch[r[4]] || 0) + 1;
    const top = Object.entries(sch).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10);
    const twice = {}; for (const r of A.w) if (r[0] === aw.id) twice[r[2]] = (twice[r[2]] || 0) + 1;
    body = `<div class="card flush scroll"><h2>${esc(aw.name)} winners <span class="mute small">since ${first}</span></h2><p class="mute small sub">${esc(aw.what)}.</p>
      ${rows.length ? `<table><thead><tr><th class="l stk">Season</th><th class="l">Winner</th><th>Position</th><th class="l">School</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td class="l stk">${year(r[1])}</td><td class="l">${who(r)}${twice[r[2]] > 1 ? ' <span class="pill">Two-time</span>' : ''}</td><td>${esc(r[3])}</td><td class="l">${school(r[4])}</td></tr>`).join('')}</tbody></table>` : `<p class="mute">No ${esc(aw.name)} winner matches.</p>`}</div>
      <div class="card flush scroll"><h2>Most ${esc(aw.name)} winners by school</h2><table><thead><tr><th class="l stk">School</th><th>Winners</th><th class="l">Seasons</th></tr></thead><tbody>
      ${top.map(([s, n]) => `<tr><td class="l stk">${school(s)}</td><td><b>${n}</b></td><td class="l small">${A.w.filter(r => r[0] === aw.id && r[4] === s).map(r => r[1]).sort((a, b) => b - a).join(', ')}</td></tr>`).join('')}</tbody></table></div>`;
  } else {
    const rows = A.awards.map(a => [a, A.w.filter(r => r[0] === a.id && r[1] === +S.yr && hit(r))]).filter(([, rs]) => rs.length);
    body = `<div class="card flush scroll"><h2>Every award, ${esc(S.yr)} season</h2>${rows.length ? `<table><thead><tr><th class="l stk">Award</th><th class="l">Winner</th><th>Position</th><th class="l">School</th></tr></thead><tbody>
      ${rows.map(([a, rs]) => rs.map(r => `<tr><td class="l stk"><button class="linkbtn" data-caw="${esc(a.id)}">${esc(a.name)}</button></td><td class="l">${who(r)}</td><td>${esc(r[3])}</td><td class="l">${school(r[4])}</td></tr>`).join('')).join('')}</tbody></table>` : '<p class="mute">No winners match.</p>'}
      ${(A.hist || []).includes(+S.yr) ? `<p class="note"><a href="#college-history-${esc(S.yr)}">The ${esc(S.yr)} season</a>: standings, bowls, and the champion.</p>` : ''}</div>`;
  }
  // schools with the most of any award, and players who won the most
  const sAll = {}, pAll = {};
  for (const r of A.w) { sAll[r[4]] = (sAll[r[4]] || 0) + 1; const k = r[2] + '|' + r[4]; (pAll[k] ||= new Set()).add(r[0] + r[1]); }
  const topS = Object.entries(sAll).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const topP = Object.entries(pAll).map(([k, s]) => [k, s.size]).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const cur = years[0], heis = A.w.find(r => r[0] === 'heisman' && r[1] === cur);
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#college-history">← College history</a><h1>College trophies and awards</h1>
    <p>Every winner of college football's biggest individual awards: the Heisman Trophy since 1935 and ${A.awards.length - 1} more, from the Maxwell and the Outland to the Biletnikoff and the Butkus.${heis ? ` The ${cur} Heisman went to ${esc(heis[2])} of ${esc(heis[4])}.` : ''}</p>
    <div class="figs"><div class="fig"><b>${A.awards.length}</b><span>Awards</span></div><div class="fig"><b>${A.w.length}</b><span>Winners listed</span></div>${topS[0] ? `<div class="fig"><b>${topS[0][1]}</b><span>Most awards</span><small>${esc(topS[0][0])}</small></div>` : ''}</div></div></section>
  <section class="sec"><div class="wrap stack">
    <div class="controls"><label class="small">Search <input type="search" data-cawq placeholder="Player or school" value="${esc(S.q)}" autocomplete="off"></label>
      ${F.seg('cawview', [['award', 'One award'], ['year', 'One season']], S.view, 'Show')}
      ${S.view === 'award' ? sel('aw', 'Award', A.awards.map(a => [a.id, a.name]), S.aw) : sel('yr', 'Season', years.map(y => [y, y]), S.yr)}
      ${sel('pos', 'Position', POS, S.pos)}</div>
    ${body}
    <div class="grid2"><div class="card flush scroll"><h2>Schools with the most awards</h2><table><thead><tr><th class="l stk">School</th><th>Awards</th></tr></thead><tbody>${topS.map(([s, n]) => `<tr><td class="l stk">${school(s)}</td><td><b>${n}</b></td></tr>`).join('')}</tbody></table><p class="note">All ${A.awards.length} awards counted together.</p></div>
      <div class="card flush scroll"><h2>Most awards by one player</h2><table><thead><tr><th class="l stk">Player</th><th class="l">School</th><th>Awards</th></tr></thead><tbody>${topP.map(([k, n]) => { const [p, s] = k.split('|'); return `<tr><td class="l stk">${esc(p)}</td><td class="l">${school(s)}</td><td><b>${n}</b></td></tr>`; }).join('')}</tbody></table><p class="note">Each award in each season counts once.</p></div></div>
    <p class="note">Winners compiled by Fumbull from each award's published list of winners. Seasons are the football season (the Heisman for the 2026 season was given in December 2026). Before 1981 the Davey O'Brien went to the best player in the Southwest; since then, to the best quarterback. Reggie Bush's 2005 Heisman was vacated in 2010 and given back in 2024. Fumbull isn't connected with any of these awards. "NFL" links open the player's NFL career page.</p>
  </div></section>`;
}

const guard = fn => h => A ? fn(h) : F.loadingHTML('Loading college awards…');
F.pages.push({ id: 'college-awards', match: h => h === 'college-awards', nav: 'college-history', need: () => A ? null : load(), view: guard(view) });
document.addEventListener('change', e => { const k = e.target.dataset?.cawsel; if (!k) return; S[k] = e.target.value; F.route(true); });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-cawview],[data-caw]'); if (!b) return;
  if (b.dataset.cawview) S.view = b.dataset.cawview;
  if (b.dataset.caw) { S.view = 'award'; S.aw = b.dataset.caw; }
  F.route(true);
});
document.addEventListener('input', e => {
  if (e.target.dataset?.cawq === undefined) return;
  const p = e.target.selectionStart; S.q = e.target.value; F.route(true);
  const el = document.querySelector('[data-cawq]'); if (el) { el.focus(); try { el.setSelectionRange(p, p); } catch {} }
});
F.search.push(q => /heisman|maxwell|outland|biletnikoff|butkus|thorpe|groza|nagurski|bednarik|doak|o.brien|mackey|rimington|ray guy|walter camp|trophy|award/.test(q)
  ? [{ href: '#college-awards', l: 'College trophies and awards', s: 'Heisman, Maxwell, Outland, and more, every winner' }] : []);
}
