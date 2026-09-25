# Training SimpleFish NNUE

SimpleFish 1.4 includes the weights in `NetworkData.java`. Playing, analyzing, running the JAR and compiling the project do not require the training archive or Python. The weights were initialized from a seeded random generator. No Stockfish model was imported. The teacher labels come from public chess-engine analysis in the [Lichess evaluation database](https://database.lichess.org/#evals) under CC0. The separate Stockfish 18 Lite verifier can disagree with the network. This binary format is specific to SimpleFish.

## Training corpus

The extraction uses the December 2026 evaluation snapshot, 22,553,228,074 compressed bytes with ETag `"6b0fc34a-54046f32a"`. The run streamed a prefix of the dump. The database changes monthly. The manifest in `engine/benchmarks` identifies the exact data shards used. The archive is not bundled.

Each source position uses the deepest listed analysis, with searched nodes as a tiebreaker. Require at least depth 16 and 10 thousand nodes. Reject mate labels and scores outside ±1800 centipawns. Replay up to five forcing half-moves to reach a quiet position on the top line. Keep it only if the diagram passes the legality checks, the next PV move is legal and quiet, the side to move is out of check, and no promotion or profitable capture is immediately available. This gives a quieter learning target. A PV score is still an estimate. The checks do not establish historical reachability.

The deduplication key ignores move counters, castling, en passant and side to move. It normalizes horizontal reflections and simultaneous color and rank reversal. Keep only the first appearance and put roughly 2% of keys in validation. Exclude the positions from the 25 reference games, prior match schedules and the named opening diagrams before and after following the PV. A split by position does not separate all related positions or games. The final test puzzle filter also removes matching root diagrams.

A 32-byte little-endian row stores the occupancy bitmap, 16 bytes of packed pieces in square order, three signed 16-bit scores (teacher, classical, material) from the moving side, an 8-bit depth and the side bit plus twice the number of PV moves followed. The input uses piece placement. Rules, legal moves, castling, en passant, history, draw detection and exact KPK outcomes are handled in Java.

## Reproduce from the optional data ZIPs

Extract both SimpleFish-1.4-data-A.zip and SimpleFish-1.4-data-B.zip into the same research folder. The two archives supply the prepared data under `research/data`, including the four test shards. Run the following commands from the project root. This avoids downloading the monthly archive. The smoke test checks the whole curriculum on a smaller sample. To train the actual model, use the second training command with a different destination.

```bash
npm run engine:build
gzip -dc engine/benchmarks/exclusions-1.4.fen.gz >research/blocked
(cd research/data && sha256sum -c ../../engine/benchmarks/shards-1.4.sha256)
python3 engine/nnue/retrain.py research/data research/trial --smoke
python3 engine/nnue/retrain.py research/data research/model
```

## Rebuild from the original archive on Linux or WSL

Use JDK 21, Node 24, Python 3.10+, curl, zstd, GNU C++20 with OpenMP and a little-endian CPU. Run from the repository root after `npm ci`. Pick new directories for new data and training runs. The first command builds the dataset utilities as well as the engine.

```bash
npm run engine:build
mkdir -p research
gzip -dc engine/benchmarks/exclusions-1.4.fen.gz >research/blocked
python3 engine/nnue/archive.py research/cache --workers 4 --chunks 633 | zstd -dc | java -Xmx3g -cp engine/out simplefish.Dataset research/data research/blocked 28
python3 engine/nnue/retrain.py research/data research/trial --smoke
python3 engine/nnue/retrain.py research/data research/model
python3 engine/nnue/check.py research/model/final/best.bin research/model/final/model.nnue research/data
```

A finite prefix ends inside a zstd frame. The decoder reports an incomplete tail. Only whole rows and completed shards enter training. Check the manifest in `engine/benchmarks/shards-1.4.sha256` before using the data as an exact reproduction. The monthly archive, CPU, compiler, floating-point optimizations and OpenMP thread count can change results. Never ignore errors in the verified prefix. A full run involves billions of training presentations. The smoke test runs one epoch on one shard per stage. It only verifies the pipeline.

To install a completed network explicitly, add `--install` to the training command with the same working directory. This writes the generated Java source. Rebuild the engine, run the checks, and rebuild the browser engine before packaging. The last command below creates a standalone UCI executable.

```bash
npm run engine:test
npm run engine:web
npm run build
python3 engine/nnue/jar.py engine/out SimpleFish-1.4.jar
```

## Model and checkpoints

Both perspectives share a 256-wide feature transformer. For each side, orient the board from its point of view and horizontally reflect it when necessary to put its own king in the right half. The final model distinguishes four king contexts based on rank and distance to the edge. Add the weights of active piece-square features to a bias, clip activations to [0,1], square them, then apply a linear head to both perspectives in side-to-move order. Occupancy selects one of four heads. A material shortcut keeps ordinary exchanges on a consistent scale.

The base stage starts with one context. `expand.py` copies its rows into four contexts, preserving the initial evaluation function. Each bucket then learns its own adjustment. During training a shared gradient component lets rarer king placements learn from common ones. It adds no inference cost. The loss combines cross-entropy on sigmoid-transformed centipawns with a clipped residual in centipawns. Depth and the number of forcing moves affect example weights. The optimizer uses Adam moments, decoupled weight decay, bounded weights and cosine learning-rate schedules. The validation criterion is mean squared error between teacher and network sigmoid scores. Those scores are a proxy for expected results, not a calibrated win/draw/loss model.

| Stage | Positions available | Epochs | Batch | Initial rate | Initial parameters |
| --- | ---: | ---: | ---: | ---: | --- |
| Base | 8M | 24 | 8192 | .00200 | Random, seed 1401 |
| King | 14M | 11 | 8192 | .00050 | Expanded best base |
| Refine | 22M | 14 | 12288 | .00060 | King resume |
| Final | 36M | 11 | 16384 | .00042 | Refine resume |

The stages reuse earlier data. Do not add their position counts together. `best.bin` is the best floating-point validation checkpoint. `resume.bin` is the most recent training state including Adam moments. A resumed invocation starts a new cosine schedule and counts additional epochs. `net-N.bin` is a periodic snapshot. Training writes a temporary file and renames it when complete. To start another stage from a saved optimizer checkpoint, use the binary built by `retrain.py` and a new output directory.

```bash
OMP_NUM_THREADS=3 research/model/final/train research/data research/extra 2 .0001 1500 research/model/final/resume.bin 144 16384
python3 engine/nnue/export.py research/extra/best.bin research/extra/model.nnue
```

Packed files have eight 32-bit header words followed by signed 16-bit parameters. The input scale is 512 and the output scale is 1024. Java applies exact integer updates for captures, promotions, en passant, castling and null moves. Crossing a king context refreshes that perspective. The alternative full rebuild is used as an oracle in the test suite. `check.py` independently calculates floating-point and integer predictions on 512 validation rows.

## Opening data and independent tests

The [Lichess opening definitions](https://github.com/lichess-org/chess-openings), [puzzles and game archives](https://database.lichess.org/) are CC0. The saved opening inputs include five ECO tables, aggregate frequencies from 30,691 standard games from February through May 2013 (both ratings at least 1800) and the root-unrestricted Stockfish depth-15 checks. Rebuild with the commands below. Remove the cached checks from a fresh copy of the inputs if you want to rerun the verifier from scratch. Stockfish 18 Lite is distributed separately via its npm dependency.

```bash
mkdir -p research/openings
tar -xzf engine/benchmarks/opening-inputs-1.4.tar.gz -C research/openings
npx tsx engine/openings.ts research/openings
node engine/verify-book.mjs research/openings 2 15
node engine/compile-book.mjs research/openings
node engine/theory.mjs
node engine/schedule.mjs research/openings
npm run engine:test
```

The puzzle pool is fixed by `select-puzzles.py --reserve 30`. `NetworkStats` checks the full training prefix, scores separate validation and post-cutoff shards, and records any exact or reflected puzzle-root matches. `clean-test.py` takes the next eligible reserves in each 200-point rating band before measuring the test split. Development puzzles remain unchanged for comparability. An unrelated position in the same game may still occur in training.

```bash
java -Xmx768m -cp engine/out simplefish.NetworkStats research/data 144 4 engine/benchmarks/puzzle-pool-1.4.csv research/blocked >research/validation.csv 2>research/overlaps.txt
python3 engine/nnue/clean-test.py engine/benchmarks/puzzle-pool-1.4.csv research/overlaps.txt >research/puzzles.csv
java -cp engine/out simplefish.Puzzles 20000 test <research/puzzles.csv >research/answers.csv
```

