import { blockDefender, playedCombination } from './gameEvidence'
import { bishopTrap, trapLesson } from './bishopTrap'
import { intermediateCheck, checkAvoided } from './betweenChecks'
import { playedNet, queenNet } from './queenNet'
import { notation } from './game'
import { pawnDecision } from './kpk'
import { conversion } from './conversions'
import { pawnTactics } from './passers'
import { Chess, type Move } from 'chess.js'
import { errorReview, lesson, stillWinning, type Review } from './lesson'
import { continuation } from './continuation'
import { story } from './story'
import { sacrificeStory } from './sacrifice'
import { intermezzo } from './intermezzo'

export function describeMove({
  root,
  pv,
  review,
  game,
  better,
  offer,
  accepted,
  index = 0,
}: {
  root: Move
  pv: Move[]
  review?: Review
  game?: Move[]
  better?: Move
  offer?: Move
  accepted?: Move[]
  index?: number
}) {
  if (pawnDecision(root)) return { ...story(root, pv), sacrifice: false }
  const mistake = index === 0 && errorReview(review)
  const winning = mistake && stillWinning(root, review)
  // A historical threat and a search alternative describe different
  // branches. Only use game evidence on the main played-move view.
  if (!index && game && (!pv.at(-1)?.san.endsWith('#') || pv.at(-1)?.color === root.color)) {
    const blocked = blockDefender(root, game)
    if (blocked) {
      const branch = pv[0] && game.some((m, i) => pv[i] && m.lan !== pv[i].lan)
      const end = pv.at(-1)
      const note = branch
        ? ' The engine line differs and starts ' + notation(pv, 4) + '.'
        : end?.san.endsWith('#')
          ? ' The line ends with ' + notation([end]) + '.'
          : ''
      return { ...blocked, follow: blocked.follow + note, sacrifice: false }
    }
  }
  if (!index && !pv.at(-1)?.san.endsWith('#')) {
    const best = review?.previous[0]?.pv
    const observed = game && playedNet(root, game)
    if (observed) {
      const different = pv[0] && game?.[0] && pv[0].lan !== game[0].lan
      const contrast = different
        ? ` SimpleFish looks at ${pv[0].san} instead of the game move ${game[0].san}.`
        : ''
      const preference =
        mistake && better && better.lan !== root.lan
          ? ` It prefers ${better.san} to ${root.san}.`
          : ''
      return { ...observed, follow: observed.follow + contrast + preference, sacrifice: false }
    }
    if (game) {
      const combination = playedCombination(root, pv, game)
      if (combination && !mistake) return { ...combination, sacrifice: true }
    }
    if (!mistake) {
      const net = queenNet(root, pv[0])
      if (net) return { ...net, sacrifice: false }
    }
    const trap = trapLesson(root, pv, game, best)
    if (trap && (!mistake || !bishopTrap(root))) return { ...trap, sacrifice: false }
    const tactic = intermediateCheck(root)
    if (tactic && !mistake) return { ...tactic, sacrifice: false }
    if (
      review &&
      best &&
      best[0].lan !== root.lan &&
      pv[0] &&
      (mistake || review.grade.label === 'Unclear')
    ) {
      const found = intermediateCheck(pv[0])
      if (found) {
        const lead = `After ${root.san},`
        const avoided = checkAvoided(best[0], found.proof)
        return {
          ...found,
          why: lead + ' ' + found.why,
          follow:
            found.follow + ` SimpleFish preferred ${best[0].san}.` + (avoided ? ' ' + avoided : ''),
          sacrifice: false,
        }
      }
      const missed = intermediateCheck(best[0])
      if (missed)
        return {
          ...missed,
          why: `${root.san} misses a chance to win two pawns. ` + missed.why,
          sacrifice: false,
        }
    }
  }
  const mainIdea = conversion([root, ...pv])
  if (
    !mistake &&
    !index &&
    game?.[0]?.before === root.after &&
    game.every((t, i) => !i || game[i - 1].after === t.before) &&
    !pv.at(-1)?.san.endsWith('#') &&
    (!mainIdea || mainIdea.theme === 'break')
  ) {
    const played = conversion([root, ...game])
    if (
      played?.theme === 'break' &&
      mainIdea?.theme === 'break' &&
      played.follow &&
      played.follow !== mainIdea.follow &&
      game[0].lan === pv[0]?.lan &&
      game[1]?.lan === pv[1]?.lan
    )
      return {
        ...mainIdea,
        follow: [mainIdea.follow, 'In the game, ' + played.follow.replace(/^After /, 'after ')]
          .filter(Boolean)
          .join(' '),
        sacrifice: !!offer,
      }
    if (played && !mainIdea)
      return { ...played, why: 'In the game, ' + played.why, sacrifice: !!offer }
  }
  if (!mistake) {
    const offerIdea =
      intermezzo(root, pv, game?.[1]) ??
      (offer && (index === 0 || pv[0]?.lan === offer.lan)
        ? sacrificeStory(root, offer, pv, accepted)
        : undefined)
    if (offerIdea) return { ...offerIdea, sacrifice: true }
  }
  const report = story(root, pv, index === 0 ? better : undefined)
  const why = lesson(root, pv, report.why, review, index > 0)
  const danger =
    !mistake &&
    !report.follow &&
    pv[0]?.piece === 'p' &&
    !pv[0].captured &&
    !pv.at(-1)?.san.endsWith('#')
      ? pawnTactics(pv, new Chess(pv[0].after))
      : undefined
  const follow =
    mistake && !winning ? undefined : (report.follow ?? (danger ? `${danger.why}` : undefined))
  const context =
    game && index === 0 && !mistake && !follow && why.length < 205
      ? continuation(root, game, why)
      : undefined
  return {
    title: mistake && !winning ? 'Why ' + root.san + ' falls short' : report.title,
    why,
    follow: follow || context,
    sacrifice: false,
  }
}
