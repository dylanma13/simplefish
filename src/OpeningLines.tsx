import { Chess, type Move } from 'chess.js'
import { bookChoices, openingName } from './openings'

// Alternative book replies are always legal from the live diagram. Playing
// one uses the normal history path, never a speculative analysis branch.
export function OpeningLines({ fen, play }: { fen: string; play: (move: Move) => void }) {
  const choices = bookChoices(fen)
  if (!choices.length || Number(fen.split(' ')[5]) > 13) return null
  const moves = choices.map((lan) => new Chess(fen).move(lan))
  const name = openingName(fen)
  return (
    <details className="openingLines" key={fen}>
      <summary>
        Opening moves <span>{name ? name.eco + ' · ' + name.name : moves.length}</span>
      </summary>
      {moves.map((move) => {
        const label = openingName(move.after)
        return (
          <button
            type="button"
            key={move.lan}
            onClick={() => play(move)}
            aria-label={'Play book move ' + move.san}
          >
            <b>{move.san}</b>
            <span>{label?.name ?? 'Continue the line'}</span>
            <small>{label?.eco}</small>
          </button>
        )
      })}
    </details>
  )
}
