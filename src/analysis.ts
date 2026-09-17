import { mateNet } from './mateNet'
import { finish } from './sacrifice'
import { decision, critical, checkedGrade, type Decision } from './decision'
import { Chess, type Move } from 'chess.js'
import { fishSearch } from './fish'
import { checkMove } from './privateCheck'
import { names } from './ideas'
import { assess, mateExplanation } from './verdict'
import { color, ending, replay, type Line } from './game'
import { capturedSquare, recaptures } from './facts'
import { exchangeRun, pinnedDefender } from './exchanges'
import { planFor } from './position'
export * from './game'

export function search(history: Move[], board: Chess): Promise<Line[]> {
  return board.isGameOver() ? Promise.resolve([]) : fishSearch(history, board.fen(), undefined, 'r')
}
export function explain(pv: Move[]) {
  return planFor(pv, 0)?.detail ?? ''
}
function captureConsequence(move: Move, pv: Move[]) {
  const [reply] = pv
  const target = capturedSquare(reply)
  const what = target === move.to ? 'that just moved to' : 'on'
  const taken = `${color(reply.color)} can take the ${names[reply.captured!]} ${what} ${target} with ${reply.san}.`
  if (exchangeRun(pv).length > 1) return explain(pv)
  if (!recaptures(reply).length)
    return (
      taken +
      ' ' +
      (pinnedDefender(reply) ?? `${color(move.color)} cannot immediately recapture on ${reply.to}.`)
    )
  return taken + (pv[1] ? ` ${color(move.color)} responds with ${pv[1].san}.` : '')
}
export function reviewText(
  m: Move,
  previous: Line[],
  reply: Line | undefined,
  board: Chess,
  grade = assess(m, previous, reply, board),
) {
  const best = previous[0].pv[0]
  if (!reply)
    return board.isCheckmate()
      ? color(m.color) + ' wins with ' + m.san + '. ' + (mateNet(m)?.why ?? finish(m))
      : ending(board) + '.'
  const [answer] = reply.pv
  if (answer.san.endsWith('#')) return mateExplanation(m, answer, best)
  const line = [m, ...reply.pv]
  if (grade.tone === 'good') return explain(line)
  const miss =
    grade.label === 'Missed mate'
      ? best.san + ' would have forced mate in ' + Math.abs(previous[0].amount) + '. '
      : ''
  const consequence =
    reply.type === 'mate'
      ? color(reply.amount > 0 ? 'w' : 'b') +
        ' can force mate in ' +
        Math.abs(reply.amount) +
        ', starting with ' +
        answer.san +
        '.'
      : answer.captured
        ? captureConsequence(m, reply.pv)
        : color(answer.color) +
          ' can answer ' +
          m.san +
          ' with ' +
          answer.san +
          '. ' +
          explain(reply.pv)
  return miss + consequence
}
// Only request an additional position for a possible missed opportunity.
export async function priorForMiss(history: Move[], before: Line[], after?: Line, lookup = search) {
  if (
    history.length < 2 ||
    !before.length ||
    before[0].type !== 'cp' ||
    !after ||
    after.type !== 'cp'
  )
    return
  const sign = history.at(-1)!.color === 'w' ? 1 : -1
  if (sign * before[0].amount < 230 || sign * after.amount > 55) return
  const prefix = history.slice(0, -2)
  return (await lookup(prefix, replay(prefix)))[0]
}
export async function judge(
  history: Move[],
  board: Chess,
  previous: Line[],
  after: Line | undefined,
  lookup = search,
): Promise<Decision> {
  const local = decision(
    history,
    board,
    previous,
    after,
    await priorForMiss(history, previous, after, lookup),
  )
  if (!critical(history, board, local)) return local
  try {
    const verdict = await checkMove(history)
    return checkedGrade(local, verdict)
  } catch {
    return { ...local, check: 'unavailable' }
  }
}
export async function gradeAt(moves: Move[], index: number, board: Chess, previous: Line[]) {
  const m = moves[index]
  board.move(m)
  const history = moves.slice(0, index + 1)
  const next = await search(history, board)
  const result = previous.length ? await judge(history, board, previous, next[0]) : undefined
  return {
    next,
    grade: {
      label: result?.grade.label ?? 'Draw available',
      tone: result?.grade.tone ?? 'neutral',
      best: result?.previous[0]?.pv[0].san,
      reply: result?.after?.pv[0].san,
      score: result?.after?.score || (board.isCheckmate() ? 'Mate' : 'Draw'),
    },
  }
}
