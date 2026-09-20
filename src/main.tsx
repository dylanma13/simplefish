import { checkMove } from './privateCheck'
import { OpeningLines } from './OpeningLines'
import React, { useEffect, useRef, useState, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Bookmark,
  Check,
  ChevronRight,
  ChevronLeft,
  ChevronsRight,
  ChevronsLeft,
  Copy,
  FlipVertical2,
  LibraryBig,
  Plus,
  Upload,
  UserRound,
  Clock3,
  Play,
  Pause,
} from 'lucide-react'
import { type Move } from 'chess.js'
import type { User } from '@supabase/supabase-js'
import '@fontsource-variable/inter'
import './style.css'
import { supabase, saveGame } from './storage'
import { Account, Import, Modal, message } from './Dialogs'
import { EngineCheck, useSimpleFish } from './SimpleFish'
import { Plans } from './Plans'
import { Board, Brand, Badge } from './Board'
import { DeepView } from './DeepView'
import { Library } from './Library'
import { fishSearch } from './fish'
import { MoveIdea } from './MoveIdea'
import { TablebaseCheck } from './TablebaseCheck'
import './workspace.css'
import type { Decision } from './decision'
import {
  color,
  ending,
  gradeAt,
  judge,
  notation,
  opening,
  inBook,
  replay,
  reviewText,
  search,
  study,
  type Study,
  type Grade,
  type Line,
} from './analysis'

type Tool = 'Analysis' | 'Game review' | 'Analyze position'
type Mode = 'Next moves' | 'Last move'
type Panel = 'Import game' | 'Account' | 'New game' | 'Copy PGN'
type Snapshot = { source: Study; at: number; grades: Grade[] }
const initial = study('')
const modes: Mode[] = ['Next moves', 'Last move']
const tabs: Tool[] = ['Analysis', 'Analyze position', 'Game review']
const moveName = (i: number) => Math.floor(i / 2 + 1) + (i % 2 ? '... ' : '. ')

function Player({
  side,
  study,
  at,
  active,
}: {
  side: 'w' | 'b'
  study: Study
  at: number
  active: boolean
}) {
  const clock = study.clocks?.[at - (study.moves[at - 1]?.color === side ? 1 : 2)]
  return (
    <div className="players">
      <i className={'playerColor ' + side} aria-label={color(side)} />
      <strong className="playerName">{study.players?.[side]}</strong>
      {clock && (
        <div
          className={
            'clock ' + side + (active ? ' active' : '') + (clock.length > 5 ? ' long' : '')
          }
          aria-label={color(side) + ' clock ' + clock}
        >
          {active && <Clock3 />}
          <b>{clock}</b>
        </div>
      )}
    </div>
  )
}

function App() {
  const [inLibrary, route] = useState(() => location.hash === '#/library')
  useEffect(() => {
    function sync() {
      route(location.hash === '#/library')
      setDeep(undefined)
      setModal(undefined)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  useEffect(() => {
    document.title = inLibrary ? 'Game library · SimpleFish' : 'SimpleFish · Chess analysis'
  }, [inLibrary])
  const panelRef = useRef<HTMLDivElement>(null)

  const [initialReply, setInitialReply] = useState<Move>()
  const [deep, setDeep] = useState<Move[]>()
  const [source, setSource] = useState(initial)
  const [at, setAt] = useState(initial.moves.length)
  const [flipped, flip] = useState(false)
  const [modal, setModal] = useState<Panel>()
  const [user, setUser] = useState<User | null>(null)
  const [recovery, setRecovery] = useState(false)
  const [tool, setTool] = useState<Tool>('Analysis')
  const [mode, setMode] = useState<Mode>('Next moves')
  const [preview, setPreview] = useState(0)
  const [active, setActive] = useState(0)
  const [ruling, setRuling] = useState<Decision>()
  const [beforeLines, setPrevious] = useState<Line[] | undefined>()
  const [compareError, setCompareError] = useState('')
  const [attempt, retry] = useState(0)
  const [grades, setGrades] = useState<Grade[]>([])
  const [running, setRunning] = useState(false)
  const [reportError, setReportError] = useState('')
  const task = useRef(0)
  const [human, setHuman] = useState<'w' | 'b'>()
  const [newMode, setNewMode] = useState('study')
  const [original, setOriginal] = useState<Snapshot>()
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const { moves } = source
  const history = useMemo(() => moves.slice(0, at), [moves, at])
  const prefix = useMemo(() => history.slice(0, -1), [history])
  const game = useMemo(() => replay(history), [history])
  const last = history.at(-1)
  const result = ending(game)
  const showPosition = tool === 'Analyze position'
  const showLast = mode === 'Last move' && !!last && tool === 'Analysis'
  const live = at === moves.length
  const thinking = !!human && game.turn() !== human && live && !result

  const native = useSimpleFish(
    history,
    game.fen(),
    (!human || thinking) && !result && !deep && !inLibrary && (!human || !modal),
    attempt,
    !!human,
  )
  const lines = native.lines ?? []
  const score = lines[0]
  const [uncertain, setUncertain] = useState<Move>()
  useEffect(() => {
    const best = score?.pv[0]
    if (
      !best ||
      human ||
      deep ||
      inLibrary ||
      showLast ||
      tool !== 'Analysis' ||
      running ||
      inBook([...history, best]) ||
      best.san.endsWith('#')
    )
      return
    // Ignore verification results after navigation.
    let live = true
    const timer = setTimeout(() => {
      checkMove([...history, best])
        .then((answer) => {
          if (live)
            setUncertain(
              ['mistake', 'blunder', 'allows-mate', 'missed-mate'].includes(answer)
                ? best
                : undefined,
            )
        })
        .catch(() => {})
    }, 550)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [history, score, showLast, tool, running, inLibrary, deep, human])
  const arrow =
    tool === 'Game review' || showLast || (!showPosition && !at && active === 0)
      ? undefined
      : lines[active]?.pv[0]
  const branch = showPosition ? lines[active]?.pv : undefined
  const step = branch ? Math.min(preview, branch.length) : 0
  const display = useMemo(
    () => (step && branch ? [...history, ...branch.slice(0, step)] : history),
    [step, branch, history],
  )
  const current = useMemo(() => (step ? replay(display) : game), [display, game, step])
  const [probe, setProbe] = useState<{ key: string; line: Line }>()
  const moveKey = step && !deep ? display.map((m) => m.lan).join(' ') : ''
  const displayScore = step ? (moveKey === probe?.key ? probe.line : undefined) : score
  useEffect(() => {
    if (!moveKey || current.isGameOver()) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      fishSearch(display, current.fen(), controller.signal, 'r')
        .then((rows) => rows[0])
        .then((data) => {
          if (!controller.signal.aborted) setProbe({ key: moveKey, line: data })
        })
        .catch(() => {
          if (!controller.signal.aborted) setNotice('Could not evaluate this step.')
        })
    }, 210)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [current, moveKey, display])
  function advance(amount: number) {
    if (step && branch) setPreview(Math.min(step + amount, branch.length))
    else navigate(at + amount)
  }
  const currentGrade = ruling?.grade
  const grade = currentGrade ?? grades[at - 1]
  const historyBox = useRef<HTMLDivElement>(null)
  const previousUser = useRef<string | undefined>(undefined)
  const account = !!user
  function pgn() {
    if (source.pgn) return source.pgn
    const board = replay(moves)
    if (source.players) board.header('White', source.players.w, 'Black', source.players.b)
    if (board.isGameOver())
      board.header(
        'Result',
        board.isCheckmate() ? (board.turn() === 'w' ? '0-1' : '1-0') : '1/2-1/2',
      )
    return board.pgn()
  }

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null)
      if (event === 'PASSWORD_RECOVERY') {
        setDeep(undefined)
        setRecovery(true)
        setModal('Account')
      }
      if (event === 'SIGNED_OUT') {
        if (previousUser.current) openStudy(initial)
        setRecovery(false)
      }
      previousUser.current = session?.user.id
    })
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => setNotice(''), 3600)
    return () => clearTimeout(id)
  }, [notice])
  useEffect(() => {
    setCompareError('')
    if (!showLast || deep || inLibrary || human || (!score && !result)) return
    const abort = new AbortController()
    const lookup: typeof search = (moves, board) =>
      board.isGameOver() ? Promise.resolve([]) : fishSearch(moves, board.fen(), abort.signal)
    lookup(prefix, replay(prefix))
      .then(async (before) => {
        if (abort.signal.aborted) return
        setPrevious(before)
        if (!before.length) return
        const judged = await judge(history, game, before, score, lookup)
        if (!abort.signal.aborted) setRuling(judged)
      })
      .catch((e) => {
        if (!abort.signal.aborted) setCompareError(message(e))
      })
    return () => abort.abort()
  }, [history, prefix, showLast, score, result, attempt, deep, inLibrary, human])

  function navigate(n: number, review = mode) {
    setPreview(0)
    if (n < 0 || n > moves.length) return
    if (n !== at) {
      setPrevious(undefined)
      setRuling(undefined)
    }
    setActive(0)
    setAt(n)
    setMode(!n && review === 'Last move' ? 'Next moves' : review)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        deep ||
        inLibrary ||
        e.defaultPrevented ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        modal ||
        document.querySelector('dialog[open]')
      )
        return
      if (
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable || e.target.closest('input,textarea,select,[role=textbox]'))
      )
        return
      if (e.key === 'Escape' && step) {
        setPreview(0)
        return
      }
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
      e.preventDefault()
      advance(e.key === 'ArrowRight' ? 1 : -1)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  useEffect(() => {
    const box = historyBox.current
    if (!box) return
    const align = () => {
      const current = box.querySelector<HTMLElement>('[aria-current=true]')
      box.scrollTop = current
        ? current.offsetTop - (box.clientHeight - current.offsetHeight) / 2
        : 0
    }
    align()
    const resize = new ResizeObserver(align)
    resize.observe(box)
    return () => resize.disconnect()
  }, [history, deep, inLibrary])
  useEffect(() => {
    if (panelRef.current) panelRef.current.scrollTop = 0
  }, [tool, mode, at, active, source])
  function pause() {
    task.current++
    setRunning(false)
  }
  function openStudy(next: Study, summary: Grade[] = [], n = next.moves.length) {
    setHuman(undefined)
    if (inLibrary) location.hash = '/'
    pause()
    setDeep(undefined)
    setNotice('')
    setReportError('')
    setPreview(0)
    setGrades(
      summary
        .slice(0, next.moves.length)
        .map((g, i) =>
          inBook(next.moves.slice(0, i + 1)) ? { ...g, label: 'Book move', tone: 'good' } : g,
        ),
    )
    setOriginal(undefined)
    setPrevious(undefined)
    setRuling(undefined)

    setActive(0)
    flip(next.bottom === 'b')
    setSource(next)
    setAt(n)
    setModal(undefined)
    setTool(summary.length ? 'Game review' : 'Analysis')
    setMode(n && next !== initial ? 'Last move' : 'Next moves')
    retry((v) => v + 1)
  }
  function play(move: Move) {
    if (moves[at]?.lan !== move.lan) {
      if (!original && (at < moves.length || grades.length || (source.pgn && source !== initial)))
        setOriginal({ source: { ...source, bottom: flipped ? 'b' : 'w' }, at, grades })
      pause()
      setGrades(grades.slice(0, at))
      setReportError('')
      const sequence = [...history, move]
      setSource({
        moves: sequence,
        pgn: '',
        name: human ? source.name : opening(sequence),
        players: source.players,
        clocks: source.clocks?.slice(0, at),
        bottom: source.bottom,
      })
    }
    setTool('Analysis')
    setPrevious(undefined)
    setRuling(undefined)
    setActive(0)
    setAt(at + 1)
    setMode('Last move')
  }
  // Apply opponent replies only to the position that was searched.
  const engineMove = thinking && !modal && !inLibrary ? native.lines?.[0]?.pv[0] : undefined
  useEffect(() => {
    if (!engineMove || engineMove.before !== game.fen()) return
    const timer = setTimeout(() => play(engineMove), 150)
    return () => clearTimeout(timer)
  }, [game, engineMove])
  function startGame() {
    const fresh = study('')
    if (newMode === 'w' || newMode === 'b') {
      fresh.name = 'Game against SimpleFish'
      fresh.bottom = newMode
      fresh.players =
        newMode === 'w' ? { w: 'You', b: 'SimpleFish' } : { w: 'SimpleFish', b: 'You' }
    }
    openStudy(fresh)
    setHuman(fresh.players ? fresh.bottom : undefined)
    setMode('Next moves')
  }
  function inspect(n: number) {
    setTool('Analysis')
    navigate(n, 'Last move')
  }
  async function run() {
    if (running) {
      pause()
      return
    }
    const token = ++task.current
    setRunning(true)
    setReportError('')
    try {
      const prefix = moves.slice(0, grades.length)
      const board = replay(prefix)
      let before = await search(prefix, board)
      for (let i = prefix.length; i < moves.length && task.current === token; i++) {
        const { grade, next } = await gradeAt(moves, i, board, before)
        if (task.current !== token) return
        setGrades((list) => [...list, grade])
        before = next
      }
    } catch (e) {
      if (task.current === token) setReportError(message(e))
    } finally {
      if (task.current === token) setRunning(false)
    }
  }
  async function save() {
    setBusy(true)
    try {
      await saveGame(
        { pgn: pgn(), name: source.name, summary: grades, date: new Date().toLocaleString() },
        user?.id,
      )
      setNotice(account ? 'Saved to your account' : 'Saved in this browser')
    } catch (e) {
      setNotice('Save failed. ' + message(e))
    } finally {
      setBusy(false)
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(pgn())
      setNotice('PGN copied')
    } catch {
      setModal('Copy PGN')
    }
  }
  function explore(seq: Move[], reply?: Move) {
    setInitialReply(reply)
    pause()
    setDeep(seq)
    window.scrollTo(0, 0)
  }
  if (deep)
    return (
      <DeepView
        initialReply={initialReply}
        history={deep}
        flipped={flipped}
        close={() => {
          setDeep(undefined)
          window.scrollTo(0, 0)
        }}
      />
    )
  function lastMove() {
    const previous = ruling?.previous ?? beforeLines
    const score = ruling?.after

    if (previous && !previous.length) return <p>A draw was already available before this move.</p>
    if (!last || !previous || !currentGrade) return <p className="status">Comparing moves…</p>
    const grade = currentGrade
    const best = previous[0].pv[0]

    const different = best.lan !== last.lan && !game.isCheckmate()
    return (
      <div className="lastReview">
        <div className="row">
          <h2>
            {moveName(at - 1)}
            {last.san}
          </h2>
          <b className={grade.tone + ' verdict'}>
            <Badge label={grade.label} />
            {grade.label}
          </b>
        </div>
        <small>
          White’s evaluation &nbsp; {previous[0].score} → {score?.score || result}
        </small>
        {native.lines?.[0] && <EngineCheck line={native.lines[0]} />}
        {!result && <TablebaseCheck key={last.before + last.lan} move={last} />}
        {result ? (
          <p>{reviewText(last, previous, score, game, grade)}</p>
        ) : (
          score && (
            <>
              <OpeningLines fen={game.fen()} play={play} />
              <MoveIdea
                better={different && grade.tone !== 'good' ? best : undefined}
                rankedMoves={previous}
                responses={lines}
                review={{ grade, previous, after: score }}
                game={moves.slice(at, at + 12)}
                root={last}
                history={prefix}
                fallback={score.pv}
                paused={running}
                explore={(m) => explore(history, m)}
                play={play}
                last
              />
            </>
          )
        )}
        {grade.reason && !['Brilliant', 'Great move', 'Miss'].includes(grade.label) && (
          <p className="gradeReason">{grade.reason}</p>
        )}
      </div>
    )
  }
  function insights() {
    const error = native.error || (showLast && compareError)
    if (error)
      return (
        <div role="alert">
          {error}
          <button
            onClick={() => {
              retry(attempt + 1)
            }}
          >
            Retry
          </button>
        </div>
      )
    if (showLast) return lastMove()
    if (result) return <h2>{result}</h2>
    if (!score)
      return (
        <div className="loading" role="status">
          Analyzing position…
        </div>
      )
    if (showPosition)
      return (
        <>
          {displayScore && <EngineCheck line={displayScore} />}
          <Plans
            step={step}
            jump={setPreview}
            game={game}
            lines={lines}
            index={Math.max(0, active)}
            select={(i) => {
              setActive(i)
              setPreview(0)
            }}
            explore={(m) => explore([...history, m])}
          />
        </>
      )
    const choice = lines[active] ?? lines[0],
      move = choice.pv[0]
    return (
      <div className="candidates">
        <div className="choices" role="group" aria-label="Candidate moves">
          {lines.map((line, i) => (
            <button
              className="pick"
              key={line.pv[0].lan}
              aria-pressed={choice === line}
              onClick={() => setActive(i)}
            >
              <b>{line.pv[0].san}</b>
              <strong>{line.score}</strong>
            </button>
          ))}
        </div>
        <div className="reason">
          <div className="moveTitle">
            <h2>{notation([move])}</h2>
            {inBook([...history, move]) ? (
              <span className="best">
                <Badge label="Book move" /> Book move
              </span>
            ) : choice === lines[0] && uncertain === move ? (
              <small>Top candidate · uncertain</small>
            ) : choice === lines[0] ? (
              <span className="best">
                <Badge label="Best move" />
                Best move
              </span>
            ) : (
              <small>Candidate {active + 1}</small>
            )}
          </div>
          {native.lines?.[0] && <EngineCheck line={native.lines[0]} />}
          <OpeningLines fen={game.fen()} play={play} />
          <MoveIdea
            rankedMoves={lines}
            root={move}
            history={history}
            fallback={choice.pv.slice(1)}
            paused={running}
            play={play}
            explore={(m) => explore([...history, move], m)}
          />
        </div>
      </div>
    )
  }
  const done = grades.length === moves.length
  return (
    <>
      <header>
        <nav>
          <Brand />
          <button
            title="Library"
            aria-pressed={inLibrary}
            onClick={() => {
              location.hash = '/library'
            }}
          >
            <LibraryBig />
            <span>Library</span>
          </button>
          <button title="Import game" onClick={() => setModal('Import game')}>
            <Upload />
            <span>Import game</span>
          </button>
          <button
            title="New game"
            className="outline"
            onClick={() => {
              setNewMode('study')
              setModal('New game')
            }}
          >
            <Plus />
            <span>New game</span>
          </button>
          <button
            title={user?.email || 'Sign in'}
            className="account"
            onClick={() => setModal('Account')}
          >
            <UserRound />
            <span>{account ? 'Account' : 'Sign in'}</span>
          </button>
        </nav>
      </header>
      {inLibrary ? (
        <Library key={user?.id} open={openStudy} user={user} />
      ) : (
        <main className="studyLayout">
          <section
            className="left"
            aria-label={step ? 'Variation · ' + notation([display.at(-1)!]) : 'Chessboard'}
          >
            {source.players && (
              <Player
                study={source}
                side={flipped ? 'w' : 'b'}
                at={step ? 0 : at}
                active={!ending(current) && current.turn() === (flipped ? 'w' : 'b')}
              />
            )}
            <Board
              game={current}
              locked={!!human && (!live || thinking)}
              hideScore={!!human}
              last={display.at(-1)}
              arrow={human ? undefined : step ? branch?.[step] : arrow}
              flipped={flipped}
              red={false}
              play={step ? (m) => explore([...display, m]) : play}
              score={displayScore}
              grade={human || step ? undefined : inBook(history) ? 'Book move' : grade?.label}
            />
            {source.players && (
              <Player
                study={source}
                side={flipped ? 'b' : 'w'}
                at={step ? 0 : at}
                active={!ending(current) && current.turn() === (flipped ? 'b' : 'w')}
              />
            )}
            <div className="controls row">
              <button title="Flip board" onClick={() => flip(!flipped)}>
                <FlipVertical2 />
              </button>
              <div className="step">
                <button
                  title="First position"
                  disabled={!at && !step}
                  onClick={() => (step ? setPreview(0) : navigate(0))}
                >
                  <ChevronsLeft />
                </button>
                <button
                  title="Previous move"
                  aria-keyshortcuts="ArrowLeft"
                  disabled={!at && !step}
                  onClick={() => advance(-1)}
                >
                  <ChevronLeft />
                </button>
                <span>
                  {step || Math.ceil(at / 2)} <small>/</small>{' '}
                  {step ? branch?.length : Math.ceil(moves.length / 2)}
                </span>
                <button
                  title="Next move"
                  aria-keyshortcuts="ArrowRight"
                  disabled={step ? step === branch?.length : at === moves.length}
                  onClick={() => advance(1)}
                >
                  <ChevronRight />
                </button>
                <button
                  title="Final position"
                  disabled={step ? step === branch?.length : at === moves.length}
                  onClick={() =>
                    step && branch ? setPreview(branch.length) : navigate(moves.length)
                  }
                >
                  <ChevronsRight />
                </button>
              </div>
              {step ? (
                <button
                  className="exitPreview"
                  title="Back to position"
                  onClick={() => setPreview(0)}
                >
                  Return
                </button>
              ) : (
                <button title="Save game" onClick={save} disabled={!moves.length || busy}>
                  <Bookmark />
                  <span>Save</span>
                </button>
              )}
            </div>
            {original && (
              <button
                className="outline"
                onClick={() => openStudy(original.source, original.grades, original.at)}
              >
                Return to original game
              </button>
            )}
          </section>
          <aside>
            <article className="workspace">
              {human ? (
                <section className="playMatch">
                  <small>PLAY AGAINST SIMPLEFISH</small>
                  <h2 role="status">
                    {!live
                      ? 'Reviewing earlier moves'
                      : result ||
                        (thinking ? native.error || 'SimpleFish is thinking…' : 'Your move')}
                  </h2>
                  <p>
                    You play {color(human)}.{' '}
                    {result && live
                      ? game.isCheckmate()
                        ? game.turn() === human
                          ? 'SimpleFish wins.'
                          : 'You win.'
                        : 'The game is drawn.'
                      : !live
                        ? 'Return to the latest position to continue.'
                        : 'The engine plays independently. Evaluations and hints are hidden.'}
                  </p>
                  {last && (
                    <p className="lastPlayed">
                      Last move <strong>{notation([last])}</strong>
                    </p>
                  )}
                  {thinking && native.error && (
                    <button className="primary" onClick={() => retry((v) => v + 1)}>
                      Retry
                    </button>
                  )}
                  {!live && (
                    <button className="primary" onClick={() => navigate(moves.length)}>
                      Return to game
                    </button>
                  )}
                  <button
                    className={result ? 'primary' : 'outline'}
                    onClick={() => {
                      setHuman(undefined)
                      navigate(at, at ? 'Last move' : 'Next moves')
                    }}
                  >
                    {result ? 'Analyze game' : 'Switch to analysis'}
                  </button>
                </section>
              ) : (
                <>
                  <div className="tabs">
                    {tabs.map((name) => (
                      <button
                        key={name}
                        aria-pressed={tool === name}
                        onClick={() => {
                          setTool(name)
                          setActive(0)
                          setPreview(0)
                          if (name === 'Game review' && !running && !grades.length && !done)
                            void run()
                        }}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                  <div className="content" ref={panelRef}>
                    {tool !== 'Game review' && (
                      <div className="row settings">
                        <span className="engine">
                          <i />
                          SimpleFish
                          <small>
                            {displayScore
                              ? 'Depth ' + displayScore.depth
                              : ending(current) || 'Analyzing'}
                          </small>
                        </span>
                        <span className="turn">
                          <i className={current.turn()} />
                          {ending(current) || color(current.turn()) + ' to move'}
                        </span>
                        <span
                          className="scoreCaption"
                          title="Evaluation after searching ahead, from White’s perspective"
                        >
                          Search for White <b>{displayScore?.score || ending(current) || '…'}</b>
                        </span>
                      </div>
                    )}
                    {tool === 'Analysis' && (
                      <>
                        <div className="switch">
                          {modes.map((m) => (
                            <button
                              key={m}
                              disabled={m === 'Last move' && !at}
                              aria-pressed={mode === m}
                              onClick={() => navigate(at, m)}
                            >
                              {m}
                            </button>
                          ))}
                        </div>
                        <div aria-live="polite">{insights()}</div>
                      </>
                    )}
                    {showPosition && <div aria-live="polite">{insights()}</div>}
                    {tool === 'Game review' && (
                      <section className="report">
                        <h2>{source.name}</h2>
                        <small>SimpleFish · Quick review. Open a move for a deeper search.</small>
                        <p role="status">
                          {moves.length
                            ? grades.length + ' of ' + moves.length + ' moves reviewed.'
                            : 'Import a game or play a move to begin.'}
                        </p>
                        <progress value={grades.length} max={moves.length || 1} />
                        {reportError && <p role="alert">{reportError}</p>}
                        <div className="row">
                          {!done && (
                            <button className="primary" onClick={run}>
                              {running ? <Pause /> : <Play />}
                              {running ? 'Pause' : grades.length ? 'Resume' : 'Analyze game'}
                            </button>
                          )}
                          <button
                            disabled={busy || !moves.length}
                            className="outline"
                            onClick={save}
                          >
                            <Bookmark />
                            Save to library
                          </button>
                        </div>
                        {!!grades.length && (
                          <>
                            <div className="tally">
                              {['w', 'b'].map((side) => (
                                <span key={side}>
                                  {color(side)} ·{' '}
                                  {
                                    grades.filter(
                                      (g, i) =>
                                        moves[i].color === side && ['warn', 'bad'].includes(g.tone),
                                    ).length
                                  }{' '}
                                  to review
                                </span>
                              ))}
                            </div>
                            <div className="grades">
                              {grades.map((g, i) => (
                                <button key={i} className="row" onClick={() => inspect(i + 1)}>
                                  <b>
                                    {moveName(i)}
                                    {moves[i].san}
                                  </b>
                                  <span className={g.tone + ' verdict'}>
                                    <Badge label={g.label} />
                                    {g.label}
                                  </span>
                                  <span>{g.score}</span>
                                </button>
                              ))}
                            </div>
                          </>
                        )}
                      </section>
                    )}
                  </div>
                </>
              )}
            </article>
            <article className="history" aria-label="Move history">
              <div className="row">
                <h3>
                  Move history{' '}
                  {moves.length > 0 && (
                    <small className="moveCount">{Math.ceil(moves.length / 2)}</small>
                  )}
                </h3>
                <button title="Copy PGN" disabled={!moves.length} onClick={copy}>
                  {notice === 'PGN copied' ? <Check /> : <Copy />}
                </button>
              </div>
              <div className="scoresheet" aria-hidden="true">
                <span>#</span>
                <span>White</span>
                <span>Black</span>
              </div>
              <div className="moves" ref={historyBox}>
                {moves.length ? (
                  moves.map((m, i) => (
                    <React.Fragment key={i}>
                      {i % 2 === 0 && <small>{i / 2 + 1}.</small>}
                      <button
                        aria-current={at === i + 1}
                        aria-label={
                          moveName(i) + m.san + (grades[i] ? ' · ' + grades[i].label : '')
                        }
                        className={grades[i]?.tone}
                        onClick={() => inspect(i + 1)}
                      >
                        {m.san}
                        {grades[i] && <Badge label={grades[i].label} />}
                      </button>
                    </React.Fragment>
                  ))
                ) : (
                  <p>No moves yet.</p>
                )}
              </div>
            </article>
          </aside>
        </main>
      )}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
      {modal && (
        <Modal
          title={modal}
          close={() => {
            setModal(undefined)
            setRecovery(false)
          }}
        >
          {modal === 'New game' && (
            <>
              <label className="newMode">
                Game mode
                <select value={newMode} onChange={(e) => setNewMode(e.target.value)}>
                  <option value="study">Analysis board</option>
                  <option value="w">Play SimpleFish as White</option>
                  <option value="b">Play SimpleFish as Black</option>
                </select>
              </label>
              <p>Start from the initial position? Unsaved progress will be lost.</p>
              <div className="row">
                <button onClick={() => setModal(undefined)}>Cancel</button>
                <button className="primary" onClick={startGame}>
                  Start game
                </button>
              </div>
            </>
          )}
          {modal === 'Import game' && <Import open={openStudy} />}
          {modal === 'Copy PGN' && (
            <textarea readOnly value={pgn()} onFocus={(e) => e.target.select()} />
          )}
          {modal === 'Account' && (
            <Account
              recovery={recovery}
              user={user}
              close={() => {
                setModal(undefined)
                setRecovery(false)
              }}
            />
          )}
        </Modal>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
