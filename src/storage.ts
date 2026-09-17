import { createClient } from '@supabase/supabase-js'
import type { Grade } from './analysis'
import { projectUrl, publishableKey } from './project'

export const localAuth = !!document.querySelector('meta[name="local-auth"]')
export const supabase = createClient(
  localAuth ? 'http://127.0.0.1:54321' : import.meta.env.VITE_SUPABASE_URL || projectUrl,
  localAuth ? 'local-development' : import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || publishableKey,
)
export type RecordData = { name: string; pgn: string; summary: Grade[]; date: string; id?: string }
// Preserve existing local libraries.
const key = 'knightwise.games.v1'
export function deviceGames(): RecordData[] {
  const data = JSON.parse(localStorage.getItem(key) || '[]')
  if (!Array.isArray(data)) throw Error('Your browser library could not be read.')
  return data
}
export async function saveGame(record: RecordData, user?: string) {
  if (!user) {
    localStorage.setItem(
      key,
      JSON.stringify([record, ...deviceGames().filter((g) => g.pgn !== record.pgn)]),
    )
    return
  }
  const { error } = await supabase
    .from('games')
    .upsert(
      {
        title: record.name.slice(0, 240),
        pgn: record.pgn,
        summary: record.summary,
        user_id: user,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,fingerprint' },
    )
    .select('id')
    .single()
  if (error) throw Error(error.message)
}
export async function library(user?: string): Promise<RecordData[]> {
  if (!user) return deviceGames()
  const records: RecordData[] = []
  for (let offset = 0; ; offset += 50) {
    const { data, error } = await supabase
      .from('games')
      .select('id,title,pgn,summary,updated_at')
      .eq('user_id', user)
      .order('updated_at', { ascending: false })
      .order('id')
      .range(offset, offset + 49)
    if (error) throw Error(error.message)
    for (const row of data)
      records.push({
        name: row.title,
        pgn: row.pgn,
        summary: row.summary,
        date: row.updated_at,
        id: row.id,
      })
    if (data.length < 50) return records
  }
}
export async function removeGame(record: RecordData, user?: string) {
  if (!user) {
    localStorage.setItem(key, JSON.stringify(deviceGames().filter((g) => g.pgn !== record.pgn)))
    return
  }
  const { error } = await supabase
    .from('games')
    .delete()
    .eq('id', record.id!)
    .eq('user_id', user)
    .select('id')
    .single()
  if (error) throw Error(error.message)
}
