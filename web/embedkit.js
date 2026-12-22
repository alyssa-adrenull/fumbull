/* Embed builder (#embed, #embed?p=<id> / ?t=<team> / ?g=<game id>): pick a player, team, or game, see the
   card and copy the iframe code for a blog or site. The cards themselves are web/embed/. Player pages,
   team pages and game centres link here with an "Embed" button. */
{
const F = window.Fumbull, esc = (...a) => F.esc(...a);
const H = { p: 250, t: 232, g: 190 }, S = { theme: '' };
const parse = () => { const u = new URLSearchParams(location.hash.split('?')[1] || ''); for (const k of ['p', 't', 'g']) if (u.get(k)) return [k, u.get(k)]; return ['p', '']; };
const src = (k, v) => `https://fumbull.com/embed/?${k}=${encodeURIComponent(v)}${S.theme ? '&theme=' + S.theme : ''}${k === 'p' && F.fmt !== 'ppr' && F.fmt !== 'custom' ? '&fmt=' + F.fmt : ''}`;
const label = (k, v) => k === 'p' ? F.D.P[v]?.name : k === 't' ? F.D.T[v]?.name : (([, , a, h]) => a && `${a} at ${h}`)(v.split('_'));
const code = (k, v) => `<iframe src="${src(k, v)}" width="380" height="${H[k]}" style="border:0;max-width:100%" loading="lazy" title="${label(k, v) || 'Fumbull'} on Fumbull"></iframe>`; // csp-ok: shown as text to copy, not live markup

function view() {
  const D = F.D, [k, v] = parse(), ok = !!v && !!label(k, v);
  const wk = F.curWk(), games = F.allGames().filter(g => g.wk === wk || g.wk === D.meta.lastWeek).sort((a, b) => b.wk - a.wk || a.date.localeCompare(b.date));
  const pl = D.players.filter(p => p.wk.length).sort((a, b) => b.tot - a.tot);
  return `<section class="hero ink"><div class="wrap"><h1>Embed a Fumbull card</h1><p>Put a live player, team, or score card on your blog or site. Pick one, then copy the code. Cards update on their own with every refresh, and scores update live during games.</p></div></section>
  <section class="sec"><div class="wrap grid2">
    <div class="card"><h2>Pick a card</h2>
      <label class="emb-l">Player <input list="emb-pl" data-emb="p" placeholder="Type a name" value="${k === 'p' && ok ? esc(F.D.P[v].name) : ''}" autocomplete="off"></label>
      <datalist id="emb-pl">${pl.map(p => `<option value="${esc(p.name)}">${esc(p.pos)} ${esc(p.team)}</option>`).join('')}</datalist>
      <label class="emb-l">Team <select data-emb="t"><option value="">Pick a team…</option>${[...D.teams].sort((a, b) => a.name.localeCompare(b.name)).map(t => `<option value="${t.id}" ${k === 't' && v === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
      <label class="emb-l">Game <select data-emb="g"><option value="">Pick a game…</option>${games.map(g => `<option value="${g.gid}" ${k === 'g' && v === g.gid ? 'selected' : ''}>${F.wkName(g.wk, 1)}: ${esc(g.awayT)} at ${esc(g.homeT)}</option>`).join('')}</select></label>
      <label class="emb-l">Colours <select data-emb-theme><option value="" ${!S.theme ? 'selected' : ''}>Match the reader's device</option><option value="light" ${S.theme === 'light' ? 'selected' : ''}>Always light</option><option value="dark" ${S.theme === 'dark' ? 'selected' : ''}>Always dark</option></select></label>
      <p class="note">Player cards use ${F.fmt === 'custom' ? 'PPR' : F.FMT[F.fmt]} scoring (change it with Scoring at the top). Free to use on any site; please keep the Fumbull link on the card.</p></div>
    <div class="card"><h2>${ok ? esc(label(k, v)) : 'Preview'}</h2>${ok ? `<iframe class="emb-prev" src="${src(k, v).replace('https://fumbull.com', '')}" width="380" height="${H[k]}" title="Card preview"></iframe>
      <label class="emb-l">Code to paste<textarea readonly rows="4" data-emb-code>${esc(code(k, v))}</textarea></label>
      <div class="acts"><button class="btn on" data-emb-copy>Copy code</button><a class="btn" href="${src(k, v).replace('https://fumbull.com', '')}" target="_blank" rel="noopener">Open card</a></div><p class="note" role="status" data-emb-st></p>`
      : '<p class="mute">Pick a player, team, or game to see the card here.</p>'}</div>
  </div></section>`;
}
const go = (k, v) => { history.replaceState(null, '', v ? `#embed?${k}=${encodeURIComponent(v)}` : '#embed'); F.route(true); };
document.addEventListener('change', e => {
  if (!location.hash.startsWith('#embed')) return;
  const t = e.target;
  if (t.matches('[data-emb-theme]')) { S.theme = t.value; F.route(true); return; }
  if (!t.matches('[data-emb]')) return;
  const k = t.dataset.emb;
  if (k === 'p') { const n = t.value.trim().toLowerCase(), p = F.D.players.filter(x => x.name.toLowerCase() === n).sort((a, b) => b.tot - a.tot)[0]; if (p) go('p', p.id); }
  else go(k, t.value);
});
document.addEventListener('click', async e => {
  if (!e.target.closest('[data-emb-copy]')) return;
  const ta = document.querySelector('[data-emb-code]'), st = document.querySelector('[data-emb-st]');
  try { await navigator.clipboard.writeText(ta.value); st.textContent = 'Copied. Paste it into your page\'s HTML.'; } catch { ta.select(); st.textContent = 'Select the code and copy it.'; }
});
// "Embed" buttons on player pages, team pages, and game centres
const btn = (k, v) => `<a class="btn" href="#embed?${k}=${encodeURIComponent(v)}"><span class="bi" aria-hidden="true">&lt;/&gt;</span>Embed</a>`;
F.embedBtn = btn;
(F.slots.teamActs ||= []).push((t, on) => on === 'now' ? btn('t', t.id) : '');
(F.slots.playerActs ||= []).push(p => F.D.P[p.id] ? btn('p', p.id) : '');
(F.slots.gameActs ||= []).push(gid => btn('g', gid));
F.pages.push({ id: 'embed', match: h => h === 'embed', nav: 'home', view });
F.search.push(q => /embed|widget|iframe|blog/.test(q) ? [{ href: '#embed', l: 'Embed a Fumbull card', s: 'Player, team, and score cards for your site' }] : []);
}
