import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { games as a } from '../tests/gm-games'
import { games as b } from '../tests/ten-games'
import { games as c } from '../tests/club-games'
import { study } from '../src/game'
import { parseFishLine } from '../src/fish'
import { evaluationScores } from '../src/evaluation'
import { games as masters } from '../tests/master-games'

const dir = process.argv[2] || 'engine/results/audit'
const rows = []
for (const [i, g] of [...a, ...b, ...c, ...masters].entries()) {
  const history = study(g.pgn).moves
  const { lines } = JSON.parse(readFileSync(dir + '/' + i + '.json', 'utf8'))
  assert.equal(lines.length, history.length + 1)
  for (const [j, set] of lines.entries()) {
    if (!set.length) continue
    const fen = j ? history[j - 1].after : new Chess().fen()
    const line = parseFishLine(set[0], fen)
    const { snapshot, adjustment } = evaluationScores(line)!
    if (line.type === 'cp' && line.depth) {
      assert.equal(snapshot + adjustment!, line.amount)
      assert.equal(Number(line.score.replace('−', '-')), line.amount / 100 || 0)
    } else assert.equal(adjustment, undefined)
    rows.push({ id: i + '.' + j, fen, snapshot, adjustment, score: line.score })
  }
}
writeFileSync(dir + '/scores.json', JSON.stringify(rows))
console.log({
  rows: rows.length,
  mates: rows.filter((r) => r.score.includes('M')).length,
  gaps: rows.filter((r) => Math.abs(r.adjustment ?? 0) >= 100).length,
  flips: rows.filter((r) => r.snapshot * (r.snapshot + (r.adjustment ?? 0)) < 0).length,
})
