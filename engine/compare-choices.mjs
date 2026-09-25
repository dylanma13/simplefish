// Recheck only positions where two builds disagree. Restrict Stockfish to
// those two moves, without using either engine's score or a previous hash.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
const [
  source = 'engine/benchmarks/agreement-1.3.csv',
  dest = 'engine/results/choices.csv',
  depth = '14',
] = process.argv.slice(2)
assert.match(depth, /^[1-9]\d?$/)
const rows = fs
  .readFileSync(source, 'utf8')
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .flatMap((line, i) => {
    // All fields after the game title are comma-free.
    const [ply, fen, , a, , , , b] = line.split(',').slice(-11)
    assert(fen && a && b)
    return a === b ? [] : [{ row: i + 1, sample: line.split(',')[0], ply, fen, a, b }]
  })
async function run(start) {
  const engine = spawn(process.execPath, ['node_modules/stockfish/bin/stockfish-18-lite-single.js'])
  const send = (s) => engine.stdin.write(s + '\n')
  const lines = createInterface({ input: engine.stdout })[Symbol.asyncIterator]()
  async function until(prefix) {
    for (;;) {
      const { value, done } = await lines.next()
      if (done) throw Error('Stockfish disconnected')
      if (value.startsWith(prefix)) return value
    }
  }
  try {
    send('uci')
    await until('uciok')
    send('setoption name MultiPV value 2')
    for (let i = start; i < rows.length; i += 2) {
      const { fen, a, b } = rows[i]
      const moves = [a, b].sort()
      for (const move of moves) new Chess(fen).move(move)
      send('ucinewgame')
      send('isready')
      await until('readyok')
      send('position fen ' + fen)
      send('go depth ' + depth + ' searchmoves ' + moves.join(' '))
      const scores = {}
      for (;;) {
        const { value, done } = await lines.next()
        if (done) throw Error('Stockfish disconnected')
        if (value.startsWith('bestmove')) break
        const m = value.match(
          /^info depth (\d+) .*multipv [12] score (cp|mate) (-?\d+) .* pv (.+)$/,
        )
        if (!m || m[1] !== depth || value.includes('bound')) continue
        const lan = m[4].split(' ')[0]
        assert(moves.includes(lan))
        scores[lan] = [m[2], Number(m[3]), m[4]]
      }
      assert(scores[a] && scores[b], fen)
      rows[i].result = [...scores[a], ...scores[b]]
      if (i % 10 === 0) console.log(i, rows.length)
    }
  } finally {
    send('quit')
  }
}
await Promise.all([run(0), run(1)])
const out = ['sampleRow,sample,ply,fen,depth,move12,move13,unit12,score12,pv12,unit13,score13,pv13']
for (const { row, sample, ply, fen, a, b, result } of rows)
  out.push([row, sample, ply, fen, depth, a, b, ...result].join(','))
fs.writeFileSync(dest, out.join('\n') + '\n')
