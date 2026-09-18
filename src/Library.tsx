import { openingKeywords } from './game'
import { useEffect, useMemo, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { Chess } from 'chess.js'
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Search,
  Trash2,
} from 'lucide-react'
import { message } from './Dialogs'
import { Piece } from './Piece'
import { playerKey } from './imports'
import { opening, study, type Grade, type Study } from './analysis'
import { library, removeGame, saveGame, type RecordData } from './storage'

// Only parse a game for search on the first non-title lookup. The cache
// is local to each immutable record and released when the library reloads.
const keywords = new WeakMap<RecordData, string>()
function matches(row: RecordData, needle: string) {
  if (!needle || [row.name, row.date].join(' ').toLowerCase().includes(needle)) return true
  if (!keywords.has(row)) {
    const info = savedInfo(row)
    keywords.set(row, info ? openingKeywords(info.game.moves).toLowerCase() : '')
  }
  return keywords.get(row)!.includes(needle)
}
type OpenGame = (game: Study, summary: Grade[]) => void
export function savedInfo(row: RecordData) {
  try {
    const game = study(row.pgn, localStorage.getItem(playerKey) || '')
    const board = new Chess(game.moves.at(-1)!.after)
    const squares = board.board().flat()
    const result =
      row.pgn.match(/^\[Result "([^"]+)"\]/m)?.[1] ?? row.pgn.trim().split(/\s+/).at(-1)
    const outcome = board.isCheckmate()
      ? board.turn() === 'w'
        ? '0–1'
        : '1–0'
      : board.isDraw()
        ? '½–½'
        : result === '1-0'
          ? '1–0'
          : result === '0-1'
            ? '0–1'
            : result === '1/2-1/2'
              ? '½–½'
              : ''
    return {
      game,
      squares: game.bottom === 'b' ? squares.reverse() : squares,
      outcome,
      opening: opening(game.moves),
    }
  } catch {
    return null
  }
}
function SavedGame({ row, open }: { row: RecordData; open: OpenGame }) {
  const info = useMemo(() => savedInfo(row), [row])
  const date = row.id ? new Date(row.date).toLocaleDateString() : row.date
  return (
    <button
      className="record"
      disabled={!info}
      onClick={() => info && open(info.game, row.summary)}
    >
      {info && (
        <span className="mini" aria-hidden="true">
          {info.squares.map((piece, i) => (
            <span key={i} className={(Math.floor(i / 8) + i) % 2 ? 'dark' : 'light'}>
              {piece && <Piece type={piece.type} side={piece.color} />}
            </span>
          ))}
        </span>
      )}
      <span className="savedInfo">
        <span className="savedTitle">
          {row.name}
          {info?.outcome && <b>{info.outcome}</b>}
        </span>
        {info ? (
          <>
            <span>
              {info.opening !== row.name ? info.opening + ' · ' : ''}
              {Math.ceil(info.game.moves.length / 2)}{' '}
              {info.game.moves.length > 2 ? 'moves' : 'move'}
            </span>
            <small>
              Saved {date} ·{' '}
              {row.summary.length === info.game.moves.length
                ? 'Reviewed'
                : row.summary.length
                  ? 'Partly reviewed'
                  : 'Unreviewed'}
            </small>
          </>
        ) : (
          <small>This PGN could not be read.</small>
        )}
      </span>
      <ChevronRight />
    </button>
  )
}
export function Library({ open, user }: { open: OpenGame; user: User | null }) {
  const [device, setDevice] = useState(!user)
  const [rows, setRows] = useState<RecordData[] | null>(null)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)
  const owner = device ? undefined : user?.id
  useEffect(() => {
    let cancelled = false
    setRows(null)
    setError('')
    setInfo('')
    library(owner)
      .then((data) => {
        if (!cancelled) setRows(data)
      })
      .catch((e) => {
        if (!cancelled) setError(message(e))
      })
    return () => {
      cancelled = true
    }
  }, [owner])
  async function change(row: RecordData, upload = false) {
    if (!upload && !confirm('Delete this saved game?')) return
    setBusy(true)
    setError('')
    setInfo('')
    try {
      if (upload && user) {
        await saveGame(row, user.id)
        setInfo('Game saved to your account.')
      } else {
        await removeGame(row, owner)
        setRows((rows) => rows?.filter((item) => item !== row) ?? null)
      }
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  const [query, search] = useState('')
  const [page, changePage] = useState(0)
  const needle = query.trim().toLowerCase()
  const filtered = (rows ?? []).filter((row) => matches(row, needle))
  const pages = Math.ceil(filtered.length / 10),
    current = Math.max(0, Math.min(page, pages - 1))
  return (
    <main className="libraryPage">
      <a className="backGame" href="#/">
        <ArrowLeft />
        Back to analysis
      </a>
      <div className="libraryTop">
        <h1>Game library</h1>
        {user ? (
          <div className="switch">
            <button
              disabled={busy}
              aria-pressed={!device}
              onClick={() => {
                setDevice(false)
                changePage(0)
              }}
            >
              My account
            </button>
            <button
              disabled={busy}
              aria-pressed={device}
              onClick={() => {
                setDevice(true)
                changePage(0)
              }}
            >
              This browser
            </button>
          </div>
        ) : null}
      </div>
      <div className="libraryToolbar">
        <span>
          {rows?.length ?? 0} saved {rows?.length === 1 ? 'game' : 'games'}{' '}
          {device ? 'on this browser' : 'in your account'}
        </span>
        <label>
          <Search />
          <input
            type="search"
            aria-label="Search games"
            placeholder="Players, openings or moves"
            value={query}
            onChange={(e) => {
              search(e.target.value)
              changePage(0)
            }}
          />
        </label>
      </div>
      {info && <p role="status">{info}</p>}
      {error && <p role="alert">{error}</p>}
      {!rows && !error && <p>Loading games…</p>}
      {rows?.length === 0 && (
        <article className="emptyGames">
          <Bookmark />
          <h2>No saved games yet</h2>
          <p>Choose Save under the board to keep a game here.</p>
          <a href="#/">Go to board</a>
        </article>
      )}
      {!!rows?.length && !filtered.length && <p>No games match that search.</p>}
      <section className="savedGames">
        {filtered.slice(current * 10, current * 10 + 10).map((row) => (
          <article className="savedGame" key={row.id || row.pgn}>
            <SavedGame row={row} open={open} />
            <div className="manage">
              {device && user && (
                <button disabled={busy} title="Copy to account" onClick={() => change(row, true)}>
                  <CloudUpload />
                </button>
              )}
              <button disabled={busy} title="Delete game" onClick={() => change(row)}>
                <Trash2 />
              </button>
            </div>
          </article>
        ))}
      </section>
      {pages > 1 && (
        <div className="pagination">
          <button
            disabled={current === 0}
            title="Previous page"
            onClick={() => changePage(current - 1)}
          >
            <ChevronLeft />
          </button>
          {current + 1} / {pages}
          <button
            disabled={current + 1 === pages}
            title="Next page"
            onClick={() => changePage(current + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </main>
  )
}
