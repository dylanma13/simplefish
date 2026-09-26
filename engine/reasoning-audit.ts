// Replays legal solution lines. Puzzle themes are kept out of the production
// classifier. Word coverage only helps locate omissions for human review.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { describeMove } from '../src/describeMove'
import { findOffer } from '../src/verdict'
import { notation } from '../src/game'
import { planFor } from '../src/position'
const [file, split = 'development'] = process.argv.slice(2)
const rows = []
const hits: Record<string, number[]> = {}
for (const row of readFileSync('engine/benchmarks/puzzles-1.4.csv', 'utf8')
  .trim()
  .split(/\r?\n/)
  .slice(1)) {
  const [group, id, , fen, solution, themes] = row.split(',')
  if (group !== split) continue
  const b = new Chess(fen)
  const [, root, ...pv] = solution.split(' ').map((m) => b.move(m))
  const offer = findOffer(root, new Chess(root.after), pv)
  const detail = describeMove({ root, pv, offer })
  const text = [detail.title, detail.why, detail.follow].filter(Boolean).join(' ')
  assert.ok(detail.why && !/undefined|\[object Object\]|NaN/.test(text), id)
  const tags = themes.split(' ')
  for (const [tag, pattern] of Object.entries({
    fork: /fork|double attack/i,
    pin: /\bpin/i,
    skewer: /skewer/i,
    discoveredAttack: /discover|uncover|opens? (the |a )?(diagonal|line)|clears?/i,
    sacrifice: /offer|sacrif|accept|giving up/i,
    deflection: /draw|deflect|decoy|pull|lure|away from/i,
    backRankMate: /back rank|back-rank|boxed in/i,
    mateIn2: /mate|#/i,
  })) {
    if (!tags.includes(tag)) continue
    const counts = (hits[tag] ??= [0, 0])
    counts[1]++
    if (pattern.test(text)) counts[0]++
  }
  rows.push({
    id,
    fen: root.before,
    path: notation([root, ...pv], 18),
    themes,
    theme: planFor([root, ...pv], 0)?.theme,
    ...detail,
  })
}
assert.equal(rows.length, 720)
console.log(split, rows.length, hits)
if (file) writeFileSync(file, JSON.stringify(rows))
