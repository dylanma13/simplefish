import { diagram, lastOpening, verifiedMove } from './openings'
import { Chess, DEFAULT_POSITION, type Move, type Color } from 'chess.js'
export type Line = {
  engine?: 'SimpleFish' | 'Stockfish'
  terms?: number[]
  beforeTerms?: number[]
  replyTerms?: number[]
  depth: number
  type: string
  amount: number
  pv: Move[]
  score: string
}
export type Grade = { label: string; tone: string; score: string; best?: string; reply?: string }
export type Study = {
  moves: Move[]
  pgn: string
  name: string
  bottom?: Color
  players?: Record<Color, string>
  clocks?: (string | undefined)[]
}
export const color = (side: string) => (side === 'w' ? 'White' : 'Black')
function recordedClock(comment: string) {
  const match = comment.match(/\[%clk\s+(\d+):([0-5]\d):([0-5]\d)(?:\.\d+)?\]/i)
  if (!match) return
  const [, h, m, s] = match
  return (+h ? h + ':' + m : Number(m)) + ':' + s
}
export function study(pgn: string, player = ''): Study {
  const board = new Chess()
  if (pgn) {
    if (pgn.length > 500000 || (pgn.match(/^\[Event /gm) || []).length > 1)
      throw Error('Choose one game under 500 KB.')
    board.loadPgn(pgn)
    if (!board.history().length) throw Error('This game has no moves.')
  }
  const { White, Black, FEN } = board.getHeaders()
  if (FEN && FEN !== new Chess().fen())
    throw Error('Only games from the standard starting position are supported.')
  if (board.history().length > 600) throw Error('Choose a game of at most 300 full moves.')
  const moves = board.history({ verbose: true })
  const comments = new Map(
    board.getComments().map(({ fen, comment }) => [fen, recordedClock(comment)]),
  )
  const id = player.trim().toLowerCase()
  const bottom =
    id && Black?.toLowerCase() === id ? 'b' : id && White?.toLowerCase() === id ? 'w' : undefined
  const players =
    White && Black && White !== '?' && Black !== '?' ? { w: White, b: Black } : undefined
  return {
    moves,
    pgn,
    bottom,
    players,
    clocks: comments.size ? moves.map((m) => comments.get(m.after)) : undefined,
    name: White && White !== '?' ? White + ' vs ' + Black : opening(moves),
  }
}
const openings = [
  ['e4 e5 Nf3 Nc6 Bc4', 'Italian Game'],
  ['e4 e5 Nf3 Nc6 Bb5', 'Ruy Lopez'],
  ['e4 e5 Nf3 Nc6 d4', 'Scotch Game'],
  ['e4 e5', 'Open Game'],
  ['e4 c5', 'Sicilian Defense'],
  ['e4 e6', 'French Defense'],
  ['d4 d5 Nf3 Nf6', 'Queen’s Pawn Game'],
  ['d4 Nf6 Nf3 d5', 'Queen’s Pawn Game'],
  ['d4 d5 c4', 'Queen’s Gambit'],
  ['e4 c6', 'Caro-Kann Defense'],
  ['d4 Nf6', 'Indian Game'],
  ['c4', 'English Opening'],
]
// Opening names alone do not establish book moves.
export const repertoire = [
  ...openings.map(([line]) => line),
  'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O',
  'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+',
  'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6',
  'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 O-O d6 c3 O-O',
  'e4 e5 Nf3 Nc6 Bc4 Bc5 d3 Nf6 O-O d6 c3 O-O',
  'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3',
  'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8+ Kxd8',
  'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nc3 Bb4 Nxc6 bxc6 Bd3',
  'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3',
  'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3',
  'e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6 Nc3 Be7',
  'e4 e5 Nc3 Nf6 f4 d5',
  'e4 e5 f4 exf4 Nf3 g5',
  'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6 Bg5 e6',
  'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Bg5 a6 Na3 b5',
  'e4 c5 Nf3 Nc6 Bb5 g6 O-O Bg7',
  'e4 c5 Nf3 d6 Bb5+ Bd7',
  'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7',
  'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7',
  'e4 c5 c3 d5 exd5 Qxd5 d4',
  'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6',
  'e4 e6 d4 d5 exd5 exd5 Nf3 Nf6',
  'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7',
  'e4 e6 d4 d5 Nc3 Nf6 e5 Nfd7 f4 c5 Nf3 Nc6',
  'e4 e6 d4 d5 Nd2 c5',
  'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5',
  'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3',
  'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6',
  'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6',
  'e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7',
  'e4 Nf6 e5 Nd5 d4 d6 c4 Nb6',
  'e4 g6 d4 Bg7 Nc3 d6',
  'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7',
  'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 c6 e3',
  'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O',
  'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7 Bd3 dxc4 Bxc4 b5 Bd3',
  'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5',
  'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nf3',
  'd4 d5 Nf3 Nf6 Bf4 c5 e3 Nc6',
  'd4 Nf6 Nf3 d5 Bf4 c5 e3 Nc6 Nbd2',
  'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3',
  'd4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O a3 Bxc3+ Qxc3',
  'd4 Nf6 c4 e6 Nf3 b6 g3 Bb7 Bg2 Be7',
  'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O',
  'd4 Nf6 c4 e6 Nf3 d5 Nc3 Be7 Bg5 O-O e3',
  'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7',
  'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7',
  'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6',
  'd4 f5 g3 Nf6 Bg2 g6',
  'c4 e5 Nc3 Nf6 g3 d5 cxd5 Nxd5 Bg2 Nb6',
  'c4 c5 Nf3 Nf6 Nc3 Nc6',
  'c4 e6 Nf3 d5 d4 Nf6 Nc3 Be7',
  'c4 Nf6 Nc3 e5 Nf3 Nc6',
  'Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7',
  'Nf3 d5 g3 c5 Bg2 Nc6 d4 e6 O-O',
  'Nf3 Nf6 c4 e6 g3 d5 Bg2 Be7 O-O O-O',
  'Nf3 d5 c4 d4',
  'g3 d5 Bg2 e5 d3',
]
const maxBookLength = 24
const curated = new Set(
  repertoire.flatMap((line) => {
    const parts = line.split(' ')
    return parts.map((_, i) => parts.slice(0, i + 1).join(' '))
  }),
)
export function inBook(moves: Move[]) {
  if (!moves.length || moves.length > maxBookLength || moves[0].before !== DEFAULT_POSITION)
    return false
  const played = moves.map((m) => m.san).join(' ')
  if (curated.has(played)) return true
  const current = moves.at(-1)!
  if (!verifiedMove(current)) return false
  const start = diagram(current.before),
    end = diagram(current.after)
  // Repeating a known diagram is not a second opening achievement.
  return !moves.slice(0, -1).some((t) => diagram(t.before) === start || diagram(t.before) === end)
}
export function openingKeywords(moves: Move[]) {
  const sequence = moves.map((m) => m.san).join(' ')
  const aliases = openings
    .filter(([prefix]) => sequence === prefix || sequence.startsWith(prefix + ' '))
    .map(([, label]) => label)
  const eco = lastOpening(moves)
  return [sequence, ...aliases, eco?.eco, eco?.name].filter(Boolean).join(' ')
}
export function opening(moves: Move[]) {
  const label = lastOpening(moves)
  if (label) return label.name
  const sequence = moves.map((m) => m.san).join(' ')
  return (
    openings.find(([prefix]) => sequence === prefix || sequence.startsWith(prefix + ' '))?.[1] ||
    (moves.length ? 'Position analysis' : 'Starting position')
  )
}
export function replay(moves: Move[]) {
  const game = new Chess()
  for (const move of moves) game.move(move)
  return game
}
export function ending(game: Chess) {
  if (game.isCheckmate()) return 'Checkmate'
  if (game.isStalemate()) return 'Stalemate'
  if (game.isThreefoldRepetition()) return 'Threefold repetition'
  if (game.isInsufficientMaterial()) return 'Insufficient material'
  if (game.isDraw()) return 'Fifty-move rule'
  return ''
}
export const pawnScore = (cp: number) =>
  (cp > 0 ? '+' : cp < 0 ? '−' : '') + (Math.abs(cp) / 100).toFixed(2)

export function parseLine(line: string, fen: string, limit = 14): Line {
  const parsed = line.match(/depth (\d+).* score (cp|mate) (-?\d+).* pv (.+)/)
  if (!parsed) throw Error('Invalid engine response')
  const [, depth, type, value, variation] = parsed
  const board = new Chess(fen)
  const amount = Number(value) * (board.turn() === 'w' ? 1 : -1) || 0
  const pv = variation
    .split(' ')
    .slice(0, limit)
    .map((m) => board.move(m))
  const score =
    type === 'mate'
      ? (amount > 0 ? '+' : amount < 0 ? '−' : '') + 'M' + Math.abs(amount)
      : pawnScore(amount)
  return { depth: Number(depth), type, amount, pv, score }
}
export function notation(moves: Move[], length = 5) {
  return moves
    .slice(0, length)
    .map((m, i) => {
      const n = m.before.split(' ')[5]
      return (m.color === 'w' ? n + '. ' : i ? '' : n + '... ') + m.san
    })
    .join(' ')
}
