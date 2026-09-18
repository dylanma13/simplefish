import { useState, useLayoutEffect, useEffect, useMemo, useRef } from 'react'
import { Chess, Move, SQUARES, type Square } from 'chess.js'
import { color, type Line } from './analysis'
import { Piece } from './Piece'
export { Brand } from './Piece'
import { names } from './ideas'
import { Modal } from './Dialogs'

type Props = {
  game: Chess
  flipped: boolean
  last?: Move
  arrow?: Move
  locked?: boolean
  hideScore?: boolean
  score?: Line
  grade?: string
  highlight?: Square
  red: boolean
  play: (move: Move) => void
}
export function Badge({ label }: { label: string }) {
  if (label === 'Book move')
    return (
      <svg className="badge book" viewBox="0 0 32 32" role="img" aria-label={label}>
        <title>{label}</title>
        <circle cx="16" cy="16" r="16" fill="#d4a17b" />
        <path
          fill="white"
          d="M5 8Q10 7.5 15 10V25Q11 22.5 5 23ZM27 8Q22 7.5 17 10V25Q21 22.5 27 23Z"
        />
      </svg>
    )
  const best = ['Best move', 'Forced mate', 'Checkmate'].includes(label)
  const marks: Record<string, [string, string]> = {
    Unclear: ['≈', 'unclear'],
    Brilliant: ['!!', 'brilliant'],
    'Great move': ['!', 'great'],
    Excellent: ['✓', 'excellent'],
    'Good move': ['✓', 'fine'],
    Inaccuracy: ['?!', 'mistake'],
    Mistake: ['?', 'mistake'],
    'Missed mate': ['?', 'mistake'],
    Miss: ['×', 'blunder'],
    Tricky: ['!?', 'tricky'],
    Blunder: ['??', 'blunder'],
    'Allows mate': ['??', 'blunder'],
  }
  const [mark, kind] = Object.hasOwn(marks, label) ? marks[label] : ['', 'bestMark']
  if (!mark && !best) return null
  return (
    <svg className={'badge ' + kind} viewBox="0 0 32 32" role="img" aria-label={label}>
      <title>{label}</title>
      <circle cx="16" cy="16" r="16" fill="currentColor" />
      {best ? (
        <path
          fill="white"
          d="m16 5 3.2 7 7.7.9-5.8 5.3 1.7 7.6-6.8-4-6.8 4 1.7-7.6-5.8-5.3 7.7-.9Z"
        />
      ) : (
        <text x="16" y="22.4" fontSize="18" fontWeight="850" textAnchor="middle" fill="white">
          {mark}
        </text>
      )}
    </svg>
  )
}
export function Board(props: Props) {
  const { game, score, flipped } = props
  const mate = game.isCheckmate()
  const draw = !mate && game.isDraw()
  const number = mate
    ? game.turn() === 'w'
      ? '0–1'
      : '1–0'
    : draw
      ? '0.0'
      : !score
        ? '…'
        : score.type === 'mate'
          ? 'M' + Math.abs(score.amount)
          : (Math.abs(score.amount) / 100).toFixed(1)
  const value = mate ? (game.turn() === 'w' ? '0–1' : '1–0') : draw ? '0.00' : score?.score || '…'
  const whiteAhead = mate ? game.turn() === 'b' : (score?.amount ?? 0) >= 0
  const [held, setHeld] = useState(50)
  const balance = draw
    ? 50
    : mate
      ? game.turn() === 'w'
        ? 0
        : 100
      : !score
        ? held
        : score.type === 'mate'
          ? score.amount > 0
            ? 100
            : 0
          : 50 + 48 * Math.tanh(score.amount / 406)
  useLayoutEffect(() => {
    setHeld(balance)
  }, [balance])
  return (
    <div className="playArea">
      <div
        style={props.hideScore ? { visibility: 'hidden' } : undefined}
        className={'scale ' + (flipped ? 'flip' : '')}
        title={'Search evaluation for White ' + value}
        aria-label={'Evaluation for White ' + value}
      >
        <div style={{ height: balance + '%' }} />
        <span
          hidden={!score && !mate && !draw}
          className={whiteAhead ? 'whiteScore' : 'blackScore'}
        >
          {number}
        </span>
      </div>
      <Grid key={game.fen()} {...props} />
    </div>
  )
}
type Gesture = { id: number; from: Square; x: number; y: number; dragging: boolean }
function Grid({ locked, game, flipped, last, arrow, red, play, highlight, grade }: Props) {
  const [selected, select] = useState<Square>()
  const [promotion, promote] = useState<Move[]>([])
  const [ghost, setGhost] = useState<{ x: number; y: number; to?: Square; from: Square }>()
  const gesture = useRef<Gesture | undefined>(undefined)
  const grid = useRef<HTMLDivElement>(null)
  const squares = flipped ? [...SQUARES].reverse() : SQUARES
  const legal = useMemo(
    () => (selected ? game.moves({ square: selected, verbose: true }) : []),
    [game, selected],
  )
  const over = useMemo(() => locked || game.isGameOver(), [game, locked])
  const held = ghost && game.get(ghost.from)
  function cancel() {
    gesture.current = undefined
    setGhost(undefined)
  }
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        cancel()
        select(undefined)
      }
    }
    window.addEventListener('keydown', escape)
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('keydown', escape)
      window.removeEventListener('blur', cancel)
    }
  }, [])
  function choose(square: Square, from?: Square) {
    if (over) return
    const choices = (from ? game.moves({ square: from, verbose: true }) : legal).filter(
      (m) => m.to === square,
    )
    if (choices.length > 1) promote(choices)
    else if (choices.length) play(choices[0])
    else
      select(
        !from && selected !== square && game.get(square)?.color === game.turn()
          ? square
          : undefined,
      )
  }
  function point(e: React.PointerEvent) {
    const box = grid.current!.getBoundingClientRect()
    const x = (e.clientX - box.left) / box.width,
      y = (e.clientY - box.top) / box.height
    return {
      x,
      y,
      to:
        x >= 0 && x < 1 && y >= 0 && y < 1
          ? squares[Math.floor(y * 8) * 8 + Math.floor(x * 8)]
          : undefined,
    }
  }
  function start(e: React.PointerEvent<HTMLButtonElement>, from: Square) {
    if (gesture.current || !e.isPrimary || e.button !== 0) return
    gesture.current = { id: e.pointerId, from, x: e.clientX, y: e.clientY, dragging: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function track(e: React.PointerEvent) {
    const g = gesture.current
    if (!g || e.pointerId !== g.id) return
    if (!g.dragging && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 4) return
    g.dragging = true
    const p = point(e)
    if (!over && game.get(g.from)?.color === game.turn()) {
      select(g.from)
      setGhost({ ...p, from: g.from })
    }
  }
  function finish(e: React.PointerEvent) {
    const g = gesture.current
    if (!g || g.id !== e.pointerId) return
    const { from } = g,
      { to } = point(e)
    cancel()
    if (!to) {
      select(undefined)
      return
    }
    if (from === to && !g.dragging) choose(to)
    else if (game.get(from)?.color === game.turn()) choose(to, from)
    else select(undefined)
  }
  function pos(s: Square) {
    const index = squares.indexOf(s)
    return { x: (index % 8) * 100 + 50, y: Math.floor(index / 8) * 100 + 50 }
  }
  function indicator({ from, to }: Move) {
    const a = pos(from),
      b = pos(to)
    const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
    const length = Math.hypot(b.x - a.x, b.y - a.y) - 7
    return (
      <svg aria-hidden="true" viewBox="0 0 800 800" className="arrow">
        <path
          transform={`translate(${a.x} ${a.y}) rotate(${angle})`}
          fill={red ? '#fa6348' : '#ffbc30'}
          d={`M0 -9 H${length - 34} v-14 l34 23 -34 23 v-14 H0 Z`}
        />
      </svg>
    )
  }
  return (
    <>
      <div
        className="board"
        ref={grid}
        onPointerMove={track}
        onPointerUp={finish}
        onPointerCancel={(e) => {
          if (gesture.current?.id === e.pointerId) cancel()
        }}
        onLostPointerCapture={(e) => {
          if (gesture.current?.id === e.pointerId) cancel()
        }}
        aria-label="Chessboard"
      >
        {squares.map((s, i) => {
          const piece = game.get(s)
          const isTarget = legal.some((m) => m.to === s)
          const classes = [
            (i + Math.floor(i / 8)) % 2 ? 'dark' : 'light',
            last && (s === last.from || s === last.to) ? 'last' : '',
            ghost?.from === s ? 'lifted' : '',
            ghost?.to === s ? 'drop' : '',
            piece?.color === game.turn() && !over ? 'movable' : '',
            selected === s ? 'selected' : '',
            highlight === s ? 'keySquare' : '',
            isTarget ? (piece ? 'capture' : 'target') : '',
            piece?.type === 'k' && piece.color === game.turn() && game.inCheck() ? 'check' : '',
          ]
          return (
            <button
              key={s}
              data-square={s}
              className={classes.join(' ')}
              aria-label={s + (piece ? ' ' + color(piece.color) + ' ' + names[piece.type] : '')}
              onPointerDown={(e) => start(e, s)}
              onClick={(e) => {
                if (e.detail === 0) choose(s)
              }}
            >
              {i % 8 === 0 && <em>{s[1]}</em>}
              {i >= 56 && <em className="file">{s[0]}</em>}
              {grade && s === last?.to && <Badge label={grade} />}
              {piece && <Piece type={piece.type} side={piece.color} />}
            </button>
          )
        })}
        {!selected && arrow && indicator(arrow)}
        {ghost && held && (
          <span className="ghost" style={{ left: ghost.x * 100 + '%', top: ghost.y * 100 + '%' }}>
            <Piece side={held.color} type={held.type} />
          </span>
        )}
      </div>
      {promotion.length > 0 && (
        <Modal title="Promote pawn" close={() => promote([])}>
          <div className="row">
            {promotion.map((m) => (
              <button key={m.promotion} onClick={() => play(m)}>
                {names[m.promotion!]}
              </button>
            ))}
          </div>
        </Modal>
      )}
    </>
  )
}
