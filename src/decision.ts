import { possibleTrap } from './bishopTrap'
import type { Chess, Move } from 'chess.js'
import { assess, findOffer } from './verdict'
import { type Line } from './game'

export type Decision = {
  previous: Line[]
  after?: Line
  grade: ReturnType<typeof assess>
  check?: 'confirmed' | 'revised' | 'unavailable'
}
export function decision(
  history: Move[],
  board: Chess,
  previous: Line[],
  after?: Line,
  prior?: Line,
): Decision {
  return { previous, after, grade: assess(history.at(-1)!, previous, after, board, prior, history) }
}
export function critical(history: Move[], board: Chess, d: Decision) {
  const m = history.at(-1)!
  if (d.previous[0]?.engine !== 'SimpleFish' || !d.after || d.grade.label === 'Book move')
    return false
  // A superficially equal trade can liquidate into a lost pawn ending.
  const units = m.after.split(' ')[0].replace(/[^a-z]/gi, '').length
  if (
    units <= 7 ||
    (units <= 12 &&
      ((m.captured && m.captured !== 'p') ||
        board.moves({ verbose: true }).some((t) => t.captured && t.captured !== 'p')))
  )
    return true
  return (
    d.grade.tone === 'bad' ||
    !!possibleTrap(m) ||
    ['Great move', 'Brilliant', 'Tricky', 'Forced mate', 'Already facing mate'].includes(
      d.grade.label,
    ) ||
    !!findOffer(m, board, d.after.pv) ||
    (d.after.type === 'cp' &&
      d.previous[0].type === 'cp' &&
      Math.abs(d.after.amount - d.previous[0].amount) >= 155)
  )
}

// A second search can veto a dubious grade. It must not replace the
// displayed engine's score, candidate, evaluation terms or explanation.
export function checkedGrade(local: Decision, quality: import('./privateCheck').Quality): Decision {
  const { label, tone } = local.grade
  const confirmed: Decision = { ...local, check: 'confirmed' }
  if (label === 'Book move' || !local.after || label === 'Checkmate') return local
  const revise = (label: string, tone: string, reason?: string): Decision => ({
    ...local,
    check: 'revised',
    grade: { label, tone, reason },
  })
  const uncertain = () =>
    revise(
      'Unclear',
      'neutral',
      'The searches disagree about the outcome. Treat this continuation as one possibility.',
    )
  const loss = { inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' }
  if (quality === 'mistake' || quality === 'blunder' || quality === 'inaccuracy') {
    // A negative verdict needs a concrete, better move from our own search.
    if (tone === 'good') return quality === 'inaccuracy' ? revise('Good move', 'good') : uncertain()
    if (label === loss[quality] || label === 'Miss') return confirmed
    // Never intensify a label beyond the evidence in the displayed lines.
    if (label === 'Inaccuracy' || (label === 'Mistake' && quality === 'blunder')) return confirmed
    return revise(loss[quality], quality === 'inaccuracy' ? 'warn' : 'bad')
  }
  if (quality === 'allows-mate' || quality === 'missed-mate') {
    if (tone === 'good') return uncertain()
    return confirmed
  }
  if (quality === 'lost') return label === 'Already facing mate' ? confirmed : uncertain()
  if (tone === 'bad' || label === 'Already facing mate') return uncertain()
  if (quality === 'playable' && ['Brilliant', 'Great move', 'Best move'].includes(label))
    return revise('Good move', 'good')
  if (label === 'Forced mate' && quality !== 'winning') return uncertain()
  return confirmed
}
