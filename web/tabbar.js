/* Phone bottom menu: a thumb-friendly tab bar (Home, Games, Players, Fantasy, More) shown under 700px.
   "More" opens a sheet with every other section and tool. Works in the app (hash routes) and on the
   pre-rendered pages (links go back into the app at /#...). Shown only by CSS at phone widths.
   Fumbull Fantasy brings its own tabs, which follow the league you're in (fantasy.js: F.fantasyTabs, and a fumbull:tabs event). */
(() => {
  if (document.querySelector('.tabbar')) return;
  const inApp = !!window.Fumbull;
  const pre = inApp ? '' : '/';
  const I = {
    home: '<path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    games: '<rect x="3" y="5" width="18" height="15" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 10h18M8 3v4M16 3v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    players: '<circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    fantasy: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3M12 14v4M8 21h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    team: '<path d="M8 4l4 2 4-2 5 4-3 4-2-1v9H8v-9l-2 1-3-4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    sunday: '<rect x="3" y="4" width="18" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 21h8M10.5 8v5l4-2.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    user: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="10" r="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M6.5 19c.8-2.6 3-4 5.5-4s4.7 1.4 5.5 4" fill="none" stroke="currentColor" stroke-width="2"/>',
    more: '<circle cx="5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="19" cy="12" r="2" fill="currentColor"/>'
  };
  // NFL tabs, and Fumbull College's (league.js switches between the two and says so with a fumbull:league event).
  // Entries are [route, label, icon]; the icon defaults to the route.
  const TABS = { nfl: [['home', 'Home'], ['games', 'Games'], ['players', 'Players'], ['fantasy', 'Fantasy']],
    cfb: [['college', 'Home', 'home'], ['college-scores', 'Games', 'games'], ['college-players', 'Players', 'players'], ['college-teams', 'Teams', 'shield']] };
  const HELP = ['Help', [['digest', 'Weekly digest'], ['install', 'Install the app'], ['embed', 'Embed a card'], ['glossary', 'Stat glossary'], ['a11y', 'Display settings'], ['support', 'Support Fumbull']]];
  const CFB_MORE = [['Fumbull College', [['college-leaders', 'Stats'], ['college-compare', 'Compare'], ['college-picks', 'Picks'], ['college-history', 'History'], ['college-awards', 'Awards'], ['college-numbers', 'Jersey numbers'], ['college-recruiting', 'Recruiting'], ['college-playoff', 'Playoff bracket'], ['college-standings', 'Standings']]],
    ['Switch', [['home', 'Fumbull NFL']]], ['You', [['account', 'Log in or your account'], ['notifications', 'Notifications']]], HELP];
  const MORE = [
    ['Play', [['minigames', 'Mini games'], ['trivia', 'Daily trivia'], ['pickem', 'Pick\'em contest'], ['predict-standings', 'Predict the standings'], ['bracket', 'Playoff bracket challenge'], ['playoff-fantasy', 'Playoff fantasy'], ['bingo', 'Football bingo'], ['squares', 'Super Bowl squares'], ['props', 'Super Bowl prop sheet']]],
    ['You', [['account', 'Log in or your account'], ['notifications', 'Notifications']]],
    ['Sections', [['teams', 'Teams'], ['stats', 'Stats'], ['compare', 'Compare'], ['picks', 'Picks'], ['history', 'History'], ['college', 'Fumbull College']]],
    ['History', [['hof', 'Hall of Fame'], ['superbowls', 'Super Bowls'], ['scorigami', 'Scorigami'], ['franchises', 'Franchise timelines'], ['rivalries', 'Rivalries'], ['coaches', 'Head coaches']]],
    ['Teams and games', [['redzone', 'Red Zone (live)'], ['playoffs', 'Playoff odds'], ['oddstracker', 'Odds by week'], ['whatif', 'What if? simulator'], ['clinch', 'Clinch tracker'], ['h2h', 'Head-to-head'], ['rivalries', 'Rivalries'], ['fourth', 'Fourth down grades'], ['refs', 'Referee crews'], ['tendencies', 'Play-calling'], ['analytics', 'Advanced analytics'], ['passing', 'Passing by distance'], ['runlanes', 'Run lanes'], ['targetmap', 'Receiver target map'], ['kick', 'Kick from anywhere'], ['matchup', 'QB vs. defense matchups'], ['special', 'Special teams'], ['twins', 'Season twins'], ['defense', 'Defense deep dive'], ['needs', 'Offseason needs'], ['offseason', 'Offseason hub'], ['pickvalue', 'Draft pick values'], ['weather', 'Weather and venue'], ['stadiums', 'Stadium guide'], ['recap', 'Weekly recap']]],
    ['Players', [['news', 'Player news'], ['trends', 'Trends'], ['careers', 'Compare careers'], ['rookies', 'Rookie tracker'], ['awards', 'Awards race'], ['milestones', 'Records watch'], ['yir', 'Year in review']]],
    ['Fantasy tools', [['scoreboard', 'Live scoreboard'], ['power', 'Power rankings'], ['leaguehistory', 'League history'], ['waiver', 'Waiver assistant'], ['playbook', 'Season Playbook'], ['trade', 'Trade calculator'], ['planner', 'Playoff planner'], ['scoring', 'Custom scoring'], ['draft', 'Draft kit'], ['mockdraft', 'Mock draft'], ['bestball', 'Leagues'], ['dynasty', 'Dynasty']]],
    HELP
  ];
  const svg = k => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${I[k]}</svg>`;
  const bar = document.createElement('nav');
  bar.className = 'tabbar'; bar.setAttribute('aria-label', 'Main sections');
  const sheet = document.createElement('dialog');
  sheet.id = 'tb-sheet'; sheet.className = 'tb-sheet'; sheet.setAttribute('aria-label', 'All sections');
  let more;
  const own = window.Fumbull?.fantasyTabs;
  function build(lg) {
    const T = own?.();
    bar.innerHTML = (T?.tabs || TABS[lg]).map(([k, t, ic]) => `<a href="${pre}#${k}" data-tab="${k}">${svg(ic || k)}<span>${t}</span></a>`).join('')
      + `<button type="button" class="tb-more" aria-haspopup="dialog" aria-controls="tb-sheet" aria-expanded="false">${svg('more')}<span>More</span></button>`;
    sheet.innerHTML = `<div class="tb-head"><b>${T ? T.title : lg === 'cfb' ? 'All of Fumbull College' : 'All of Fumbull'}</b><button type="button" class="tb-x" aria-label="Close">✕</button></div>`
      + (T?.more || (lg === 'cfb' ? CFB_MORE : MORE)).map(([h, ls], i) => `<details class="tb-g"${i < 3 ? ' open' : ''}><summary><h2>${h}</h2><span class="tb-n">${ls.length}</span></summary><div class="tb-grid">${ls.map(([k, t]) => `<a href="${/^https:/.test(k) ? k : `${pre}#${k}`}" data-more="${k}"${k === 'a11y' ? ' data-a11y role="button"' : ''}>${t}</a>`).join('')}</div></details>`).join('');
    more = bar.querySelector('.tb-more');
    more.addEventListener('click', () => { sheet.showModal(); more.setAttribute('aria-expanded', 'true'); });
    sheet.querySelector('.tb-x').addEventListener('click', close);
  }
  build(document.documentElement.dataset.league === 'cfb' ? 'cfb' : 'nfl');
  addEventListener('fumbull:league', e => { close(); build(e.detail); mark(); });
  if (own) addEventListener('fumbull:tabs', () => { if (!sheet.open) { build('nfl'); mark(); } });
  document.body.append(bar, sheet);
  document.body.classList.add('has-tabbar');
  function close() { if (sheet.open) sheet.close(); }
  sheet.addEventListener('close', () => more.setAttribute('aria-expanded', 'false'));
  sheet.addEventListener('click', e => { if (e.target === sheet || e.target.closest('a')) close(); });

  // Which tab is current. In the app, the router marks [data-nav] links; we mirror that and light up More otherwise.
  const path = location.pathname;
  const staticNav = /^\/players?\//.test(path) ? 'players' : /^\/recap\//.test(path) ? 'games' : '';
  function mark() {
    const full = (location.hash.slice(1) || 'home').split('?')[0], h = /^college/.test(full) ? full : full.split('-')[0];
    const cur = own ? full : inApp ? (document.querySelector('.nav a.on')?.dataset.nav || h) : staticNav;
    let hit = false;
    bar.querySelectorAll('[data-tab]').forEach(a => {
      const on = a.dataset.tab === cur; hit ||= on;
      a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
    });
    more.classList.toggle('on', !hit);
    sheet.querySelectorAll('[data-more]').forEach(a => a.classList.toggle('on', a.dataset.more === cur || !own && a.dataset.more === h));
  }
  mark();
  addEventListener('hashchange', () => { close(); setTimeout(mark, 0); });

  // Phones: the site header slides up out of the way while scrolling down and comes back on any scroll up
  // (CSS in app.css under .hdr-up). It stays put near the top of the page, while the search box is in use,
  // and when the header isn't sticky (phones held sideways).
  const hdr = document.querySelector('.top'), PH = matchMedia('(max-width:700px)'), root = document.documentElement;
  if (hdr) {
    let lastY = scrollY, raf = 0;
    const show = () => root.classList.remove('hdr-up');
    const busy = () => hdr.contains(document.activeElement) || !document.getElementById('sresults')?.hidden && document.getElementById('sresults');
    const tick = () => {
      raf = 0;
      const y = Math.max(0, scrollY), d = y - lastY;
      if (!PH.matches || y < hdr.offsetHeight || busy() || getComputedStyle(hdr).position !== 'sticky') { show(); lastY = y; return; }
      if (root.classList.contains('typing')) { lastY = y; return; } // the box being typed in sits at the top (mobile.js)
      if (d > 6) root.classList.add('hdr-up'); else if (d < -6) show(); else return; // ignore tiny jitters
      lastY = y;
    };
    addEventListener('scroll', () => { raf ||= requestAnimationFrame(tick); }, { passive: true });
    hdr.addEventListener('focusin', show);
    addEventListener('hashchange', show);
    PH.addEventListener?.('change', show);
    // pinned table header copies (stickyhead.js) sit under the header: let them follow it once the slide ends
    hdr.addEventListener('transitionend', e => { if (e.target === hdr && e.propertyName === 'transform') dispatchEvent(new Event('scroll')); });
  }
  if (inApp) new MutationObserver(() => mark()).observe(document.querySelector('.nav'), { subtree: true, attributeFilter: ['class'] });
})();
