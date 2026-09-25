// Pipe the May 2013 Lichess monthly PGN archive into this script.
import { createInterface } from 'node:readline'
import { Chess } from 'chess.js'
import { challenge } from './challenge.mjs'
import { holdout } from './holdout.mjs'
const diagrams = new Set()
function key(board) {
  return board.fen().split(' ').slice(0, 4).join(' ')
}
for (const [, line] of [...challenge, ...holdout]) {
  const b = new Chess()
  for (const s of line.split(' ')) b.move(s)
  diagrams.add(key(b))
}
let tags = {}
const suite = []
const codes = new Set()
for await (const line of createInterface({ input: process.stdin })) {
  if (line.startsWith('[Event ')) tags = {}
  const h = line.match(/^\[(\w+) "(.+)"\]$/)
  if (h) tags[h[1]] = h[2]
  if (
    !line.startsWith('1. ') ||
    line.includes('{') ||
    tags.Termination !== 'Normal' ||
    !tags.Opening ||
    !/^[A-E][0-9]{2}$/.test(tags.ECO) ||
    codes.has(tags.ECO) ||
    !(Math.min(+tags.WhiteElo, +tags.BlackElo) >= 2000) ||
    Math.abs(+tags.WhiteElo - +tags.BlackElo) > 100
  )
    continue
  const san = line
    .split(' ')
    .filter((s) => !s.endsWith('.'))
    .slice(0, 16)
  if (san.length !== 16) continue
  const b = new Chess()
  try {
    for (const s of san) b.move(s, { strict: true })
  } catch {
    continue
  }
  if (b.isGameOver() || diagrams.has(key(b))) continue
  diagrams.add(key(b))
  codes.add(tags.ECO)
  suite.push([tags.ECO + ' ' + tags.Opening, san.join(' ')])
  if (suite.length === 16) break
}
if (suite.length !== 16) throw Error('Expected sixteen complete openings')
console.log(
  '// Generated from the May 2013 Lichess archive (CC0).\nexport const field = ' +
    JSON.stringify(suite, null, 2),
)
