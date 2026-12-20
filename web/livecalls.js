/* "Game calls" on live game pages ('gameLive' slot): the referee and crew working the game, with the crew's flag rate
   this season (data/refs.json), each head coach (data/coaches.json) and the live team numbers that show their calls
   and the officials': penalties, third and fourth downs, red zone trips, and time of possession.
   Live data from data/live.json: "ts" (BALLDONTLIE team stats, ALL-STAR plan) and "off" (the crew, from ESPN's public
   game summary, read once per game by the server). Shows whatever it has; nothing when it has none of it. */
{
const F = window.Fumbull, { esc } = F;
let R = null, C = null, busy = null;
const slug = n => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const load = () => busy ||= Promise.all([F.getJSON('refs.json'), F.getJSON('coaches.json')]).then(([r, c]) => { R = r; C = c; F.route(true); });
const coach = t => { const n = C && Object.keys(C.c || {}).find(k => C.c[k].cur === t); return n ? `<a href="#coach-${slug(n)}">${esc(n)}</a>` : '–'; };
const eff = v => v == null ? '–' : String(v).replace('-', ' of ');

function card(gid, L, A, H) {
  if (!R && !C) load();
  const ts = L.ts || {}, a = ts[A], h = ts[H], offs = L.off || [];
  if (!a && !h && !offs.length) return '';
  const ref = offs.find(o => /^referee$/i.test(o[0]))?.[1];
  const rs = ref && R?.refs?.[ref]?.s?.[R.cur], lg = R?.lg?.[R.cur];
  const rate = rs?.g ? `${F.f1(rs.fl / rs.g)} flags a game this season${lg?.g ? ` (league ${F.f1(lg.fl / lg.g)})` : ''}` : '';
  const row = (l, f, tip) => `<tr><td class="l">${l}${tip ? ` <span class="mute small">${tip}</span>` : ''}</td><td>${f(a, A)}</td><td>${f(h, H)}</td></tr>`;
  const v = k => s => s?.[k] ?? '–';
  const teamRows = a || h ? [
    row('Head coach', (s, t) => coach(t)),
    row('Penalties', s => s ? `${s.pen ?? 0} for ${s.peny ?? 0} yds` : '–', 'flags against'),
    row('3rd down', s => eff(s?.d3)), row('4th down', s => eff(s?.d4), 'went for it'),
    row('Red zone', s => s?.rza != null ? `${s.rzs ?? 0} of ${s.rza} scored` : '–'),
    row('Time of possession', v('top')), row('Total yards', v('yds')), row('Turnovers', v('tov')),
  ].join('') : '';
  return `<section class="sec"><div class="wrap"><div class="card flush scroll gc-card"><h2>Game calls</h2>
    ${ref ? `<p class="gc-ref"><span aria-hidden="true">🦓</span> Referee: ${R?.refs?.[ref] ? `<a href="#ref-${slug(ref)}">${esc(ref)}</a>` : esc(ref)}${rate ? ` <span class="mute small">· ${esc(rate)}</span>` : ''}</p>` : ''}
    ${teamRows ? `<table><thead><tr><th class="l"></th><th>${F.tLink ? F.tLink(A) : esc(A)}</th><th>${F.tLink ? F.tLink(H) : esc(H)}</th></tr></thead><tbody>${teamRows}</tbody></table>` : ''}
    ${offs.length > 1 ? `<details class="gc-crew"><summary>Full crew</summary><ul>${offs.map(o => `<li><span class="mute">${esc(o[0])}</span> ${esc(o[1])}</li>`).join('')}</ul></details>` : ''}
    <p class="note">Live team numbers from BALLDONTLIE and the crew from ESPN's public game summary, updated every 15 seconds. Crew flag rates count accepted penalties, from nflverse. <a href="#refs">Referee crew stats</a> · <a href="#coaches">Head coaches</a>.</p></div></div></section>`;
}
(F.slots.gameLive ||= []).push(card);
}
