import { useRef, useEffect } from 'react'
import type { Color, PieceSymbol } from 'chess.js'
import '@lichess-org/chessground/assets/chessground.cburnett.css'
import { names } from './ideas'
declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      piece: { class?: string }
    }
  }
}
export function Piece({ type, side }: { type: PieceSymbol; side: Color }) {
  return (
    <span className={'cg-wrap piece ' + side + ' ' + type} aria-hidden="true">
      <piece class={names[type] + ' ' + (side === 'w' ? 'white' : 'black')} />
    </span>
  )
}
export function Brand() {
  const logo = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const icon = document.querySelector<HTMLLinkElement>('link[rel=icon]')
    const knight = logo.current?.querySelector('piece')
    if (icon && knight) icon.href = getComputedStyle(knight).backgroundImage.slice(5, -2)
  }, [])
  return (
    <div className="brand" ref={logo}>
      <Piece type="n" side="w" />
      SimpleFish
    </div>
  )
}
