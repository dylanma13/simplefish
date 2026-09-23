import { execFileSync } from 'node:child_process'
import { gunzipSync } from 'node:zlib'
import { readFileSync, writeFileSync } from 'node:fs'
import { games as a } from '../tests/gm-games'
import { games as b } from '../tests/ten-games'
import { games as c } from '../tests/club-games'
import { study } from '../src/game'
import { Chess } from 'chess.js'
const refs = JSON.parse(gunzipSync(readFileSync('engine/benchmarks/reference.json.gz')).toString())
const [file = 'agreement.json', sample = 'original', limit = '100000', cp = 'engine/out'] =
  process.argv.slice(2)
const games = [...a, ...b, ...c]
const all = games.map((g) => study(g.pgn).moves)
const positions = new Set<string>()
type Sample = { game: string; ply: number; fen: string; choices: string[]; history: string }
const sets: Record<string, Sample[]> = { original: [], validation: [], fresh: [] }
for (const [i, history] of all.entries()) {
  if (i < 3 || i >= 13) continue
  for (let j = 0; j < 10; j++) add('original', i, Math.floor(10 + ((history.length - 11) * j) / 9))
}
// Twelve distinct positions per game, spaced evenly through remaining positions.
for (const [i, history] of all.entries()) {
  const candidates = history
    .map((m, k) => k)
    .filter(
      (k) =>
        k >= 8 &&
        refs[i][k]?.length === 3 &&
        !positions.has(history[k].before.split(' ').slice(0, 4).join(' ')),
    )
  for (let j = 0; j < 12; j++)
    add('validation', i, candidates[Math.floor((candidates.length * (j + 0.5)) / 12)])
}
// Reserve another 200 positions disjoint from the earlier 400. Use all
// games in fixture order, skipping repeats and positions without three PVs.
const remaining: [number, number][] = []
const seen = new Set(positions)
for (const [i, history] of all.entries())
  for (const [k, m] of history.entries()) {
    const key = m.before.split(' ').slice(0, 4).join(' ')
    if (k < 8 || seen.has(key) || refs[i][k]?.length !== 3) continue
    seen.add(key)
    remaining.push([i, k])
  }
for (let j = 0; j < 200; j++)
  add('fresh', ...remaining[Math.floor(((j + 0.5) * remaining.length) / 200)])
function add(key: string, i: number, k: number) {
  const h = all[i],
    fen = h[k].before
  const id = fen.split(' ').slice(0, 4).join(' ')
  if (key === 'validation' && positions.has(id)) return
  positions.add(id)
  const choices = refs[i][k].map((s: string) => s.split(' pv ')[1].split(' ')[0])
  sets[key].push({
    game: games[i].title,
    ply: k + 1,
    fen,
    choices,
    history: h
      .slice(0, k)
      .map((m) => m.lan)
      .join(' '),
  })
}
const set = sets[sample]
const input = set.map((x) => x.history).join('\n') + '\n'
if (file.endsWith('.input')) {
  writeFileSync(file, input)
  writeFileSync(file + '.json', JSON.stringify(set))
} else {
  const output = execFileSync('java', ['-cp', cp, 'simplefish.Agreement', limit], {
    input,
    encoding: 'utf8',
  })
    .trim()
    .split('\n')
  if (output.length !== set.length) throw Error('Incomplete results')
  let depth = 0
  const rows = set.map(({ history, ...r }, j) => {
    const [lan, d, score, ...pv] = output[j].trim().split(' ')
    const board = new Chess(r.fen)
    const line = pv.map((m) => board.move(m).san)
    depth += Number(d)
    return {
      ...r,
      move: line[0],
      lan,
      rank: r.choices.indexOf(lan) + 1,
      depth: Number(d),
      score: Number(score),
      line: line.join(' '),
    }
  })
  writeFileSync(file, JSON.stringify(rows, null, 2))
  console.log(
    sample,
    limit,
    rows.length,
    rows.filter((r) => r.rank === 1).length,
    rows.filter((r) => r.rank).length,
    depth / rows.length,
  )
}
