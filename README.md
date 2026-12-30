# Fumbull 🐂🏈

**Never fumble the stats.** Free NFL and college football stats, advanced analytics, and fantasy tools for casual fans, fantasy players, and analysts.

Live site: https://fumbull.com

Fumbull is a static web app with no paywall, and accounts are optional. The browser loads JSON files that are rebuilt every day from open NFL data, and a few small jobs on the server add live scores during games, phone alerts, and dynasty value history.

## What's in it

There are more than 150 features. The full, current list is on [fumbull.com/features](https://fumbull.com/features/) (written from `scripts/guides.py`), and every formula is explained on [fumbull.com/how-it-works](https://fumbull.com/how-it-works/). In short:

- **Games and scores**: this week's slate, a live game ticker, a Red Zone page (every live game at once, with the field for any team inside the 20), stadium weather for outdoor games on game day, live game pages (field with the ball, down and distance, scoreboard clock, red zone highlight, a live drive chart with drive analytics, live win probability, Game calls with the referee crew and coaches, and a foldable live box score), a game centre with drive chart, game flow, and a play-by-play replay for every game since 1999, matchup previews, weekly recaps, the playoff picture and simulator, a What if? season simulator, a clinch tracker, and NFL and College Football Playoff brackets (every NFL one since 1999).
- **Players**: player pages with every stat (about 150), splits, usage, percentiles, career arcs, injury history, similar players, college, draft, and combine, market value, and value history, plus career comparisons by age or season, player news, trends, contract value, the rookie tracker and rookie classes, age curves, records and milestones, the awards race, year in review (with season drive charts, biggest moments, milestones, and last-year comparisons for every team and player since 1999), birthdays with zodiac signs, clutch ratings since 1999, player vs. defense history (by team and head coach), the era adjuster (any season since 1999 moved to another year), the Hall of Fame tracker (active players next to Hall of Famers at the same age), jersey numbers (a page for every number, and every number a player wore), daily trivia, and ten daily mini games (Coin toss, Lineup matchup, Roster rollout, Journeyman, Box score, Gridiron, Routes, Scramble, Laundry, and Nameplate), football bingo for live games, and Super Bowl squares and a prop sheet.
- **Teams**: team pages that span every season since 1999, a page for each season (this year's has the schedule and efficiency by week) with that season's full roster, wins by day of the week (home and away, for teams and players), the stadium guide, the week-by-week playoff odds tracker, head-to-head since 1999, an all-time team builder (draft the best lineup from a franchise's whole history, with or without a salary cap), rivalries back to 1920 with graphs of the lead, margins, scoring, and efficiency, play-calling tendencies, special teams (every season since 1999, in points above average), season twins (the past seasons a team plays most like, and how they ended), fourth down decision grades, referee crew stats, coach pages, draft class report cards, the defense deep dive, offseason needs, the offseason hub, strength of schedule, and team value over time.
- **Stats and history**: stat leaderboards with filters and saved views, advanced analytics (EPA, success rate, win probability added, CPOE, aDOT, and the opponent-adjusted Bull rating for every team, passer, runner, and receiver since 1999), passing by distance (completion and on target rates and throw length for every quarterback since 2006, and a field where you can put him anywhere to see his chances), run lanes (tap a gap to see what any runner gets there, next to the league), the receiver target map (how often a receiver is thrown to in each zone, what he catches, and who finds him), kick from anywhere (drag any kicker to a spot, set the weather, ice him, and see his chance), the matchup field (pick a quarterback and a defense, and the zones where he's strong and they're weak light up), weather and venue splits, the game finder, the greatest games since 1999 ranked by drama, Ask Fumbull (plain-words stat questions), scorigami (every final score since 1920, for the league and each team, with the live chance of a new one), every season since 1999, about 10,000 players from before 1999 (see [Players before 1999](#players-before-1999)), the Hall of Fame, Super Bowl history, franchise timelines back to 1920, on this day, stat of the day, and the stat glossary.
- **Fantasy**: the fantasy hub (start or sit, waiver risers, injuries, matchups, schedule, and a trade calculator) in PPR, half PPR, standard, or custom scoring, redraft or dynasty, and superflex, plus Sleeper league sync, Sleeper league history, a live league scoreboard, league power rankings, the waiver wire assistant, the Season Playbook, weekly consistency, and bye week and fantasy playoff planners.
- **Dynasty and draft**: dynasty and keeper tools, value vs production, value history, the draft kit, a mock draft against bots, incoming rookies and prospect pages, the NFL Draft tracker, a draft pick trade value chart, and draft pick hit rates.
- **Picks**: a pick and win chance for every game from a simple public rating model, with its full track record, plus contests against other fans: pick'em, a survivor pool, predict the standings, the playoff bracket challenge, and playoff fantasy, with leaderboards and private leagues.
- **College football**: Fumbull College, a full college version of the site (see [Fumbull College](#fumbull-college) below).
- **Your settings**: an optional account with a public profile and trophy case, pinned pages, follow players, a notifications page with a switch for each alert, a weekly digest, install as an app (works offline), My team, column picker, embeds for your own site, light and dark mode, display settings, keyboard shortcuts, and share cards.

Fumbull never offers stat downloads or CSV export.

## Fumbull College

Fumbull has a second side for college football (FBS). The **NFL | College** toggle beside the logo switches sides on any page, and the menu, the phone tab bar, and the search box switch with it. Fumbull opens on whichever side you used last. The college pages are laid out like their NFL versions:

- **Home** (`#college`): live and upcoming games, the College Football Playoff, the Top 25 or CFP rankings, the latest results, stat leaders, the recruiting countdown, and your college team once you pick one with ☆ Make my team.
- **Games** (`#college-scores`): every FBS game by week, with Top 25, all FBS, conference, and My team filters. Game pages (`#college-g-<id>`) have the live field, scoreboard clock, game leaders, and TV channel during games, then game flow and win probability, the drive chart with drive analytics, team stats, a foldable box score, scoring plays, biggest plays, and play by play. The College Red Zone (`#college-redzone`) shows every live game at once.
- **Players**, **Teams**, and **Stats** (`#college-players`, `#college-teams`, `#college-leaders`): every FBS player with a stat, every team by conference, standings (`#college-standings`), team pages (`#college-t-<id>`) with the schedule, player stats, recruiting class, and former players now in the NFL, player pages (`#college-p-<id>`) with their season, FBS ranks, and recruiting profile, and the top 100 in every stat category.
- **Compare** (`#college-compare`): two players or two teams head to head.
- **Picks** (`#college-picks`): a pick and win chance for every FBS game from Fumbull's college ratings, with the season's track record.
- **History** (`#college-history`): every season since 1978 (stat leaders from 2004) with week-by-week scores, the final AP Top 25, standings, bowls, and a page for every game.
- **Playoff** (`#college-playoff`): the 12-team College Football Playoff bracket.
- **Jersey numbers** (`#college-numbers`, `#college-number-<n>`): every FBS player who wore each number since 2006 (complete from 2009), ranked, and the numbers schools have retired. Before 2026 a number only counts at a player's last school, because the source keeps one number per player.
- **Trophies and awards** (`#college-awards`): every winner of 15 college awards, with the Heisman Trophy back to 1935.
- **Recruiting** (`#college-recruiting`): the incoming freshmen. Team class rankings, every ranked high school recruit with stars, rating, hometown, and commitment, a signing day calendar counting down to the early signing period (December) and National Signing Day (February), and the latest commitments and flips, for the class signing now and the five before it. Rankings are the 247Sports Composite, through CollegeFootballData.com.

The code is `web/league.js` (the toggle and the college menus), `web/cfb.js` (most college pages, plus `F.cfb` for the others), `web/cfbrecruit.js` (recruiting), `web/cfbnumbers.js` (jersey numbers), and `web/cfbawards.js` (trophies and awards, from `scripts/facts/cfb_awards.txt`). The data is in `web/data/cfb/`:

| Script | Writes | Run by |
| --- | --- | --- |
| `scripts/build_cfb.py` | `teams.json`, `games.json`, `players.json`, and `meta.json` for this season | `cfb-data.yml` |
| `scripts/build_cfb_numbers.py` | `numbers/` (from the rosters `build_cfb.py` fetches, `data/cfb_numbers.json`, and `scripts/facts/cfb_numbers.txt`) | `cfb-data.yml` |
| `scripts/build_cfb_recruiting.py` | `recruiting/` (classes, team points, player profile lookups, and signing dates) | `cfb-recruiting.yml` |
| `scripts/build_cfb_history.py` | `history/` (past seasons) | `cfb-history.yml` |
| `scripts/cfb_live.py` and `scripts/cfb_box.py` | `live.json` and `box/` (not in git) | The droplet, every 15 seconds while a game is on |

All of it needs a CollegeFootballData API key: the `CFBD_API_KEY` secret for the GitHub Actions, and `/etc/fumbull/cfb.env` on the droplet (set by `setup-cfb-live.sh`). Fantasy has no college version, since there's no college fantasy data to build it on.

## How it's built

- **`web/`** is the site. `index.html`, `app.js`, and `app.css` are the app shell with hash routes (`#players`, `#t-KC`, `#stats`, and so on). Each bigger feature is its own script in `web/` (more than 100 of them, such as `history.js`, `mockdraft.js`, or `livecalls.js`) that plugs in through the shared helpers on `window.Fumbull`. `web/data/` holds the built JSON.
- **Phones** (700px and narrower) get shorter pages from `web/mobile.js`: dropdowns for long button rows, a Filters button, and the first 10 rows of long tables and lists. It works on any page with no per-page code. Cards fold through `foldPhone` in `app.js`. Add `class="nocut"` to keep a table whole, `class="nofilt"` to keep filters open, or `data-phshut` to a card that should start folded.
- **Pre-rendered pages** for search engines and link previews are written by `scripts/build_pages.py` and the scripts it calls (`build_seo.py`, `build_matchups.py`, `build_schedule.py`): `/player/`, `/team/`, `/stats/`, `/standings/`, `/scores/`, `/schedule/`, `/matchup/`, `/start-sit/`, `/compare/`, `/picks/`, `/fantasy/rankings/`, `/history/`, `/recap/`, `/features/`, `/how-it-works/`, and `sitemap.xml`. These are generated, so don't edit them by hand.
- **Minified copies** of every script and stylesheet go to `web/min/` (`scripts/build_assets.sh`, run by a GitHub Action after each merge to main). Caddy serves the minified copy when there is one, so you only ever edit the readable files in `web/`.

## Run it locally

```sh
cd web
python3 -m http.server
# open http://localhost:8000
```

Live scores, phone alerts, and value history need the server jobs below, so locally those parts stay empty.

## Data builds

Needs `bash`, `curl`, and Python 3. Most scripts use the standard library only. `build_recaps.py` and the share cards need Pillow, `build_offseason.py` needs pyarrow, and `build_halltracker.py` and `build_onfield.py --all` need numpy.

```sh
scripts/fetch_data.sh 2026          # download raw nflverse files into raw/ (not committed)
python3 scripts/build_data.py 2026  # teams, players, stats, games, and picks in web/data/
python3 scripts/tidy_positions.py   # one label (S) for safeties in every data file
python3 scripts/check_data.py --prev <old data dir>   # sanity checks before anything goes live
python3 scripts/build_recaps.py     # weekly recaps and share images
python3 scripts/build_glossary.py   # the stat glossary
python3 scripts/build_pages.py      # pre-rendered pages, the sitemap, and security.txt
python3 scripts/check_csp.py        # fails if a page breaks the security policy
```

Each feature has its own `scripts/build_<feature>.py` (for example `build_fourth.py`, `build_refs.py`, `build_coaches.py`, or `build_birthdays.py`). The order the daily build runs them in is in `.github/workflows/refresh-data.yml`.

**Keep the existing `web/data/predictions.json` when rebuilding.** Picks for upcoming games are locked the first time they're written, so the track record stays honest.

### Scheduled jobs (GitHub Actions)

| Workflow | When | What it does |
| --- | --- | --- |
| `refresh-data.yml` | Daily, 12:41 UTC | Full NFL rebuild, checks, recaps, TV channels, pages, and sitemap, then commits to main |
| `game-day.yml` | Every 5 minutes in game windows | Rebuilds scores and pages when nflverse's schedule changes |
| `build-assets.yml` | After each merge to main | Minifies scripts and styles into `web/min/` |
| `build-history.yml` | March 1 | Past seasons since 1999, play by play for past game pages, careers, trends, rookies, weather, game finder, injuries, fourth down grades, and on this day |
| `build-pre1999.yml` | When `data/legends.csv` or `data/legacy/` changes (and by hand) | Players from before 1999 |
| `cfb-data.yml` | Sunday, Wednesday, and Friday, August to January | College football data from CollegeFootballData.com, and the college stat of the day |
| `cfb-recruiting.yml` | Daily, 11:30 UTC, and every 3 hours on signing days | College recruiting classes and signing day from CollegeFootballData.com |
| `cfb-history.yml` | February 1 (and by hand) | Past college seasons for College History (backfilled 1978 on; stat leaders from 2004) |
| `college-stats.yml` | May 15 | College stat lines for NFL players (needs the `CFBD_API_KEY` secret) |
| `nfl-draft.yml` | Every 10 minutes during the draft | The live NFL Draft tracker |

Each can also be run by hand from the Actions tab.

### Players before 1999

`scripts/build_pre1999.py` writes `web/data/history/legacy/`: bios from nflverse, career totals for players drafted 1980 to 1998, and year-by-year stats from ESPN's public player stats (saved in `data/legacy/`). Legends those sources don't cover are typed into `data/legends.csv` by hand, one row per season; the notes at the top of the file explain the columns. Merging a change to that file rebuilds the pages by itself, and `python3 scripts/build_pre1999.py --todo` lists the legends still missing.

## Hosting

fumbull.com is served by Caddy on a DigitalOcean droplet. The droplet pulls main every 10 minutes, so anything merged (and each data refresh) goes live on its own. DNS is A records for `fumbull.com` and `www.fumbull.com` pointing at the droplet, and Caddy gets the HTTPS certificates itself.

Each setup script runs once on the droplet with `sudo bash /opt/fumbull/deploy/<script>`, and each is safe to run again:

| Script | What it sets up |
| --- | --- |
| `setup-droplet.sh` | Clones the repo to `/opt/fumbull`, adds the site from `Caddyfile.fumbull` to Caddy (backed up first), and adds the 10-minute pull timer |
| `setup-live.sh` | Live NFL scores (asks for the BALLDONTLIE key) |
| `setup-cfb-live.sh` | Live college scores (asks for the CollegeFootballData key) |
| `setup-push.sh` | Phone alerts (makes the push keys, starts the service, exposes `/push/`) |
| `setup-values-db.sh` | Permanent dynasty value history in SQLite |
| `setup-accounts.sh` | Optional accounts, pick'em, and trivia and mini game leaderboards (asks for the Postmark token, starts the service, exposes `/api/`) |
| `setup-mta-sts.sh` | Serves the MTA-STS policy for mail sent to fumbull.com (needs an `mta-sts` DNS record first) |
| `setup-antiscrape.sh` | Scraping protection: blocks AI training crawlers and site copiers, keeps `/data/` for Fumbull's own pages and search engines, and uses fail2ban to block an address for an hour after 500 pages and files in 10 minutes. Run it again after changing `deploy/antiscrape/`; add `off` to undo it |
| `setup-backups.sh` | Nightly encrypted backups to Backblaze B2 (asks for the bucket and its key, makes the backup password; see [Backups](#backups)) |
| `setup-404.sh` | Shows Fumbull's own page not found (`web/404.html`) for mistyped addresses |

`deploy/Caddyfile.fumbull` also carries the security headers and the Content Security Policy. Changes to it aren't applied automatically: copy the block into `/etc/caddy/Caddyfile` and reload Caddy.

### Live NFL scores

On game days `scripts/live_scores.py` runs every 15 seconds and writes `web/data/live.json` (not in git), which the site re-reads every 15 seconds while a game is on. API keys stay on the server in `/etc/fumbull/`.

- **BALLDONTLIE** gives scores and, on the ALL-STAR plan ($9.99 a month), live player box scores and team stats. The script works out the plan by itself.
- **ESPN's public scoreboard** adds who has the ball, down and distance, the red zone, timeouts, the latest play, the TV channel, stadium weather (AccuWeather) for outdoor games, and, from its game summary, the officiating crew and live drives (`web/data/drives/`). The droplet reads it from `site.web.api.espn.com`, since `site.api.espn.com` refuses DigitalOcean. Player and team stats during games come from BALLDONTLIE, not ESPN, and scores only come from ESPN for playoff games BALLDONTLIE doesn't list. The exceptions are the games that score themselves from ESPN's game summary: bingo, playoff fantasy, and the Super Bowl squares and prop sheet.
- Until February 17, 2027, `scripts/live_record.py` also keeps those player stats as they change during games, in `recordings/` on the server (not in git, not on the site, 100 MB at most), to compare with nflverse's official stats. It makes no extra requests.
- Once nflverse posts a game's final data, that takes over. Picks are graded in the browser from live finals, so they're marked minutes after a game ends.

### Live college scores

`scripts/cfb_live.py` runs every 15 seconds but only does anything while an FBS game is on. It reads ESPN's public college scoreboard each run and CollegeFootballData's `/scoreboard` every 2 minutes as the backup, spaced so the month stays under `CFB_LIVE_CAP` (3,800 by default). It writes `web/data/cfb/live.json`. It also calls `scripts/cfb_box.py`, which saves each college game's box score, drives, and plays from ESPN's public game summary to `web/data/cfb/box/<id>.json` (gitignored): live games about every minute, finished games once, and between games a slow backfill of the season, two games a run. Once the current season is done it walks back through past seasons (2004 on, newest first) the same way, saving even an empty summary so no game is asked for twice. CollegeFootballData's Tier 1 plan is needed.

### Phone alerts

Standard Web Push, so it's free and needs no account or outside service. `web/push.js` subscribes the browser and sends only its push address, the followed player ids, the scoring format, My teams, which alerts are on, and whether this week's picks and today's daily game are done. The switches are on `#notifications`. `push/fumbull_push.py` runs on the droplet as a small API on a local port (8797, or the next free one) behind Caddy's `/push/`, and sends the alerts. A new kind goes in `GROUPS` in `push.js` and `KINDS` in `fumbull_push.py`. Run `setup-push.sh` again after changing the server code; until then the page marks new kinds as coming soon. Playoff games and college finals use ESPN's data, so the apps don't get those alerts while `SOURCES` in `appmode.js` is off. Alerts about someone's own leagues start in the accounts server: a signed-in browser sends it the push address (`/api/me/device`, table `push_devices`, gone when that session ends), and `push_to(user id, kind, message, ttl)` passes the alert to `fumbull_push.py` over `/send`, which Caddy doesn't expose. The rest are in `accounts/league_alerts.py` (see Fantasy leagues). "Your turn to pick" was the first one: `bb_alerts` sends it once per pick when nobody has that draft room in view. Changing these means running both `setup-push.sh` and `setup-accounts.sh` again. The VAPID private key is made on the server and never goes in the repo. Until `setup-push.sh` is run, the alerts box stays hidden.

### Survivor pool

`web/survivor.js` draws `#survivor`, and the accounts API (`/api/survivor/`) holds the rules, picks, and standings. It opens by itself once there's a schedule for 2027 or later: `build_data.py` writes next season's games to `web/data/next-schedule.json` as soon as nflverse lists them, and the API uses that file until `teams.json` has the same games. One entry per person per season, using the same private leagues as pick'em.

### Predict the standings

`web/standings.js` draws `#predict-standings`, and the accounts API (`/api/standings`) keeps everyone's guesses (table `standings`: one row per person per season, a win total per team) and scores them. The first season is 2027. Sheets lock at the season's first kickoff, which comes from `next-schedule.json` or `teams.json` once the schedule is out. Older seasons are scored from `web/data/history/season-<year>.json`.

### Best ball leagues

`web/bestball.js` draws `#bestball` and each league's page and draft room, and the accounts API (`/api/bestball/`) keeps leagues, the draft clock, picks, and queues (tables `bb_leagues`, `bb_teams`, `bb_picks`, and `bb_reports`). `scripts/build_bestball.py` writes the players, projections, and rankings to `web/data/bestball.json` in the daily refresh, with each team's bye week (this season's until the next schedule is out); it follows the same formula as `web/draftkit.js`, so change both together. A thread in the accounts server makes picks when time runs out, and picks up where it left off after a restart. League sizes, rounds, clocks, and the usual lineup and points are listed in both the page and the server (`BB_`). A league that changes its lineup or points keeps them in `bb_leagues.cfg` (JSON, empty for the usual ones); always read them through `bb_cfg()`. `bb_ranks()` orders the players for that lineup and scoring from the projected stats in `bestball.json`. Leagues made before August 1 are practice ones, with bots for empty seats. Reported names: `fumbull_accounts.py reports`, then `rename-league CODE NAME` or `rename-team ID NAME`.

`scripts/bestball_points.py` collects every player's, kicker's, and defense's stats for weeks 1 to 17. The daily refresh writes `web/data/bestball-points/<season>.json` from nflverse (keep every season's file: finished leagues are scored from it), and during games `live_scores.py` writes `web/data/bestball-live.json` (gitignored) from BALLDONTLIE's box scores. nflverse wins game by game, and ESPN's data is never used. `bb_score` in the accounts server turns them into points, best lineups, and standings with each league's own `bb_cfg()` each time something changes, so no scores are stored. A week counts only if the draft finished before its first kickoff. Practice leagues replay the season before theirs. Once a league has scores, `#bestball-<code>` is its season overview (`bestball/scores?wk=all`), `#bestball-<code>-week` is the newest week's lineups, and `#bestball-<code>-w3` is week 3's.

### Fantasy leagues (in testing)

`web/leagues.js` draws `#leagues` and each league's pages (`#league-<code>`, then `-chat`, `-sunday`, `-team`, `-matchups`, `-tape`, `-awards`, `-bench`, `-players`, `-trades`, `-schedule`, `-grades`, `-power`, `-odds`, `-rivals`, `-wrap`, `-records`, `-history`, `-draft`, `-settings`, and `-log`). A full league is a best ball league with `kind='full'` in `bb_leagues`, so it shares the lobby and draft room (`F.draftRoom` in `bestball.js`). When the draft ends, `accounts/full_leagues.py` takes over: rosters, lineups, matchups, waivers, trades, playoffs, and the commissioner's tools, in the `fl_` tables, with routes under `/api/full/`. Its rules are described at the top of that file. Stats come from the same files as best ball. A closed week's scores are stored and don't change; the open week's are worked out each time. A thread checks every 20 seconds for weeks to close, waivers to run, and trades to finish, and catches up after a restart. Injury labels are `inj` in `bestball.json`. Startabull (`checkup()` in `leagues.js`, the lineup check on `-team`) and the Sunday screen (`-sunday`, `need2win()`, and `winOdds()`) are worked out in the browser from the same rows; `bestSpots()` there must fill a lineup the same way as `best()` on the server. Watch the tape (`-tape`, `tape()`) explains a closed matchup in the browser from the stored lineups and `web/data/bigplays/<season>-<week>.json`, which `scripts/build_bigplays.py` writes from nflverse play by play in the daily refresh. The Bull's recap (`BULL` and `bullLines()`) fills lines written ahead of time from the week's awards. League history (`-history`, `history()`) reads every season that `fl_family` ties together; the commissioner's `renew` starts the next one with the same settings. Beginner mode (`GUIDE`, `WORDS`, and `todo()`) is a switch kept in the browser. Weekly awards and team ratings (`week_awards`) are worked out from the closed lineups. Finishes and best weeks in leagues that count go in `fl_cups`, which feeds the trophy case and outlasts the league.

Keeper and dynasty leagues (the `type` rule) are in `accounts/league_keep.py` and `web/leaguekeep.js`. "Start the offseason" makes the next season's league with the same teams (`carry()`), where the week is 0 until its draft ends, and `line_up()` sets the draft up from the keepers or carried rosters. Draft picks are rows in `fl_picks`, and in a trade they sit in the same lists as players, as `pick-<drafts from now>-<round>-<first owner's team id>`. `web/data/bestball.json` has the dynasty values (`dyn`) and the rookies (`rook`).

Team looks, rivalry week, and the season wrap-up are in `accounts/league_fun.py` and `web/leaguefun.js`. A look is a background, a coat color, a bull, and optional horn and gear colors; the names are listed in both files, and `F.teamBadge()` draws one. Rivalry week (the `rivalry` rule, week 12 unless changed, 0 for none) pairs that week's games again from everyone's picks when it opens (`face_off()`), and its winners get a trophy (`fl_cups.riv`). The wrap-up is worked out from the closed lineups each time.

The trade helper (on `-trades`) and pickup picks (on `-players`) are in `web/leaguehelp.js`, worked out in the browser. `perGame()` there must match `proj()` in `accounts/full_leagues.py`. The helper's link opens `#trade` or `#dynasty` with `give`, `get`, `fmt`, `sf`, and `lg` (the league to go back to), which `tradeRead()` in `app.js` fills in without changing the person's saved settings. Fumbull Fantasy shows the calculator on its own page, without the rest of the Fantasy hub.

`#leagues` and `#bestball` look like one page with a switch, and each lists both kinds of league (`hubNav` and `hubMine` in `bestball.js`). Only testers can start one: `fumbull_accounts.py tester NAME` (or the question at the end of `setup-accounts.sh`), and `untester NAME` to take it back. Anyone signed in can join with the link. Leagues made before August 1 are practice ones: the commissioner plays this season's finished weeks one at a time, and a league that catches up with the NFL carries on live.

Draft grades, power rankings, and playoff odds are in `accounts/league_rank.py` and `web/leaguerank.js`. The server grades a draft once, when it ends (`fl_grades`), and saves each team's projected strength as each week opens (`fl_odds`). The browser does the rest from the closed games: the rankings use the same formula as the Sleeper ones in `web/power.js`, and the odds play the season out with a fixed seed, so everyone in a league sees the same numbers. If grading fails, it's logged and the season starts anyway. After changing the server file, run `setup-accounts.sh` again.

The records book (`-records`) and the bench of shame (`-bench`) are in `accounts/league_records.py` and `web/leaguerecords.js`. Nothing is saved: both are worked out from the stored lineups and closed games each time, so a corrected score updates them. The records book reads the same `full/history` answer as the history page, which has each season's best games and most points left on the bench. After changing the server file, run `setup-accounts.sh` again.

Co-managers and the draft day planner are in `accounts/league_plan.py` and `web/leagueplan.js`. A team's manager is `bb_teams.user_id`, its co-manager is a row in `bb_mates`, and the `bb_seats` view has both. To find who runs a team, use `bb_my(T, uid)` or a team's `uids`, never `uid` alone, which is only the manager. An invite link is `#league-<code>-co<key>`. The loser's bracket (the `losers` rule) is games of kind `low` in `fl_games`, from `pair_low()` in `full_leagues.py`.

Draft cheat sheets and watchlists are in `accounts/league_lists.py` and `web/leaguelists.js`. A sheet (`bb_sheets`, `#league-<code>-sheet` or `#bestball-<code>-sheet`) belongs to a team and stores only the top of its order; the rest follows the league's rankings. `order()` on the server and `places()` in `bestball.js` must agree, and `bb_choose()` autopicks from it after the queue. A watchlist (`fl_watch`, `#league-<code>-watch`) belongs to a person, and its alerts are kind `watch`.

League chat is `web/leaguechat.js` and `accounts/league_chat.py` (`lc_` tables, `/api/full/chat`), for everyone with a team in the league and nobody else, from the lobby on. The Bull's recap is stored as just a week number, and the page fills in the words with `bullLines()`. Reactions, polls (a message with `kind` `poll`, one vote per team), and the commissioner's pins are in `lc_reacts`, `lc_votes`, and `lc_pins`. Reported messages: `fumbull_accounts.py reports`, then `remove-message ID` or `keep-message ID`. `accounts/league_alerts.py` queues alerts for trades, waivers, and chat in `la_queue` in the same transaction as what caused them, and a thread sends them and checks live weeks every minute for lineups with a hole and close matchups. After changing these, run `setup-accounts.sh` again, and `setup-push.sh` too for a new kind of alert.

The commissioner log and fixes to weeks that are over are in `accounts/league_boss.py` and `web/leagueboss.js`. Anything the commissioner does goes in `fl_log` with `boss=True`, plus what it was before, and the log page shows exactly those rows. A new commissioner tool has to log itself the same way. After changing the server file, run `setup-accounts.sh` again.

The Send feedback button on the league pages is `web/feedback.js` and `accounts/feedback.py` (table `fb_notes`). Read what came in with `fumbull_accounts.py feedback`, and clear one with `feedback-done ID`. New notes are also emailed to `FEEDBACK_TO` in `/etc/fumbull/accounts.env`, which `setup-accounts.sh` asks for.

### Playoff bracket challenge

Playoff games aren't in `teams.json`, which is regular season only: the app adds them from `po.json` and the bracket files (`F.poSched()` in `app.js`), as weeks 19 to 22, and `live_scores.py` follows them the same way. Past seeds are in `web/data/history/seeds.json` (`scripts/build_seeds.py`).

`scripts/build_bracket.py` reads the playoff seeds, matchups, and results from ESPN's public standings and scoreboard. The daily refresh writes `web/data/bracket.json`, and on the server `live_scores.py` writes `web/data/bracket-live.json` (gitignored) every 10 minutes in January and February and every minute during playoff games; readers use the newer one. Brackets open once every team has played 17 games and the wild card matchups agree with the seeds. `web/challenge.js` draws `#bracket`, and the accounts API (`/api/bracket`) checks, locks, and scores brackets with the same reseeding rules, so a change to the matchup rules has to be made in both.

### Playoff fantasy

`web/pofantasy.js` draws `#playoff-fantasy`: one nine-player lineup per playoff round, each player used once. Rounds come from the bracket's field (above). The accounts API (`/api/pofantasy`) checks and locks lineups player by player and ranks them; its lineup spots (`PF_SLOTS`) have to match `SLOTS` in the page. `scripts/playoff_fantasy.py` works out the points: `live_scores.py` calls it with each playoff game's ESPN summary and it writes `web/data/pofantasy-live.json` (gitignored), and the daily refresh writes `web/data/pofantasy.json` from nflverse, which wins game by game.

### Football bingo

`scripts/bingo.py` holds the bank of squares: ones that mark themselves, each with a rule that runs over a game's play by play, and ones to spot on the broadcast. During games `live_scores.py` runs the rules on the ESPN game summary it already reads for the drive chart and writes `web/data/bingo/<game id>.json` (gitignored, kept 45 days). `web/bingo.js` draws `#bingo` and each game's page, deals party cards in the browser, and marks cards from that file; the accounts API (`/api/bingo/`) deals and scores leaderboard cards from the same file. The page and the server read the squares from `web/data/bingo-bank.json`. After adding or rewording squares, rebuild it with `python3 scripts/bingo.py bank DIR` (a folder of saved game summaries, to measure how often each square happens) or `python3 scripts/bingo.py text` (wording only). Never reuse a square's id.

### Super Bowl squares and prop sheet

`scripts/superbowl.py` holds the prop sheet's questions and the rules that grade them. During the Super Bowl `live_scores.py` runs it on the ESPN game summary it already reads and writes `web/data/superbowl-live.json` (gitignored): the score at the end of each quarter and every settled answer. After the game, add the MVP, coin toss, and Gatorade color to `web/data/superbowl-hand.json`, like `{"2026": {"res": {"mvp": ["aqb"], "coin": ["heads"], "gatorade": ["orange"]}}}` (answer ids are in `web/data/superbowl-props.json`); anything there also overrides the feed. `web/props.js` draws `#props` and `web/squares.js` draws `#squares`; the accounts API (`/api/props`, `/api/squares`) keeps sheets and grids, draws the numbers, locks both at kickoff, and scores them. `scripts/build_squares.py` counts how often each square has hit since 1999. Both history files are rebuilt with the yearly history build.

### Optional accounts, pick'em, and trivia and mini game leaderboards

Accounts are optional: nothing else on the site needs one. `accounts/fumbull_accounts.py` (Python standard library only, SQLite at `/var/lib/fumbull-accounts/accounts.db`) runs as a small API on a local port (8809, or the next free one) behind Caddy's `/api/`. Sign-in is a one-time email link sent through Postmark's HTTPS API (the token lives only in `/etc/fumbull/accounts.env`); the session is an HttpOnly cookie limited to `/api/`. Pick'em reads the schedule from `web/data/teams.json` and `live.json` and refuses picks after kickoff. Daily trivia results are checked on the server, which works out each day's answer the same way `web/trivia.js` does. `web/account.js` draws `#account`, `#signin`, and `#pickem`, and adds the leaderboard card to `#trivia`. `web/profile.js` draws public profiles at `#u-<display name>` (opt-in, each part optional) with a brag card and a trophy case (each season's results and trophies; `tc_save()` in the server copies results that depend on a season's files into the `trophies` table, so they outlast the season), and the profile settings on `#account`. The header button opens your own profile once you're signed in (`#profile` forwards there, or to `#account` when signed out). The mini games (`web/minigames.js`, `#minigames`) read each day's puzzles from `web/data/minigames/days/<n>.json`, written up to 400 days ahead by `scripts/build_minigames.py` in the daily refresh and never changed once written; the server scores each signed-in result again from the same files (`/api/games/`). Each game has its own page (`#minigames-<game>`) with a puzzle calendar and this week's and all-time leaderboards (`/api/games/top`); badges are worked out in the browser from your own results or a profile's numbers, and challenge links carry the friend's result in the URL (`?vs=&vl=&vn=`). For moderation, run `fumbull_accounts.py users`, `rename ID NAME`, or `delete ID` on the droplet. Until `setup-accounts.sh` is run, those pages say accounts are coming.

### Dynasty value history

`scripts/values_db.py` saves each day's Dynasty Dealer values to `/var/lib/fumbull-values/values.db` at 14:30 UTC and exports the per-player files in `web/data/vh/` for the value history charts. The first run backfills weekly estimates since 2019 from DynastyProcess (`scripts/backfill_dp.py`).

### Fumbull Fantasy

fantasy.fumbull.com is the league app: the same league pages, accounts, and servers as fumbull.com, with their own address so sign-in links, alerts, and app links open the right app. Phones and computers can install it from the browser, and `android/` builds an Android app from it.

- **The page:** Caddy serves `web/fantasy-app/index.html` there, with the icons and manifest from the same folder, and sends every other written page to fumbull.com (`deploy/Caddyfile.fantasy`). It loads only the scripts the league pages use, so a league page that needs a new script has to be added there too.
- **What's different:** `web/fantasy.js` has the home page and the phone menu. `web/appmode.js` runs in fantasy mode: only the pages in `KEEP` are offered, and ESPN's and OverTheCap's data loads only while `SOURCES` is on (below). In the add-ons, `F.fantasy` says whether the page is open there.
- **Setup:** add an A record for `fantasy` (same address as fumbull.com), then run `sudo bash /opt/fumbull/deploy/setup-fantasy.sh`. Run it again if `Caddyfile.fantasy` changes.

### Android apps

`android/` builds two apps, Fumbull (`com.fumbull.app`) and Fumbull Fantasy (`com.fumbull.fantasy`), from the same code. `app/build.gradle` sets each one's address and version, and `app/src/fantasy/` has Fumbull Fantasy's name, icon, and pictures. Fumbull is a small wrapper (a Trusted Web Activity) that shows fumbull.com full screen, with its own icon, splash screen, and notifications. Changes to the site reach the app without an app update.

- **App mode:** the Fumbull app opens `/?app=android`. `web/prefs.js` spots that and loads `web/appmode.js`, which leaves out Ko-fi. **`SOURCES` at the top of `appmode.js` covers ESPN and OverTheCap in both apps. It's on while the apps are only test copies on the owner's phone, and has to be `false` before either one goes to a store or to anyone else.** Then their data files never reach the page, the pages built on them aren't offered, and the server skips alerts that come from ESPN. League pages aren't in it either: their links open the Fumbull Fantasy app, or `#getfantasy` if it isn't installed (`MOVED`). Once it's on Google Play, change `STORE` in `appmode.js` to its page there. Inside the add-ons, `F.inApp` says whether the page is open in the app. `F.sources` says whether ESPN's and OverTheCap's data is there. A new page or data file that uses those sources has to be added to the lists at the top of `appmode.js`.
- **Building:** the `android.yml` workflow builds unsigned files of both apps for every pull request that changes `android/`. Signing happens outside this repository, and signing keys must never be committed.
- **Ownership proof:** `web/.well-known/assetlinks.json` lists the fingerprints of the keys allowed to sign each app. Both addresses serve this file. If a build's key isn't there, the app shows a browser address bar. Before the Google Play release, replace the test key's fingerprint with the one from Play Console.

### Backups

`setup-backups.sh` installs `deploy/fumbull_backup.py` as `fumbull-backup` and runs it every night at 08:30 UTC. It copies the accounts, phone alerts, and value history databases while the site keeps running, adds the keys in `/etc/fumbull`, and has [restic](https://restic.net/) encrypt it all before sending it to a private Backblaze B2 bucket. Sign-in links and the email log are left out. Backups are kept for 30 days. On Sundays it also downloads the newest one and compares it, and a failed backup sends an email through Postmark.

- `sudo fumbull-backup list` shows the backups, and `sudo fumbull-backup run` makes one now.
- `sudo fumbull-backup restore accounts` puts the newest copy back (`push`, `values`, or `keys` work too, and an ID from the list picks an older one). It asks first and keeps the replaced file. Anyone who deleted their account after that backup has to be deleted again.
- **New server:** run `setup-droplet.sh`, then `setup-backups.sh` with the saved backup password, and answer no to starting backups. Run `sudo fumbull-backup restore keys`, then the other setup scripts, then `restore accounts`, `restore push`, and `restore values`. Last, run `setup-backups.sh` again to start nightly backups.

The backup password is in `/etc/fumbull/backup.env` and in the owner's password manager. Without it, nobody can open the backups. The 30 days are promised on the privacy page (35 with cleanup), so change `KEEP` and that page together.

## Working on Fumbull

- **New feature?** Add it to the lists in `scripts/guides.py` (features and how it works), and update the credits, privacy, and terms pages and the footer if it touches them. The footer lives in `build_pages.py` (`FOOTER`), and `python3 scripts/sync_footer.py` copies it into the app shell and the pages that aren't rebuilt daily.
- **Security policy**: no inline scripts, `onclick=`, `style="..."` attributes, or `<style>` blocks in pages. Use `addEventListener`, and write `data-s="..."` where you'd want an inline style. `scripts/check_csp.py` fails the build otherwise. Any new outside host (an API, images, or fonts) has to be added to the CSP in `deploy/Caddyfile.fumbull`.
- **Writing**: always use the Oxford comma in site text.

## Data and credits

Fumbull is free because people share their work openly. The full list, with what each source is used for, is on [fumbull.com/credits](https://fumbull.com/credits/).

- [nflverse](https://github.com/nflverse): every NFL stat, play-by-play row, roster, injury report, schedule, draft pick, combine result, and birth date. [nflverse-data](https://github.com/nflverse/nflverse-data) is shared under [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/). [nflfastR](https://github.com/nflverse/nflfastR) supplies the models behind EPA, win probability, and CPOE, and [nfldata](https://github.com/nflverse/nfldata) by Lee Sharpe supplies schedules, results, lines, and head coaches.
- [FTN Data](https://ftnfantasy.com) via nflverse: charting of every pass since 2022, for on target rates and drops, shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The files in `web/data/passing/` and `web/data/targetmap/` that use it are shared under the same license.
- [BALLDONTLIE](https://www.balldontlie.io): live NFL scores, box scores, and team stats.
- [ESPN](https://www.espn.com/nfl/scoreboard)'s public scoreboard: ball position, down and distance, TV channels, officiating crews, live college games, playoff seeds and matchups, and live scoring for bingo, playoff fantasy, and the Super Bowl games. Its public player stats also cover many careers from before 1999. Read by the server and the data builds only, never by your browser.
- [OverTheCap.com](https://overthecap.com), through nflverse: contracts, cap numbers, and free agents.
- [CollegeFootballData.com](https://collegefootballdata.com): the College section, college stat lines, and prospect pages. Not official NCAA data.
- [Wikipedia](https://en.wikipedia.org/): older and retired jersey numbers, All-Pro and Pro Bowl years, and year-by-year stats for legends from before the 1980s, shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Fumbull's copies (such as `scripts/facts/honors.txt`) are shared under the same license.
- [Sleeper](https://docs.sleeper.com/): league sync and the league tools. Your browser talks to Sleeper directly, and Fumbull stores nothing about your league.
- [Dynasty Dealer](https://www.dynastydealer.com): market values. Their terms require a visible "Values by Dynasty Dealer" link wherever the values appear.
- [FiveThirtyEight](https://github.com/fivethirtyeight/nfl-elo-game): scores from 1920 to 1998 for the rivalry, history, and scorigami pages, shared under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). A copy is in `data/nfl_games_538.csv`.
- [DynastyProcess](https://github.com/dynastyprocess/data): weekly dynasty values back to 2019 for the estimated part of the value history charts, under GPL-3.0.
- Team badges are Fumbull's own design (the abbreviation in the team's colors), not official logos: `tmb()` in `web/app.js`, `web/cfb.js`, and `scripts/build_pages.py`, `badge()` for share images in `web/app.js` and `scripts/ogcard.py`, with the colors in `web/app.css` (copied in `web/embed/embed.css`).
- The bull logo is reworked from public-domain (CC0) [Openclipart](https://openclipart.org/) art. Fonts are [Rubik](https://fonts.google.com/specimen/Rubik) and [Inter](https://fonts.google.com/specimen/Inter) under the SIL Open Font License, served from Fumbull's own server.

Projections, waiver picks, and game picks are simple in-house formulas, not a betting or ranking service. Picks are for fun, not betting advice.

Fumbull is a fan project. It is not affiliated with or endorsed by the NFL, the NCAA, any team, ESPN, nflverse, OverTheCap.com, BALLDONTLIE, CollegeFootballData.com, Sleeper, Dynasty Dealer, DynastyProcess, or FiveThirtyEight. Live numbers are unofficial and get replaced by nflverse's final data after each game.

## Support

Fumbull is free and stays free. If it helps you, the ♥ Support button in the app lets you chip in.

## License

The code is under the [MIT License](LICENSE). The Fumbull name, wordmark, and logo are reserved, and the data in `web/data/` keeps the licenses of its sources above.
