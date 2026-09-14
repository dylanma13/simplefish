import { Chess, type Move } from 'chess.js'
import { color } from './game'
import { joined } from './facts'

type Category = 'win' | 'loss' | 'draw' | 'cursed-win' | 'blessed-loss'
type Entry = { category: Category; dtz?: number | null; precise_dtz?: number | null }
type Probe = Entry & { moves: (Entry & { uci: string })[] }
export function eligible(fen: string) {
  const [placement, , castle] = fen.split(' ')
  return castle === '-' && placement.replace(/[^a-z]/gi, '').length <= 7
}

function outcome(entry: Entry) {
  switch (entry.category) {
    case 'win':
      return 1
    case 'loss':
      return -1
    case 'draw':
    case 'blessed-loss':
    case 'cursed-win':
      return 0
    default:
      return undefined
  }
}
function certain(entry: Entry, fen: string) {
  const clock = Number(fen.split(' ')[4])
  if (!outcome(entry) || clock === 0) return true
  // Near the fifty-move limit a rounded DTZ may be off by one.
  const dtz = entry.precise_dtz ?? entry.dtz
  return dtz != null && clock + Math.abs(dtz) + (entry.precise_dtz == null ? 1 : 0) <= 100
}
const verdict = (n: number, side: string) =>
  n === 0 ? 'a draw' : 'a win for ' + color(n > 0 ? side : side === 'w' ? 'b' : 'w')

// In a root probe each child is scored for the opponent, who moves next.
// Validate every legal alternative before describing a move as unique.
export function tablebaseText(m: Move, probe: Probe) {
  const result = outcome(probe)
  if (result === undefined || !probe.moves?.length) return
  if (!eligible(m.before)) {
    if (!eligible(m.after) || !certain(probe, m.after)) return
    return `The position after ${m.san} is ${verdict(-result, m.color)} with perfect play.`
  }
  const legal = new Chess(m.before).moves({ verbose: true })
  const children = new Map(probe.moves.map((t) => [t.uci, t]))
  const best: string[] = []
  let played: number | undefined
  for (const move of legal) {
    const entry = children.get(move.lan)
    if (!entry || !certain(entry, move.after)) return
    const child = outcome(entry)
    if (child === undefined || -child > result) return
    if (-child === result) best.push(move.san)
    if (move.lan === m.lan) played = -child
  }
  if (played === undefined || !best.length || !certain(probe, m.before)) return
  if (result === -1)
    return `Every legal move loses against perfect play. The position was already lost before ${m.san}.`
  const action = result ? 'wins' : 'draws'
  const alternatives =
    best.length === 1
      ? `Only ${best[0]} ${action}.`
      : best.length <= 4
        ? `Only ${joined(best)} preserve ${result ? 'the win' : 'the draw'}.`
        : `${joined(best.slice(0, 3))} are among the moves that ${result ? 'win' : 'draw'}.`
  if (played !== result)
    return `${m.san} changes ${verdict(result, m.color)} into ${verdict(played, m.color)}. ${alternatives}`
  if (best.length === 1) return `${m.san} is the only move that ${action}.`
  return `${m.san} keeps ${verdict(result, m.color)} with perfect play. ${best.length === legal.length ? 'Every legal move has the same result.' : alternatives}`
}
const cache = new Map<string, Probe>()
export async function probeMove(m: Move, signal: AbortSignal) {
  const fen = eligible(m.before) ? m.before : m.after
  if (!eligible(fen)) return
  let data = cache.get(fen)
  if (!data) {
    const r = await fetch(
      'https://tablebase.lichess.ovh/standard?' + new URLSearchParams({ fen }),
      { signal, credentials: 'omit', referrerPolicy: 'no-referrer' },
    )
    if (!r.ok) throw Error('Tablebase unavailable')
    data = (await r.json()) as Probe
    if (cache.size >= 120) cache.delete(cache.keys().next().value!)
    cache.set(fen, data)
  }
  return tablebaseText(m, data)
}
