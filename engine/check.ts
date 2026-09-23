import { Chess } from 'chess.js'
import assert from 'node:assert/strict'
import { spawnSync, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { games } from '../tests/ten-games'
import { study } from '../src/game'
const positions = new Set<string>()
for (const game of games) for (const m of study(game.pgn).moves) positions.add(m.before)
for (const fen of [
  '4r2k/8/8/3pP3/8/8/8/4K3 w - d6 0 1',
  '7k/8/8/3pP3/8/8/8/4K3 w - d6 0 1',
  'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1',
  '4k3/8/8/8/2b5/8/8/4K2R w K - 0 1',
  'r6k/1P6/8/8/8/8/8/6K1 w - - 0 1',
  '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1',
  '7k/6Q1/6K1/8/8/8/8/8 b - - 0 1',
])
  positions.add(fen)
let seed = 41051
for (let i = 0; i < 24; i++) {
  const b = new Chess()
  for (let j = 0; j < 100; j++) {
    positions.add(b.fen())
    const moves = b.moves()
    if (!moves.length) break
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    b.move(moves[seed % moves.length])
  }
}
const proc = spawnSync('java', ['-cp', 'engine/out', 'simplefish.Verification'], {
  input: [...positions].join('\n') + '\n',
  encoding: 'utf8',
  maxBuffer: 10000000,
})
assert.equal(proc.status, 0, proc.stderr)
const answers = proc.stdout.split(/\r?\n/)
assert.equal(answers.length, positions.size + 1)
let i = 0,
  total = 0
for (const fen of positions) {
  const expected = new Chess(fen)
    .moves({ verbose: true })
    .map((m) => m.lan)
    .sort()
  assert.deepEqual(answers[i++].split(' ').filter(Boolean).sort(), expected, fen)
  total += expected.length
}
console.log(positions.size, 'positions and', total, 'legal moves matched chess.js')
async function checks() {
  const engine = spawn('java', ['-cp', 'engine/out', 'simplefish.Uci'], {
    stdio: ['pipe', 'pipe', 'inherit'],
  })
  const send = (s: string) => engine.stdin.write(s + '\n')
  const lines = createInterface({ input: engine.stdout })[Symbol.asyncIterator]()
  const timer = setTimeout(() => engine.kill(), 90000)
  async function read(end: string) {
    const result: string[] = []
    while (true) {
      const { value, done } = await lines.next()
      if (done) throw Error('Unexpected UCI exit')
      assert.ok(!value.startsWith('info string Invalid'), value)
      result.push(value)
      if (value.startsWith(end)) return result
    }
  }
  try {
    send('uci')
    await read('uciok')
    send('setoption name MultiPV value 3')
    send('isready')
    await read('readyok')
    // Force an interruption before even the first analysis line can finish.
    send('position startpos moves f2f3 e7e5 g2g4')
    send('go nodes 1')
    const shallow = await read('bestmove')
    assert.equal(shallow.length, 4)
    assert.match(shallow[0], /^info depth 0 .* multipv 1 score mate 1 .* pv d8h4$/)
    assert.equal(shallow.at(-1), 'bestmove d8h4')
    assert.equal(new Set(shallow.slice(0, 3).map((s) => s.split(' pv ')[1])).size, 3)
    send('ucinewgame')
    let verified = 0
    for (const fen of [...positions].filter((_, j) => j % 73 === 0)) {
      const b = new Chess(fen)
      send('position fen ' + fen)
      send('go nodes 14000')
      const out = await read('bestmove')
      const ranks = Math.min(3, b.moves().length)
      if (!ranks) {
        assert.equal(out.at(-1), 'bestmove 0000')
        continue
      }
      const last = out.slice(-1 - ranks, -1)
      assert.equal(last.length, ranks, JSON.stringify({ fen, out }))
      const roots = new Set<string>()
      let prev = Infinity
      for (const [index, row] of last.entries()) {
        const moves = row.split(' pv ')[1].split(' ')
        assert.ok(row.includes(' multipv ' + (index + 1) + ' '))
        assert.equal(row.split(' ')[2], last[0].split(' ')[2])
        const [, type, raw] = row.match(/score (cp|mate) (-?\d+)/)!
        const value = type === 'cp' ? Number(raw) : Math.sign(+raw) * (31000 - Math.abs(+raw) * 2)
        assert.ok(value <= prev)
        prev = value
        const board = new Chess(fen)
        for (const m of moves) board.move(m)
        if (!index) assert.equal(out.at(-1), 'bestmove ' + moves[0])
        roots.add(moves[0])
        verified++
      }
      assert.equal(roots.size, ranks)
    }
    for (const [position, expected] of [
      ['fen 4k3/8/3K4/4P3/8/8/8/8 w - - 0 1', 'd6e6'],
      ['fen 8/k1P5/2K5/8/8/8/8/8 w - - 0 1', 'c7c8r'],
      ['fen 8/8/8/8/4p3/3k4/8/4K3 b - - 0 1', 'd3e3'],
      ['startpos moves f2f3 e7e5 g2g4', 'd8h4'],
      ['startpos moves e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5 d7d6', 'g5f7'],
      ['fen 7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', '0000'],
      ['fen 7k/6Q1/6K1/8/8/8/8/8 b - - 0 1', '0000'],
    ]) {
      send('position ' + position)
      send('go nodes 150000')
      assert.equal((await read('bestmove')).at(-1), 'bestmove ' + expected)
    }
    send('position startpos')
    send('go infinite')
    send('stop')
    assert.match((await read('bestmove')).at(-1)!, /^bestmove [a-h]/)
    console.log(
      verified,
      'verified variations, UCI commands, fork, mate, stalemate, checkmate and interruption passed',
    )
  } finally {
    clearTimeout(timer)
    send('quit')
  }
}
checks().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
