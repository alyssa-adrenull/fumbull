#!/usr/bin/env python3
"""The Fumbull stat glossary: plain-English explainers for every stat and tool on the site.

This file is the one place the definitions live. It writes:

  web/data/glossary.json   used by web/gq.js (the "?" next to stat labels) and the #glossary page
  web/glossary/index.html  the static, search-friendly glossary page

Each term has an id (the anchor: /glossary/#epa, #glossary-epa in the app), a name, a group,
a one-line summary (shown in the "?" popover), a longer explainer, an example, and `labels`:
the exact column or tile labels used around the site that should get a "?" link to it.
Edit the text here and run:

  python3 scripts/build_glossary.py
"""
import html
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_pages import DATA, WEB, page  # noqa: E402

e = html.escape

GROUPS = [
    ("advanced", "Advanced analytics"),
    ("passing", "Passing"),
    ("receiving", "Rushing and receiving"),
    ("usage", "Usage and opportunity"),
    ("fantasy", "Fantasy"),
    ("picks", "Picks, lines, and odds"),
    ("team", "Teams, standings, and playoffs"),
    ("defense", "Defense"),
    ("special", "Kicking, punting, and returns"),
]

# id, name, group, summary, explainer, example, labels
TERMS = [
    # ---------- advanced ----------
    ("epa", "EPA (expected points added)", "advanced",
     "How many points a play added to a team's expected score, given down, distance, and field position.",
     "Every situation on a football field is worth some number of points on average. First and 10 at your own 25 is worth about 1 point "
     "to the offense, because of how often drives from there end in a touchdown, a field goal, a punt, or a turnover. EPA is the change "
     "in that value from before a play to after it. A big gain or a touchdown adds points; a sack, a penalty, or a turnover takes them away. "
     "Adding up EPA, or averaging it per play, tells you how much a player or team helped their scoring chances, which yards alone can't: "
     "a 4-yard run on 3rd and 3 is worth far more than a 4-yard run on 3rd and 10. "
     "Per play, 0 is about league average, +0.1 is very good for an offense and +0.2 is elite. For a defense, lower (negative) is better.",
     "First and 10 at your own 25 (about 1 expected point). A 40-yard catch puts the team at first and 10 on the opponent's 35 "
     "(about 3 expected points). That play added about +2 EPA.",
     ["EPA", "Off EPA", "Offense EPA per play", "Defense EPA per play allowed", "EPA per play", "Passing EPA", "Rushing EPA",
      "Receiving EPA", "EPA per dropback", "EPA per carry", "EPA per target", "Best offense, EPA per play", "Passing EPA by week",
      "Efficiency by week", "Def EPA", "EPA/play", "EPA allowed", "EPA per run"]),
    ("success-rate", "Success rate", "advanced",
     "The share of plays that gained positive EPA, meaning they left the offense better off than before.",
     "Success rate counts a play as a success when its EPA is above zero. In practice that is roughly 40% or more of the yards needed on "
     "first down, 60% on second down, and a conversion on third or fourth down. It rewards staying on schedule rather than big plays, so "
     "it pairs well with EPA: a team with a high EPA but low success rate lives on explosive plays, while a high success rate means it "
     "moves the ball steadily. League average is around 45%. Dropback, rush, and target success rate are the same thing for pass plays, "
     "runs and plays where the player was targeted.",
     "On first and 10, a 5-yard run is a success and a 2-yard run usually is not. On 3rd and 6, a 5-yard catch is not; a 6-yard one is.",
     ["Success rate", "Dropback success rate", "Rush success rate", "Target success rate", "SR", "Success (EPA)"]),
    ("success-yards", "Success rate by yards", "advanced",
     "The share of plays that gained enough for the down and distance: 40% of the yards to go on first down, 60% on second, all of them on third or fourth.",
     "The original version of success rate, with a set yardage target for each down. A play that hits its target keeps the offense on schedule; one "
     "that ends in a turnover is never a success. It doesn't care how far past the target a play goes, so a 7-yard gain and a 70-yard touchdown on "
     "first and 10 count the same. Success (EPA), used on the rest of the site, asks whether the play raised the team's expected points instead. "
     "The two agree on most plays. League average is around 46%.",
     "On 2nd and 5, a 3-yard run is a success (60% of 5). On 3rd and 5, the same 3-yard run is not.",
     ["Success (yards)", "Success allowed"]),
    ("bull-rating", "Bull rating", "advanced",
     "Fumbull's own opponent-adjusted value: how much better than average a team or player was, given the situation and who they played.",
     "Raw numbers flatter anyone with an easy schedule. The Bull rating compares every run and pass with the league average for the same down, distance, "
     "and part of the field, then works out how good every offense and defense was at the same time, so big games against bad defenses count for less. "
     "Each play is scored on a mix of EPA and success rate by yards, and plays in blowouts count less. Teams are in points a game better than average, and players are in "
     "points per 100 dropbacks, runs, or targets. It's the same idea as FTN's DVOA, but the formula is ours, so the numbers won't match. "
     "For a team, +3 is good and +6 is among the league's best. Zero is average.",
     "Two offenses both average +0.05 EPA per play. One did it against the league's best defenses, so its Bull rating is higher.",
     ["Bull rating", "Bull rating by season"]),
    ("cpoe", "CPOE (completion percentage over expected)", "advanced",
     "How much more often a quarterback completes passes than an average QB would on the same throws.",
     "Plain completion percentage favours quarterbacks who throw short and easy passes. CPOE adjusts for that. A model estimates how "
     "likely each throw was to be caught, using things like how far downfield it went, where on the field it was thrown, the down and "
     "distance, and whether the QB was under pressure. CPOE is the QB's actual completion rate minus that expected rate. "
     "0 is average, +3 or more is very good and +5 is elite. A negative CPOE on a short-throwing QB is a warning sign.",
     "A QB completes 64% of his passes, but on his throws an average quarterback would complete 60%. His CPOE is +4.0.",
     ["CPOE", "Completion % over expected"]),
    ("on-target", "On target rate", "passing",
     "The share of a quarterback's passes that were catchable, whether or not they were caught.",
     "Completion percentage blames the quarterback for drops. On target rate doesn't: it counts every pass a receiver could have caught. Throwaways are "
     "left out, and passes knocked away by a defender don't count as on target. FTN's charters judge every pass, starting in 2022. League average is about 75%, "
     "and it falls quickly with distance: about 81% on throws of 0 to 10 yards and 50% on throws of 21 to 30.",
     "A quarterback throws 30 passes: 20 are caught, 3 are dropped, 2 are thrown away, and 5 miss. He was on target on 23 of 28, or 82%.",
     ["On target", "On target %", "On target chance"]),
    ("proe", "PROE (pass rate over expected)", "advanced",
     "How much more often a team passes than an average team would in the same situations.",
     "Teams pass more when they're behind, on third and long, and late in halves, so raw pass rate mostly reflects game script. "
     "PROE compares a team's actual pass rate with the rate a model expects from the down, distance, score, time left, and field position. "
     "A positive PROE means the team chooses to throw more than the situation calls for; a negative one means it leans on the run. "
     "It's a good read on a coach's philosophy, and on which offenses will feed their receivers.",
     "In situations where an average team passes 58% of the time, a team throws 63% of the time. Its PROE is +5%.",
     ["Pass rate over expected", "PROE", "Pass or run?", "Pass or run? Every team"]),
    ("early-down-pass-rate", "Early-down pass rate", "advanced",
     "How often a team passes on first and second down, when it has a real choice.",
     "Third downs and late-game situations force teams' hands. On first and second down, play calling is much more of a choice, so this "
     "number shows how pass-happy an offense really is. Analytics generally favour passing more on early downs, because passes gain more "
     "EPA on average than runs.",
     "A team runs 200 first- and second-down plays and 110 are dropbacks: a 55% early-down pass rate.",
     ["Early-down pass rate"]),
    ("explosive-play-rate", "Explosive play rate", "advanced",
     "The share of plays that gained 20+ yards through the air or 10+ yards on the ground.",
     "Big plays decide a lot of games. Fumbull counts a pass play gaining 20 or more yards, or a run gaining 10 or more, as explosive, and "
     "divides by all plays. A high rate means an offense can score from anywhere; on defense, a low rate means it limits big plays.",
     "60 plays, 4 runs of 10+ yards, and 3 passes of 20+ yards: 7 of 60, an explosive play rate of 11.7%.",
     ["Explosive play rate"]),
    ("yacoe", "YAC over expected", "advanced",
     "Yards after the catch beyond what a model expects, given where and how the ball was caught.",
     "Some catches come with open field in front of them, others in traffic. A model estimates the yards after the catch an average "
     "receiver would gain on each catch. YAC over expected is what the receiver actually gained minus that number, so it measures elusiveness "
     "and speed with the ball rather than scheme. Shown as a total and per catch.",
     "A receiver catches a slant expected to produce 4 yards after the catch, breaks a tackle, and gains 12. That's +8 YAC over expected.",
     ["YAC over expected", "YAC over expected per catch", "YACOE"]),
    ("win-probability", "Win probability", "advanced",
     "The chance a team wins from the current moment of a game, based on score, time, field position, and the pre-game line.",
     "Win probability is estimated from thousands of past games in similar situations. The game page draws it as a line across the game, "
     "so you can see which plays swung it most. Win probability added (WPA) is how much a single play moved it. Added up over a season, it's in "
     "wins: a quarterback with +3.00 WPA moved his team's odds by the same amount as three games going from no chance to certain. It rewards big moments, so "
     "it says more about what happened than about what comes next.",
     "Down 3 with the ball at midfield and two minutes left, a team might have about a 35% chance to win.",
     ["Win probability", "WP", "WPA", "Win probability added", "Total WPA", "WPA with runs", "Offense WPA", "Defense WPA"]),
    ("drive-chart", "Drive chart", "advanced",
     "Every possession in a game, where it started and ended on the field and how it finished.",
     "Each bar on the game page is one drive: its start and end on the field, how many plays it took, and whether it ended in a "
     "touchdown, field goal, punt, turnover, or the end of a half.",
     "A drive that starts at the 25 and ends in a touchdown fills the bar all the way to the end zone.",
     ["Drive chart"]),

    # ---------- passing ----------
    ("completion-pct", "Completion %", "passing", "Completed passes divided by pass attempts.",
     "The classic accuracy number. It depends a lot on how far the QB throws, so read it alongside CPOE and air yards. Recent league average "
     "is about 65%.", "25 completions on 37 attempts is a 67.6% completion rate.", ["Completion %", "Cmp %", "Cmp/Att"]),
    ("yards-per-attempt", "Yards per attempt (Y/A)", "passing", "Passing yards divided by pass attempts.",
     "One of the best simple passing numbers, because incompletions count against it. About 7 is average; 8 or more is very good.",
     "280 yards on 35 attempts is 8.0 yards per attempt.", ["Y/A", "Yards per attempt"]),
    ("td-int-pct", "TD % and INT %", "passing", "Touchdowns, or interceptions, per pass attempt.",
     "Rates instead of totals, so you can compare quarterbacks who have thrown very different amounts. About 4.5% TD and 2.5% INT is typical.",
     "30 TDs on 600 attempts is 5.0%; 12 interceptions is 2.0%.", ["TD %", "INT %"]),
    ("air-yards", "Air yards", "passing",
     "How far the ball travelled past the line of scrimmage before it was caught or fell incomplete.",
     "Air yards measure how far downfield a QB is throwing, or a receiver is being thrown to. For passers, nflverse counts completed air "
     "yards; for receivers, all targeted air yards, caught or not, which makes it a strong sign of opportunity. A deep target that falls "
     "incomplete still adds air yards.",
     "A receiver is targeted 15 yards downfield and 25 yards downfield, catching one. He has 40 air yards.",
     ["Air yards"]),
    ("adot", "aDOT (average depth of target)", "passing", "Air yards per target: how far downfield a player is usually thrown to.",
     "A low aDOT (under 7) means short, high-percentage targets, typical of slot receivers and running backs. A high aDOT (13+) means a "
     "deep threat whose weeks swing more. For a quarterback it's the average distance of his throws, caught or not, also called average intended air yards: about 8 is normal.", "120 air yards on 10 targets is an aDOT of 12.0.", ["Avg depth of target", "aDOT", "Avg intended air yards"]),
    ("yac", "Yards after catch (YAC)", "passing", "Yards gained after the ball was caught.",
     "Receiving yards are air yards on the catch plus yards after the catch. For a quarterback, YAC is how much his receivers added after "
     "his completions. See also YAC over expected.", "Caught 5 yards past the line, then run 15 more: 15 YAC.",
     ["Yards after catch", "YAC per catch", "YAC"]),
    ("pacr-racr", "PACR and RACR", "passing", "Yards per air yard, for passers (PACR) and receivers (RACR).",
     "Divides actual yards by air yards. Above 1.0 means the player turns air yards into more yards than thrown, usually through YAC or a "
     "high catch rate. Below 1.0 often means deep, low-percentage targets.", "800 receiving yards on 1,000 air yards is a RACR of 0.80.",
     ["PACR (yards per air yard)", "RACR (yards per air yard)", "PACR", "RACR"]),
    ("sacks-taken", "Sacks taken", "passing", "Times a quarterback was tackled behind the line on a pass play.",
     "Sacks cost yards and often drives. They reflect the offensive line and the QB's habit of holding the ball. Sack fumbles are fumbles "
     "on those plays.", "3 sacks for 21 yards lost in a game.", ["Sacks taken", "Sacked", "Sack yards lost", "Sack fumbles", "Sack fumbles lost"]),
    ("scrambles", "Scrambles", "passing", "Planned pass plays where the quarterback ran instead.",
     "Designed QB runs count as rushes; scrambles start as dropbacks, so they're tracked separately.", "4 scrambles for 31 yards.",
     ["Scrambles", "Scramble yards"]),

    # ---------- rushing and receiving ----------
    ("yards-per-carry", "Yards per carry", "receiving", "Rushing yards divided by carries.",
     "The simplest efficiency number for running backs, but it's skewed by a few long runs. Rush success rate and EPA per carry tell you "
     "more about consistency. About 4.3 is typical.", "90 yards on 20 carries is 4.5 yards per carry.", ["Yards per carry", "Y/C"]),
    ("catch-rate", "Catch rate", "receiving", "Catches divided by targets.",
     "Depends on depth: short targets are caught far more often. Compare it with aDOT.", "7 catches on 9 targets is a 77.8% catch rate.",
     ["Catch rate"]),
    ("yards-per-target", "Yards per target", "receiving", "Receiving yards divided by targets.",
     "Better than yards per catch, because incompletions count against it. About 8 is good for a wide receiver.",
     "90 yards on 10 targets is 9.0 yards per target.", ["Yards per target"]),
    ("first-downs", "First downs", "receiving", "Plays that earned a new set of downs.",
     "Moving the chains is the core job of an offense. Passing, rushing, and receiving first downs are counted for the player who gained them.",
     "A 9-yard catch on 2nd and 7 is a receiving first down.", ["Passing first downs", "Rushing first downs", "Receiving first downs"]),
    ("two-point", "2-point conversion", "receiving", "A play from the 2-yard line after a touchdown, worth 2 points instead of a kick for 1.",
     "Counted for the passer, rusher, or receiver who scored it.", "A TD then a successful 2-point pass makes it an 8-point possession.",
     ["2-pt conversions"]),
    ("fumbles", "Fumbles and fumbles lost", "receiving", "A fumble is dropping the ball while carrying it; lost means the other team recovered.",
     "Only fumbles lost change possession, and they cost 2 points in most fantasy formats.", "2 fumbles, 1 lost.",
     ["Fumbles", "Fumbles lost", "Unforced fumbles", "Fumbles forced by opponent"]),
    ("touches", "Touches", "receiving", "Carries plus catches: how often a player has the ball in his hands.",
     "Touches per game is a quick read on a running back's workload.", "18 carries and 4 catches is 22 touches.", ["Touches/g", "Touches"]),

    # ---------- usage ----------
    ("target-share", "Target share", "usage", "The share of a team's pass targets that went to a player.",
     "Opportunity is the most stable fantasy signal, and target share is the cleanest measure of it for receivers. 20% is solid, 25% is a "
     "team's clear number one and 30% is elite.", "A team throws 36 passes and 9 go to one receiver: a 25% target share.",
     ["Target share", "Tgt share"]),
    ("air-yards-share", "Air yards share", "usage", "The share of a team's air yards that went to a player.",
     "Shows who the team is trying to get the ball to downfield, even when those passes fall incomplete.",
     "A team throws for 300 air yards and 105 target one receiver: a 35% air yards share.", ["Air yards share"]),
    ("wopr", "WOPR (weighted opportunity rating)", "usage", "Target share and air yards share combined into one opportunity number.",
     "WOPR = 1.5 × target share + 0.7 × air yards share. It was built to predict fantasy points for receivers. Above 0.7 is elite; "
     "0.4 to 0.6 is a solid starter.", "25% target share and 35% air yards share: 1.5 × 0.25 + 0.7 × 0.35 = 0.62.", ["WOPR"]),
    ("snap-share", "Snap share", "usage", "The share of a team's plays a player was on the field for.",
     "A player can't score if he isn't on the field. Rising snap share is often the first sign of a bigger role.",
     "On the field for 52 of 65 offensive plays: an 80% snap share.",
     ["Snap %", "Offensive snap share", "Defensive snap share", "Special teams snap share", "Snaps", "Offensive snaps"]),
    ("red-zone", "Red zone", "usage", "Inside the opponent's 20-yard line.",
     "Most touchdowns start in the red zone, so red zone carries and targets predict TDs. Goal-line carries are inside the 5. End zone "
     "targets are passes thrown into the end zone. Red zone TD % is touchdowns per red zone trip.",
     "A team gets inside the 20 four times and scores two touchdowns: a 50% red zone TD rate.",
     ["Red zone trips", "Red zone TD %", "Red zone carries", "Goal-line carries (inside 5)", "Red zone targets", "End zone targets"]),
    ("third-down", "3rd and 4th down conversion %", "usage", "How often a team gains a first down (or scores) on third or fourth down.",
     "Staying on the field on third down keeps drives alive. League average on third down is about 40%.",
     "Converting 6 of 14 third downs is 42.9%.", ["3rd down conversion %", "4th down conversion %"]),
    ("drives-scoring", "Drives ending in points", "usage", "The share of a team's drives that ended in a field goal or touchdown.",
     "A simple, honest measure of an offense. Drives ending in a TD is the same count for touchdowns only.",
     "11 drives, 5 scores: 45% of drives ended in points.", ["Drives ending in points", "Drives ending in a TD"]),

    # ---------- fantasy ----------
    ("ppr", "PPR, half PPR, and standard scoring", "fantasy", "Fantasy scoring formats that differ only in points per catch: 1, 0.5 or 0.",
     "All formats give 1 point per 10 rushing or receiving yards, 1 per 25 passing yards, 6 per rushing or receiving TD, 4 per passing TD, "
     "-2 per interception or fumble lost, and 2 per 2-point conversion. PPR (points per reception) adds a full point per catch, half PPR "
     "half a point, and standard none. PPR boosts pass-catching backs and high-volume receivers. Pick your format in the top bar and Fumbull "
     "uses it everywhere.", "6 catches, 80 yards, and a TD: 14 points in standard, 17 in half PPR, 20 in PPR.",
     ["PPR", "PPR points", "Half PPR points", "Standard points", "Pts", "PPR per game", "PPR points per game", "Career PPR points",
      "PPR points by week", "PPR points by season", "Fantasy"]),
    ("dst", "D/ST scoring", "fantasy", "Fantasy points for a team defense and special teams.",
     "Fumbull uses the common standard: 1 per sack, 2 per interception or fumble recovery, 2 per safety, 2 per blocked kick, 6 per defensive "
     "or return TD, plus points for holding opponents to few points (10 for a shutout, down to negative points for 35 or more).",
     "3 sacks, 2 interceptions, and 9 points allowed: 3 + 4 + 4 = 11 points.", ["D/ST", "DEF", "To DEFs"]),
    ("projection", "Projection", "fantasy", "Fumbull's estimate of a player's fantasy points this week.",
     "Half the player's average over the last 4 games plus half his season average, nudged up or down by up to 15% for how many points "
     "the opponent allows to his position. Players ruled out are projected 0. Simple on purpose, so you can see why a number is what it is.",
     "Last-4 average 16, season average 14, against a defense that allows 10% more than average: (8 + 7) × 1.10 = 16.5.",
     ["Proj", "Week 15 projection", "2027 proj"]),
    ("opp-rank", "Opponent rank (matchup)", "fantasy", "How many fantasy points a defense allows to a position, ranked 1 (toughest) to 32 (easiest).",
     "A defense that has given up the most points to running backs is ranked 32 against RBs: a great matchup.",
     "Starting a WR against the 30th-ranked pass defense for WRs is a plus matchup.",
     ["Opp rank", "Fantasy points allowed per game", "To QBs", "To RBs", "To WRs", "To TEs", "To Ks", "Matchup", "Matchups"]),
    ("boom-bust", "Booms and busts", "fantasy", "Weeks far above or below a player's own average.",
     "The weekly recap compares each player's points with his average from earlier weeks (3 or more games, averaging 8 or more). "
     "Players who left a game early aren't counted as busts.", "A receiver averaging 12 scores 31: a +19 boom.", ["Booms", "Busts"]),
    ("vor", "VOR (value over replacement)", "fantasy", "How many more points a player should score than a freely available player at his position.",
     "Used in the draft kit to compare positions fairly. Replacement level is roughly the best player left on waivers once every team in "
     "your league has filled its starters. A QB projected 350 when replacement QBs score 290 has a VOR of 60.",
     "A RB projected 260 with replacement at 150 (VOR 110) beats a QB projected 350 with replacement at 290 (VOR 60).", ["Value", "VOR"]),
    ("dynasty-value", "Dynasty value", "fantasy", "A 0 to 100 score for a player's worth over the next three seasons, for dynasty and keeper trades.",
     "Fumbull projects each of the next three seasons from recent points per game with an age curve (young players grow a little, and each "
     "position declines past its usual peak: RB 26, WR 29, TE 30, QB 35), subtracts a replacement-level starter, weights the seasons 1, 0.75 "
     "and 0.55, and scales the best player to 100. Rookies with few games lean on where they were drafted. Add up both sides of a trade to compare.",
     "A 24-year-old WR and a 30-year-old RB with the same points this year: the WR keeps more value in years two and three, so he rates higher.",
     ["Dynasty value", "Trade value chart"]),
    ("rounds-saved", "Rounds saved (keepers)", "fantasy", "How many rounds earlier a keeper would go in a draft than the round it costs to keep him.",
     "A keeper is worth it when his cost is later than where he'd be drafted. Fumbull compares the round you pay with where he ranks in a "
     "12-team draft for next season. Three or more rounds saved is a clear keep; zero or less means you could draft him for the same price.",
     "Keeping a player for a 6th-round pick when he'd go in round 2 saves 4 rounds.", ["Rounds saved", "Keeper calculator"]),
    ("similarity", "Similarity (plays like)", "fantasy", "How close a past season is to a player's season so far, from 0 to 100.",
     "Fumbull describes each season by per-game usage and efficiency for the position (for example targets, catch rate, and yards per catch "
     "for receivers), plus age and PPR points a game, puts every number on the same scale, and measures how far apart two seasons are. "
     "100 is a near copy; 80 or more is a close match.", "A receiver with 10 targets a game at age 24 matches other young, high-volume receivers.", ["Similarity", "Plays like"]),
    ("tiers", "Tiers", "fantasy", "Groups of players with similar value, used to plan a draft.",
     "Tiers break where the projected value drops off. If your tier is nearly gone, take one of the last in it; if there are plenty left, "
     "you can wait and fill another position.", "Five RBs are left in tier 2 and one TE in tier 1: take the TE.", ["Tier", "Rankings and tiers"]),
    ("adp", "ADP (average draft position)", "fantasy", "Where a player is usually picked in real fantasy drafts.",
     "ADP comes from many drafts on a site, so it tells you when you'll need to take someone. Fumbull's draft kit ranks players by "
     "projection and VOR instead, because Sleeper's public API doesn't offer ADP. Compare the two in your draft room: a player your ranks "
     "like far more than his ADP is a value pick.", "A player with an ADP of 36 usually goes early in round 3 of a 12-team draft.", ["ADP"]),
    ("waivers", "Waivers", "fantasy", "Players not on a roster in your league, which you can claim.",
     "Fumbull's waiver lists show players outside the top-rostered group whose role is growing: more snaps, targets, or points lately. "
     "Streaming means picking up a kicker or defense each week for a good matchup.", "A backup RB whose starter is out often tops the list.",
     ["Waiver risers", "Waivers"]),
    ("keeper-dynasty", "Dynasty and keeper leagues", "fantasy", "Leagues where you keep some (keeper) or all (dynasty) players from year to year.",
     "Age matters much more there: younger players hold value longer, and running backs usually decline sooner than receivers or QBs.",
     "In dynasty, a 22-year-old receiver can be worth more than a better 29-year-old running back.", ["Age in 2027"]),

    # ---------- picks, lines ----------
    ("spread", "Point spread (the line)", "picks", "The betting market's expected margin of victory.",
     "Written as the favourite minus points: KC −3.5 means Kansas City is expected to win by about 3.5. Fumbull shows the closing line from "
     "the nflverse schedule. To cover, the favourite has to win by more than the spread; the underdog covers by losing by less or winning.",
     "KC −3.5 wins 24-20: KC covers. Wins 24-21: the underdog covers.", ["Line", "Spread"]),
    ("ats", "ATS (against the spread)", "picks", "Whether a pick beat the point spread, not just picked the winner.",
     "Straight up means picking the winner. Against the spread means picking which side covers. Hitting about 52.4% ATS is the break-even "
     "point at standard betting odds, which is why it's hard. A push is when the margin lands exactly on the spread.",
     "Fumbull picks BUF −3. BUF wins by 7: a win ATS.", ["ATS", "Against the spread", "Winners picked", "Winners picked by week"]),
    ("total", "Over/under (total) and implied points", "picks", "The market's expected combined score, and each team's share of it.",
     "O/U 47.5 means the market expects about 47 to 48 total points. With the spread, it gives each team's implied total: the favourite "
     "gets (total + spread) ÷ 2. Fumbull shows those as team points on upcoming games.",
     "Total 47, home −3: home implied 25.0, away 22.0.", ["O/U", "Implied points"]),
    ("power-ratings", "Power ratings", "picks", "Fumbull's rating of each team in points against an average team on a neutral field.",
     "Built from game margins, adjusted for opponents, updated each week. The difference between two ratings plus about 1.5 points for "
     "home field is Fumbull's predicted margin, which gives its pick and win chance.",
     "A +6 team hosts a +2 team: predicted margin about 6 − 2 + 1.5 = 5.5 points.", ["Power ratings", "Predicted", "Pick", "Average miss, points"]),
    ("upset", "Upset", "picks", "An underdog by the betting line winning outright.",
     "The weekly recap lists upsets, biggest spread first, and whether Fumbull saw them coming.", "A 7-point underdog winning 20-17.", ["Upsets"]),
    ("backtest", "Backtest vs locked picks", "picks", "How Fumbull's pick record is kept honest.",
     "Early weeks are a backtest: the model re-ran each game using only results from before it. From the week Fumbull launched on, picks "
     "are locked when made and never edited.", "Week 15 picks were locked before kickoff.", ["Locked picks waiting"]),

    # ---------- teams ----------
    ("point-diff", "Point differential", "team", "Points scored minus points allowed.",
     "A better predictor of future wins than record, because close games are partly luck. PF is points for, PA points against.",
     "396 scored, 258 allowed: +138.", ["Diff", "PF", "PA", "SF point differential"]),
    ("seeds", "Playoff seeds", "team", "Each conference sends 7 teams: 4 division winners (seeds 1-4) and 3 wild cards (5-7).",
     "Seed 1 gets a bye and home field. Ties in record are broken by the NFL's tiebreakers: head-to-head, division record, common games, "
     "conference record, strength of victory, and more. Fumbull's simulator uses a simplified version.",
     "A 12-5 wild card can be the 5 seed behind a 10-7 division winner.", ["Seed", "No. 1 seed", "Now", "AFC if the season ended today",
                                                                         "NFC if the season ended today"]),
    ("playoff-odds", "Playoff odds", "team", "How often a team made the playoffs when Fumbull played out the rest of the season thousands of times.",
     "Each remaining game is simulated with the power ratings, then seeds are set. Projected wins is the average across simulations. "
     "Use 'What if?' to lock a result and see how the odds move.", "In 5,000 seasons a team made it 3,600 times: 72%.",
     ["Proj. wins", "Division", "Playoffs", "What if?"]),
    ("win-pct", "Win %", "team", "Wins plus half of ties, divided by games played.", "Used for standings and tiebreakers.",
     "10-6-1: (10 + 0.5) ÷ 17 = 61.8%.", ["Win %", "W-L", "Record"]),

    # ---------- defense ----------
    ("tackles", "Tackles (solo and assisted)", "defense", "A solo tackle is made by one player; an assisted tackle is shared.",
     "Total tackles is solo plus assisted. Tackles for loss (TFL) bring the ball carrier down behind the line of scrimmage.",
     "2 solo tackles, 3 assists, and 1 TFL.", ["Total tackles", "Solo tackles", "Assisted tackles", "Tackles with assist",
                                               "Tackles for loss", "TFL yards", "Tackles", "TFL"]),
    ("sacks", "Sacks and QB hits", "defense", "A sack tackles the QB behind the line on a pass play; a QB hit is a hit as or after he throws.",
     "Two players sharing a sack get half each. QB hits show pressure that didn't become a sack.", "1.5 sacks and 4 QB hits.",
     ["Sacks", "Sack yards", "QB hits"]),
    ("passes-defended", "Passes defended", "defense", "Passes a defender broke up or intercepted.",
     "The best simple count of a cornerback's coverage plays.", "2 pass breakups and 1 interception: 3 passes defended.",
     ["Passes defended", "PD"]),
    ("forced-fumbles", "Forced fumbles and recoveries", "defense", "Knocking the ball loose, and gaining possession of it.",
     "Fumble recoveries are close to random, so forced fumbles say more about a defender.", "1 forced fumble, recovered by a teammate.",
     ["Forced fumbles", "Fumbles (on defense)", "Opponent fumbles recovered"]),
    ("safety", "Safety", "defense", "Tackling the ball carrier in his own end zone: 2 points to the defense, and it gets the ball back.",
     "Rare and worth a lot in D/ST scoring.", "A sack in the end zone is a safety.", ["Safeties"]),

    # ---------- special teams ----------
    ("fg", "Field goals and PATs", "special", "A field goal is a kick through the uprights for 3; a PAT (point after touchdown) is the 1-point kick.",
     "FG % is made divided by tried; distance buckets show range. The kick is about 17-18 yards longer than the line of scrimmage, because "
     "of the end zone and the hold. A game-winning FG is one that put the team ahead late.",
     "From the 30-yard line, a kick is about 47-48 yards.", ["FG %", "FGs made", "FGs tried", "Longest FG", "PAT %", "PATs made",
                                                            "Field goals", "Kicking", "Game-winning FGs made"]),
    ("net-punt", "Gross and net punting average", "special", "Gross is the length of the punt; net subtracts return yards and touchbacks.",
     "Net average is the better measure of a punter's real value. Inside the 20 counts punts that pinned the opponent deep.",
     "A 50-yard punt returned 8 yards nets 42.", ["Gross average", "Net average", "Inside the 20", "Touchbacks", "Fair catches"]),
    ("returns", "Kick and punt returns", "special", "Runbacks of kickoffs and punts.",
     "Yards per return is the main measure. A fair catch is a signalled catch with no return.", "3 punt returns for 36 yards: 12.0 a return.",
     ["Punt returns", "Kickoff returns", "Yards per punt return", "Yards per kick return", "Returns"]),
]


def main():
    ids = [t[0] for t in TERMS]
    assert len(ids) == len(set(ids)), "duplicate glossary ids"
    seen = {}
    for t in TERMS:
        for lab in t[6]:
            k = lab.lower()
            assert k not in seen, f"label {lab!r} used by both {seen[k]} and {t[0]}"
            seen[k] = t[0]
    out = {"groups": GROUPS, "terms": [{"id": i, "t": n, "g": g, "s": s, "b": b, "ex": x, "labels": L} for i, n, g, s, b, x, L in TERMS]}
    (DATA / "glossary.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))

    toc = " ".join(f'<a href="#{g}">{e(l)}</a>' for g, l in GROUPS)
    secs = []
    for g, label in GROUPS:
        items = "".join(
            f'<article class="gl-term" id="{i}"><h3><a href="#{i}">{e(n)}</a></h3><p class="gl-sum">{e(s)}</p><p>{e(b)}</p>'
            f'<p class="gl-ex"><b>Example.</b> {e(x)}</p></article>'
            for i, n, gg, s, b, x, L in TERMS if gg == g)
        secs.append(f'<section class="gl-group" id="{g}"><h2>{e(label)}</h2>{items}</section>')
    body = (f'<section class="hero ink"><div class="wrap"><h1>Stat glossary</h1><p>Every stat on Fumbull in plain English, with an example: '
            f'EPA, CPOE, success rate, PROE, air yards, target share, WOPR, ADP, the betting line, and more. Look for the small '
            f'<span class="gq" aria-hidden="true">?</span> next to a stat anywhere on the site.</p></div></section>'
            f'<section class="sec"><div class="wrap"><nav class="gl-toc" aria-label="Glossary sections">{toc}</nav>{"".join(secs)}</div></section>')
    ld = [{"@context": "https://schema.org", "@type": "DefinedTermSet", "name": "Fumbull NFL stat glossary", "url": "https://fumbull.com/glossary/",
           "hasDefinedTerm": [{"@type": "DefinedTerm", "name": n, "description": s, "url": f"https://fumbull.com/glossary/#{i}"}
                              for i, n, g, s, b, x, L in TERMS]}]
    d = WEB / "glossary"
    d.mkdir(exist_ok=True)
    (d / "index.html").write_text(page("NFL Stat Glossary: EPA, CPOE, Success Rate, PROE, Target Share Explained | Fumbull",
                                       "Plain-English explanations, with examples, of every NFL stat on Fumbull: EPA, CPOE, success rate, PROE, "
                                       "air yards, aDOT, target share, WOPR, PPR scoring, ADP, VOR, the point spread, and more.",
                                       "/glossary/", body, ld, section="glossary"))
    print(f"Wrote the glossary: {len(TERMS)} terms, {len(seen)} labels.", file=sys.stderr)


if __name__ == "__main__":
    main()
