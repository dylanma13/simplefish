// Usage: node engine/rating.mjs directory [output-prefix]
// Fit a common logistic performance against the nominal UCI_Elo settings.
import { Chess } from 'chess.js'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const [, , dir, save] = process.argv
const games = readdirSync(dir)
  .filter((s) => /^\d+-\d+-[wb]\.json$/.test(s))
  .sort()
  .map((s) => JSON.parse(readFileSync(dir + '/' + s, 'utf8')))
assert(games.length)
const levels = [...new Set(games.map((g) => +g.level))].sort((a, b) => a - b)
const groups = Object.values(Object.groupBy(games, (g) => g.opening))
const sum = (gs) => gs.reduce((s, g) => s + g.score, 0)
const game = games[0]
for (const group of groups) {
  assert.equal(group.length, 2 * levels.length)
  let start
  for (const level of levels)
    for (const color of ['w', 'b']) {
      const g = group.find((g) => +g.level === level && g.color === color)
      assert(g && g.budget === game.budget && g.kind === game.kind)
      const b = new Chess()
      b.loadPgn(g.pgn)
      const prefix = b
        .history()
        .slice(0, g.plies - g.timings.length)
        .join(' ')
      start ??= prefix
      assert.equal(prefix, start)
      assert.equal(b.history().length, g.plies)
      assert(b.isGameOver() || g.plies === 400)
      assert.equal(g.score, b.isCheckmate() ? Number(b.turn() !== g.color) : 0.5)
      const h = b.getHeaders()
      assert.equal(h.Result, b.isCheckmate() ? (b.turn() === 'w' ? '0-1' : '1-0') : '1/2-1/2')
      assert.equal(h[color === 'w' ? 'Black' : 'White'], 'Stockfish 18 Lite ' + level)
    }
}
function fit(score) {
  let lo = -4000,
    hi = 10000
  if (score === 0 || score === 1) return score === 0 ? -Infinity : Infinity
  for (let n = 0; n < 40; n++) {
    const r = (lo + hi) / 2
    const p = levels.reduce((s, l) => s + 1 / (1 + 10 ** ((l - r) / 400)), 0) / levels.length
    if (p < score) lo = r
    else hi = r
  }
  return Math.round((lo + hi) / 2)
}
let seed = 10738
function random() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
  return seed / 4294967296
}
// Keep both colors and all levels together in every bootstrap draw.
const totals = groups.map(sum)
const draws = Array.from({ length: 10000 }, () =>
  fit(totals.reduce((s) => s + totals[Math.floor(random() * totals.length)], 0) / games.length),
).sort((a, b) => a - b)
function stats(gs) {
  const points = sum(gs),
    n = gs.length
  const [wins, draws, losses] = [1, 0.5, 0].map(
    (score) => gs.filter((g) => g.score === score).length,
  )
  return { n, wins, draws, losses, points }
}
function time(own) {
  const a = games
    .flatMap((g) => g.timings.filter((t) => t[0] === own).map((t) => t[1]))
    .sort((a, b) => a - b)
  return {
    mean: +(a.reduce((s, x) => s + x, 0) / a.length).toFixed(2),
    median: a[Math.floor(a.length / 2)],
  }
}
const summary = {
  budget: game.kind + ' ' + game.budget,
  openings: groups.length,
  ...stats(games),
  estimate: fit(sum(games) / games.length),
  interval: [draws[249], draws[9749]],
  timing: [time(1), time(0)],
  levels: levels.map((level) => ({ level, ...stats(games.filter((g) => +g.level === level)) })),
}
console.log(summary)
if (save) {
  writeFileSync(save + '.json', JSON.stringify(summary, null, 2) + '\n')
  writeFileSync(save + '.pgn', games.map((g) => g.pgn).join('\n\n') + '\n')
}
