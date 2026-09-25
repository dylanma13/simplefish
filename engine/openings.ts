/** Build the graph of ECO names, popular moves and curated variations.
 * Usage: npx tsx engine/openings.ts <folder of a.tsv ... e.tsv and frequency.tsv>
 */
import fs from 'node:fs'
import { Chess, type Move } from 'chess.js'
import { repertoire } from '../src/game'
const dir = process.argv[2]
type Choice = { san: string; after: string; popularity: number; lines: number; manual: boolean }
type Node = { key: string; ply: number; choices: Record<string, Choice> }
const graph = new Map<string, Node>()
const names = new Map<string, string>()
const key = (fen: string) => fen.split(' ').slice(0, 4).join(' ')
function add(m: Move, ply: number) {
  const id = key(m.before)
  const node: Node = graph.get(id) ?? { key: id, ply, choices: {} }
  node.ply = Math.min(node.ply, ply)
  graph.set(id, node)
  return (node.choices[m.lan] ??= {
    san: m.san,
    after: key(m.after),
    popularity: 0,
    lines: 0,
    manual: false,
  })
}
for (const group of 'abcde') {
  const lines = fs
    .readFileSync(dir + '/' + group + '.tsv', 'utf8')
    .trim()
    .split(/\r?\n/)
    .slice(1)
  for (const row of lines) {
    const [eco, name, pgn] = row.split('\t')
    const b = new Chess()
    b.loadPgn(pgn)
    const moves = b.history({ verbose: true })
    moves.forEach((m, i) => {
      if (i < 24) add(m, i).lines++
    })
    const fen = key(b.fen())
    if (!names.has(fen)) names.set(fen, eco + ' ' + name)
  }
}
for (const line of repertoire) {
  const b = new Chess()
  line.split(' ').forEach((token, i) => (add(b.move(token), i).manual = true))
}
// The frequency file is a set of independent counts, not a corpus of PGNs.
// Prefixes therefore do not accrue extra votes from longer branches.
for (const row of fs
  .readFileSync(dir + '/frequency.tsv', 'utf8')
  .trim()
  .split(/\r?\n/)) {
  const [n, , line] = row.split('\t')
  const b = new Chess()
  const moves = line.split(' ').map((s) => b.move(s))
  const m = add(moves.at(-1)!, moves.length - 1)
  m.popularity += Number(n)
}
const nodes = [...graph.values()].sort((a, b) => a.ply - b.ply)
fs.writeFileSync(dir + '/graph.json', JSON.stringify(nodes))
fs.writeFileSync(dir + '/names.json', JSON.stringify([...names.entries()]))
console.log(
  names.size,
  'names',
  nodes.length,
  'positions',
  nodes.reduce((n, b) => n + Object.keys(b.choices).length, 0),
  'edges',
)
