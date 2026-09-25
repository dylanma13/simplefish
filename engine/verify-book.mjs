// Offline repertoire builder. Every new choice has to occur in the source
// graph and be competitive in an unrestricted-root MultiPV search.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { Chess } from 'chess.js'
import fs from 'node:fs'
import assert from 'node:assert/strict'

const [dir, workers = '2', depth = '14'] = process.argv.slice(2)
const graph = JSON.parse(fs.readFileSync(dir + '/graph.json', 'utf8'))
const nodes = new Map(graph.map((n) => [n.key, n]))
const result = dir + '/verified.jsonl'
const done = new Map()
if (fs.existsSync(result)) {
  for (const line of fs.readFileSync(result, 'utf8').trim().split('\n')) {
    if (!line) continue
    const r = JSON.parse(line)
    assert.equal(r.depth, +depth)
    done.set(r.key, r)
  }
}
function engine() {
  const proc = spawn(process.execPath, ['node_modules/stockfish/bin/stockfish-18-lite-single.js'])
  proc.stderr.pipe(process.stderr)
  const send = (s) => proc.stdin.write(s + '\n')
  const reader = createInterface({ input: proc.stdout })[Symbol.asyncIterator]()
  async function until(prefix, record = () => {}) {
    const timer = setTimeout(() => proc.kill(), 90000)
    try {
      for (;;) {
        const { value, done } = await reader.next()
        if (done) throw Error('Disconnected Stockfish')
        if (value.startsWith(prefix)) return value
        record(value)
      }
    } finally {
      clearTimeout(timer)
    }
  }
  return { send, until }
}
function eligible(c) {
  return c.manual || c.lines > 0 || c.popularity >= 8
}
async function verify({ send, until }, node) {
  const count = Object.values(node.choices).filter(eligible).length
  const b = new Chess(node.key + ' 0 1')
  const multi = Math.min(b.moves().length, count >= 5 ? 7 : count >= 3 ? 5 : count >= 2 ? 4 : 2)
  send('ucinewgame')
  send('setoption name MultiPV value ' + multi)
  send('isready')
  await until('readyok')
  send('position fen ' + b.fen())
  send('go depth ' + depth)
  const ranked = []
  const last = await until('bestmove', (line) => {
    const m = line.match(/^info depth (\d+) .*multipv (\d+) score (cp|mate) (-?\d+) .* pv (.+)$/)
    if (!m || m[1] !== depth || line.includes('bound')) return
    ranked[+m[2] - 1] = {
      move: m[5].split(' ')[0],
      unit: m[3],
      score: +m[4],
      line: m[5].split(' ').slice(0, 6),
    }
  })
  // Never trust an interrupted or duplicated set of ranks.
  const complete =
    ranked.length === multi &&
    new Set(ranked.map((v) => v.move)).size === multi &&
    last.split(' ')[1] === ranked[0]?.move
  const choices = []
  if (complete && ranked[0].unit === 'cp' && Math.abs(ranked[0].score) <= 105) {
    for (const t of ranked) {
      const c = node.choices[t.move]
      if (!c || !eligible(c) || t.unit !== 'cp') continue
      const gap = ranked[0].score - t.score
      if (gap < 0 || gap > 32 || t.score < -65) continue
      // Avoid prescribing extremely rare sidelines just because a database
      // assigns them a name. The name is still available in the library.
      if (!c.manual && c.popularity < 4 && c.lines < 2) continue
      const vote = Math.sqrt(
        Math.max(1, c.popularity) + Math.min(c.lines, 100) * 2 + (c.manual ? 20 : 0),
      )
      choices.push([t.move, Math.max(1, Math.round(5 * vote * Math.exp(-gap / 25)))])
    }
  }
  return { key: node.key, choices, ranked, complete, depth: +depth }
}
const pool = Array.from({ length: +workers }, engine)
const start = Date.now()
let newCount = 0,
  edges = 0
try {
  for (const { send, until } of pool) {
    send('uci')
    await until('uciok')
  }
  const seen = new Set()
  let frontier = [graph[0].key]
  for (let ply = 0; ply < 24 && frontier.length; ply++) {
    const jobs = frontier
      .map((key) => nodes.get(key))
      .filter((n) => n && !seen.has(n.key) && Object.values(n.choices).some(eligible))
    for (const node of jobs) seen.add(node.key)
    const pending = jobs.filter((j) => !done.has(j.key))
    let idx = 0
    await Promise.all(
      pool.map(async (sf) => {
        while (idx < pending.length) {
          const node = pending[idx++]
          const r = await verify(sf, node)
          fs.appendFileSync(result, JSON.stringify(r) + '\n')
          done.set(node.key, r)
          if (++newCount % 100 === 0)
            console.log('checked', newCount, 'seconds', Math.round((Date.now() - start) / 1000))
        }
      }),
    )
    const next = new Set()
    for (const node of jobs) {
      const r = done.get(node.key)
      edges += r.choices.length
      for (const [move, c] of Object.entries(node.choices)) {
        if (c.manual || r.choices.some(([lan]) => lan === move)) next.add(c.after)
      }
    }
    console.log(
      'ply',
      ply,
      'new',
      pending.length,
      'reached',
      jobs.length,
      'cumulative edges',
      edges,
      'seconds',
      Math.round((Date.now() - start) / 1000),
    )
    frontier = [...next].sort()
  }
  console.log('done', done.size, 'positions', edges, 'choices')
} finally {
  for (const sf of pool) sf.send('quit')
}
