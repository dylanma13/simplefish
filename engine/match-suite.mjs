// Run against a frozen executable. The result directory is resumable only
// with the same players, game schedule and controls.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { circuit } from './circuit.mjs'
const [jar, dir, exportDir, kind, workers = '3', previous] = process.argv.slice(2)
const controls = {
  nodes: ['nodes', 20000, 80, '2600,2800,3000', 'circuit'],
  timed: ['movetime', 75, 80, '2600,2800,3000', 'circuit'],
  long: ['movetime', 250, 80, '2800', 'circuit'],
  full: ['movetime', 75, 80, 'full', 'circuit'],
  challenge: ['nodes', 20000, 24, '2800', 'challenge'],
  duel: ['nodes', 40000, 40, 'previous', 'circuit'],
}
const [method, limit, pairs, levels, opening] = controls[kind]
const dest = dir + '/' + kind
mkdirSync(dest, { recursive: true })
mkdirSync(exportDir, { recursive: true })
assert(!process.env.BASELINE_JAR, 'Clear BASELINE_JAR before running this suite')
if (kind === 'duel') assert(previous, 'Pass the 1.3 JAR for the duel')
const digest = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
const manifest = {
  engine: digest(jar),
  control: controls[kind],
  opponent:
    kind === 'duel'
      ? digest(previous)
      : digest('node_modules/stockfish/bin/stockfish-18-lite-single.wasm'),
  schedule: digest('engine/' + opening + '.mjs'),
}
const saved = dest + '/manifest.txt'
if (existsSync(saved)) assert.deepEqual(JSON.parse(readFileSync(saved)), manifest)
else {
  assert.equal(readdirSync(dest).length, 0)
  writeFileSync(saved, JSON.stringify(manifest))
}
const env = { ...process.env, PLAYER_JAR: jar, PLAYER_NAME: 'SimpleFish 1.4', OPENINGS: opening }
if (kind === 'duel') {
  env.BASELINE_JAR = previous
  env.BASELINE_NAME = 'SimpleFish 1.3'
}
const run = (...args) => execFileSync(process.execPath, args.map(String), { env, stdio: 'inherit' })
run('engine/match.mjs', dest, limit, pairs, levels, workers, method)
const output = exportDir + '/' + kind + '-1.4'
const data = readdirSync(dest)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => JSON.parse(readFileSync(dest + '/' + f)))
assert.equal(data.length, 2 * pairs * levels.split(',').length)
for (const g of data) {
  const side = g.color === 'w' ? 'White' : 'Black'
  assert(g.pgn.includes('[' + side + ' "SimpleFish 1.4"]'))
  if (opening === 'circuit') assert.equal(g.opening, circuit[Number(g.id.split('-')[1]) - 1][0])
}
if (kind !== 'duel' && kind !== 'full') run('engine/rating.mjs', dest, output)
else {
  for (const g of data) {
    const board = new Chess()
    board.loadPgn(g.pgn)
    assert.equal(
      board.getHeaders()[g.color === 'w' ? 'Black' : 'White'],
      kind === 'duel' ? 'SimpleFish 1.3' : 'Stockfish 18 Lite full',
    )
    assert.equal(g.budget, String(limit))
    assert.equal(g.kind, method)
    assert.equal(board.history().length, g.plies)
    assert(board.isGameOver() || g.plies === 400)
    assert.equal(
      board
        .history()
        .slice(0, g.plies - g.timings.length)
        .join(' '),
      circuit[Number(g.id.split('-')[1]) - 1][1],
    )
    assert.equal(g.score, board.isCheckmate() ? Number(g.color !== board.turn()) : 0.5)
  }
  const [wins, draws, losses] = [1, 0.5, 0].map((s) => data.filter((g) => g.score === s).length)
  const summary = {
    budget: method + ' ' + limit,
    openings: pairs,
    n: data.length,
    wins,
    draws,
    losses,
    points: wins + draws / 2,
  }
  writeFileSync(output + '.json', JSON.stringify(summary, null, 2) + '\n')
  writeFileSync(output + '.pgn', data.map((g) => g.pgn).join('\n\n') + '\n')
  console.log(summary)
}
