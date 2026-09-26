// Offline only. Keep a complete MultiPV iteration per position for audit.ts.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { load } from '../supabase/functions/verify-move/factory.js'
import { study } from '../src/game'
import { games } from '../tests/master-games'
import { Chess } from 'chess.js'
const [dir = 'engine/results/masters', part = '0', parts = '1'] = process.argv.slice(2)
mkdirSync(dir, { recursive: true })
const engine = await load(readFileSync('node_modules/stockfish/bin/stockfish-18-lite-single.wasm'))
const send = (cmd: string) =>
  engine.ccall('command', null, ['string'], [cmd], { async: cmd.startsWith('go ') })
engine.listener = () => {}
for (const cmd of [
  'uci',
  'setoption name Hash value 16',
  'setoption name MultiPV value 3',
  'isready',
])
  await send(cmd)
for (let i = Number(part); i < games.length; i += Number(parts)) {
  const game = games[i],
    moves = study(game.pgn).moves,
    refs: string[][] = [],
    prefix: string[] = []
  const board = new Chess()
  for (const move of [...moves, undefined]) {
    if (board.isGameOver()) {
      refs.push([])
      break
    }
    const count = Math.min(3, board.moves().length)
    let lines: string[] = []
    engine.listener = (s: string) => {
      const result = s.match(/^info depth 14 .*multipv (\d+) score (cp|mate) -?\d+ .* pv /)
      if (!result || /bound/.test(s)) return
      if (result[1] === '1') lines = []
      if (+result[1] === lines.length + 1) lines.push(s)
    }
    await send('ucinewgame')
    await send('position startpos' + (prefix.length ? ' moves ' + prefix.join(' ') : ''))
    await send('go depth 14')
    if (lines.length !== count) throw Error('Incomplete reference at ' + i + ' ' + prefix.length)
    refs.push(lines)
    if (move) {
      prefix.push(move.lan)
      board.move(move)
    }
  }
  writeFileSync(dir + '/' + i + '.json.gz', gzipSync(JSON.stringify(refs)))
  console.log(i, game.title, refs.length)
}
