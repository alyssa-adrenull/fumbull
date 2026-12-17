"""The stat catalog: every stat the app shows, grouped into categories.

Each stat is one of:
  {"k": column}                         summed over games
  {"k": ..., "a": "avg"}                averaged over games (shares)
  {"k": ..., "a": "max"}                best single game (longest kick)
  {"k": ..., "a": "w", "by": column}    average weighted by another column (CPOE by attempts)
  {"k": ..., "n": [[col, coef], ...], "dn": [[col, coef], ...]}   ratio of two weighted sums (rates); no dn = plain sum
  {"k": ..., "t": "text"}               text shown in game logs only (FG distances)
"pct": shown as a percentage, "d": decimals.
"""
def S(k, l, **o): return {"k": k, "l": l, **o}
def R(k, l, num, den, **o): return {"k": k, "l": l, "n": num, "dn": den, **o}
def L(*cols): return [[c, 1] for c in cols]

CATALOG = [
  {"id": "passing", "label": "Passing", "stats": [
    S("completions", "Completions"), S("attempts", "Attempts"),
    R("cmp_pct", "Completion %", L("completions"), L("attempts"), pct=1, d=1),
    S("passing_yards", "Passing yards"), R("ypa", "Yards per attempt", L("passing_yards"), L("attempts"), d=1),
    S("passing_tds", "Passing TDs"), S("passing_interceptions", "Interceptions"),
    R("td_pct", "TD %", L("passing_tds"), L("attempts"), pct=1, d=1), R("int_pct", "INT %", L("passing_interceptions"), L("attempts"), pct=1, d=1),
    S("sacks_suffered", "Sacks taken"), S("sack_yards_lost", "Sack yards lost"),
    S("sack_fumbles", "Sack fumbles"), S("sack_fumbles_lost", "Sack fumbles lost"),
    S("passing_air_yards", "Air yards"), S("passing_yards_after_catch", "Yards after catch"),
    S("passing_first_downs", "Passing first downs"),
    S("passing_epa", "Passing EPA", d=1), R("epa_db", "EPA per dropback", L("passing_epa"), L("attempts", "sacks_suffered"), d=2),
    S("passing_cpoe", "CPOE", a="w", by="attempts", d=1),
    R("pacr", "PACR (yards per air yard)", L("passing_yards"), L("passing_air_yards"), d=2),
    S("passing_2pt_conversions", "2-pt conversions"),
    S("passing_10", "Completions 10+ yds"), S("passing_16", "Completions 16+ yds"),
    S("passing_20", "Completions 20+ yds"), S("passing_40", "Completions 40+ yds"),
  ]},
  {"id": "rushing", "label": "Rushing", "stats": [
    S("carries", "Carries"), S("rushing_yards", "Rushing yards"), R("ypc", "Yards per carry", L("rushing_yards"), L("carries"), d=1),
    S("rushing_tds", "Rushing TDs"), S("rushing_first_downs", "Rushing first downs"),
    S("rushing_epa", "Rushing EPA", d=1), R("epa_car", "EPA per carry", L("rushing_epa"), L("carries"), d=2),
    S("rushing_fumbles", "Fumbles"), S("rushing_fumbles_lost", "Fumbles lost"), S("rushing_2pt_conversions", "2-pt conversions"),
    S("rushing_10", "Runs 10+ yds"), S("rushing_12", "Runs 12+ yds"), S("rushing_20", "Runs 20+ yds"), S("rushing_40", "Runs 40+ yds"),
  ]},
  {"id": "receiving", "label": "Receiving", "stats": [
    S("targets", "Targets"), S("receptions", "Catches"), R("catch_pct", "Catch rate", L("receptions"), L("targets"), pct=1, d=1),
    S("receiving_yards", "Receiving yards"), R("ypr", "Yards per catch", L("receiving_yards"), L("receptions"), d=1),
    R("ypt", "Yards per target", L("receiving_yards"), L("targets"), d=1),
    S("receiving_tds", "Receiving TDs"), S("receiving_first_downs", "Receiving first downs"),
    S("receiving_air_yards", "Air yards"), R("adot", "Avg depth of target", L("receiving_air_yards"), L("targets"), d=1),
    S("receiving_yards_after_catch", "Yards after catch"), R("yac_rec", "YAC per catch", L("receiving_yards_after_catch"), L("receptions"), d=1),
    S("target_share", "Target share", a="avg", pct=1, d=1), S("air_yards_share", "Air yards share", a="avg", pct=1, d=1),
    S("wopr", "WOPR", a="avg", d=2), R("racr", "RACR (yards per air yard)", L("receiving_yards"), L("receiving_air_yards"), d=2),
    S("receiving_epa", "Receiving EPA", d=1), R("epa_tgt", "EPA per target", L("receiving_epa"), L("targets"), d=2),
    S("receiving_fumbles", "Fumbles"), S("receiving_fumbles_lost", "Fumbles lost"), S("receiving_2pt_conversions", "2-pt conversions"),
    S("receiving_10", "Catches 10+ yds"), S("receiving_16", "Catches 16+ yds"), S("receiving_20", "Catches 20+ yds"), S("receiving_40", "Catches 40+ yds"),
  ]},
  {"id": "snaps", "label": "Snaps", "stats": [
    S("off_snaps", "Offensive snaps"), S("off_pct", "Offensive snap share", a="avg", pct=1, d=0),
    S("def_snaps", "Defensive snaps"), S("def_pct", "Defensive snap share", a="avg", pct=1, d=0),
    S("st_snaps", "Special teams snaps"), S("st_pct", "Special teams snap share", a="avg", pct=1, d=0),
  ]},
  {"id": "defense", "label": "Defense", "stats": [
    R("tackles", "Total tackles", L("def_tackles_solo", "def_tackle_assists"), None),
    S("def_tackles_solo", "Solo tackles"), S("def_tackle_assists", "Assisted tackles"), S("def_tackles_with_assist", "Tackles with assist"),
    S("def_tackles_for_loss", "Tackles for loss"), S("def_tackles_for_loss_yards", "TFL yards"),
    S("def_sacks", "Sacks", d=1), S("def_sack_yards", "Sack yards"), S("def_qb_hits", "QB hits"),
    S("def_interceptions", "Interceptions"), S("def_interception_yards", "INT return yards"), S("def_pass_defended", "Passes defended"),
    S("def_fumbles_forced", "Forced fumbles"), S("def_fumbles", "Fumbles (on defense)"), S("def_tds", "Defensive TDs"), S("def_safeties", "Safeties"),
    S("def_punt_blocks", "Punts blocked"), S("def_fg_blocks", "FGs blocked"), S("def_pat_blocks", "PATs blocked"),
    S("def_2pt_atts", "2-pt returns tried"), S("def_2pt_made", "2-pt returns made"),
  ]},
  {"id": "fumbles", "label": "Fumbles & misc", "stats": [
    S("fumbles_total", "Fumbles"), S("fumbles_lost_total", "Fumbles lost"), S("fumbles_forced_by_opp", "Fumbles forced by opponent"),
    S("fumbles_not_forced", "Unforced fumbles"), S("fumbles_out_of_bounds", "Fumbles out of bounds"),
    S("fumble_recovery_own", "Own fumbles recovered"), S("fumble_recovery_yards_own", "Own recovery yards"),
    S("fumble_recovery_opp", "Opponent fumbles recovered"), S("fumble_recovery_yards_opp", "Opp recovery yards"),
    S("fumble_recovery_tds", "Fumble recovery TDs"), S("misc_yards", "Misc yards"),
    S("penalties", "Penalties"), S("penalty_yards", "Penalty yards"), S("special_teams_tds", "Special teams TDs"),
  ]},
  {"id": "returns", "label": "Returns", "stats": [
    S("punt_returns", "Punt returns"), S("punt_return_yards", "Punt return yards"),
    R("pr_avg", "Yards per punt return", L("punt_return_yards"), L("punt_returns"), d=1),
    S("kickoff_returns", "Kickoff returns"), S("kickoff_return_yards", "Kickoff return yards"),
    R("kr_avg", "Yards per kick return", L("kickoff_return_yards"), L("kickoff_returns"), d=1),
  ]},
  {"id": "kicking", "label": "Kicking", "stats": [
    S("fg_made", "FGs made"), S("fg_att", "FGs tried"), R("fg_pct", "FG %", L("fg_made"), L("fg_att"), pct=1, d=1),
    S("fg_missed", "FGs missed"), S("fg_blocked", "FGs blocked"), S("fg_long", "Longest FG", a="max"),
    S("fg_made_0_19", "Made 0-19"), S("fg_made_20_29", "Made 20-29"), S("fg_made_30_39", "Made 30-39"),
    S("fg_made_40_49", "Made 40-49"), S("fg_made_50_59", "Made 50-59"), S("fg_made_60_", "Made 60+"),
    S("fg_missed_0_19", "Missed 0-19"), S("fg_missed_20_29", "Missed 20-29"), S("fg_missed_30_39", "Missed 30-39"),
    S("fg_missed_40_49", "Missed 40-49"), S("fg_missed_50_59", "Missed 50-59"), S("fg_missed_60_", "Missed 60+"),
    S("pat_made", "PATs made"), S("pat_att", "PATs tried"), R("pat_pct", "PAT %", L("pat_made"), L("pat_att"), pct=1, d=1),
    S("pat_missed", "PATs missed"), S("pat_blocked", "PATs blocked"),
    S("gwfg_made", "Game-winning FGs made"), S("gwfg_att", "Game-winning FGs tried"),
    S("gwfg_missed", "Game-winning FGs missed"), S("gwfg_blocked", "Game-winning FGs blocked"), S("gwfg_distance", "Game-winning FG (yds)", t="text"),
    S("fg_made_list", "FGs made (yds)", t="text"), S("fg_missed_list", "FGs missed (yds)", t="text"), S("fg_blocked_list", "FGs blocked (yds)", t="text"),
  ]},
  {"id": "punting", "label": "Punting", "stats": [
    S("pt_att", "Punts"), S("pt_yards", "Punt yards"), R("pt_avg", "Gross average", L("pt_yards"), L("pt_att"), d=1),
    S("pt_net_yards", "Net yards"), R("pt_net", "Net average", L("pt_net_yards"), L("pt_att"), d=1), S("pt_long", "Longest punt", a="max"),
    S("pt_inside_20", "Inside the 20"), S("pt_touchback", "Touchbacks"), S("pt_fair_caught", "Fair catches"),
    S("pt_out_of_bounds", "Out of bounds"), S("pt_downed", "Downed"), S("pt_returned", "Returned"),
    S("pt_return_yards", "Return yards allowed"), S("pt_return_tds", "Return TDs allowed"), S("pt_blocked", "Blocked"),
  ]},
  {"id": "advanced", "label": "Advanced", "stats": [
    R("succ_rate", "Success rate", L("pbp_succ"), L("pbp_plays"), pct=1, d=1),
    R("epa_play", "EPA per play", L("pbp_epa"), L("pbp_plays"), d=2),
    R("db_succ", "Dropback success rate", L("pbp_db_succ"), L("pbp_db"), pct=1, d=1),
    R("rush_succ", "Rush success rate", L("pbp_rush_succ"), L("pbp_rush"), pct=1, d=1),
    R("tgt_succ", "Target success rate", L("pbp_tgt_succ"), L("pbp_tgt"), pct=1, d=1),
    R("early_pass", "Early-down pass rate", L("pbp_early_pass"), L("pbp_early"), pct=1, d=1),
    R("proe", "Pass rate over expected", [["pbp_db", 1], ["pbp_xpass", -1]], L("pbp_xpass_n"), pct=1, d=1),
    R("third_pct", "3rd down conversion %", L("pbp_3rd_conv"), L("pbp_3rd"), pct=1, d=1),
    R("fourth_pct", "4th down conversion %", L("pbp_4th_conv"), L("pbp_4th"), pct=1, d=1),
    R("expl_rate", "Explosive play rate", L("pbp_expl"), L("pbp_plays"), pct=1, d=1),
    S("pbp_rz_trips", "Red zone trips"), R("rz_td", "Red zone TD %", L("pbp_rz_td"), L("pbp_rz_trips"), pct=1, d=1),
    R("score_drive", "Drives ending in points", L("pbp_score_drives"), L("pbp_drives"), pct=1, d=1),
    R("td_drive", "Drives ending in a TD", L("pbp_td_drives"), L("pbp_drives"), pct=1, d=1),
    S("pbp_scramble", "Scrambles"), S("pbp_scramble_yds", "Scramble yards"),
    S("pbp_rz_car", "Red zone carries"), S("pbp_gl_car", "Goal-line carries (inside 5)"),
    S("pbp_rz_tgt", "Red zone targets"), S("pbp_ez_tgt", "End zone targets"),
    S("pbp_yac_oe", "YAC over expected", d=1), R("yac_oe_rec", "YAC over expected per catch", L("pbp_yac_oe"), L("pbp_rec_x"), d=1),
  ]},
  {"id": "fantasy", "label": "Fantasy", "stats": [
    S("fantasy_points_ppr", "PPR points", d=1), R("half", "Half PPR points", [["fantasy_points", 1], ["receptions", 0.5]], None, d=1),
    S("fantasy_points", "Standard points", d=1),
  ]},
]
RAW_KEYS = [s["k"] for c in CATALOG for s in c["stats"] if "n" not in s and s["k"] not in ("off_snaps", "off_pct", "def_snaps", "def_pct", "st_snaps", "st_pct")]

HIDDEN = ["pbp_plays", "pbp_succ", "pbp_epa", "pbp_db", "pbp_db_succ", "pbp_rush", "pbp_rush_succ", "pbp_tgt", "pbp_tgt_succ",
          "pbp_early", "pbp_early_pass", "pbp_3rd", "pbp_3rd_conv", "pbp_4th", "pbp_4th_conv", "pbp_expl", "pbp_xpass",
          "pbp_xpass_n", "pbp_rz", "pbp_drives", "pbp_td_drives", "pbp_score_drives", "pbp_rz_td", "pbp_rec_x"]
