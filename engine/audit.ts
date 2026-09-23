import { games as masters } from '../tests/master-games'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import type { Move } from 'chess.js'
import { quality } from '../verifier/quality.mjs'
import { gunzipSync } from 'node:zlib'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { games as a } from '../tests/gm-games'
import { games as b } from '../tests/ten-games'
import { games as c } from '../tests/club-games'
import { study, notation, ending, inBook } from '../src/game'
import { decision, critical, checkedGrade } from '../src/decision'
import { parseLine } from '../src/game'
import { comparison } from '../src/counterfactual'
import { describeMove } from '../src/describeMove'
import { parseFishLine } from '../src/fish'
// Mirror the extra capture search in MoveIdea when accepting a sacrifice
// falls outside the three ranked defenses.
async function acceptance(history: Move[], take: Move) {
  const engine = spawn('java', ['-cp', 'engine/out', 'simplefish.Corpus', '200000'])
  const output = createInterface({ input: engine.stdout })
  try {
    engine.stdin.end([...history, take].map((m) => m.lan).join(' ') + '\n')
    for await (const line of output)
      return [take, ...parseFishLine(line.split('\t')[0], take.after).pv]
    throw Error('No reply returned')
  } finally {
    engine.kill()
  }
}
const dir = process.argv[2] || 'engine/results/audit'
const refs = JSON.parse(gunzipSync(readFileSync('engine/benchmarks/reference.json.gz')).toString())
for (const i of masters.keys())
  refs.push(
    JSON.parse(gunzipSync(readFileSync('engine/benchmarks/masters/' + i + '.json.gz')).toString()),
  )
const results = []
for (const [i, g] of [...a, ...b, ...c, ...masters].entries()) {
  const history = study(g.pgn).moves
  const { lines, budget } = JSON.parse(readFileSync(dir + '/' + i + '.json', 'utf8'))
  assert.equal(lines.length, history.length + 1)
  const board = new Chess()
  const ref = refs[i]
  const verify = (k: number) =>
    (ref[k] ?? []).map((raw: string) =>
      parseLine(raw, k ? history[k - 1].after : new Chess().fen()),
    )

  const parsed = lines.map((set: string[], k: number) => {
    const fen = k ? history[k - 1].after : board.fen()
    const ranked = set.map((raw) => parseFishLine(raw, fen))
    assert.equal(new Set(ranked.map((l) => l.pv[0].lan)).size, ranked.length)
    for (const l of ranked) assert.deepEqual(l.beforeTerms, ranked[0].beforeTerms)
    return ranked
  })
  const rows = []
  for (const [j, root] of history.entries()) {
    board.move(root)
    const prev = parsed[j],
      reply = board.isGameOver() ? undefined : parsed[j + 1][0]
    const moves = history.slice(0, j + 1)
    let ruling = decision(moves, board, prev, reply, parsed[j - 1]?.[0])
    if (critical(moves, board, ruling)) {
      const before = verify(j),
        responses = verify(j + 1)
      assert.ok(before.length && responses.length)
      const summary = (l: ReturnType<typeof parseLine>) => ({
        value: l.amount * (l.pv[0].color === 'w' ? 1 : -1),
        move: l.pv[0].lan,
        mate: l.type === 'mate',
      })
      ruling = checkedGrade(ruling, quality(before.map(summary), responses.map(summary), root.lan))
    }
    const { grade, previous, after } = ruling
    const compare = after && comparison(root, previous, after)
    if (compare) {
      assert.notEqual(compare.alt.pv[0].lan, root.lan)
      assert.equal(compare.alt.pv[0].before, root.before)
      assert.equal(compare.sequence[0].after, root.after)
      assert.equal(compare.alt.engine, compare.score.engine)
    }

    assert.equal(grade.label === 'Book move', inBook(moves))
    const best = previous[0].pv[0]
    const gradeName = grade.label
    const replies = parsed[j + 1]
    let accepted =
      grade.offer &&
      replies.find((l: { pv: typeof history }) => l.pv[0].lan === grade.offer?.lan)?.pv
    if (!accepted && grade.offer) accepted = await acceptance(moves, grade.offer)
    const report = after
      ? describeMove({
          root,
          pv: after.pv,
          accepted,
          game: history.slice(j + 1, j + 13),
          review: { previous, after, grade },
          offer: grade.offer,
          better: grade.tone !== 'good' && best.lan !== root.lan ? best : undefined,
        })
      : { title: ending(board), why: ending(board), follow: '' }
    const row = {
      accepted: accepted && notation(accepted, 9),
      fen: root.after,
      check: ruling.check,
      comparison: compare && {
        other: notation(compare.alt.pv, 6),
        line: notation(compare.sequence, 6),
        text: compare.explanation,
        evidence: compare.main,
        second: compare.second,
        delta: compare.delta,
      },
      id: i + '.' + (j + 1),
      move: notation([root]),
      grade: gradeName,
      best: best.san,
      rank: previous.findIndex((t) => t.pv[0].lan === root.lan) + 1,
      book: inBook(moves),
      score: previous[0].score,
      next: after?.score,
      depth: previous[0].depth,
      title: report.title,
      why: report.why,
      follow: report.follow,
      variation: after && notation(after.pv, 8),
    }
    assert.ok(
      row.title && row.why && !/undefined|NaN|\[object Object\]/.test(JSON.stringify(row)),
      JSON.stringify(row),
    )
    rows.push(row)
  }
  results.push({
    title: g.title,
    url: g.url,
    budget,
    group: i < 13 || (i >= 25 && i < 29) ? 'GM' : i < 25 ? 'Lichess' : 'Master',
    rows,
  })
  console.log(i, rows.length)
}
writeFileSync(dir + '/audit.json', JSON.stringify(results))
