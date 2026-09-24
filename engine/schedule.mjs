// Freeze a match schedule before looking at the players' results. Use one
// position per ECO code per round and cycle A..E so prefixes stay balanced.
import { readFileSync, writeFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { challenge } from './challenge.mjs'
import { holdout } from './holdout.mjs'
import { field } from './field.mjs'
import assert from 'node:assert/strict'

const dir = process.argv[2]
const key = (b) => b.fen().split(' ').slice(0, 4).join(' ')
const used = new Set(
  [...challenge, ...holdout, ...field].map(([, line]) => {
    const b = new Chess()
    for (const move of line.split(' ')) b.move(move)
    return key(b)
  }),
)
const verified = new Map(
  readFileSync(dir + '/verified.jsonl', 'utf8')
    .trim()
    .split('\n')
    .map((s) => {
      const v = JSON.parse(s)
      return [v.key, v]
    }),
)
let seed = 140014
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0)
const pools = []
for (const code of 'abcde') {
  const rows = []
  for (const raw of readFileSync(dir + '/' + code + '.tsv', 'utf8')
    .trim()
    .split('\n')
    .slice(1)) {
    const [eco, name, pgn] = raw.split('\t')
    const b = new Chess()
    b.loadPgn(pgn)
    const k = key(b),
      v = verified.get(k),
      length = b.history().length
    if (
      used.has(k) ||
      length < 7 ||
      length > 16 ||
      !v?.complete ||
      v.depth < 15 ||
      v.ranked[0].unit !== 'cp' ||
      Math.abs(v.ranked[0].score) > 45
    )
      continue
    rows.push({ eco, name, line: b.history().join(' '), cp: v.ranked[0].score, id: random() })
    used.add(k)
  }
  const counts = new Map()
  for (const r of rows.sort((a, b) => a.id - b.id)) {
    r.index = counts.get(r.eco) || 0
    counts.set(r.eco, r.index + 1)
  }
  rows.sort((a, b) => a.index - b.index || a.id - b.id)
  console.log(code, rows.length, counts.size)
  assert(rows.length >= 16)
  pools.push(rows)
}
let out =
  '// CC0 Lichess chess-openings. Frozen using engine/schedule.mjs.\nexport const circuit = [\n'
for (let i = 0; i < 16; i++)
  for (const pool of pools) {
    const r = pool[i]
    out +=
      '  ' +
      JSON.stringify([
        r.eco + ' ' + r.name + ' (' + String(i * 5 + pools.indexOf(pool) + 1) + ')',
        r.line,
      ]) +
      ', // ' +
      r.cp +
      ' cp, side to move\n'
  }
writeFileSync('engine/circuit.mjs', out + ']\n')
