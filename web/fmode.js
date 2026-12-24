/* Fantasy league settings shared by the fantasy pages: Redraft vs Dynasty switch (#fantasy, #draft vs #dynasty)
   and the Superflex toggle (a second QB-eligible starting spot), saved in this browser as fumbull.sf.
   Superflex deepens the QB replacement level, so QBs gain value in the draft kit, dynasty values, and trade charts.
   A Sleeper league with a SUPER_FLEX spot switches it on the first time it loads. */
{
const F = window.Fumbull;
// A trade opened from a league uses that league's setting until you leave the calculator (tradeRead() in app.js)
let lent = null;
F.lendSf = on => { lent = on; };
F.sf = () => lent ?? F.store.get('sf', false) === true;
F.setSf = on => { lent = null; F.store.set('sf', !!on); F.route(true); };
F.modeBar = cur => `<div class="fmode"><div class="seg fmode-seg" role="group" aria-label="League type">${[['redraft', 'Redraft', '#fantasy'], ['dynasty', 'Dynasty', '#dynasty']].map(([k, l, h]) => `<a href="${h}" class="${k === cur ? 'on' : ''}"${k === cur ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</div>
  <span class="sv-tipw"><button class="btn sm fmode-sf${F.sf() ? ' on' : ''}" data-sftoggle aria-pressed="${F.sf()}" aria-describedby="sf-tip">${F.sf() ? '✓ ' : ''}Superflex</button><span class="sv-tip" id="sf-tip" role="tooltip">Superflex leagues have an extra starting spot that can be filled by a quarterback (or a RB, WR, or TE). Since QBs score the most, they're worth a lot more. Turn this on to value QBs that way in rankings, dynasty values, and the trade calculator.</span></span></div>`;
document.addEventListener('click', e => { if (e.target.closest('[data-sftoggle]')) F.setSf(!F.sf()); });
// A Sleeper league that starts a SUPER_FLEX sets the toggle once (the user can still turn it off).
F.sfFromLeague = lg => { if (lg?.roster_positions?.includes('SUPER_FLEX') && F.store.get('sfAuto', '') !== lg.league_id) { F.store.set('sfAuto', lg.league_id); F.store.set('sf', true); } };
}
