# SimpleFish 1.4 measurements

## Match protocol

These are local performance estimates against Stockfish 18 Lite WASM with UCI_LimitStrength at nominal 2600, 2800 and 3000. They do not directly measure FIDE strength or a chess server rating. Performance depends on speed, time control, the Stockfish build and strength limiter, and starting positions. The engine and settings were frozen before running the 80-opening circuit. Every opening appears with both colors. OwnBook is off. Three single-threaded match workers ran concurrently. In node tests each player's node accounting is internal to that engine. In clock tests both receive the same requested milliseconds per move. Startup, scheduling, time checks and communication introduce overhead.

| Test | Budget per move | Openings | W–D–L | Points | Performance (95% interval) |
| --- | --- | ---: | --- | --- | --- |
| Circuit · fixed nodes | nodes 20000 | 80 | 259–89–132 | 303.5/480 | 2914 (2888–2940) |
| Circuit · short clock | movetime 75 | 80 | 246–86–148 | 289/480 | 2887 (2854–2920) |
| Circuit · longer clock | movetime 250 | 80 | 102–33–25 | 118.5/160 | 2982 (2929–3041) |
| Circuit · version duel | nodes 40000 | 40 | 74–4–2 | 76/80 | — |
| Development check | nodes 20000 | 24 | 17–10–21 | 22/48 | 2771 (2688–2858) |
| Stockfish without limiter | movetime 75 | 80 | 4–17–139 | 12.5/160 | — |

The unrestricted test disables UCI_LimitStrength for the same 80 openings at 75 ms. It uses the same Lite WASM build and is excluded from the performance estimates.

The circuit rotates through 16 named positions in each ECO group A–E. The sample includes positions after 7–16 half-moves with an absolute depth-15 reference score no greater than 45 centipawns. All named roots were excluded from training. The previous-version duel uses the first 40 circuit positions. The older 24-opening challenge schedule was used for tuning and stays separate. It produced 8/48 against the 2800 setting for 1.3. The circuit measures performance across a different opening mix. The intervals come from 10,000 bootstrap samples of opening groups with both colors and all settings preserved. Scores count draws as half points. The model fits the logistic expected score against each tested opponent level. Its interval captures sampling error within the schedule, not systematic differences between a limited engine and human opposition.

| Test | Stockfish | Wins | Draws | Losses | Points |
| --- | ---: | ---: | ---: | ---: | --- |
| Circuit · fixed nodes | 2600 | 132 | 10 | 18 | 137/160 |
| Circuit · fixed nodes | 2800 | 75 | 36 | 49 | 93/160 |
| Circuit · fixed nodes | 3000 | 52 | 43 | 65 | 73.5/160 |
| Circuit · short clock | 2600 | 143 | 7 | 10 | 146.5/160 |
| Circuit · short clock | 2800 | 68 | 41 | 51 | 88.5/160 |
| Circuit · short clock | 3000 | 35 | 38 | 87 | 54/160 |
| Circuit · longer clock | 2800 | 102 | 33 | 25 | 118.5/160 |
| Development check | 2800 | 17 | 10 | 21 | 22/48 |

## Evaluation and move choice

The release network uses a shared 256-unit width, four king contexts, four output heads and an 80% weight in the blended evaluator. Static evaluation on the next one million records beyond training reduced mean absolute error from 123.47 to 85.96 centipawns. In the 753,451 close positions it fell from 75.64 to 52.18. The raw quantized network on its own scored 84.04 and 52.91 respectively. The blend was chosen before the test based on development games and puzzles. All 512 independent quantized predictions agreed with Java, with average absolute rounding error of 1.192 centipawns relative to floating point.

| Sample | 1.3 first | 1.4 first | 1.3 top three | 1.4 top three |
| --- | ---: | ---: | ---: | ---: |
| Original 100 | 51 | 51 | 79 | 87 |
| Validation 300 | 141 | 152 | 211 | 243 |
| Held-back 200 | 99 | 117 | 145 | 170 |
| Total 600 | 291 | 320 | 435 | 500 |
| GM replay 1,535 | 592 | 721 | 1,037 | 1,192 |
| Club replay 802 | 401 | 462 | 624 | 668 |

The 600 single-PV positions use 100,000 nodes per move. They come from the same 25 games as the separate three-line replay at 40,000 nodes. Do not pool these totals as independent samples. The earlier positions were available for prior work on version 1.3. The final 200 were withheld during 1.4 development. The reference is a saved Stockfish ranking. Good moves can differ, and agreement alone does not establish strength. The automated review exercises 2,337 positions, checks legal variations and compares term consistency. It does not guarantee that every generated explanation identifies the correct strategic motivation.

The 720 development puzzles improved from 586 to 644 correct first moves. Of these, 11 matched a training root. The separate 720 test puzzles improved from 596 to 634 at 20,000 nodes. Five exact or reflected test matches were removed and replaced with the next eligible puzzles from the same rating band before running this test. See the overlap and replacement reports. The publication and filtering procedure measures first solution moves, not full-line accuracy. These puzzle ratings are not engine Elo.

## Reproduction

Run from the project root with Node 24 and Java 21. Replace the two JAR paths with your local paths. Match files are resumable in the same output directory when all manifest hashes match. Stockfish's limited-strength mode, time allocation and host load can vary. Raw match results, per-sample comparisons, model metadata and the actual PGNs are included in this folder.

```bash
npm ci
npm run engine:test
node engine/match-suite.mjs SimpleFish-1.4.jar research/matches research/results nodes 3
node engine/match-suite.mjs SimpleFish-1.4.jar research/matches research/results timed 3
node engine/match-suite.mjs SimpleFish-1.4.jar research/matches research/results long 3
node engine/match-suite.mjs SimpleFish-1.4.jar research/matches research/results challenge 3
node engine/match-suite.mjs SimpleFish-1.4.jar research/matches research/results full 3
node engine/match-suite.mjs SimpleFish-1.4.jar research/matches research/results duel 3 SimpleFish-1.3.jar
npx tsx engine/agreement.ts research/fresh.json fresh 100000
npx tsx engine/corpus.ts research/replay 40000
npx tsx engine/audit.ts research/replay
python3 engine/nnue/report.py SimpleFish-1.4-report.html
```

The report reads the archived files in engine/benchmarks. The training guide in engine/nnue describes the network and the optional prepared data archives. The archived technical report for the last release follows.

# SimpleFish 1.3 strength checks

The release did not establish 2800 strength. Scores count a draw as half a point. All starting lines were played with colors reversed. The two versions faced the same Stockfish 18 Lite UCI settings. No analysis was shared with SimpleFish during play.

| Schedule | Engine | Opponent | W–D–L | Points | Performance (95% interval) |
| --- | --- | --- | --- | --- | --- |
| Challenge · 75 ms | 1.2 | 2800 | 7–3–38 | 8½/48 | 2533 (2383–2637) |
| Challenge · 75 ms | 1.3 | 2800 | 7–3–38 | 8½/48 | 2533 (2358–2655) |
| Challenge · 20k nodes | 1.2 | 2800 | 4–2–42 | 5/48 | 2426 (2203–2545) |
| Challenge · 20k nodes | 1.3 | 2800 | 7–2–39 | 8/48 | 2520 (2358–2628) |
| Field · 75 ms | 1.3 | 2600 | 16–1–15 | 16½/32 | Combined below |
| Field · 75 ms | 1.3 | 2800 | 6–0–26 | 6/32 | 2585 (2538–2629) across both settings |
| Duel · 16k nodes | 1.3 | 1.2 | 16–6–10 | 19/32 | No external calibration |

Across both timed 2800 schedules the score was 14½/80, a logistic performance of 2538. The older 2627 estimate used other openings and other opponent levels. These are estimates against artificially limited software under a particular test setup. They do not establish tournament Elo or the size of any rating improvement. See scores-1.3.csv, the five JSON summaries and the corresponding PGNs. The duel PGN identifies the final search candidate by its release name.

The challenge suite comprises 24 fixed lines chosen before testing. The field suite uses 16 other positions from the [May 2013 CC0 Lichess database](https://database.lichess.org/). We used the first eligible games with distinct ECO codes, normal results, no embedded comments, both players rated at least 2000 and at most 100 apart. The duel used the earlier 16-opening holdout. Three games reached the 400-ply draw limit. All 288 PGNs were legally replayed.

The native Java 21 engine and single-threaded Stockfish 18 Lite WebAssembly on Node.js 24 each received a 60k-node warm-up. Two games ran concurrently with other CPU workloads. There were no time forfeits. Node limits control search size but engines count nodes differently. Reported median nodes in the CSV use the last published engine information, which may exclude an interrupted iteration. Stockfish's strength limiter samples moves. Resampling whole openings 10,000 times puts intervals on each performance, without accounting for all of these sources of uncertainty.

## Agreement with the saved Stockfish reference

Counts compare the first SimpleFish move to the reference’s first or top three moves. Rank 0 means outside the top three.

| Test | Samples | First 1.2 → 1.3 | Top three 1.2 → 1.3 |
| --- | ---: | ---: | ---: |
| Development | 100 | 51 → 51 | 81 → 79 |
| Earlier validation | 300 | 137 → 141 | 212 → 211 |
| Reserved | 200 | 102 → 99 | 149 → 145 |
| Single line total | 600 | 290 → 291 | 442 → 435 |
| GM review | 1535 | 589 → 592 | 1030 → 1037 |
| Club review | 802 | 396 → 401 | 608 → 624 |
| Review total | 2337 | 985 → 993 | 1638 → 1661 |

Single-line search used 100k nodes per position (agreement-1.3.csv). Mean completed depth rose from 8.93 to 9.49. The first 400 samples informed development. The reserved 200 are different positions from the same games. Review used 40k nodes for three candidates (replay-1.3.csv), increasing average depth from 6.33 to 6.72. It covers the 25 games before every move and overlaps the single-line sample. The automated explanation audit recorded 123 book moves, 203 confirmed grades and 209 revised grades. These counts measure behavior, not human judgment of the prose.

For each of the 160 changed choices, compare-choices.mjs ran unrestricted-strength Stockfish at depth 14 with a fresh hash and MultiPV 2, restricting root moves to the two candidates, sorted by UCI name. The recheck used FEN without earlier repetitions. Both scores are from the moving side’s perspective. Of 159 centipawn pairs, 76 favored 1.3, 74 favored 1.2 and nine were level. Eleven improved by at least 100 centipawns and five worsened by at least 100. The median difference was zero. The remaining pair showed mate in ten versus +12.13. Mate scores are kept separate. The restricted search cannot establish the best move among all legal moves. See choices-1.3.csv and the two depth-19 follow-ups in examples-1.3.csv.

## Experiments left out

Training used 984,010 quiet positions from the February–April 2013 Lichess standard rated archives, with 112,327 positions from separate games for validation. The outcome prediction loss fell from 0.58665 to 0.56850 including slope calibration. Blending in 35% of the residual weights capped at ±48 gave 184/400 first-choice matches versus 192/400 with unchanged evaluation. The weights were excluded.

The diagnostic set in attacks-1.3.csv contains five positions from each of five short timed losses. It was selected after the games. We compared 40k-node choices to a new depth-14 Stockfish reference. The selected search scored 8/25 first choices. Variants adding increasingly strong penalties for coordinated king attacks scored 7, 7 and 10. All three lost first-choice matches on the development 100 (48, 47 and 45 versus 51). None shipped.

For commands and background reading see [the engine guide](../README.md). Earlier results follow.

# SimpleFish 1.2 strength checks

SimpleFish ran as a standalone Java 21 UCI engine. Stockfish 18 Lite ran in single-threaded WebAssembly via Node.js 24. Each received 75 ms per move on the same machine. Three games ran concurrently, with other tests sharing the CPU. There was no consultation between engines. Stockfish used UCI_LimitStrength and UCI_Elo. The estimates are performances relative to those settings at this time control. They do not imply an official rating. Timing, hardware, deliberate weakening and opening selection all matter.

| Build | Games | W–D–L | Estimated performance | 95% opening bootstrap |
| --- | ---: | --- | ---: | --- |
| 1.1 | 64 | 38–2–24 | 2546 | 2464–2627 |
| 1.2-rc | 128 | 60–8–60 | 2529 | 2448–2609 |
| 1.2 | 112 | 61–14–37 | 2627 | 2572–2682 |

Each result in rating-*.json has matching PGNs. The 1.2 candidate used 16 fresh openings. The release used those 16 and the standard suite of 12. The release adds static score caching and direct root play in solved pawn endings. It corrects 59 conversion distances for rook promotion stalemates without changing any win/draw outcomes. Version schedules differ, so do not use the difference in the estimates as a measured Elo gain.

The agreement-1.2.csv file compares the three versions at 100,000 nodes each. Zero rank means outside the reference's three choices. The original 100 positions informed tuning. The 300 validation positions use other diagrams, including positions from the same games. On the original set, first/top-three counts were 50/77, 45/75, and 51/81. On the additional set they were 128/213, 134/214, and 137/212.

Using 1.1 search with 1.0 evaluation gave 53/77 on the original positions. Reversing the swap gave 44/75. The seven lost first choices all returned with the old evaluator. The release recovered five of the seven. In deeper.csv, Stockfish at depth 17 compared just the original and changed moves using MultiPV 2, fresh games, the saved FEN and UCI searchmoves. Scores are centipawns for the mover. The remaining two choices were slightly favored in this check.

In a full 25-game replay with 40,000 nodes per Java position, 413 of 2,337 moves triggered verification. Of those, 193 verdicts were confirmed and 220 revised. All 123 book moves received the book label. This records automated checks before a final deflection wording improvement. It is not a claim that every narrative is correct. Run the 40,000-node replay via `npx tsx engine/corpus.ts engine/results/recheck 40000` and `npx tsx engine/audit.ts engine/results/recheck` after the engine build.

# SimpleFish 1.1 benchmark

Version 1.1 played version 1.0 from each of 12 openings as White and Black. Two pairs ran concurrently. All 48 game records in version-match.pgn were independently replayed with chess.js through a terminal position.

| Nodes per move | Wins | Draws | Losses | Points / 24 |
|---|---:|---:|---:|---:|
| 25,000 | 17 | 5 | 2 | 19.5 |
| 80,000 | 12 | 6 | 6 | 15 |

These are small tests with repeated opening choices. They support an improvement in this match format. They cannot establish a rating or a multiplier. In the separate 100-position test described below, top-choice agreement declined from 50 to 45, and top-three agreement declined from 77 to 75. See agreement-1.1.csv.

The explanation suite covers 13 grandmaster scores and 12 rated games from [the January 2013 Lichess archive](https://database.lichess.org/), distributed under CC0. The first eligible game in each combination of average rating band (below 1300, 1300–1549, 1550–1799, 1800+) and game length (22–44, 45–79, 80–126 half-moves) was chosen. Both ratings had to be present, within 250 points, and the game needed a normal termination. The sample includes fast games. The fixture contains public game URLs and no account names.

At 65,000 nodes, 415 of 2,337 moves triggered the verification policy. Of those, 204 retained the initial verdict and 211 used the other engine's assessment. The references in reference.json.gz are Stockfish 18 Lite MultiPV searches up to depth 14 on grandmaster games and depth 13 on Lichess games. These are checks of the software and examples of search disagreements, not measured explanation accuracy.

# SimpleFish 1.0 benchmark

Stockfish 18 Lite single-threaded WebAssembly played 12 openings in both colors against the independent Java engine per condition. chess.js replayed all 192 PGNs and confirmed 190 checkmates and two repetition draws. There were no illegal moves or adjudications.

| Budget per move | Stockfish UCI_Elo | Wins | Draws | Losses | Points / 24 |
|---|---|---:|---:|---:|---:|
| 20,000 nodes | 1320 | 24 | 0 | 0 | 24.0 |
| 20,000 nodes | 1800 | 24 | 0 | 0 | 24.0 |
| 20,000 nodes | 2200 | 18 | 0 | 6 | 18.0 |
| 20,000 nodes | Unlimited | 0 | 0 | 24 | 0.0 |
| 75 ms | 2000 | 20 | 0 | 4 | 20.0 |
| 75 ms | 2400 | 18 | 1 | 5 | 18.5 |
| 75 ms | 2600 | 11 | 0 | 13 | 11.0 |
| 250 ms | 2400 | 16 | 1 | 7 | 16.5 |

These settings are artificial opponents. The scores do not establish a FIDE, chess.com or Lichess rating. Limited Stockfish samples weaker moves. Unlimited uses full strength within the node budget. Each row contains only 12 distinct openings. Reversing colors reduces opening bias but does not make the two results independent.

The games used OpenJDK 21, Node.js 24 and the stockfish npm package 18.0.8. Three matches ran concurrently with no pondering. Equal node limits measure different work in different engines. The clock tests requested equal move time, without a game clock or forfeits. Each engine received a fresh-game command before play. We warmed both up with a 60,000-node search. The original node trial preceded a display-order fix for multiple candidates. All matches used one candidate, so that fix has no effect on their move selection.

In a separate test, SimpleFish at 100,000 nodes per position matched Stockfish’s top choice 50 times and a top-three choice 77 times in 100 positions. Ten positions per game were sampled from the championship scores in tests/ten-games.ts. For j from 0 to 9, replay floor(10 + (game length in plies − 11) × j / 9) half-moves. Use the saved depth-14 or 1.8-second MultiPV 3 Stockfish reference for each position. Column rank in agreement.csv is 1–3 for a match and 0 otherwise. The ply column is the next move to play. These results measure agreement only.

See matches.pgn for the game records, games.csv for individual results and agreement.csv for all comparison positions. Instructions for running matches are in ../README.md.
