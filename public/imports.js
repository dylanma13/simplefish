async function download(url, json = false) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000), credentials: 'omit' })
  if (response.status === 429) throw Error('Rate limit reached. Wait a minute or paste the PGN.')
  if (!response.ok)
    throw Error(
      'The provider returned ' + response.status + '. Check the game details or paste a PGN.',
    )
  return json ? response.json() : response.text()
}

export function lichessId(input) {
  const match = input
    .trim()
    .match(
      /^(?:https?:\/\/(?:www\.)?lichess\.org\/(?:game\/export\/|game\/|embed\/)?)?([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:\/(?:black|white)?)?(?:[?#].*)?$/,
    )
  if (!match) throw Error('Enter a Lichess game link or eight-character game ID.')
  return match[1]
}

export async function fetchGames(provider, input, month) {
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
  const games = archive.games.filter((game) => game.rules === 'chess' && game.pgn).reverse()
  if (!games.length) throw Error('No completed standard games found for that month.')
  return games.map((game) => ({
    label:
      new Date(game.end_time * 1000).toLocaleDateString() +
      ' · ' +
      game.white.username +
      ' vs ' +
      game.black.username +
      ' · ' +
      game.time_class +
      ' · ' +
      game.white.result,
    pgn: game.pgn,
  }))
}
