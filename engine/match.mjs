import { circuit } from './circuit.mjs'
import { field } from './field.mjs'
import { challenge } from './challenge.mjs'
import { holdout } from './holdout.mjs'
// Paired openings. chess.js is the independent referee. Each engine sees
// only the starting position and played moves, never the other's analysis.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { Chess } from 'chess.js'
import fs from 'node:fs'
import assert from 'node:assert/strict'

const standard = [
  ['Italian', 'e4 e5 Nf3 Nc6 Bc4 Bc5'],
  ['Queen’s Gambit', 'd4 d5 c4 e6 Nc3 Nf6'],
  ['Sicilian', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6'],
  ['English', 'c4 e5 Nc3 Nf6 g3 d5'],
  ['Caro-Kann', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4'],
  ['King’s Indian', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6'],
  ['Ruy Lopez', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6'],
  ['Slav', 'd4 d5 c4 c6 Nf3 Nf6'],
  ['French', 'e4 e6 d4 d5 Nc3 Nf6'],
  ['Nimzo-Indian', 'd4 Nf6 c4 e6 Nc3 Bb4'],
  ['Scotch', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4'],
  ['Catalan', 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7'],
]
const openings =
  process.env.OPENINGS === 'circuit'
    ? circuit
    : process.env.OPENINGS === 'field'
      ? field
      : process.env.OPENINGS === 'challenge'
        ? challenge
        : process.env.OPENINGS === 'holdout'
          ? holdout
          : process.env.OPENINGS === 'all'
            ? [...standard, ...holdout]
            : standard
const [
  dest = 'engine/results',
  budget = '20000',
  pairs = '12',
  levels = '1320,1800,2200,full',
  parallel = '2',
  kind = 'nodes',
] = process.argv.slice(2)
assert.ok(
  Number(pairs) > 0 && Number(pairs) <= openings.length && ['nodes', 'movetime'].includes(kind),
)
assert.ok(Number(parallel) > 0 && Number(parallel) <= 4 && Number(budget) > 0)
fs.mkdirSync(dest, { recursive: true })
const baseline = process.env.BASELINE_JAR
function client(java) {
  const child = java
    ? process.env.PLAYER_JAR
      ? spawn('java', ['-jar', process.env.PLAYER_JAR])
      : spawn('java', ['-cp', 'engine/out', 'simplefish.Uci'])
    : baseline
      ? spawn('java', ['-jar', baseline])
      : spawn(process.execPath, ['node_modules/stockfish/bin/stockfish-18-lite-single.js'])
  child.stderr.pipe(process.stderr)
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const send = (s) => child.stdin.write(s + '\n')
  async function until(prefix) {
    const timeout = setTimeout(() => child.kill(), 30000)
    try {
      let info
      for (;;) {
        const { value, done } = await lines.next()
        if (done) throw Error('Engine disconnected')
        if (value.startsWith('info string Invalid')) throw Error(value)
        if (value.startsWith('info depth ')) info = value
        if (value.startsWith(prefix)) return { value, info }
      }
    } finally {
      clearTimeout(timeout)
    }
  }
  return { send, until }
}
const work = []
for (let i = 0; i < Number(pairs); i++)
  for (const level of levels.split(','))
    for (const color of ['w', 'b']) {
      const id = level + '-' + String(i + 1).padStart(2, '0') + '-' + color
      if (!fs.existsSync(dest + '/' + id + '.json')) work.push({ id, level, color, i })
    }
async function worker() {
  const local = client(true),
    sf = client(false)
  try {
    for (const engine of [local, sf]) {
      engine.send('uci')
      await engine.until('uciok')
      engine.send('position startpos')
      engine.send('go nodes 60000')
      await engine.until('bestmove')
    }
    while (work.length) {
      const { id, level, color, i } = work.shift()
      const [opening, line] = openings[i]
      const b = new Chess(),
        moves = [],
        timings = []
      for (const san of line.split(' ')) moves.push(b.move(san).lan)
      if (!baseline) sf.send('setoption name UCI_LimitStrength value ' + String(level !== 'full'))
      if (!baseline && level !== 'full') sf.send('setoption name UCI_Elo value ' + level)
      for (const e of [local, sf]) {
        e.send('ucinewgame')
        e.send('isready')
        await e.until('readyok')
      }
      while (!b.isGameOver() && moves.length < 400) {
        const own = b.turn() === color,
          engine = own ? local : sf
        engine.send('position startpos moves ' + moves.join(' '))
        const start = performance.now()
        engine.send('go ' + kind + ' ' + budget)
        const { value, info } = await engine.until('bestmove')
        const lan = value.split(' ')[1]
        timings.push([
          own ? 1 : 0,
          Math.round(performance.now() - start),
          Number(info?.match(/depth (\d+)/)?.[1] ?? 0),
          Number(info?.match(/nodes (\d+)/)?.[1] ?? 0),
        ])
        try {
          moves.push(b.move(lan).lan)
        } catch {
          throw Error(id + ' illegal ' + lan + ' at ' + b.fen())
        }
      }
      const reason = b.isCheckmate()
        ? 'checkmate'
        : b.isStalemate()
          ? 'stalemate'
          : b.isThreefoldRepetition()
            ? 'repetition'
            : b.isInsufficientMaterial()
              ? 'material'
              : b.isDrawByFiftyMoves()
                ? 'fifty moves'
                : '400-ply cap'
      const score = b.isCheckmate() ? Number(b.turn() !== color) : 0.5
      const result = b.isCheckmate() ? (b.turn() === 'w' ? '0-1' : '1-0') : '1/2-1/2'
      const name = baseline
        ? process.env.BASELINE_NAME || 'SimpleFish baseline'
        : 'Stockfish 18 Lite ' + level
      b.header(
        'Event',
        'SimpleFish benchmark',
        'Round',
        id,
        'White',
        color === 'w' ? process.env.PLAYER_NAME || 'SimpleFish 1.4' : name,
        'Black',
        color === 'b' ? process.env.PLAYER_NAME || 'SimpleFish 1.4' : name,
        'Result',
        result,
        'Opening',
        opening,
        'Termination',
        reason,
        'Budget',
        kind + ' ' + budget,
      )
      const pgn = b.pgn({ maxWidth: 90 })
      fs.writeFileSync(
        dest + '/' + id + '.json',
        JSON.stringify({
          id,
          score,
          color,
          level,
          opening,
          kind,
          budget,
          reason,
          plies: moves.length,
          pgn,
          timings,
        }),
      )
      console.log(id, score, reason, moves.length)
    }
  } finally {
    local.send('quit')
    sf.send('quit')
  }
}
await Promise.all(Array.from({ length: Number(parallel) }, worker))
