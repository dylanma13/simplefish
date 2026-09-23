import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { writeFileSync, mkdirSync } from 'node:fs'
import { games as a } from '../tests/gm-games'
import { games as b } from '../tests/ten-games'
import { games as c } from '../tests/club-games'
import { study } from '../src/game'
import { games as masters } from '../tests/master-games'
const games = [...a, ...b, ...c, ...masters]
const [dest = 'engine/results/audit', budget = '65000'] = process.argv.slice(2)
mkdirSync(dest, { recursive: true })
async function batch(start: number) {
  const child = spawn('java', [
    '-cp',
    process.env.ENGINE_CLASSES || 'engine/out',
    'simplefish.Corpus',
    budget,
  ])
  child.stderr.pipe(process.stderr)
  const read = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  try {
    for (let i = start; i < games.length; i += 2) {
      const history = study(games[i].pgn).moves
      const tokens: string[] = []
      const lines: string[][] = []
      for (const move of [...history, undefined]) {
        child.stdin.write(tokens.join(' ') + '\n')
        const r = await read.next()
        if (r.done) throw Error('Java engine disconnected')
        lines.push(r.value ? r.value.split('\t') : [])
        if (move) tokens.push(move.lan)
      }
      writeFileSync(dest + '/' + i + '.json', JSON.stringify({ budget, lines }))
      console.log(i, games[i].title, history.length)
    }
  } finally {
    child.stdin.end()
  }
}
await Promise.all([batch(Number(process.argv[4] ?? 0)), batch(Number(process.argv[4] ?? 0) + 1)])
