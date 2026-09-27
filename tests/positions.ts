import { study, replay } from '../src/analysis'
// Regression positions only. No sample games are bundled with the app.
export const positions = [
  {
    pgn: 'd4 Nf6 Nf3 d5 Bf4 c5 e3 Nc6 Nbd2 cxd4 exd4 Bf5 c3 e6 Bb5 Bd6 Bxd6 Qxd6 O-O O-O Re1 h6 Ne5 Ne7 a4 a6 Bf1 Nd7 Nxd7 Qxd7 a5 Qc7 Qf3 Rfc8 Ra3 Bg6 Nb3 Nc6 Qg3 Qe7 h4 Re8 Nc5 e5 Rb3 Nxa5 Rxe5 Qf6 Ra3 Nc4 Bxc4 dxc4 h5 Bc2 Nxb7 Qb6 Nd6 Rxe5 Qxe5 Qxb2 Ra5 Kh7 Rc5 Qc1+ Kh2 f6 Qg3 a5 Nxc4 a4 Ne3 Bb1 Rc7 Rg8 Nd5 Kh8 Ra7 a3 Ne7 Rf8 d5',
    lines: [
      'a2 Qc7 Kh7 Ng6 Rg8 Qf7 Qc2 Qxg8+ Kxg8 Ra8+ Kf7 Rf8#',
      'a2 Qc7 Kh7 Ng6 Rg8 Qf7 Qc2 Qxg8+ Kxg8 Ra8+ Kh7 Rh8#',
      'a2 Qc7 Kh7 Ng6 Rg8 Qf7 a1=Q Qxg8+ Kxg8 Ra8+ Qxa8',
      'Qg5 Qxg5 hxg5 Ng6+ Bxg6 hxg6',
      'a2 Qc7 Rg8 Nxg8 Kxg8 Qxg7#',
    ],
  },
  {
    pgn: 'e4 e5 Nf3 Nc6 Bc4 d6 Nc3 Bg4 h3 Bh5 Nxe5',
    lines: ['Bxd1 Bxf7+ Ke7 Nd5#', 'Nxe5 Qxh5'],
  },
  {
    pgn: 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+',
    lines: ['Nxb8 Rd8#'],
  },
  {
    pgn: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7',
    lines: ['Kxf7 Qf3+ Ke6 Nc3', 'Kxf7 Qf3+ Ke8 Bxd5', 'Qe7 Nxh8'],
  },
].map(({ pgn, lines }) => {
  const history = study(pgn).moves
  return {
    pgn,
    history,
    paths: lines.map((san) => {
      const board = replay(history)
      return { moves: san.split(' ').map((m) => board.move(m, { strict: true })) }
    }),
  }
})
