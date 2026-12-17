# Fumbull 🐂🏈

**Free NFL stats, advanced analytics and fantasy tools for fans, fantasy players and analysts.**

Fumbull is a static web app: no server, no accounts, no paywall. Everything runs in the browser from JSON files built from open NFL data.

Live site: https://fumbull.com

## What's in it

- **Home**: this week's slate with implied totals, top performers, and a follow list saved in your browser.
- **Games**: a game centre for every game with win probability, drive chart, box score, biggest plays and full play-by-play.
- **Players and teams**: profiles with every tracked stat (about 150, all positions including defense, kickers and punters), EPA, CPOE, usage and snap shares, plus team dashboards and standings.
- **Stats**: leaderboards for any stat, for players or teams, including advanced numbers like success rate, PROE, third down and red zone.
- **Compare**: two players or two teams side by side.
- **Fantasy**: start/sit, waiver risers, injuries, matchups, rest-of-season schedule and a trade analyzer, with PPR, half PPR and standard scoring. Season rankings live on the Players page.
- **Picks**: weekly game picks from a simple margin-rating model, with a backtest record.
- **Search and splits**: find any player or team fast, and see weekly splits, usage and efficiency.
- **Percentiles**: where each QB, RB, WR and TE ranks among their position on the numbers that matter.
- **Trade analyzer**: rest-of-season projected points for both sides of a fantasy trade.

## Hosting

`web/` is plain static files. fumbull.com is served by Caddy on a DigitalOcean droplet:

- `deploy/setup-droplet.sh` is the one-time setup (run as root on the droplet). It clones this repo to `/opt/fumbull`, adds the site from `deploy/Caddyfile.fumbull` to the existing Caddyfile (backing it up, and restoring it if Caddy rejects the change), and installs a systemd timer that runs `git pull` every 10 minutes.
- `.github/workflows/refresh-data.yml` rebuilds `web/data/` from nflverse every day at 12:41 UTC and commits any changes. The droplet picks them up on its next pull. You can also run it by hand from the Actions tab.
- DNS: A records for `fumbull.com` and `www.fumbull.com` pointing at the droplet. Caddy gets the HTTPS certificates by itself.

## Run it locally

```sh
cd web
python3 -m http.server
# open http://localhost:8000
```

## Refresh the data

Needs `bash`, `curl` and Python 3 (standard library only).

```sh
scripts/fetch_data.sh 2026          # downloads raw nflverse files into raw/ (not committed)
python3 scripts/build_data.py 2026  # writes web/data/*.json
python3 scripts/build_pages.py      # pre-renders player and team pages and the sitemap
```

`scripts/build_pages.py` writes plain HTML pages that search engines can read without JavaScript: `web/player/<name>/` for every player with a stat this season, `web/team/<abbr>/` for each team, the `web/players/` and `web/teams/` directories, and `web/sitemap.xml`. Each page links into the app for the interactive views. The daily Action runs it and commits the result.

`scripts/check_data.py --prev <old data dir>` checks a rebuild before it goes live (32 teams, sane records, every week's games, locked picks unchanged). The daily Action runs it and skips the commit if it fails.

`scripts/pbp.py` turns play-by-play into one file per week under `web/data/games/`, and `scripts/predict.py` writes `web/data/predictions.json`.

**Keep the existing `web/data/predictions.json` when rebuilding.** Picks for upcoming games are locked the first time they're written, so the track record stays honest.

## Live scores

Fumbull uses two data sources and stays free. [nflverse](https://github.com/nflverse) is the record: history, play-by-play metrics, the game centre and the daily rebuild. [BALLDONTLIE](https://www.balldontlie.io) fills in while games are on.

On game days the droplet runs `scripts/live_scores.py` every 15 seconds (a systemd timer installed by `deploy/setup-live.sh`). It writes `web/data/live.json`, which isn't tracked in git, and the site re-reads it every 15 seconds while a game is on. The API key stays on the server in `/etc/fumbull/live.env`.

- Free plan (5 requests a minute): scores, quarter scores and game status, fetched every 30 seconds.
- ALL-STAR plan ($9.99 a month, 60 requests a minute): adds live player box scores every 15 seconds, shown on the game page with live fantasy points, and live points for followed players on the home page.

The script works out the plan by itself. If the stats endpoint says no, it sticks to scores and asks again every 10 minutes. Once nflverse posts a game's final data, that takes over.

To turn it on, sign up at balldontlie.io, copy your API key, then on the droplet run `sudo bash /opt/fumbull/deploy/setup-live.sh` and paste the key when asked.

## Project layout

```
scripts/
  fetch_data.sh   download raw nflverse CSVs
  build_data.py   build teams, players and stats JSON
  catalog.py      the list of every stat and how it is totalled
  pbp.py          play-by-play, game centre files and play-level stats
  predict.py      the picks model
  check_data.py   sanity checks run before data goes live
  build_pages.py  pre-rendered player and team pages plus sitemap.xml (for search engines)
deploy/
  setup-droplet.sh    one-time droplet setup
  Caddyfile.fumbull   the Caddy site block
web/
  index.html, app.css, app.js   the whole app (hash routes such as #players, #t-KC, #stats)
  data/                         built JSON the app loads
  player/, team/, players/, teams/, sitemap.xml   pre-rendered pages (generated, don't edit)
.github/workflows/refresh-data.yml   daily data rebuild
```

## How the numbers are made

Projections, waiver picks and game picks are simple in-house formulas, not betting or ranking services:

- **Projection**: half last-4-game average, half season average, adjusted by the opponent's points allowed to the position (capped at ±15%). Ruled-out players get 0.
- **Waiver risers**: players outside the top 14 QB / 30 RB / 40 WR / 14 TE whose last two games beat their earlier form.
- **Picks**: a margin rating per team built from past results.

Data is refreshed daily, and on game days `.github/workflows/game-day.yml` checks nflverse's schedule every 5 minutes during game windows and rebuilds when scores change (`scripts/game_window.py` decides if a game is on). Full play-by-play and player stats still arrive after games and overnight. True in-game updates would need a paid feed.

## Data and credits

All NFL data comes from the [nflverse](https://github.com/nflverse) project. Huge thanks to its maintainers.

- [nflverse-data](https://github.com/nflverse/nflverse-data): play-by-play, weekly player and team stats, snap counts, injury reports and player info. nflverse data is shared under [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- [nfldata](https://github.com/nflverse/nfldata) by Lee Sharpe: schedule, results and betting lines.
- nflverse weekly rosters: Sleeper player ids, used to match a connected Sleeper league's rosters.
- [Sleeper](https://docs.sleeper.com/): league sync in the fantasy hub. Visitors' browsers call Sleeper's free public API directly; Fumbull stores nothing on a server.
- [BALLDONTLIE](https://www.balldontlie.io): live scores during games (fumbull.com only).
- FTN charting data, if added later, is licensed by FTN under [CC-BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), so anything built from it must be shared under the same license with credit to FTN Data. Fumbull doesn't use it yet.

The play-level stats (EPA, win probability, CPOE and friends) come from the [nflfastR](https://github.com/nflverse/nflfastR) models.

Fumbull is not affiliated with or endorsed by the NFL, its teams, nflverse or BALLDONTLIE. Live scores are not official league data.

## Support

Fumbull is free and stays free. If it helps you, the ♥ Support button in the app lets you chip in.

## License

The code is under the [MIT License](LICENSE). The Fumbull name, wordmark and logo are reserved, and the data in `web/data/` keeps the licenses of its sources above.
