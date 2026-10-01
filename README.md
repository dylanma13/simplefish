# SimpleFish

SimpleFish is a chess study app built around a Java chess engine and a React/TypeScript interface. Play against the engine, analyze positions, compare candidate moves and review games with explanations grounded in legal chess moves. Analysis runs locally in Java or in the browser through WebAssembly.

## Features

- Interactive analysis board with move history, board flipping, evaluation scores and suggested continuations.
- Play as White or Black against SimpleFish, then switch to analysis to review the game.
- Import standard-start games from PGN, Lichess or Chess.com and export studies as PGN.
- Review games move by move, with grades, tactical explanations and alternative defenses.
- Compare candidate moves without changing the game and explore variations from the board.
- Opening names, repertoire moves, opening plans and exact king-and-pawn endgame analysis.
- Static evaluation breakdown, neural-network adjustment and search scores.
- Private saved-game library with guest storage and optional Supabase authentication.

## Run locally

Install JDK 21 and Node.js 24 or newer. From the project directory:

```sh
npm ci --ignore-scripts
npm start
```

Open http://127.0.0.1:8080. The start command compiles the Java engine, builds the frontend and launches the local server. On Windows, `SimpleFish.cmd` is also available.

To use a different port:

```sh
npm run build
java -cp engine/out Server 8090
```

## Engine and analysis

The Java engine handles legal move generation, search, evaluation, opening-book play and exact king-and-pawn endgames. It uses an embedded NNUE network; the browser builds ship with the application, so no model download is needed. The same engine provides analysis, game review and opponent moves.

The explanation rules replay legal moves to identify tactical and positional ideas, including exchanges, sacrifices, mating threats, pawn breaks and endgame plans. No language model is used. Evaluations and grades depend on search depth, and a suggested continuation is not proof that every alternative loses.

Stockfish is used separately for optional private move-quality verification. It returns a category rather than supplying the displayed scores, moves or variations. Local analysis remains available when verification is unavailable.

## Project layout

| Path | Contents |
| --- | --- |
| `src/` | Study interface, game review, move explanations and storage |
| `engine/` | Java engine, WebAssembly builds, training tools and benchmarks |
| `verifier/` | Local move-quality verification and adapter generation |
| `supabase/` | Authentication, saved-game storage and hosted verification |
| `tests/` | Unit, chess-reasoning, browser and integration tests |
| `Server.java` | Local HTTP server and engine endpoints |

## Development

```sh
npm run engine:test
npm run engine:uci
npm test
npx playwright install chromium
npm run test:browser
```

Run `npm test` with the local server running. The Java engine can also be built using `npm run engine:build`. To regenerate its browser builds, install Maven and run `npm run engine:web`.

Guest studies are stored in the browser. For a hosted account library, configure the Supabase project URL and public key in `.env.local` using `.env.example`, and deploy the migrations and `verify-move` function. Configure the function's `SIMPLEFISH_ORIGIN` and keep JWT verification enabled. Never put service credentials in the frontend. Local authentication tests use `npm run db:start` and `npm run test:auth`.

See the [engine documentation](engine/README.md), [benchmark results](engine/benchmarks/README.md) and [network training notes](engine/nnue/README.md) for engine-specific details and reproducibility instructions. Third-party notices are included with the browser build; the Stockfish verifier license is in [verifier/GPL.txt](verifier/GPL.txt).
