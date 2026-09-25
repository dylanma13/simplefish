// Never fit on a benchmark diagram. The dataset builder also handles
// reflections, color reversals, transpositions and the end of a capture PV.
import { games as a } from '../tests/gm-games'
import { games as b } from '../tests/ten-games'
import { games as c } from '../tests/club-games'
import { Chess } from 'chess.js'
import { study } from '../src/game'
import { challenge } from './challenge.mjs'
import { field } from './field.mjs'
import { holdout } from './holdout.mjs'
import { readFileSync } from 'node:fs'
const blocked = new Set<string>()
for (const game of [...a, ...b, ...c]) {
  for (const move of study(game.pgn).moves) {
    blocked.add(move.before)
    blocked.add(move.after)
  }
}
for (const [, line] of [...challenge, ...field, ...holdout]) {
  const b = new Chess()
  for (const token of line.split(' ')) {
    b.move(token)
    blocked.add(b.fen())
  }
}
for (const file of process.argv.slice(2)) {
  for (const line of readFileSync(file, 'utf8').trim().split(/\r?\n/)) {
    if (!line || line.startsWith('eco\t')) continue
    const b = new Chess()
    b.loadPgn(line.split('\t').at(-1)!)
    blocked.add(b.fen())
  }
}
console.log([...blocked].join('\n'))
