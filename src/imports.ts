import { withDeadline } from './deadline'
import type { Color } from 'chess.js'
export type ImportOption = { label: string; pgn: string; bottom?: Color }
export const playerKey = 'simplefish.chesscom.player'
type ArchiveGame = {
  rules: string
  pgn: string
  end_time: number
  white: { username: string; result: string }
  black: { username: string; result: string }
  time_class: string
}
async function download(url: string, json = false) {
  return withDeadline(20000, async (signal) => {
    const response = await fetch(url, { signal, credentials: 'omit' })
    if (response.status === 429) throw Error('Rate limit reached. Wait a minute or paste the PGN.')
    if (!response.ok)
      throw Error(
        'The provider returned ' + response.status + '. Check the game details or paste a PGN.',
      )
    return json ? response.json() : response.text()
  })
}

export function lichessId(input: string) {
  const match = input
    .trim()
    .match(
      /^(?:https?:\/\/(?:www\.)?lichess\.org\/(?:game\/export\/|game\/|embed\/)?)?([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:\/(?:black|white)?)?(?:[?#].*)?$/,
    )
  if (!match) throw Error('Enter a Lichess game link or eight-character game ID.')
  return match[1]
}

export async function fetchGames(
  provider: string,
  input: string,
  month: string,
): Promise<ImportOption[]> {
  if (provider === 'lichess') {
    const id = lichessId(input)
    const pgn = await download('https://lichess.org/game/export/' + id)
    if (!pgn.includes('[Event ')) throw Error('Game unavailable. Paste a completed game as PGN.')
    return [{ label: 'Lichess · ' + id, pgn }]
  }
  const username = input.trim().toLowerCase()
  if (!/^[a-z0-9_-]{1,50}$/.test(username) || !/^\d{4}-(0[1-9]|1[012])$/.test(month))
    throw Error('Enter a Chess.com username and month.')
  const url = 'https://api.chess.com/pub/player/' + username + '/games/' + month.replace('-', '/')
  const archive = await download(url, true)
  const games: ArchiveGame[] = (archive.games as ArchiveGame[])
    .filter((game) => game.rules === 'chess' && game.pgn)
    .reverse()
  if (!games.length) throw Error('No completed standard games found for that month.')
  return games.map((game) => {
    const bottom =
      game.black.username.toLowerCase() === username
        ? 'b'
        : game.white.username.toLowerCase() === username
          ? 'w'
          : undefined
    const label = [
      new Date(game.end_time * 1000).toLocaleDateString(),
      game.white.username + ' vs ' + game.black.username,
      game.time_class,
    ]
    if (bottom)
      label.push(
        bottom === 'b' ? 'Black' : 'White',
        bottom === 'b' ? game.black.result : game.white.result,
      )
    // Archive usernames can change after a game is played. Keep the same
    // identities in the picker, board, export, and subsequent library loads.
    let pgn = game.pgn
    for (const [tag, name] of [
      ['White', game.white.username],
      ['Black', game.black.username],
    ]) {
      if (!/^[a-z0-9_-]{1,50}$/i.test(name)) continue
      const header = '[' + tag + ' "' + name + '"]'
      const re = new RegExp('^\\[' + tag + '[ \\t]+"[^"\\r\\n]*"\\]', 'mi')
      pgn = re.test(pgn)
        ? pgn.replace(re, header)
        : header + '\n' + (pgn.startsWith('[') ? '' : '\n') + pgn
    }
    return { label: label.join(' · '), pgn, bottom }
  })
}
