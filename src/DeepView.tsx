import { queenChallenge } from './exchanges'
import { story } from './story'
import { useEffect, useMemo, useState } from 'react'
import type { Move } from 'chess.js'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  FlipVertical2,
} from 'lucide-react'
import { Board, Brand } from './Board'
import { color, ending, notation, replay, type Line } from './analysis'
import { contrast, defenses, escapes, judgement, offer } from './depth'
import { fishSearch } from './fish'
import { names } from './ideas'

type Props = { initialReply?: Move; history: Move[]; flipped: boolean; close: () => void }

export function DeepView(props: Props) {
  const [stack, setStack] = useState([props.history])
  const history = stack.at(-1)!
  function open(next: Move[]) {
    setStack([...stack, next])
    window.scrollTo(0, 0)
  }
  return (
    <>
      <header>
        <nav>
          <Brand />
          <button className="outline" onClick={props.close}>
            <ArrowLeft />
            Back to game
          </button>
        </nav>
      </header>
      <Explorer
        key={history.map((m) => m.lan).join(' ')}
        initialReply={stack.length === 1 ? props.initialReply : undefined}
        history={history}
        flipped={props.flipped}
        open={open}
      >
        <div className="row studies">
          {stack.length > 1 ? (
            <button onClick={() => setStack(stack.slice(0, -1))}>
              <ArrowLeft />
              Back one line
            </button>
          ) : (
            <h3>Deeper ideas</h3>
          )}
        </div>
      </Explorer>
    </>
  )
}

function Explorer({
  initialReply,
  history,
  flipped: initial,
  open,
  children,
}: {
  initialReply?: Move
  history: Move[]
  flipped: boolean
  open: (next: Move[]) => void
  children: React.ReactNode
}) {
  const root = history.at(-1)!
  const base = useMemo(() => replay(history), [history])
  const legal = useMemo(() => (base.isGameOver() ? [] : base.moves({ verbose: true })), [base])
  const capture = useMemo(() => offer(root, legal), [root, legal])
  const [reply, choose] = useState<Move | undefined>(initialReply)
  const [flipped, flip] = useState(initial)

  const [attempt, retry] = useState(0)
  const [lines, setLines] = useState<Line[]>([])
  const [extra, setExtra] = useState<Line>()
  const [error, fail] = useState('')
  const [at, step] = useState(1)
  const ranked = reply ? lines.find((l) => l.pv[0].lan === reply.lan) : undefined
  const custom = reply && !ranked ? reply : undefined
  const selected = reply ? (ranked ?? extra) : lines[0]
  const pv = selected?.pv ?? (reply ? [reply] : [])
  const sequence = [root, ...pv]
  const here = Math.min(at, sequence.length)
  const displayed = [...history.slice(0, -1), ...sequence.slice(0, here)]
  const board = useMemo(() => (here === 1 ? base : replay(displayed)), [base, here, pv])
  const last = displayed.at(-1)
  const result = ending(board)
  const boxed = useMemo(() => escapes(root, pv), [root, pv])
  const terminal = ending(base)
  const customEnd = custom ? ending(replay([...history, custom])) : ''
  const known = here === 1 ? lines[0] : custom && here === 2 ? selected : undefined
  const [probe, setProbe] = useState<{ moves: string; score: Line }>()
  const moves = displayed.map((m) => m.lan).join(' ')
  const fen = board.fen()
  const scored = known ?? (probe?.moves === moves ? probe.score : undefined)
  // Only show a replay evaluation for the exact position and game history.
  useEffect(() => {
    if (known || result || here === 1 || (custom && here === 2)) return
    const abort = new AbortController()
    const timer = setTimeout(() => {
      fishSearch(displayed, fen, abort.signal, 'r')
        .then((data) => {
          if (!abort.signal.aborted) setProbe({ moves, score: data[0] })
        })
        .catch(() => {
          if (!abort.signal.aborted) fail('Could not score this step.')
        })
    }, 220)
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
  }, [moves, fen, known, result, here, custom])

  function select(next: Move) {
    step(1)
    if (lines.length) fail('')
    if (reply !== next) setExtra(undefined)
    choose(next)
  }
  useEffect(() => {
    if (!legal.length) return
    const controller = new AbortController()
    fail('')
    defenses(history, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setLines(data)
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(e.message)
      })
    return () => controller.abort()
  }, [history, attempt, legal])
  useEffect(() => {
    if (!custom || !lines.length || customEnd) return
    const controller = new AbortController()
    fail('')
    defenses(history, controller.signal, custom)
      .then((data) => {
        if (!controller.signal.aborted) setExtra(data[0])
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(e.message)
      })
    return () => controller.abort()
  }, [custom, customEnd, lines, history, attempt])

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.ctrlKey ||
        e.altKey ||
        e.shiftKey ||
        e.metaKey ||
        document.querySelector('dialog[open]') ||
        (e.target instanceof HTMLElement &&
          e.target.closest('input,textarea,select,[contenteditable=true]'))
      )
        return
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
      e.preventDefault()
      step(Math.max(0, Math.min(sequence.length, here + (e.key === 'ArrowRight' ? 1 : -1))))
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function play(m: Move) {
    if (here === 1) {
      select(legal.find((r) => r.lan === m.lan)!)
      step(2)
    } else if (m.lan === sequence[here]?.lan) step(here + 1)
    else open([...displayed, m])
  }
  function searchAgain() {
    setLines([])
    setExtra(undefined)
    retry((n) => n + 1)
    step(1)
  }
  const focus = useMemo(() => story(root, pv), [root, pv])
  const response = useMemo(() => {
    if (!pv.length) return focus.follow
    const [defense, next] = pv
    const trade = queenChallenge(pv)
    if (trade && !focus.follow?.includes(next?.san ?? defense.san)) return trade
    if (
      next?.captured &&
      next.to === defense.to &&
      !focus.why.includes(next.san) &&
      !focus.follow?.includes(next.san)
    )
      return `${next.san} takes the ${names[next.captured]} on ${next.to}.`
    if (
      focus.follow &&
      (!next || focus.follow.includes(defense.san) || focus.follow.includes(next.san))
    )
      return focus.follow
    if (next && !focus.why.includes(next.san)) {
      const point = story(next, pv.slice(2))
      return [point.why, point.follow].filter(Boolean).join(' ')
    }
    if (focus.follow) return focus.follow
    if (focus.why.includes(pv[0].san)) return
    return story(pv[0], pv.slice(1)).why
  }, [focus, pv])
  const active = reply ?? selected?.pv[0]
  return (
    <main className="deep">
      <section className="left">
        <div className="heading row">
          <h1>{notation([root])}</h1>
          <span className="turn">
            <i className={board.turn()} />
            {result || color(board.turn()) + ' to move'}
          </span>
        </div>
        <div className="studyBoard">
          <Board
            game={board}
            flipped={flipped}
            score={scored}
            last={last}
            arrow={sequence[here]}
            red={sequence[here]?.color !== root.color}
            play={play}
            highlight={
              boxed && here > 0 && here <= pv.indexOf(boxed.move) + 2 ? boxed.square : undefined
            }
          />
        </div>
        <div className="row controls">
          <button title="Flip board" onClick={() => flip(!flipped)}>
            <FlipVertical2 />
          </button>
          <div className="step">
            <button title="Before the move" disabled={!here} onClick={() => step(0)}>
              <ChevronsLeft />
            </button>
            <button title="Previous move" disabled={!here} onClick={() => step(here - 1)}>
              <ChevronLeft />
            </button>
            <span>
              {here} <small>/</small> {sequence.length}
            </span>
            <button
              title="Next move"
              disabled={here === sequence.length}
              onClick={() => step(here + 1)}
            >
              <ChevronRight />
            </button>
            <button
              title="End of line"
              disabled={here === sequence.length}
              onClick={() => step(sequence.length)}
            >
              <ChevronsRight />
            </button>
          </div>
          <button title="Return to defense" onClick={() => step(1)}>
            Reset
          </button>
        </div>
        <div className="lineStrip">
          <div className="row">
            <small>Engine analysis</small>
            <small>
              {here === 1 && !terminal ? 'Play any defense on the board' : '← / → to step through'}
            </small>
          </div>
          {sequence.map((m, i) => (
            <button key={i} aria-current={here === i + 1} onClick={() => step(i + 1)}>
              {m.color === 'w' || i === 0 ? notation([m]) : m.san}
            </button>
          ))}
        </div>
      </section>
      <aside>
        <article className="content">
          {children}
          <h2>Why {root.san}?</h2>
          <p>{focus.why}</p>
          <div className="explanation" aria-live="polite">
            {terminal ? (
              <p>{terminal}</p>
            ) : customEnd ? (
              <p>
                {notation([custom!])} · {customEnd}
              </p>
            ) : selected ? (
              <>
                <h3>After {notation([pv[0]])}</h3>
                {response && <p>{response}</p>}
                {boxed && (
                  <button className="outline" onClick={() => step(pv.indexOf(boxed.move) + 2)}>
                    Show {boxed.square} after {boxed.move.san}
                  </button>
                )}
                <p>
                  {judgement(selected)} {lines[0] && contrast(lines[0], selected, !!custom)}
                </p>
                {custom && (
                  <small>
                    After {custom.san} · {selected.score} for White · Depth {selected.depth}
                  </small>
                )}
              </>
            ) : (
              !error && <p role="status">Calculating the continuation…</p>
            )}
          </div>
          {here > 1 && !result && (
            <button className="outline branchHere" onClick={() => open(displayed)}>
              Analyze replies to {last?.san}
              <ChevronRight />
            </button>
          )}
        </article>
        {!!legal.length && (
          <article className="content compare">
            <div className="row">
              <h3>Compare defenses</h3>
            </div>
            <small>
              SimpleFish · Scores for White{' '}
              {lines.length ? '· Depth ' + lines[0].depth : !error ? '· Searching…' : ''}
            </small>
            {legal.length === 1 && <p>Only {legal[0].san} is legal.</p>}
            {lines.map(({ pv, score }, i) => (
              <button
                className="defense"
                key={pv[0].lan}
                aria-pressed={active?.lan === pv[0].lan}
                onClick={() => select(pv[0])}
              >
                <strong>{pv[0].san}</strong>
                <small>
                  {i === 0 ? 'Best · ' : ''}
                  {pv
                    .slice(1, 4)
                    .map((m) => m.san)
                    .join(' ')}
                </small>
                <b>{score}</b>
              </button>
            ))}
            {lines.length > 0 && (
              <div className="depthNote">
                Rankings can change with depth. Choose a reply to see the engine line.
              </div>
            )}
            {capture && legal.length > 1 && (
              <button className="take" onClick={() => select(capture)}>
                What if {color(capture.color)} takes the {names[capture.captured!]}? {capture.san}
                <ChevronRight />
              </button>
            )}
            {legal.length > 1 && (
              <select
                aria-label="Try any defense"
                value={active?.lan ?? ''}
                onChange={(e) => select(legal.find((m) => m.lan === e.target.value)!)}
              >
                <option disabled value="">
                  Try any defense ({legal.length})
                </option>
                {legal.map((m) => (
                  <option key={m.lan} value={m.lan}>
                    {m.san}
                  </option>
                ))}
              </select>
            )}
            {error && (
              <p role="alert">
                {error}{' '}
                <button className="outline" onClick={searchAgain}>
                  Retry
                </button>
              </p>
            )}
          </article>
        )}
      </aside>
    </main>
  )
}
