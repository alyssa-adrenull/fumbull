/* Phone bottom menu: a thumb-friendly tab bar (Home, Games, Players, Fantasy, More) shown under 700px.
   "More" opens a sheet with every other section and tool. Works in the app (hash routes) and on the
   pre-rendered pages (links go back into the app at /#...). Shown only by CSS at phone widths. */
(() => {
  if (document.querySelector('.tabbar')) return;
  const inApp = !!window.Fumbull;
  const pre = inApp ? '' : '/';
  const I = {
    home: '<path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    games: '<rect x="3" y="5" width="18" height="15" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 10h18M8 3v4M16 3v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    players: '<circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    fantasy: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    more: '<circle cx="5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="19" cy="12" r="2" fill="currentColor"/>'
  };
  const TABS = [['home', 'Home'], ['games', 'Games'], ['players', 'Players'], ['fantasy', 'Fantasy']];
  const MORE = [
    ['Sections', [['teams', 'Teams'], ['stats', 'Stats'], ['compare', 'Compare'], ['picks', 'Picks'], ['history', 'History'], ['college', 'College']]],
    ['Teams and games', [['playoffs', 'Playoff odds'], ['whatif', 'What if? simulator'], ['clinch', 'Clinch tracker'], ['h2h', 'Head-to-head'], ['rivalries', 'Rivalries'], ['fourth', 'Fourth down grades'], ['refs', 'Referee crews'], ['tendencies', 'Play-calling'], ['defense', 'Defense deep dive'], ['needs', 'Offseason needs'], ['offseason', 'Offseason hub'], ['pickvalue', 'Draft pick values'], ['weather', 'Weather and venue'], ['recap', 'Weekly recap']]],
    ['Players', [['news', 'Player news'], ['trends', 'Trends'], ['rookies', 'Rookie tracker'], ['awards', 'Awards race'], ['milestones', 'Records watch'], ['trivia', 'Daily trivia'], ['yir', 'Year in review']]],
    ['Fantasy tools', [['scoreboard', 'Live scoreboard'], ['power', 'Power rankings'], ['waiver', 'Waiver assistant'], ['playbook', 'Season Playbook'], ['trade', 'Trade calculator'], ['planner', 'Playoff planner'], ['scoring', 'Custom scoring'], ['draft', 'Draft kit'], ['mockdraft', 'Mock draft'], ['dynasty', 'Dynasty']]],
    ['Help', [['digest', 'Weekly digest'], ['install', 'Install the app'], ['embed', 'Embed a card'], ['glossary', 'Stat glossary'], ['a11y', 'Display settings'], ['support', 'Support Fumbull']]]
  ];
  const svg = k => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${I[k]}</svg>`;
  const bar = document.createElement('nav');
  bar.className = 'tabbar'; bar.setAttribute('aria-label', 'Main sections');
  bar.innerHTML = TABS.map(([k, t]) => `<a href="${pre}#${k}" data-tab="${k}">${svg(k)}<span>${t}</span></a>`).join('')
    + `<button type="button" class="tb-more" aria-haspopup="dialog" aria-controls="tb-sheet">${svg('more')}<span>More</span></button>`;
  const sheet = document.createElement('dialog');
  sheet.id = 'tb-sheet'; sheet.className = 'tb-sheet'; sheet.setAttribute('aria-label', 'All sections');
  sheet.innerHTML = `<div class="tb-head"><b>All of Fumbull</b><button type="button" class="tb-x" aria-label="Close">✕</button></div>`
    + MORE.map(([h, ls]) => `<h2>${h}</h2><div class="tb-grid">${ls.map(([k, t]) => `<a href="${pre}#${k}" data-more="${k}"${k === 'a11y' ? ' data-a11y role="button"' : ''}>${t}</a>`).join('')}</div>`).join('');
  document.body.append(bar, sheet);
  document.body.classList.add('has-tabbar');
  const more = bar.querySelector('.tb-more');
  const close = () => { if (sheet.open) sheet.close(); };
  more.addEventListener('click', () => { sheet.showModal(); more.setAttribute('aria-expanded', 'true'); });
  sheet.addEventListener('close', () => more.setAttribute('aria-expanded', 'false'));
  sheet.querySelector('.tb-x').addEventListener('click', close);
  sheet.addEventListener('click', e => { if (e.target === sheet || e.target.closest('a')) close(); });
  more.setAttribute('aria-expanded', 'false');

  // Which tab is current. In the app, the router marks [data-nav] links; we mirror that and light up More otherwise.
  const path = location.pathname;
  const staticNav = /^\/players?\//.test(path) ? 'players' : /^\/recap\//.test(path) ? 'games' : '';
  function mark() {
    const h = (location.hash.slice(1) || 'home').split(/[?-]/)[0];
    const cur = inApp ? (document.querySelector('.nav a.on')?.dataset.nav || h) : staticNav;
    let hit = false;
    bar.querySelectorAll('[data-tab]').forEach(a => {
      const on = a.dataset.tab === cur; hit ||= on;
      a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
    });
    more.classList.toggle('on', !hit);
    sheet.querySelectorAll('[data-more]').forEach(a => a.classList.toggle('on', a.dataset.more === h || a.dataset.more === cur));
  }
  mark();
  addEventListener('hashchange', () => { close(); setTimeout(mark, 0); });
  if (inApp) new MutationObserver(() => mark()).observe(document.querySelector('.nav'), { subtree: true, attributeFilter: ['class'] });
})();
