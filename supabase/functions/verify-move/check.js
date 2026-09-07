import { quality } from './quality.js'
import { Chess } from 'npm:chess.js@1.4.0'

export function legalHistory(moves) {
  if (typeof moves !== 'string' || !moves || moves.length > 4096) return false
  const tokens = moves.split(' ')
  if (tokens.length > 650) return false
  const game = new Chess()
  try {
    for (const token of tokens) {
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(token)) return false
      const m = game.move({ from: token.slice(0, 2), to: token.slice(2, 4), promotion: token[4] })
      if (m.lan !== token) return false
    }
    return !game.isGameOver()
  } catch {
    return false
  }
}

// One engine instance, one serialized request stream. A bound or an
// interrupted MultiPV depth must never be used as the basis for a grade.
export async function verifier(engine, limits) {
  const send = (cmd) =>
    engine.ccall('command', null, ['string'], [cmd], { async: cmd.startsWith('go ') })
  engine.listener = () => {}
  await send('uci')
  await send('setoption name Hash value 8')
  await send('setoption name MultiPV value 3')
  await send('isready')
  const cache = new Map()
  async function analyze(moves) {
    if (cache.has(moves)) return cache.get(moves)
    let current = [],
      complete = [],
      done = false
    engine.listener = (line) => {
      if (line.startsWith('bestmove ')) done = true
      const hit = /^info depth (\d+) .*multipv (\d+) score (mate|cp) (-?\d+) .* pv (\S+)/.exec(line)
      if (!hit) return
      const [, depth, rank, type, score, move] = hit
      if (+rank === 1) current = []
      if (
        /bound/.test(line) ||
        current.length + 1 !== +rank ||
        (current.length && current[0].depth !== depth)
      )
        return
      current.push({ depth, move, mate: type === 'mate', value: Number(score) })
      if (current.length >= complete.length) complete = [...current]
    }
    await send('ucinewgame')
    await send('position startpos' + (moves ? ' moves ' + moves : ''))
    await send('go ' + limits)
    if (!done || !complete.length) throw Error('Incomplete search')
    if (cache.size >= 160) cache.delete(cache.keys().next().value)
    cache.set(moves, complete)
    return complete
  }
  let queue = Promise.resolve()
  return function check(moves) {
    const job = queue.then(async () => {
      if (!legalHistory(moves)) return 'invalid'
      const parts = moves.split(' ')
      const played = parts.pop()
      return quality(await analyze(parts.join(' ')), await analyze(moves), played)
    })
    queue = job.catch(() => {})
    return job
  }
}
