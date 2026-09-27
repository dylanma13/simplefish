# SimpleFish 1.4

SimpleFish plays standard chess. The self-contained Java 21 engine includes its own rules, search, quantized neural evaluator and an optional opening book. The TypeScript board, verifier and test harness are separate from the search.

## What changed in 1.4

The default static evaluation uses 80% NNUE and 20% hand-coded evaluation. Simple endgames with a bare king retain the classical conversion logic. The exact KPK solver takes priority where applicable. Use `setoption name NNUEPercent value 0` to isolate the classical evaluator or 100 for the neural evaluator. Each switch resets the search caches. This changes evaluation within version 1.4, so use the archived JAR for actual version comparisons.

The browser and desktop app offer weighted book choices in play mode. In UCI mode the book is off by default. To enable it, send `setoption name OwnBook value true`. An eligible move still receives a search for a score and variation, capped at 250 milliseconds. MultiPV always searches all legal root choices. The expansion screens candidate moves against an unrestricted Stockfish depth-15 search. Acceptance requires the move to be within 32 centipawns of the best line with an evaluation of at least −65 for the mover and an absolute best score of at most 105.

Search uses transposition bounds to refine static estimates, tests the exchange cost of late quiet moves and adjusts late-move reductions by history and whether the position is improving. Checks, promotions, advanced pawn pushes and sparse positions have additional safeguards. Details of training and the archived opening inputs are in [nnue/README.md](nnue/README.md). See [benchmarks/README.md](benchmarks/README.md) for measured performance and the distinction between equal nodes and equal time.

## Build and use

Run these commands in the project root. Install JDK 21 and Node.js 24 or newer. In IntelliJ, select your JDK 21 under Project Structure. Open the main project directory, then use the terminal.

```bat
npm ci --ignore-scripts
npm start
```

For UCI alone the standalone JAR only needs Java 21. Start it with `java -jar SimpleFish-1.4.jar`. To launch from source use `npm run engine:build` followed by `npm run engine:uci`. You can also import `engine/pom.xml` in IntelliJ and run the `simplefish.Uci` main class.

Try these lines individually in the running program. After `go` wait for `bestmove` before typing `quit`.

```text
uci
isready
setoption name MultiPV value 3
position startpos moves e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5 d7d6
go depth 7
quit
```

UCI support includes `position fen`, move lists, `ucinewgame`, `stop`, `go depth`, `go nodes`, `go movetime`, basic clock allocation, and up to ten principal variations. This is a single-threaded implementation with a fixed-size hash table. Ponder, Chess960, MultiPV beyond ten, user-adjustable Hash and Syzygy files are outside this version. Use valid orthodox positions. The UI accepts complete games from the normal initial position.

## Source map

All Java paths below are relative to `engine/src/main/java/simplefish`.

| File | Purpose |
| --- | --- |
| Board.java | 64-bit piece and color masks, ray attacks, legal move generation, en passant, castling, promotion, repetition keys and draw material |
| Search.java | Iterative deepening, negamax alpha-beta, principal variation search, transposition table, killer and history ordering, null-move and reverse futility pruning, late move reductions and quiescence |
| Evaluation.java | Piece values and placement, mobility, bishop pair, pawn isolation, doubling and support, passed pawns, king cover and attack pressure, blended by game phase |
| Neural.java and NetworkData.java | Incremental evaluation and embedded learned weights |
| Book.java and BookData.java | Verified weighted moves indexed by board state |
| Uci.java | Command parsing, search thread and stopping |
| Analysis.java | Local JVM analysis and immediate post-move feature breakdown |
| Browser.java | TeaVM export of the same algorithm for a dedicated browser worker |

The engine stores one mutable board per ply. Search copies state from parent to child, makes the move and rejects positions in which the mover’s king is attacked. Search scores are relative to the player to move. SimpleFish’s frontend converts them to White’s perspective. The positional breakdown is measured directly from White’s perspective. The six classical terms and the neural correction sum to the deployed static score after a 12-centipawn side-to-move adjustment. The correction includes any learned difference in tempo.

A single best line gets approximately 1.8 seconds in play mode. MultiPV gets about 1.15 seconds to rank up to three moves for analysis. Both are capped at depth 17. Only a complete iteration is published. An early stop can return a legal fallback without a completed score in UCI mode. The reported time and node count refer to the last complete depth. Interrupted work beyond it still consumes resources. The node count includes quiescence visits.

The transposition table stores bounds with adjusted mate distances. The search treats a threefold claim or the fifty-move rule as a draw and scores repeated positions within a search line as draws to avoid cycles. Reconstruct a full move history when possible. A FEN alone cannot express previous repetitions. Selective pruning and static heuristics can miss sacrifices, fortress resources, zugzwang and other long plans.

## Browser build

`npm start` compiles the JVM sources. For a static deployment, the checked-in `engine/web/simplefish.wasm` runs on current browsers with WebAssembly GC support. The website executes the Java engine locally in a Web Worker. When WebAssembly GC is missing or loading fails, the worker loads `engine/web/simplefish-compat.js` on demand. This JavaScript build uses the same Java source and NNUE weights and may reach a lower search depth on slower devices.

After changing Java, rebuild both browser assets with Maven 3.9+ and JDK 21 using `npm run engine:web`, then run `npm run build`. The browser uses a smaller hash table than the local JVM. Timing and move ordering may produce different moves. The TeaVM runtime in `web/teavm.js` comes from `org/teavm/backend/wasm/wasm-gc-runtime.min.js` in the matching `teavm-core` 0.12.3 JAR. TeaVM is distributed under Apache 2.0. See `web/Apache-2.0.txt`. The standalone UCI program contains only SimpleFish classes.

## Verify the engine

```bat
npm run engine:test
java -cp engine/out simplefish.Perft extended
```

The six test positions use published [perft results](https://www.chessprogramming.org/Perft_Results). Perft counts all legal paths without evaluation or pruning. The extended run checks 119,060,324 nodes from the starting position. The differential test compares every legal move to chess.js across championship games, deterministic random games and special cases. It checks incremental keys and piece masks, UCI controls, repetition, pinned en passant, mate, stalemate and the legality of MultiPV lines. Run the app and web tests as described in the main README.

## Reproduce the matches

Run `npm run engine:build` first. Arguments after the script are output directory, budget, opening pairs, Stockfish settings, parallel matches and UCI budget type. The node trials and clock trials use separate folders. Existing game IDs are skipped, so use a new folder for each rerun.

```bat
node engine/match.mjs engine/results/nodes 20000 12 1320,1800,2200,full 3 nodes
node engine/match.mjs engine/results/short 75 12 2000,2400,2600 3 movetime
node engine/match.mjs engine/results/long 250 12 2400 3 movetime
```

Each pair uses one opening twice with reversed colors. Every move is checked by chess.js. There are no resignations or score-based adjudications. Draws follow the referee rules, with a 400-ply cap. Stockfish 18 Lite single-threaded WebAssembly uses UCI_LimitStrength and UCI_Elo for numbered opponents. Full strength disables that limit. Stockfish can deliberately sample inferior moves when limited. The settings are calibration targets, and results vary with search budget, scheduling and random choices. These matches do not establish an Elo rating. See `benchmarks/` for the observed results and game records.


## Version 1.1 analysis (historical)

The engine orders captures with a static exchange estimate, revealing sliding attacks as pieces leave the file or diagonal. It uses this estimate only for move ordering. The search protects advanced pawn pushes from two quiet-move reductions and disables null moves in sparse endings. Evaluation considers pawn storms, exposed files, trailing pawns, pawn races and rooks behind passed pawns. The race bonus is a heuristic. Use the on-demand tablebase for exact results in eligible positions.

Analysis.java emits UCI text and three six-term snapshots separated by vertical bars. They describe the position after the move, before it and after the first reply if available. src/counterfactual.ts looks for matching board facts and replays the opponent's resource in the other branch. src/decision.ts decides when to verify a grade. The frontend never subtracts a Stockfish score from a Java score.

Run `npm run engine:audit` for the full 25-game replay. It writes raw per-position analysis and audit.json under engine/results/audit. Each Java search uses a fresh table and up to 65,000 nodes. The compressed reference file contains the recorded Stockfish 18 Lite UCI results in fixture order. The replay checks each principal variation using chess.js and probes additional unranked captures with the installed Stockfish package. The browser and JVM use time budgets, so they can produce other moves and grades.

To compare the engine with a previous UCI build, set BASELINE_JAR to a path to that engine. Use a new output directory per run.

```bat
set "BASELINE_JAR=..\SimpleFish-1.0.jar"
node engine/match.mjs engine/results/version25 25000 12 previous 2
node engine/match.mjs engine/results/version80 80000 12 previous 2
set "BASELINE_JAR="
```

## SimpleFish 1.2

Search now starts the previous iteration’s best move inside a narrow score window and widens it when the score moves outside that window. A countermove table prioritizes quiet responses that worked in related positions. Unpromising late moves receive less work. Checks, advanced pawns and critical evasions get special treatment. Static scores are cached separately from search bounds. Several overlapping structure and king pressure adjustments from 1.1 were removed, and rook and king effects on passed pawns were moderated.

### Solved endings

`node engine/kpk.mjs` regenerates the solved king and pawn versus king tables locally. Each pass adds positions that can force a winning promotion within one more half-move. The defender can draw if even one move draws. The attacker needs one winning move. A promotion must survive capture and avoid stalemate. The Java search stores the distance to a winning promotion. The app stores outcome bits for both colors. The exhaustive KpkCheck test uses the separate Java move generator to verify the recurrence, distances and reflections for 165,676 canonical states.

At the root the solver ranks every move and follows optimal replies. UCI reports depth one for direct lookups and uses a score near eight pawns to order wins by distance to promotion. This number does not estimate mate distance. Near the fifty-move boundary the engine falls back to search. The positional explanation assumes optimal future play from the diagram and cannot infer earlier repetitions from FEN. Other endgames still rely on search unless the user requests an online tablebase check.

### Reproduce the 1.2 tests

From Windows Command Prompt in the project root, run the following after `npm ci --ignore-scripts`. Use empty match folders. These commands run the current engine. Historical results for 1.1 and the 1.2 candidate are archived separately.

```bat
npm run engine:test
npx tsx engine/agreement.ts original.json original
npx tsx engine/agreement.ts validation.json validation
set "OPENINGS=all"
node engine/match.mjs engine/results/release 75 28 2500,2600 3 movetime
node engine/rating.mjs engine/results/release engine/results/release-score
set "OPENINGS="
```

For the 16-opening candidate schedule set `OPENINGS=holdout` and use `75 16 2300,2500,2600,2700 3 movetime`. The baseline used the standard suite with `75 8 2200,2400,2500,2700 3 movetime`. Rating.mjs replays the saved games, checks the results and paired starting moves, fits a single logistic performance and resamples whole openings 10,000 times. Timing arrays in the JSON summaries list SimpleFish first and Stockfish second. See benchmarks/README.md for interpretation.

The analysis panel tests quiet replies on both boards, checks legal recaptures after exchanges, and reports comparable Stockfish score gaps. The sacrifice rules check whether an accepting piece was the only legal recapturer guarding a second target. The test for Carlsen–Nepomniachtchi, game 6, checks both 40...Qxe4 and 40...Qb3.

## SimpleFish 1.3

The engine keeps bounded statistics on quiet replies to the previous move and to the move two plies ago. Captures have a separate history indexed by moving piece, destination and victim. These estimates help order moves and decide which late moves can be tried at reduced depth. A promising reduced result is searched again. The quiescence search can skip some unfavorable exchanges in narrow windows. The static exchange estimate is approximate, so checks, promotions, evasions and sparse positions get additional protection.

If the first MultiPV iteration runs out of time, the engine returns one consistent depth-zero batch of legal moves ranked by the immediate resulting board. The interface warns that no full search completed. This fallback was added after the match tests. It cannot affect single-line play or completed analysis iterations. The evaluation weights are unchanged from 1.2.

### Run the new tests on Windows

Use Command Prompt from the project root after installing dependencies. Give each run an empty results folder. A match can resume from saved JSON in its own folder. For a fresh comparison use a new folder for each version. Close other heavy workloads for more stable timing.

```bat
npm run engine:test
set "OPENINGS=challenge"
node engine/match.mjs engine/results/challenge13 75 24 2800 2 movetime
node engine/rating.mjs engine/results/challenge13 engine/results/challenge13-score
node engine/match.mjs engine/results/nodes13 20000 24 2800 2 nodes
node engine/rating.mjs engine/results/nodes13 engine/results/nodes13-score
set "OPENINGS=field"
node engine/match.mjs engine/results/field13 75 16 2600,2800 2 movetime
node engine/rating.mjs engine/results/field13 engine/results/field13-score
set "OPENINGS="
```

To test a previous JAR as the player, set `PLAYER_JAR` to its path and `PLAYER_NAME` to its name. To run an engine duel, leave those two unset and supply the previous version as `BASELINE_JAR`.

```bat
set "OPENINGS=holdout"
set "BASELINE_JAR=C:\engines\SimpleFish-1.2.jar"
node engine/match.mjs engine/results/duel13 16000 16 previous 2 nodes
set "BASELINE_JAR="
set "OPENINGS="
```

### Agreement, move cost and explanations

```bat
npx tsx engine/agreement.ts original.json original
npx tsx engine/agreement.ts validation.json validation
npx tsx engine/agreement.ts fresh.json fresh
npx tsx engine/corpus.ts engine/results/audit13 40000
npx tsx engine/audit.ts engine/results/audit13
node engine/compare-choices.mjs engine/benchmarks/agreement-1.3.csv engine/results/choices.csv 14
```

To compare against a previous run with the same corpus and budget, use `node engine/replay-stats.mjs engine/results/audit12 engine/results/audit13 engine/results/comparison.csv`. The built-in reference contains engine output, with the corresponding test games under tests. The audit runs explanation rules against saved lines. Passing the checks does not guarantee every explanation identifies the best human plan.

### Optional evaluation research

The offline tuner is in engine/tests/Tune.java. It learns residual piece-square scores by phase and two calibration slopes using game results. It is excluded from both the standalone JAR and the web engine. With zstd installed, a shell supporting binary pipes and the February through April 2013 standard rated archives from [Lichess](https://database.lichess.org/), run the following from the project root.

```sh
zstdcat lichess_db_standard_rated_2013-{02,03,04}.pgn.zst | java -Xmx4G -cp engine/out simplefish.Tune > weights.txt
zstdcat lichess_db_standard_rated_2013-05.pgn.zst | node engine/sample-openings.mjs > field.mjs
```

The field schedule is already in the project. The sampling script creates a copy for inspection. No archive or network request is needed during play.

### Reading behind these changes

The Chess Programming Wiki describes [history heuristics](https://www.chessprogramming.org/History_Heuristic), [late move reductions](https://www.chessprogramming.org/Late_Move_Reductions), [quiescence](https://www.chessprogramming.org/Quiescence_Search), [phase-dependent piece values](https://www.chessprogramming.org/PeSTO%27s_Evaluation_Function) and [Texel tuning](https://www.chessprogramming.org/Texel%27s_Tuning_Method). The code here uses its own search parameters. The tuning experiment uses cross-entropy and Adam with game-level splits.
