// Compare two complete MultiPV corpora against the same saved reference.
// Usage: node engine/replay-stats.mjs baseline-folder candidate-folder output.csv
import fs from 'node:fs'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'

const [left, right, dest] = process.argv.slice(2)
const refs = JSON.parse(gunzipSync(fs.readFileSync('engine/benchmarks/reference.json.gz')))
const read = (dir, i) => JSON.parse(fs.readFileSync(dir + '/' + i + '.json', 'utf8'))
const move = (s) => s.split(' pv ')[1].split(' ')[0]
const rows = []
for (const [i, game] of refs.entries()) {
  const a = read(left, i),
    b = read(right, i)
  assert.equal(a.budget, b.budget)
  assert.equal(a.lines.length, b.lines.length)
  assert(game.length >= a.lines.length - 1)
  // Only positions before played moves, excluding the last diagram.
  for (let ply = 0; ply < a.lines.length - 1; ply++) {
    const ref = game[ply].map(move)
    assert(ref.length > 0)
    const result = [a, b].map(({ lines }) => {
      const line = lines[ply][0]
      return {
        lan: move(line),
        rank: ref.indexOf(move(line)) + 1,
        depth: Number(line.split(' ')[2]),
      }
    })
    rows.push({ game: i, ply: ply + 1, budget: a.budget, ref: ref.join(' '), result })
  }
}
function totals(group) {
  const data = rows.filter((row) => group(row.game))
  return [0, 1].map((idx) => {
    const all = data.map((t) => t.result[idx])
    return {
      positions: all.length,
      first: all.filter((t) => t.rank === 1).length,
      top3: all.filter((t) => t.rank > 0).length,
      depth: +(all.reduce((s, t) => s + t.depth, 0) / all.length).toFixed(2),
    }
  })
}
console.log({
  grandmasters: totals((i) => i < 13),
  club: totals((i) => i >= 13),
  all: totals(() => true),
})
if (dest)
  fs.writeFileSync(
    dest,
    'fixture,ply,nodes,reference,old,new,oldRank,newRank,oldDepth,newDepth\n' +
      rows
        .map(({ game, ply, budget, ref, result: [a, b] }) =>
          [game, ply, budget, ref, a.lan, b.lan, a.rank, b.rank, a.depth, b.depth].join(','),
        )
        .join('\n') +
      '\n',
  )
