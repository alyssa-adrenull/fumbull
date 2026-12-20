"""Two guide pages built by build_pages.py:

  /features/       everything Fumbull has, grouped, with a link to each (FEATURES)
  /how-it-works/   every chart and number: what it shows, where the data comes from, and the formula (METHODS)

Keep these lists up to date when a feature is added or a formula changes.
"""
from html import escape as e

# (section, [(name, link, what it does)])
FEATURES = [
    ("Games and scores", [
        ("Home", "/", "This week's slate, live scores with a game ticker (who has the ball, down and distance, timeouts, the latest play, and the TV channel), alerts for the players you follow, top performers, and the NFL Draft countdown."),
        ("Games", "/#games", "Every game by week, with scores, kick-off times, spreads, and Fumbull's pick. Opens on the current week."),
        ("Red Zone", "/#redzone", "Every game of the day on one screen during games, all updating together every 15 seconds: score, clock, ball, timeouts, down and distance, field strip, last play, and leaders. When a team gets inside the opponent's 20, the full live field for that game pops up at the top, closest to the end zone first, or switch to see the field for every live game. A card flashes when its score changes and says what it was for a minute. On the Games page and in the home ticker, or press g then z."),
        ("Red zone highlight", "/#games", "During a game, a game card gets a glowing red border, and says which team, when a team has the ball inside the opponent's 20. On the Games page, the home slate, the home page ticker, and My team."),
        ("Live drive chart and drive analytics", "/#games", "During a game, NFL and college game pages chart every drive so far: where it started, where it ended, and how (touchdown, field goal, punt, turnover), with the drive still going pulsing and the ball where it is now. Above it, drive analytics for each team, with the better number in bold: points, plays, yards, and time per drive, scoring drives, red zone trips and touchdowns, average start, three and outs, giveaways, the longest drive, and a bar of how every drive ended. Quarter by quarter, updated about every minute. Every past NFL and college game page has the same drive chart and analytics."),
        ("Live weather", "/#games", "On game day, NFL and college game cards, the home ticker, and game pages show the weather at the stadium for outdoor games: temperature and conditions, plus wind gusts on game pages. Domes and closed roofs don't show any."),
        ("Live win probability", "/#games", "During a game, each team's win chance on the game page, swinging with every score and as the clock runs, with the biggest swing and every score's effect."),
        ("Game calls", "/#games", "During a game, the game page shows the referee (with their crew's flags per game this season), both head coaches, and each team's live penalties, third and fourth downs, red zone trips, and time of possession. The live box score's sections fold open and shut, and each team's points by quarter sit under its score."),
        ("Live field", "/#games", "During a game, the game page shows a scoreboard-style game clock and the field with the ball where it is now, the line of scrimmage, the first-down line, the red zone, timeouts, and the last play, updated every 15 seconds (on the Red Zone page too, for every team inside the 20). At halftime and between quarters it counts down to the next period."),
        ("Game centre", "/#games", "Box score, win probability chart, game flow, drive chart, biggest plays, a play-by-play replay field you can step through, and the full play by play."),
        ("Matchup previews", "/#games", "For upcoming games: head-to-head history, both teams' form, key players, and the pick."),
        ("Weekly recaps", "/recap/", "A write-up of every week with the best performances and a share image."),
        ("Playoff picture and simulator", "/#playoffs", "Current seeds, each team's playoff odds from 5,000 simulated seasons, and what each team needs."),
        ("What if? season simulator", "/#whatif", "Flip the result of any game this season, even ones already played, or pick future winners, and see every team's playoff odds and seeds change. Share a scenario by link."),
        ("Playoff clinch tracker", "/#clinch", "What each team needs this week to clinch a playoff spot, its division, or the No. 1 seed, and what would knock it out."),
        ("Brackets", "/#bracket", "The NFL playoff bracket and the College Football Playoff bracket."),
    ]),
    ("Players", [
        ("Player pages", "/#players", "Season stats, game log, every stat, splits, usage, and efficiency trends, percentiles, career arc, injury history, similar players, college stats, draft, and combine, market value, and value history."),
        ("Player news", "/#news", "Injury report listings, depth chart moves, and roster moves for the players you follow, your Sleeper roster, or everyone, with what's new since your last visit. The latest five are on each player page."),
        ("Players list", "/#players", "Season fantasy rankings for every position, filterable by team, division, and position."),
        ("Compare players", "/#compare", "Two players side by side, with a share card."),
        ("Trends", "/#trends", "Who's up and down against their career average or last season."),
        ("Contract value", "/#contracts", "Who outplays or underplays their contract: every quarterback, running back, receiver, and tight end ranked by salary and by fantasy points per game, with the best and worst values at each position and a contract line on player pages."),
        ("Rookie tracker", "/#rookies", "This year's rookies, ranked against past rookies at the same point of the season."),
        ("Rookie class comparisons", "/#rookieclasses", "Every rookie class since 1999 ranked by its best players through the same week."),
        ("Age curves", "/#agecurves", "When each position peaks and fades, with current players drawn over the curve."),
        ("Records and milestones", "/#milestones", "Who's about to reach a round-number career or season mark, and who's chasing a record."),
        ("Awards race", "/#awards", "Odds for MVP, Offensive and Defensive Player of the Year and both Rookie of the Year awards."),
        ("Year in review", "/#yir", "A shareable season wrap for every player and team, this season and every season back to 1999: fantasy finish, rankings, best game, streaks, playoff run, and points by week. Teams also get a season drive chart (drive analytics for the offense and defense with league ranks, how drives ended, and every game's drives), biggest moments (the largest win probability swings, game-winning drives, and comebacks), the season in a chart, best and worst games with links, a fourth down and play-calling recap, milestones reached, and a comparison with last year. Players also get a fantasy recap (best and worst weeks, boom and bust weeks, consistency), milestones reached (season and career marks), and a comparison with last year. Pick the year from the Season menu."),
        ("Daily trivia", "/#trivia", "Guess the player from their stat line, a new puzzle every day, with a share card."),
    ]),
    ("Teams", [
        ("Team pages", "/#teams", "Record, schedule, efficiency by week, pass-or-run tendencies, roster leaders, injuries and their impact, defense, and offseason needs. Fold any full-width section shut from its heading, and Fumbull remembers it for every team."),
        ("Team season pages", "/#teams", "Any team's season since 1999: results, leaders, and standings."),
        ("Head-to-head", "/#h2h", "Every meeting between two franchises since 1999."),
        ("Rivalries", "/#rivalries", "The all-time series between any two teams back to 1920: the record at home, on the road, and in the playoffs, decade by decade, the longest streaks, the biggest wins, and the classic games, with the famous rivalries listed."),
        ("Play-calling tendencies", "/#tendencies", "Pass rate by down, distance, and score, pass rate over expected, fourth-down decisions."),
        ("Fourth down decision grades", "/#fourth", "Every fourth down since 1999 graded on the call: go for it, punt, or kick, against the best option by expected points. Each head coach gets a letter grade every season, every game gets a grade, and game pages list each call. Grades before 2016 are rougher, since the model is tuned on recent seasons and coaches went for it far less often then."),
        ("Referee crew stats", "/#refs", "Every officiating crew since 2015: flags and penalty yards per game, flags on the home and road teams, home win rate, scoring and games over the total, and which penalties each crew calls more or less than the league."),
        ("Coach pages", "/#coaches", "Every head coach since 1999: the career record, each season and playoff run, against the spread, one-score games, as favourite and underdog, in December, after a loss and after a bye, records against other coaches, and links to their fourth down grades and play-calling tendencies."),
        ("Draft class report cards", "/#draftgrades", "Every team's draft class since 2000 graded from A+ to F on how the players turned out against what the same picks gave the rest of the league, with every pick, the steals, the stars, and the misses, and each team's history."),
        ("Defense deep dive", "/#defense", "Pass rush, coverage, where passes beat each defense, run defense, and situations."),
        ("Offseason needs", "/#needs", "Every team's position groups ranked 1 to 32, with ageing starters flagged."),
        ("Offseason hub", "/#offseason", "Next season's free agents and where they sign, every team's cap room, and how long each contract runs, with a page for each team."),
        ("Strength of schedule", "/#sos", "Next season's opponents and how hard they are, overall and for each fantasy position."),
        ("Team value over time", "/#teamvalue", "Each team's total dynasty value since 2019, against the league average."),
    ]),
    ("Stats and history", [
        ("Stats leaderboards", "/#stats", "About 150 stats, including advanced ones like EPA and CPOE, with filters, name search, and saved views."),
        ("Weather and venue splits", "/#weather", "How players do in domes, outdoors, on grass or turf, in cold, heat, wind, rain, and snow."),
        ("Game finder", "/#finder", "Search every player game since 1999 by stats, opponent, weather, and more."),
        ("Ask Fumbull", "/#ask", "Ask a stats question in plain words, like “most rushing yards in December” or “most passing TDs in a game in the snow”, and get a table back: totals, single games, per game, or single seasons, since 1999. Also works from the search box."),
        ("History", "/#history", "Every season since 1999: standings, leaders, playoff results, week by week scores, and career pages. Every game in a past season has its own page: tap a score for the box score, line and result against the spread, weather, coaches, starting quarterbacks, and referee."),
        ("On this day", "/", "The best games and performances on today's date in past seasons, on the home page."),
        ("Birthdays today", "/", "Current and former players born on today's date, on the home page, with the age each current player turns and the day's zodiac sign. Step to any other day with the arrows. Player and career pages show each player's birthday, age, and zodiac sign, with a birthday badge on the day. Tap the 🎂 next to any name, or the Birthday card button on a player's page on their birthday, for a happy birthday share card."),
        ("Stat of the day", "/", "One standout number from this season on the home page, a new one each day: hot streaks, runaway league leads, odd efficiency numbers, team streaks, and close-game records, with a share card."),
        ("Stat glossary", "/glossary/", "Plain-English definitions for every stat. Look for the ? next to a stat name."),
    ]),
    ("Fantasy", [
        ("Fantasy hub", "/#fantasy", "Start or sit, waiver risers, injuries, matchups, the rest-of-season schedule, and a trade calculator, in PPR, half PPR, standard, or your own scoring."),
        ("Sleeper league sync", "/#fantasy", "Link your Sleeper league to see your roster, free agents, and lineup impact."),
        ("League power rankings", "/#power", "Your Sleeper league ranked each week by all-play record, recent form, and wins, with luck and schedule strength shown and a rank-by-week chart."),
        ("Waiver wire assistant", "/#waiver", "Free agents in your Sleeper league ranked by how much they'd add to your starting lineup, with the player to drop, where your roster is thin, and a FAAB bid guide."),
        ("Fumbull {season} Season Playbook", "/#playbook", "Your own fantasy season from your Sleeper league: record and finish, MVP, highlight reel, the Fumbull of the year bench call, best pickups and trades, rivalries, and a share card."),
        ("Live league scoreboard", "/#scoreboard", "Your Sleeper matchup with live points during games."),
        ("Trade calculator", "/#trade", "Weigh a trade with market values and projections, plus players or picks to even it out, taken from the two teams' rosters when your Sleeper league is linked."),
        ("Waiver value tracker", "/#movers", "Whose market value is climbing fastest."),
        ("Weekly consistency", "/#consistency", "Each player's weekly range, floor, ceiling, boom, and bust rates."),
        ("Bye week planner", "/#byes", "Which weeks your lineup comes up short."),
        ("Fantasy playoff planner", "/#planner", "Weeks 15 to 17: your best lineup each week, start or sit across the playoffs, the friendliest schedules, handcuffs, and QB, TE, kicker, and defense streamers."),
        ("Custom scoring", "/#scoring", "Set your league's exact scoring; every fantasy number follows it."),
        ("Redraft or dynasty, superflex", "/#fantasy", "Switch the fantasy tools between redraft and dynasty values, and turn on superflex."),
    ]),
    ("Dynasty and draft", [
        ("Dynasty and keeper tools", "/#dynasty", "Trade value chart, young risers and fallers, dynasty trade calculator, incoming rookies, devy watch list, keeper calculator, and your dynasty league."),
        ("Value vs production", "/#valueprod", "Who's pricey or cheap for their scoring."),
        ("Compare value history", "/#valcompare", "Up to three players' dynasty value over time on one chart."),
        ("Draft kit", "/#draft", "Next season's rankings with tiers, a cheat sheet, and a draft day helper to mark picks in your real draft."),
        ("Mock draft", "/#mockdraft", "A full snake draft against bot managers who pick from Fumbull's rankings, each with its own style, in your league size, slot, scoring, and rounds. Every team is graded when it ends."),
        ("Incoming rookies and prospect pages", "/#dynasty", "A college big board, rookie mock draft, and a page for every prospect with NFL comparisons."),
        ("NFL Draft tracker", "/#nfldraft", "Every pick live during the draft."),
        ("Draft pick trade value chart", "/#pickvalue", "What every pick in next year's NFL Draft is worth, from what each slot has given teams since 2000, with a draft day trade calculator you can share by link."),
        ("Draft pick hit rates", "/#drafthits", "How often each round finds a fantasy starter, by position."),
    ]),
    ("Picks", [
        ("Game picks", "/#picks", "A pick and win chance for every game from a simple, public rating model, with its full track record. Picks are marked right or wrong minutes after each game ends."),
    ]),
    ("College football", [
        ("Fumbull College", "/#college", "Its own version of Fumbull for college football, laid out like the NFL side: switch with the NFL and College toggle beside the logo on any page, and the menu changes to Home, Games, Players, Teams, Stats, Compare, Picks, and History. The College home page has live and upcoming games, the playoff, the Top 25, the latest results, and stat leaders, led by your college team once you pick one with ☆ Make my team on its team page. Its games get a ★, and the Games filter gets a My team choice. Fumbull opens on whichever side you used last."),
        ("College compare", "/#college-compare", "College head to head, laid out like the NFL one: two players on every stat by category, or two teams in totals or per game, with the better number highlighted and their game if they met."),
        ("College teams", "/#college-teams", "All FBS teams by conference, with records and AP ranks, a quick team search, and conference cards you can fold shut. Each team has a page with its schedule, results, player stats, and former players now in the NFL."),
        ("College players", "/#college-players", "Every FBS player with a stat this season, biggest seasons first, with search and conference, team, and position filters. Each player has a page with their full season and where they rank in FBS, plus a link to their NFL prospect page when they're on the incoming rookies board."),
        ("College stats", "/#college-leaders", "The top 100 FBS players in every stat category, with conference and position filters and sortable columns. Find a player by name to see them at their real rank, like on NFL Stats, with a note when they aren't ranked in that category."),
        ("College picks", "/#college-picks", "A pick, win chance, and projected margin for every FBS game from Fumbull's college ratings, with the season's track record and a top 25 by rating. Each week's picks only use games played before it."),
        ("College history", "/#college-history", "Every top-division season since 1978, laid out like NFL History: click a season for its week-by-week scores, final AP Top 25, standings, conference title games, and bowls, plus stat leaders from 2004 on with a position toggle. Find a team or pick a conference to filter the week-by-week scores, fold any section, and jump around with the links on the right. Tap any game for its page: the score by quarter, both teams' season, and, from 2004 on, the box score, drive chart, win probability, and play by play as they fill in. A table counts the most national titles."),
        ("College Red Zone", "/#college-redzone", "Every college game of the day on one screen during games, updating every 15 seconds, laid out like the NFL Red Zone: when a team gets inside the opponent's 20, its live field pops up at the top, closest to the end zone first, or switch to see the field for every live game. Pick Top 25 games, all FBS games, one conference, or your team in the side panel. A card flashes when its score changes and says what it was for a minute."),
        ("College live games", "/#college-scores", "A page for every FBS game. During games: the live field with the ball, down and distance, first-down line, red zone, timeouts, latest play, and scoreboard clock, a halftime countdown, scoring by quarter, game leaders, and the TV channel, updated every 15 seconds. After kickoff each game page is laid out like an NFL game page: game flow with the score and win probability charts, drive chart, team stats, a box score by category you can fold, scoring plays, biggest plays, and play by play, refreshed about every minute while the game is on. Tap anywhere on a game card to open it; step through the weeks with the arrows beside the week's heading, and fold away the rankings. Game cards show who has the ball and light up red in the red zone."),
    ]),
    ("Quick pages", [
        ("Stat leaders", "/stats/", "Leaderboards for 36 popular stats, each on its own fast page that's easy to share."),
        ("Fantasy rankings", "/fantasy/rankings/", "Season fantasy rankings overall and for each position."),
        ("Standings", "/standings/", "Every division and conference, updated each morning."),
        ("Scores", "/scores/", "Every week's scores, with a page for each game."),
        ("Matchup pages", "/scores/", "A page for every game this season: before kick-off, the kickoff time, TV channel, both records, the pick, the line, head-to-head history, and key fantasy players; after, the final score, team stats, box score leaders, and top performers."),
        ("NFL schedule", "/schedule/", "The full season by week and by team, with kickoff times in your own timezone, TV channels, results, and each upcoming game's pick."),
        ("Team schedules", "/schedule/", "A schedule page for each of the 32 teams: every game and the bye, kickoff times, TV channels, results, and the next game up top."),
        ("Start or sit pages", "/start-sit/", "Next week's projections by position, plus a page for every fantasy-relevant player with a start, flex, or sit call."),
        ("Player comparison pages", "/compare/", "Side-by-side pages for the top players at each position, with season totals and fantasy points."),
        ("Picks page", "/picks/", "This week's picks and the season's record on one page."),
        ("Past seasons", "/history/", "A page for every season since 1999."),
    ]),
    ("Your settings and alerts", [
        ("Follow players", "/", "Follow players to get alerts on the home page."),
        ("Phone alerts", "/", "Optional push alerts for injury news and big games for the players you follow."),
        ("Weekly digest", "/#digest", "How your followed players and your team did each week, with an optional weekly phone alert."),
        ("Install as an app", "/#install", "Add Fumbull to your home screen. It opens full screen and keeps working offline with the stats you've seen."),
        ("Column picker", "/#stats", "Hide and show columns in any big table with the Columns menu, or clear them all and pick just the ones you want; your choice is remembered."),
        ("Embeds", "/#embed", "Player, team, and live score cards to put on your own blog or site."),
        ("My team", "/#teams", "Pick your team to see it first on the home page and in lists."),
        ("Light and dark mode", "/", "The half-moon button in the header."),
        ("Display settings", "/", "Larger text and a high-contrast theme, from the Aa button in the header (or Display settings in the phone menu)."),
        ("Foldable footer", "/", "Tap any footer group heading (Stats and scores, Fantasy and picks, History, Guides, or About) to fold its links away. Fumbull remembers which groups you've folded on every page."),
        ("Search and keyboard shortcuts", "/", "Search players, teams, stats, and pages from the header (or press /). Press ? for all shortcuts."),
        ("Share cards", "/#compare", "Share images for players, comparisons, trivia, weekly recaps, and player birthdays, plus a preview image for every matchup, start or sit, and comparison page when you share its link."),
    ]),
]

# (section, [(chart or number, where it appears, source, how it's worked out)])
METHODS = [
    ("Where the data comes from", [
        ("NFL stats and play by play", "Almost every NFL page", "nflverse open data, downloaded each morning (and every few minutes on game days).",
         "Player and team stats, rosters, snap counts, injury reports, schedules, and betting lines, and play by play with expected points (EPA), win probability and completion probability already calculated by nflverse's open models."),
        ("Live scores and box scores", "Home ticker, game centre during games", "BALLDONTLIE, polled by Fumbull's server every 15 seconds during games.", "Shown as they arrive; replaced by nflverse numbers once those update."),
        ("College football", "Fumbull College (home, games, players, teams, stats, compare, picks, history, playoff), prospect pages, incoming rookies", "CollegeFootballData.com, fetched by Fumbull's server a few times a week. During games, ESPN's public scoreboard every 15 seconds, with CollegeFootballData every 2 minutes as the backup. Box scores, drives, plays, and win probability come from ESPN's public game summary, fetched by Fumbull's server about every minute during a game and once after it.", "ESPN's and CollegeFootballData's game and team ids are the same, so live games match exactly. When ESPN answered in the last minute its score and clock are used; otherwise CollegeFootballData's. The home team's live win chance on college game pages is CollegeFootballData's model."),
        ("Market values", "Trade calculators, dynasty tools, value charts", "Dynasty Dealer, fetched once a day. Values are Dynasty Dealer's own 0 to 10,000 numbers, from real fantasy trades.", "Fumbull saves each day's values in its own database, so history builds up over time."),
        ("Estimated value history", "Value history charts before December 18, 2026", "DynastyProcess weekly dynasty values since 2019 (GPL-3.0).",
         "Converted to Dynasty Dealer's scale by rank: on the first day both were available, both lists were sorted and each DynastyProcess value maps to the Dynasty Dealer value at the same rank (straight lines between). Each player's estimate is then eased over the final year so it meets their first Dynasty Dealer value without a jump."),
        ("Contracts and cap", "Offseason hub, team pages", "OverTheCap.com contract data, via nflverse, downloaded each morning.", "Free agents to be: players whose latest contract ends this season. A signing shows up once OverTheCap lists the new contract. Committed: the sum of each player's cap number for next season; cap room = the cap (estimated at 7% above this year's until the league sets it) minus that. Dead money, carryover, and the top-51 rule aren't counted."),
        ("Sleeper leagues", "League sync, scoreboard, power rankings", "Sleeper's public API, called by your browser.", "Fumbull only reads; it never changes anything in your league."),
    ]),
    ("Fantasy points and projections", [
        ("Fantasy points", "Everywhere", "nflverse stats.",
         "Standard: 1 point per 25 passing yards, 4 per passing TD, -2 per interception, 1 per 10 rushing or receiving yards, 6 per rushing or receiving TD, -2 per fumble lost. Half PPR adds 0.5 per catch, PPR adds 1. Custom scoring uses your own rules."),
        ("Weekly projection", "Fantasy hub, start or sit, start or sit pages, player pages", "This season's games.",
         "Base = half the average of the last 4 games + half the season average. Multiplied by the opponent's matchup factor: points that defense allows to the position, divided by the league average (kept between 0.85 and 1.15). A player listed out projects to 0."),
        ("Start or sit", "Fantasy hub", "Weekly projection.", "The higher projection wins; within 1.5 points it's called close."),
        ("Start or sit pages", "/start-sit/", "Weekly projection in PPR.",
         "Players are ranked by projection within their position, for a 12-team, 1QB league. Start: top 12 QBs, 24 RBs, 30 WRs, or 10 TEs. Next tier: QBs 13 to 18 are superflex starts, RBs 25 to 36 and WRs 31 to 42 are flex plays, and TEs 11 to 14 are streaming options. Everyone else is a sit, as is any player ruled out or on bye."),
        ("Snap count trends", "#snaps", "nflverse weekly snap counts (offense).",
         "Snap share = the player's offensive snaps / his team's offensive snaps that week. Change = the average of his latest three games with snaps minus the average of the three before those, in percentage points; games missed don't count as zero. Players who haven't played in the last two weeks are left out. In a linked Sleeper league, the free agents box hides rostered players."),
        ("Waiver risers", "Fantasy hub", "This season's games.",
         "Score = change in points (last 2 games vs before) + snap share change / 8 + target share change x 40 + last-2 average / 3. Only players outside the usual starters (or free agents in your linked league)."),
        ("Mock draft bots", "#mockdraft", "The draft kit's rankings (projection and value over replacement).",
         "On each pick a bot scores the best 24 players left: value over replacement (+40, so late picks stay positive) x roster need (1.12 for an open starting spot, 0.35 for a second QB or TE early, 0.7 after round 9) x its style (RB-heavy or WR-heavy 1.22 for that position, early QB 1.4, tight end first 1.35, young players 1.15 for 25 and under and 0.85 for 30 and over) x a random 0.88 to 1.12. Kickers and defenses go in the last three rounds. Final grades rank teams by their best starting lineup's projected points."),
        ("Birthdays and zodiac signs", "Home page, player and career pages", "Birth dates from nflverse's player list, refreshed daily.",
         "Age = years since the birth date, counted on your own calendar day. Zodiac signs use the usual Western dates (Aries March 21 to April 19, and so on). The home card lists up to 12 current players and 8 former players for each date, best known first: games played since 1999, plus a quarter of their PPR fantasy points, 3 per sack, 5 per interception, and 0.15 per tackle. Only players with a stat since 1999 are listed, since Fumbull has a page for each of them. The happy birthday share card shows the age a current player turns, or a former player's last NFL season (since 1999), drawn in your browser."),
        ("Stat of the day", "Home page", "This season's weekly player stats (nflverse) and scores (nfldata), refreshed daily.",
         "Candidates: the longest active streaks (100-yard games, touchdowns, 300-yard and multi-touchdown passing games, games without an interception, sacks), league leads at least 6% ahead of second place, the best yards per carry (80+ carries), yards per target (50+ targets), and touchdown rate (30+ catches), perfect kickers (15+ tries), the longest win and losing streaks, one-score game records 5+ games over or under .500, and the best scoring offense and defense. Each is scored for how unusual it is, the top 24 are kept, and the home page shows a different one each day."),
        ("League power rankings", "#power", "Your Sleeper league's weekly scores (regular season).", "Power (0 to 100) = 50% all-play win rate (a team's score against every other team's that week) + 30% form (average points over the last three weeks, as a percentile in the league) + 20% actual win rate. Luck = actual wins minus all-play win rate x games. Schedule = average points opponents scored against the team minus the league's average score."),
        ("Player news", "#news, player pages", "nflverse depth charts (twice a day), weekly injury reports, and weekly rosters.", "A depth chart move counts when a player's place at his position changes from one day to the next and one of the two places was 1st or 2nd; moves that flip straight back the next day are dropped. Injury listings are dated the Friday before the game, roster moves the Wednesday of the game week."),
        ("Waiver wire assistant", "#waiver", "Weekly projection; your Sleeper league's rosters and lineup slots.",
         "For each free agent, your best lineup is filled slot by slot (strictest slots first) for every week in the chosen range, with and without him. Lineup gain = the difference, after dropping the rostered player whose loss costs the lineup least (no drop if you have an open spot). Thin spots rank your lineup's points from each position against every team in the league. FAAB bid = your budget left x gain / (weeks x 25), up to half."),
        ("Fumbull {season} Season Playbook", "#playbook", "Your Sleeper league's matchups, transactions, and playoff bracket.",
         "Lineup IQ = points scored / points of the best lineup you could have started from that week's roster. Fumbull of the year = the benched player who outscored an eligible starter by the most. MVP = most points while in your starting lineup. Waiver finds and trades count only points scored in a starting lineup after the move."),
        ("Weekly consistency", "#consistency", "This season's games (6+).", "Floor and ceiling are the 20th and 80th percentile weekly scores. Boom: 24+ points for QBs, 20+ for RBs and WRs, 15+ for TEs. Bust: under 12, 8, and 6."),
        ("Draft kit rankings", "#draft", "This season and last season.", "Projected points for next season with a simple age curve. Overall order is value over replacement: projection minus the projection of the last starter at the position. Tiers break at big gaps."),
    ]),
    ("Market value charts", [
        ("Trade calculator", "Fantasy hub, dynasty tools", "Dynasty Dealer values.",
         "Each side's total = sum of value^1.5, so one star counts for more than several lesser players adding up to the same raw value. \"Even it out\" lists players and picks worth up to the gap, closest first. With a Sleeper league linked, it only suggests players and picks from your roster and your trade partner's (pick the partner under Trade with); pick ownership follows Sleeper's traded picks, next year's picks count as early, mid, or late by the current standings, and later years as mid."),
        ("Contract value", "#contracts, player pages", "Current contracts from OverTheCap.com via nflverse (refreshed daily); this season's fantasy points per game in the top bar's scoring (4+ games).",
         "Within each position, players are ranked by average salary per year (APY) and by points per game, and each rank is turned into a percentile (0 = lowest, 100 = highest). Value = points percentile minus pay percentile. Outplaying it: +20 or more; underplaying it: -20 or less; in between is about right. Share of the cap is the APY as a share of the salary cap in the year the deal was signed. Rookie deals can be left out."),
        ("Value vs production", "#valueprod", "Dynasty Dealer values; this season's points per game (4+ games, value 500+).",
         "A straight best-fit line (least squares) of value on points per game for the position. \"Pricey\" and \"cheap\" are players more than one standard deviation above or below the line."),
        ("Team value over time", "#teamvalue", "Dynasty Dealer daily; DynastyProcess weekly before December 18, 2026.",
         "A team's total = the values of its QBs, RBs, WRs, and TEs on that day (players counted with the team they were on). The chart shows it as a share of the league average, so 120% is 20% above average; this keeps years comparable as the source lists change size."),
        ("Waiver value tracker", "#movers", "Dynasty Dealer daily history.", "Change in a player's value over the last 7 days (or since values started)."),
    ]),
    ("Player charts", [
        ("Usage trends", "Player pages", "nflverse snap counts and play by play.", "Snap share = offensive snaps played / team snaps. Target share = targets / team targets. Air-yard share = air yards on targets / team air yards."),
        ("EPA and CPOE", "Player and team pages, stats", "nflverse play by play.", "EPA (expected points added) = expected points after the play minus before it, from nflverse's model. CPOE = completion % minus the expected completion % for those throws."),
        ("Percentiles", "Player pages", "This season's stats.", "Where the player ranks among players at the same position with enough volume (100 = best)."),
        ("Career arc and age curves", "Player pages, #agecurves", "Seasons since 1999 (6+ games), with ages on September 1.",
         "The curve's shape comes from players who played at back-to-back ages: the average change in points per game from one age to the next (weighted by games), chained together. It's then set to a typical starter's level. The peak is the age where the chain is highest. Each player's line is their own points per game by age."),
        ("Plays like", "Player pages", "Seasons since 1999.", "Each season becomes a profile of per-game usage and efficiency plus age, standardised within the position (z-scores); the five closest seasons by distance are shown, with how those players did the next year."),
        ("Season by season and trends", "Player pages, #trends", "Career history.", "Points per game each season. Trends compare this season with the career average before it or with last season."),
        ("Records and milestones", "#milestones", "Career history plus this season.", "Pace = this season's per-game average (career average with fewer than 3 games), projected over the games left."),
        ("Awards race", "#awards", "This season's play by play and records.",
         "MVP score = total EPA x (0.5 + team win %), with non-quarterbacks at 0.55. Other awards use similar production scores. Scores of the top 12 are turned into odds that add up to 100% (a softmax on standardised scores), which get more decisive as the season goes on."),
    ]),
    ("Team and game charts", [
        ("Picks and win chance", "#picks, game pages", "Game results since last season.",
         "Every team has a rating in points. Predicted home margin = home rating - away rating + 1.5. After each game both ratings move 10% of the way toward the actual margin; ratings carry over a season pulled a third of the way back to average. Win chance assumes a normal spread of about 13.5 points. Past weeks are a backtest using only results known before each game; future picks are locked once made. A locked pick is marked right or wrong as soon as the live feed calls the game final, and the official result replaces it when nflverse posts it."),
        ("College picks and ratings", "#college-picks", "This season's FBS results from CollegeFootballData.com.",
         "Every team gets one rating in points, solved so that home rating - away rating + 2.5 (none at neutral sites) matches each finished game's margin, with margins capped at 28 so blowouts don't swamp it and every rating pulled a little toward average (two extra games against an average team). FCS opponents share one rating. A week's picks use only games played before that week, from week 4 on, so the record is an honest backtest. Win chance assumes a normal spread of 15 points."),
        ("Playoff odds", "#playoffs", "Standings and the pick model.", "5,000 simulated rest-of-seasons using the pick model's win chances, then seeding with simplified tiebreakers."),
        ("Clinch scenarios", "#clinch", "Standings and the schedule.", "12,000 simulated rest-of-seasons where every game is a coin flip (so unlikely paths get explored), seeded with the same simplified tiebreakers. A scenario is up to three of this week's results after which the team got in (or was out) in every simulated finish that had them, with at least 40 such finishes. Ties aren't modelled; the NFL's official scenarios win if they differ."),
        ("Year in review", "#yir", "This season's stats; for past seasons, nflverse season totals, scores, and player games since 1999. Season drive charts, biggest moments, comebacks, and game-winning drives from nflverse play by play (every drive and play since 1999, rebuilt daily for this season); fourth down grades and play-calling tendencies from Fumbull's own pages.",
         "Fantasy finish = rank by fantasy points among players at the same position (quarterback, running back, receiver, or tight end), in the scoring set in the top bar. Other ranks count every player at the position who played that season. Best game = most fantasy points (kickers: field goals; defenders: sacks and interceptions count 3, forced fumbles 2, solo tackles half a point). Hot streak = most games in a row at or above the player's season average. Team offense and defense ranks for past seasons use points scored and allowed; this season uses EPA per play. Regular season only, except the playoff line. Season drive chart: the same drive analytics as game pages, summed over the regular season, for the team's drives (offense) and its opponents' (defense), each ranked against the league (1st is best). Biggest swings are the plays that added the most to the team's win chance in nflverse's model. A game-winning drive is the score that put the winner ahead for good in the 4th quarter or overtime; a comeback is a win after trailing by 10 or more. Fantasy recap: boom weeks are 25 or more points for a quarterback (20 for running backs and receivers, 15 for tight ends), bust weeks under 12 (8, 8, 6); consistency is 100 minus the standard deviation of weekly points as a share of the average. Milestones: season marks such as 1,000 rushing or receiving yards and 4,000 passing yards, career marks every 5,000 passing yards, 2,500 rushing or receiving yards, 50 passing touchdowns, 25 rushing or receiving touchdowns, 250 catches, or 25 sacks (since 1999), and single-season records. Compare to last year uses the same team or player the season before."),
        ("Win probability and game flow", "Game pages", "nflverse play by play.", "Win probability after every play, from nflverse's model. Game flow is the score margin over time."),
        ("Game calls", "NFL game pages during games", "Live team stats from BALLDONTLIE; the officiating crew from ESPN's public game summary, read once per game; crew flag rates from nflverse officials and play by play; head coaches from nflverse schedules.", "Penalties are accepted flags against each team. Fourth down shows conversions of attempts (times they went for it). The crew's rate is its accepted flags per game this season next to the league average."),
        ("Live field", "NFL and college game pages during games", "The same live sources as the red zone highlight: BALLDONTLIE's play by play when available, otherwise ESPN's public scoreboard (always ESPN's for college games).", "The ball is placed from the spot text (\"BUF 42\") and the team with the ball. The first-down line is the down and distance added to that spot (\"& Goal\" means the end zone). The away team defends the left end zone all game, as in the replay. At halftime and between quarters the field stays up with a countdown to the next period: an estimate from when Fumbull's server first saw the break, using about 13 minutes for an NFL halftime, 20 for a college halftime, and 2 for the other breaks."),
        ("Live drive chart and drive analytics", "NFL and college game pages during and after games", "ESPN's public game summary, read by Fumbull's server about every 45 seconds for each live NFL game (and once at the final) and about every 90 seconds for college games. After an NFL game, nflverse's drive data replaces it once the full play by play is published.",
         "Each bar runs from the yard line where the drive started to where it ended, measured from the team's own goal line (left) to the end zone (right). For the drive still going, the end is where its latest play left the ball. Drive analytics count finished drives only. Points per drive = the team's points divided by its drives (return and defensive scores included, as is usual). Scoring drives end in a touchdown or field goal. A red zone trip is a drive that reached the opponent's 20 or scored a touchdown. Average start is the mean starting yard line. Yards per drive use each drive's net yards, penalties included (for past NFL games, from start to end spot). A three and out is a punt after three plays or fewer. Giveaways and downs count fumbles, interceptions, safeties, blocked punts, and turnovers on downs; defensive and return touchdowns count as turnovers for the team that lost the ball. The longest drive is the one with the most yards."),
        ("Live weather", "NFL and college game cards, the home ticker, and game pages on game day", "AccuWeather's conditions at the stadium, as listed on ESPN's public scoreboard (temperature and conditions) and game summary (wind gusts), read by Fumbull's server on game days.",
         "Shown only for outdoor games: ESPN marks domes and closed-roof stadiums as indoor, and those show no weather. Before kickoff it's the forecast for kickoff; during the game it's the current conditions. Temperatures are in Fahrenheit and gusts in miles per hour. If ESPN's feed fails, the weather is left out."),
        ("Kickoff times and TV channels", "Schedule pages and game pages", "Kickoff times from nflverse's schedule (in Eastern time); national TV channels from ESPN's public scoreboard, read by the daily data build.",
         "Pages are written with Eastern times, and your browser switches them to your own timezone. Late-season times and channels are set by the NFL a few weeks ahead, so they show a dash until announced. If ESPN's feed fails, the last known channels are kept."),
        ("Red zone highlight and Red Zone page", "NFL and college game cards, the home ticker, and the NFL and college Red Zone pages (#redzone, #college-redzone) during games", "ESPN's public scoreboard, checked by Fumbull's server every 15 seconds on game days, used only for who has the ball, the down and distance, whether they're in the red zone, timeouts, the latest play, and the TV channel. Field position from BALLDONTLIE's play by play is used instead when available.", "A card is highlighted when the team with the ball is 20 yards or fewer from the opponent's end zone. It's skipped right after a score and on kickoffs and extra points, when there's no down and distance. ESPN's scoreboard is unofficial and can change without notice; if it fails, cards simply aren't highlighted. NFL scores and stats never come from it; live college scores do, with CollegeFootballData as the backup."),
        ("Live win probability", "Game pages during games", "Live score and clock from BALLDONTLIE; the pregame pick.", "The home team's final margin is taken as the current margin plus the pick's predicted margin times the share of the game left, give or take 13.5 points times the square root of that share (a normal distribution, like the picks). So a lead is worth more as time runs out. It doesn't know who has the ball or where, so it moves on scores and the clock, not every play. After the game, nflverse's play-by-play model replaces it."),
        ("Fourth down decision grades", "#fourth, game pages, team pages", "nflverse play by play and its expected points (EP) model; seven seasons fit the pieces below.",
         "Each fourth down is graded on the call, not the result. Going for it = chance of converting from that distance x EP of a first down further on (the extra yards drawn from real conversions; reaching the end zone counts as a touchdown) + chance of failing x minus the opponent's EP with a first down at the spot. Punting = the average EP after punts from that yard line (35 or more yards out only). Field goal = chance of making it from that distance x 3 + chance of missing x minus the opponent's EP at the spot of the kick (or their 20); kicks of 64+ yards aren't an option. A call is wrong when another option was worth at least 0.15 EP more, and a toss-up when the top two were within 0.15. Not graded: overtime, the last five minutes, and when either team's win chance was under 5%. Coach grades rank coaches with 4+ games by EP given away per game: A for the top fifth, then B, C, D, F. A game is an A under 0.25 EP given away, B under 0.75, C under 1.5, D under 2.5, F above. Seasons 1999 to 2015 are graded with the same pieces, fit on recent seasons, so those grades are rougher: coaches went for it far less often then, and kickers made fewer long field goals."),
        ("Referee crew stats", "#refs, game pages", "nflverse officials (who worked each game), nflverse play by play (penalties), and nfldata (betting totals), since 2015.",
         "Crews go by their referee. Flags are accepted penalties on either team; declined ones are left out. Home minus road = flags per game on the home team minus flags on the road team. Over % = share of games whose combined score beat the betting total (pushes left out). Calls more or less = the crew's rate per game for a penalty against the league's, shown when it's at least 20% apart and the league calls it once every ten games or more."),
        ("Efficiency by week, pass or run", "Team pages", "nflverse play by play.", "Offense and defense EPA per play each week. Pass rate over expected = actual pass rate minus nflverse's expected pass rate for the situations faced."),
        ("Coach pages", "#coaches, team pages", "nfldata schedules and results since 1999, with each team's head coach and the closing betting line.",
         "Records go by the coach nfldata lists for each game, so interim coaches have their own. Against the spread: the team's margin minus the closing spread (pushes counted apart). One-score games: decided by 8 points or fewer. Favourite and underdog: by the closing spread. December and January: regular-season games in those months. After a loss: the next game. After a bye or long rest: 10 to 59 days since the last game. \"Against their usual\" is the split's win rate minus the coach's regular-season win rate."),
        ("Tendencies", "#tendencies", "nflverse play by play.", "Pass rate by down, distance, and score; neutral situations are 1st-3rd down, 20%-80% win probability, outside the last two minutes of a half. League average shown alongside."),
        ("Defense deep dive", "#defense", "nflverse play by play.", "Sack rate, QB hit rate, completion %, yards and EPA per attempt, CPOE allowed, explosive plays, targets by receiver position, and pass location, and run defense by direction."),
        ("Offseason needs", "#needs", "nflverse play by play.", "Each metric becomes a z-score across the 32 teams (higher is better); a position group's score is the average of its metrics, ranked 1 to 32."),
        ("Strength of schedule", "#sos", "Next season's opponents (formula until the schedule is out); this season's results.", "Opponents' combined win %, average point differential, and fantasy points they allow per game to each position."),
        ("Injury impact", "Team pages, fantasy hub", "Injury reports and this season's usage.", "Shows what share of the team's targets, carries, or snaps the injured players had, and who gained when they missed games."),
        ("Weather and venue splits", "#weather", "nflverse play by play weather text and stadium data.", "Cold is 40 F or colder outdoors, hot 80 F or warmer, windy 15 mph or more; rain and snow from the weather report."),
    ]),
    ("History and draft charts", [
        ("Draft pick hit rates", "#drafthits", "nflverse draft picks (year, round, pick, position) and season stats since 1999.",
         "A hit is a top-12 QB or TE, top-24 RB or top-36 WR season in PPR within a player's first four seasons. Hit rate = hits / picks, for draft classes that have played four seasons."),
        ("Rookie class comparisons", "#rookieclasses", "Rookie seasons since 1999.", "Combined PPR points of each class's top rookies (top 10 overall, or top 5 RBs or WRs, top 3 QBs or TEs) through the same week."),
        ("Rookie tracker", "#rookies", "Rookie seasons since 1999.", "Each rookie's running total compared with past rookies at the same position at the same week."),
        ("Rivalries", "#rivalries, team pages", "FiveThirtyEight's historical NFL scores (1920 to 1998) and nfldata (1999 on).",
         "Franchises keep their history through moves and renames, the way the NFL counts it. Classic games score points for playoff stakes (Super Bowl 40, conference title 30, other playoff rounds 15 to 22), a finish within 3 points (15) or 7 (8), overtime (10), 60+ combined points (8) or 50+ (4), and an upset (10 when the winner had under a 30% pregame chance, 5 under 40%, from the betting line since 1999 and FiveThirtyEight's Elo before). The top eight with at least 20 points are shown."),
        ("Draft class report cards", "#draftgrades, team pages", "nflverse draft picks with Pro Football Reference's weighted career Approximate Value (AV), 2000 on.",
         "A pick's expected AV comes from a curve AV = a + b x ln(pick) fitted by least squares to its own class, so each class is judged against its own year (older classes have had longer to build AV). A team's score is the sum of AV minus expected AV over its picks. Teams are ranked within the year: A+ for the top 6%, then A, A-, B+, B, B-, C+, C, C- and D in steps of about 9 to 10%, and F for the bottom 10%. Star: an All-Pro or 3+ Pro Bowls. Steal: in the top tenth of the class for AV over expected (and at least 6 over). Missed: a first- or second-round pick expected to give 8+ AV that gave under 35% of it. The last three classes are early grades."),
        ("Ask Fumbull", "#ask, the search box", "The game finder's data: every player game since 1999 from nflverse weekly stats, with nfldata dates and conditions.",
         "The question is read for a stat, most or fewest, how to count it (total, in a single game, per game, or in a single season), a span of years (this season by default; since 1999 for splits like a month, weather, the playoffs, or an opponent, for single-game and single-season records, and when a player is named), and filters for month, weekday, playoffs, home or road, wins or losses, weather, team, opponent, position, and player. Per game needs 4+ games in one season or 8+ across several. Fewest only counts games with real volume (10+ pass attempts, 5+ carries, or 3+ targets). Touchdowns = rushing + receiving."),
        ("Draft pick trade value chart", "#pickvalue", "nflverse draft picks with Pro Football Reference's Approximate Value (AV) for the drafting team, 2000 to 2021 drafts.",
         "Average AV each pick gave its team, smoothed with a curve value = a x e^(-b x (pick - 1)^c) fitted by least squares. What pick 260 gives (about an undrafted player) is taken off and pick 1 is set to 1,000. Rookie contract cost isn't counted. Picks in the draft after next count as the middle of the next round down. Until the draft starts, the order comes from the standings (worst first) without traded or compensatory picks."),
    ]),
]


def toc(sections):
    return "".join(f'<a href="#{slug(s)}">{e(s)}</a>' for s, _ in sections)


def slug(s):
    return "".join(c if c.isalnum() else "-" for c in s.lower()).strip("-").replace("--", "-")


def features_body():
    cards = "".join(
        f'<section class="gl-group" id="{slug(s)}"><div class="card"><h2>{e(s)}</h2><dl class="ft-list">'
        + "".join(f'<dt><a href="{e(u)}">{e(n)}</a></dt><dd>{e(d)}</dd>' for n, u, d in items)
        + "</dl></div></section>" for s, items in FEATURES)
    n = sum(len(i) for _, i in FEATURES)
    return f"""<section class="hero ink"><div class="wrap"><h1>Everything on Fumbull</h1><p>All {n} features in one place, grouped by what you're looking for. Everything is free. For how the numbers are worked out, see <a href="/how-it-works/">How the charts work</a>.</p></div></section>
<section class="sec"><div class="wrap"><nav class="gl-toc" aria-label="Sections">{toc(FEATURES)}</nav><div class="gd-stack">{cards}</div></div></section>"""


def methods_body():
    cards = "".join(
        f'<section class="gl-group" id="{slug(s)}"><div class="card"><h2>{e(s)}</h2>'
        + "".join(f'<div class="mt-item"><h3>{e(n)}</h3><p class="small mute">{e(where)}</p><p><b>Data:</b> {e(src)}</p>{f"<p><b>How:</b> {e(how)}</p>" if how else ""}</div>' for n, where, src, how in items)
        + "</div></section>" for s, items in METHODS)
    return f"""<section class="hero ink"><div class="wrap"><h1>How the charts work</h1><p>Every chart and number on Fumbull, where its data comes from, and the formula behind it. The formulas are deliberately simple so you can check them. Stat terms are explained in the <a href="/glossary/">stat glossary</a>; data sources are thanked on the <a href="/credits/">credits page</a>.</p></div></section>
<section class="sec"><div class="wrap"><nav class="gl-toc" aria-label="Sections">{toc(METHODS)}</nav><div class="gd-stack">{cards}
<p class="note">Spotted a number that looks wrong, or a chart that isn't explained here? <a href="https://github.com/alyssa-adrenull/fumbull/issues">Open an issue on GitHub</a>.</p></div></div></section>"""
