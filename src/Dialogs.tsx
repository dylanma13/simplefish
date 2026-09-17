import { useEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { fetchGames, playerKey, type ImportOption } from './imports'
import { study, type Study, type Grade } from './analysis'
import { supabase, localAuth } from './storage'
import type { User } from '@supabase/supabase-js'

export function message(e: unknown) {
  return e instanceof Error ? e.message : 'Something went wrong. Try again.'
}
export function Modal({
  title,
  children,
  close,
}: {
  title: string
  children: ReactNode
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} aria-label={title} onCancel={close}>
      <div className="row">
        <h2>{title}</h2>
        <button title="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
type OpenGame = (study: Study, grades?: Grade[]) => void
export function Import({ open }: { open: OpenGame }) {
  const [provider, setProvider] = useState('PGN')
  const [player, setPlayer] = useState(() => localStorage.getItem(playerKey) || '')
  const [side, setSide] = useState<'' | 'w' | 'b'>('')
  const [text, setText] = useState('')
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7))
  const [results, setResults] = useState<ImportOption[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const request = useRef(0)
  function clear() {
    request.current++
    setError('')
    setResults([])
    setLoading(false)
  }
  function choose(pgn: string, bottom?: Study['bottom']) {
    try {
      const id = provider === 'Chess.com' ? text.trim() : provider === 'PGN' ? player.trim() : ''
      const next = study(pgn.trim(), id)
      next.bottom = bottom || side || next.bottom
      if (provider !== 'Lichess') localStorage.setItem(playerKey, id)
      open(next)
    } catch (e) {
      setError(message(e))
    }
  }
  async function find() {
    if (!text.trim()) return setError('Enter a game or player first.')
    if (provider === 'PGN') return choose(text)
    clear()
    const ticket = request.current
    setLoading(true)
    try {
      const games = await fetchGames(provider === 'Lichess' ? 'lichess' : 'chess', text, month)
      if (ticket === request.current) setResults(games)
    } catch (e) {
      if (ticket === request.current) setError(message(e) + ' You can also paste a PGN.')
    } finally {
      if (ticket === request.current) setLoading(false)
    }
  }
  return (
    <>
      <div className="switch">
        {['PGN', 'Chess.com', 'Lichess'].map((p) => (
          <button
            key={p}
            aria-pressed={provider === p}
            onClick={() => {
              clear()
              setProvider(p)
              setText(p === 'Chess.com' ? player : '')
              setSide('')
            }}
          >
            {p}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          find()
        }}
      >
        {provider === 'PGN' ? (
          <>
            <textarea
              aria-label="PGN"
              placeholder="Paste one game in PGN format"
              value={text}
              onChange={(e) => {
                clear()
                setText(e.target.value)
              }}
            />
            <input
              aria-label="Upload PGN"
              type="file"
              accept=".pgn,.txt"
              onChange={async (e) => {
                clear()
                const file = e.target.files?.[0],
                  ticket = request.current
                if (!file) return
                if (file.size > 500000) return setError('Choose a PGN smaller than 500 KB.')
                try {
                  const contents = await file.text()
                  if (ticket === request.current) setText(contents)
                } catch {
                  setError('Cannot open that file.')
                }
              }}
            />
            <label>
              Your Chess.com username (optional)
              <input
                autoComplete="off"
                value={player}
                onChange={(e) => setPlayer(e.target.value)}
                placeholder="Match my color in the PGN"
              />
            </label>
            <label className="row">
              Bottom of board
              <select value={side} onChange={(e) => setSide(e.target.value as typeof side)}>
                <option value="">Auto by username</option>
                <option value="w">White</option>
                <option value="b">Black</option>
              </select>
            </label>
          </>
        ) : (
          <>
            <label>
              {provider === 'Chess.com' ? 'Username' : 'Lichess game link or ID'}
              <input
                required
                value={text}
                onChange={(e) => {
                  clear()
                  setText(e.target.value)
                }}
              />
            </label>
            {provider === 'Chess.com' && (
              <label>
                Archive month
                <input
                  type="month"
                  value={month}
                  onChange={(e) => {
                    clear()
                    setMonth(e.target.value)
                  }}
                />
              </label>
            )}
          </>
        )}
        <button className="primary" disabled={loading}>
          {loading ? 'Searching…' : provider === 'PGN' ? 'Import game' : 'Find games'}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      <div className="records">
        {results.map((item, i) => (
          <button key={i} onClick={() => choose(item.pgn, item.bottom)}>
            {item.label}
          </button>
        ))}
      </div>
    </>
  )
}

export function Account({
  user,
  close,
  recovery,
}: {
  user: User | null
  close: () => void
  recovery: boolean
}) {
  const [mode, setMode] = useState(recovery ? 'Set password' : 'Sign in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [info, setInfo] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit() {
    setBusy(true)
    setError('')
    setInfo('')
    const redirectTo = location.origin + '/'
    try {
      if (mode === 'Reset password') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })
        if (error) throw error
        setInfo('Check your email for a password reset link.')
      } else if (mode === 'Set password') {
        const { error } = await supabase.auth.updateUser({ password })
        if (error) throw error
        close()
      } else if (mode === 'Create account') {
        const { error, data } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: redirectTo },
        })
        if (error) throw error
        if (data.session) close()
        else {
          setInfo('Confirm your email, then return here to sign in.')
          setMode('Sign in')
          setPassword('')
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
        close()
      }
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  if (user && !recovery)
    return (
      <>
        <p>Signed in as {user.email}</p>
        <button
          className="outline"
          onClick={async () => {
            const { error } = await supabase.auth.signOut({ scope: 'local' })
            if (error) setError(error.message)
            else close()
          }}
        >
          Sign out
        </button>
        {error && <p role="alert">{error}</p>}
      </>
    )
  return (
    <>
      <p>
        {localAuth
          ? 'Local test account on this computer.'
          : 'Sign in to save games and reviews across devices.'}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        {mode !== 'Set password' && (
          <label>
            Email
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
        )}
        {mode !== 'Reset password' && (
          <label>
            Password
            <input
              type="password"
              required
              minLength={mode === 'Sign in' ? 1 : 8}
              autoComplete={mode === 'Sign in' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        {info && <p role="status">{info}</p>}
        <button className="primary" disabled={busy}>
          {busy ? 'Working…' : mode}
        </button>
      </form>
      {!recovery && (
        <div className="row">
          {['Sign in', 'Create account', 'Reset password']
            .filter((m) => m !== mode && (!localAuth || m !== 'Reset password'))
            .map((m) => (
              <button
                key={m}
                disabled={busy}
                onClick={() => {
                  setError('')
                  setInfo('')
                  setMode(m)
                }}
              >
                {m}
              </button>
            ))}
        </div>
      )}
    </>
  )
}
