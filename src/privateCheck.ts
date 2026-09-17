import { withDeadline } from './deadline'
import type { Move } from 'chess.js'
import { projectUrl, publishableKey } from './project'

const categories = [
  'sound',
  'winning',
  'lost',
  'allows-mate',
  'missed-mate',
  'playable',
  'inaccuracy',
  'mistake',
  'blunder',
] as const
export type Quality = (typeof categories)[number]
const cache = new Map<string, Promise<Quality>>()

// Send move coordinates only; keep game metadata local.
export function checkMove(history: Move[]) {
  const key = history.map((m) => m.lan).join(' ')
  const existing = cache.get(key)
  if (existing) return existing
  const local = !!document.querySelector('meta[name="java"]')
  const url = local
    ? '/verify'
    : (import.meta.env.VITE_SUPABASE_URL || projectUrl) + '/functions/v1/verify-move'
  const request = (async () => {
    const headers: Record<string, string> = {}
    if (!local) {
      const { supabase, localAuth } = await import('./storage')
      if (localAuth) throw Error('No hosted session')
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session || session.user.is_anonymous) throw Error('No hosted session')
      headers.apikey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || publishableKey
      headers.authorization = 'Bearer ' + session.access_token
    }
    return withDeadline(11000, async (signal) => {
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: key,
        signal,
        referrerPolicy: 'no-referrer',
        credentials: 'omit',
      })
      if (!response.ok) throw Error('Check unavailable')
      const result = (await response.text()).trim() as Quality
      if (!categories.includes(result)) throw Error('Invalid result')
      return result
    })
  })()
  if (cache.size >= 500) cache.delete(cache.keys().next().value!)
  cache.set(key, request)
  request.catch(() => cache.delete(key))
  return request
}
