import { Chess, SQUARES, type Move, type Square } from 'chess.js'
import { motifs, names } from './ideas'

type Idea = { title: string; why: string; follow?: string }
const value = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }
const describe = (board: Chess, s: Square) => names[board.get(s)!.type] + ' on ' + s
const player = (m: Move) => (m.color === 'w' ? 'White' : 'Black')
const hit = (b: Chess, m: Move, s: Square) => b.attackers(s, m.color).includes(m.to)
const sentence = (idea: Idea) => [idea.why, idea.follow].filter(Boolean).join(' ')

// Attack maps include absolutely pinned pieces. Test whether this piece
// could actually capture the target if the opponent left it there.
function mobile(board: Chess, move: Move, s: Square) {
  if (board.get(s)?.type === 'k') return true
  const test = new Chess(move.after)
  const piece = test.remove(move.to)!
  test.remove(s)
  test.put(piece, s)
  const king = SQUARES.find((q) => test.get(q)?.type === 'k' && test.get(q)?.color === move.color)!
  return !test.isAttacked(king, board.turn())
}

// Only count a payoff by the original attacker against an original target.
// Stop following each unit when it moves or disappears, even if a piece
// of the same kind subsequently arrives on that square.
function trace(pv: Move[], attacker: Square, targets: Square[]) {
  const live = new Set(targets)
  const escapes: Move[] = []
  for (const move of pv.slice(1, 11)) {
    if (move.from === attacker) {
      const take = move.captured && live.has(move.to) ? move : undefined
      return { take, escapes }
    }
    if (move.to === attacker) break
    if (live.delete(move.from)) escapes.push(move)
    live.delete(move.to)
    if (move.isKingsideCastle() || move.isQueensideCastle())
      live.delete(((move.isKingsideCastle() ? 'h' : 'a') + move.from[1]) as Square)
    if (!live.size) break
  }
  return { take: undefined, escapes }
}

// A zwischenzug can postpone the payoff. Only say a move blocks an
// attack if removing that blocker restores the exact attacking ray.
function counterplay([, reply, answer]: Move[]) {
  if (!answer || !reply || !['b', 'r', 'q'].includes(reply.piece) || answer.to === reply.to)
    return ''
  const first = new Chess(reply.after),
    second = new Chess(answer.after)
  const target = SQUARES.find(
    (s) =>
      first.get(s)?.color === answer.color &&
      'kqr'.includes(first.get(s)!.type) &&
      hit(first, reply, s) &&
      answer.from !== s &&
      !hit(second, reply, s),
  )
  if (!target) return ''
  const counter = hit(second, answer, reply.to)
  second.remove(answer.to)
  if (!hit(second, reply, target)) return ''
  const action =
    first.get(target)!.type === 'k'
      ? 'gives check'
      : 'attacks ' + player(answer) + '’s ' + describe(first, target)
  return `${reply.san} ${action}. ${answer.san} blocks the attack${counter ? ' and hits the ' + names[reply.piece] + ' on ' + reply.to : ''}.`
}

function forkIdea(pv: Move[], board: Chess, targets: Square[]): Idea | undefined {
  const [move, reply] = pv
  const piece = board.get(move.to)!.type
  const legal = targets.filter((s) => mobile(board, move, s))
  const { take, escapes } = trace(pv, move.to, legal)
  // Discount incidental pressure on defended pieces with no tactical payoff.
  const useful = legal.filter(
    (s) =>
      s === take?.to ||
      value[board.get(s)!.type] > value[piece] ||
      !board.isAttacked(s, board.turn()),
  )
  if (useful.length < 2) return
  const before = new Chess(move.before)
  if (useful.every((s) => before.attackers(s, move.color).includes(move.from))) return
  const captures = board.moves({ verbose: true }).filter((r) => r.captured && r.to === move.to)
  if (captures.length && !take) return
  const list = useful.sort((a, b) => value[board.get(b)!.type] - value[board.get(a)!.type])
  const victims = new Intl.ListFormat('en').format(list.map((s) => 'the ' + describe(board, s)))
  const king = board.attackers(move.to, board.turn()).find((s) => board.get(s)?.type === 'k')
  const guard = board.attackers(move.to, move.color)[0]
  const subject = names[piece]
  const why = [`The ${subject} on ${move.to} forks ${victims}.`]
  if (king && guard)
    why.push(
      `The ${describe(board, guard)} protects ${move.to}, so the king can’t take the ${subject}.`,
    )

  const notes: string[] = []
  if (reply) {
    const interruption = counterplay(pv)
    if (interruption) notes.push(interruption)
    const saved = escapes.find((m) => list.includes(m.from))
    // A target can move several turns later. Don't present that as the
    // immediate defense or ignore an intervening check.
    if (saved && saved !== reply && !interruption) {
      const check = reply.san.endsWith('+') ? ' with check' : ''
      notes.push(`${player(reply)} first plays ${reply.san}${check}.`)
    }
    if (take) {
      const gain = `${take.san} takes the ${names[take.captured!]} on ${take.to}.`
      if (saved)
        notes.push(`After ${saved.san} moves the ${names[saved.piece]} out of the fork, ${gain}`)
      else notes.push(interruption ? gain : `In the line with ${reply.san}, ${gain}`)
      const recapture = pv[pv.indexOf(take) + 1]
      if (recapture?.captured && recapture.to === take.to)
        notes.push(`${recapture.san} then takes the ${subject} back.`)
    } else if (saved) {
      const afterEscape = new Chess(saved.after)
      const remaining = list.find(
        (s) =>
          s !== saved.from &&
          hit(afterEscape, move, s) &&
          afterEscape.get(s)?.type === board.get(s)?.type &&
          afterEscape.get(s)?.color === saved.color,
      )
      if (remaining)
        notes.push(
          `${saved.san} moves the ${names[saved.piece]}, but the ${subject} still attacks the ${describe(board, remaining)}.`,
        )
    }
  }
  return {
    title: `${subject[0].toUpperCase() + subject.slice(1)} fork on ${move.to}`,
    why: why.join(' '),
    follow: notes.join(' ') || undefined,
  }
}

// Compare the same knight jump before and after an intervening defense.
// Only discuss a hypothetical fork if we can show the exact new recapture.
function blocksFork(defense: Move, knight?: Square) {
  if (defense.captured || defense.promotion || /[+#]$/.test(defense.san)) return
  const before = new Chess(defense.before),
    after = new Chess(defense.after)
  if (before.inCheck() || !before.setTurn(after.turn())) return
  const sliders = before
    .attackers(defense.to, after.turn())
    .filter((s) => 'brq'.includes(before.get(s)!.type))
  if (!sliders.length) return
  const targets = SQUARES.filter(
    (s) => before.get(s)?.color === defense.color && 'kqr'.includes(before.get(s)!.type),
  )
  if (targets.length < 2) return
  const candidates = knight
    ? [knight]
    : SQUARES.filter((s) => before.get(s)?.type === 'n' && before.get(s)?.color === after.turn())
  for (const from of candidates) {
    for (const target of SQUARES) {
      if (!before.attackers(target, after.turn()).includes(from)) continue
      const protector = sliders.find(
        (s) =>
          before.attackers(target, after.turn()).includes(s) &&
          !after.attackers(target, after.turn()).includes(s),
      )
      if (!protector) continue
      const original = before.moves({ square: from, verbose: true }).find((m) => m.to === target)
      const jump = after.moves({ square: from, verbose: true }).find((m) => m.to === target)
      if (!original || !jump || original.captured !== jump.captured) continue
      const exposed = new Chess(original.after),
        now = new Chess(jump.after)
      const victims = targets.filter(
        (s) =>
          s !== target &&
          hit(exposed, original, s) &&
          hit(now, jump, s) &&
          mobile(exposed, original, s),
      )
      if (
        victims.length < 2 ||
        exposed.moves({ verbose: true }).some((m) => m.captured && m.to === target)
      )
        continue
      const capture = now
        .moves({ verbose: true })
        .find((m) => m.piece === 'k' && m.to === target && m.captured)
      if (!capture) continue
      const pair = new Intl.ListFormat('en').format(
        victims.map((s) => 'the ' + describe(exposed, s)),
      )
      return {
        target,
        threat: `${original.san} would fork ${pair}.`,
        defense: `${defense.san} blocks the ${describe(before, protector)} from guarding ${target}. If ${player(jump)} plays ${jump.san} immediately, the king can take the knight with ${capture.san}.`,
      }
    }
  }
}

export function tacticalIdea(pv: Move[]): Idea | undefined {
  const [move, reply] = pv
  if (!move || move.san.endsWith('#') || reply?.san.endsWith('#') || move.promotion) return
  const board = new Chess(move.after)
  const patterns = motifs(pv)
  for (const pattern of patterns) {
    if (pattern.name === 'Overloaded defender') return { title: pattern.name, why: pattern.text }
    if (pattern.name === 'Fork') {
      const fork = forkIdea(pv, board, pattern.squares)
      if (fork) return fork
      continue
    }
    const [front, rear] = pattern.squares
    if (pattern.name === 'Discovered attack') {
      const { take } = trace(pv, front, [rear])
      if (!take && board.get(rear)?.type !== 'k') continue
      return {
        title: pattern.name,
        why: pattern.text,
        follow: take
          ? `In this line, ${take.san} takes the ${names[take.captured!]} on ${rear}.`
          : undefined,
      }
    }
    if (!mobile(board, move, front)) continue
    const { take, escapes } = trace(pv, move.to, [front, rear])
    const absolute = pattern.name === 'Pin' && board.get(rear)?.type === 'k'
    if (
      absolute &&
      board.get(front)?.type !== 'p' &&
      !board.moves({ verbose: true }).some((m) => m.to === move.to && m.captured)
    ) {
      return {
        title: `Pin on ${front}`,
        why: `The ${describe(board, move.to)} pins the ${describe(board, front)} to the king on ${rear}. Moving it off that line would expose the king to check.`,
        follow: take
          ? `In this line, ${take.san} captures the ${names[take.captured!]}.`
          : undefined,
      }
    }
    if (take && take.to === rear && escapes[0]?.from === front)
      return {
        title: pattern.name,
        why: pattern.text,
        follow: `Once ${escapes[0].san} clears ${front}, ${take.san} takes the ${names[take.captured!]} on ${rear}.`,
      }
  }
  if (move.piece === 'n' && reply && !move.captured && !move.san.endsWith('+')) {
    const defense = blocksFork(reply, move.to)
    if (defense)
      return {
        title: 'Threaten a fork on ' + defense.target,
        why: defense.threat,
        follow: defense.defense,
      }
  }
  if (move.piece === 'p') {
    const defense = blocksFork(move)
    if (defense)
      return {
        title: 'Prevent the fork on ' + defense.target,
        why: defense.threat,
        follow: defense.defense,
      }
  }
}

export function tacticalText(pv: Move[]) {
  const idea = tacticalIdea(pv)
  return idea && sentence(idea)
}
