package simplefish;

import java.util.Arrays;

/**
 * a1 = bit 0. Piece IDs 0..5 are White, 6..11 Black. Each search ply owns one reusable Board, so an
 * interrupted search cannot corrupt its parent.
 */
final class Board {
  static final int P = 0, N = 1, B = 2, R = 3, Q = 4, K = 5, EMPTY = -1;
  static final String PIECES = "PNBRQKpnbrqk";
  static final String START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  static final int EP = 1 << 15, CASTLE = 1 << 16, MAX_MOVES = 256;
  static final long[] KNIGHT = new long[64], KING = new long[64], FILE = new long[8];
  static final long[][] PAWN = new long[2][64], RAY = new long[8][65];
  static final int[] RIGHTS = new int[64];
  static final long[] Z = new long[801];

  static {
    long x = 92710391;
    for (int i = 0; i < Z.length; i++) {
      x ^= x << 13;
      x ^= x >>> 7;
      x ^= x << 17;
      Z[i] = x;
    }
    Arrays.fill(RIGHTS, 15);
    RIGHTS[0] = 13;
    RIGHTS[7] = 14;
    RIGHTS[4] = 12;
    RIGHTS[56] = 7;
    RIGHTS[63] = 11;
    RIGHTS[60] = 3;
    int[] dx = {1, 0, 1, -1, -1, 0, -1, 1}, dy = {0, 1, 1, 1, 0, -1, -1, -1};
    for (int s = 0; s < 64; s++) {
      int f = s % 8, r = s / 8;
      FILE[f] |= bit(s);
      for (int t = 0; t < 64; t++) {
        int a = Math.abs(f - t % 8), b = Math.abs(r - t / 8);
        if (a * b == 2) KNIGHT[s] |= bit(t);
        if (Math.max(a, b) == 1) KING[s] |= bit(t);
        if (a * b == 1) PAWN[t > s ? 0 : 1][s] |= bit(t);
      }
      for (int d = 0; d < 8; d++) {
        for (int a = f + dx[d], b = r + dy[d];
            a >= 0 && a < 8 && b >= 0 && b < 8;
            a += dx[d], b += dy[d]) RAY[d][s] |= bit(b * 8 + a);
      }
    }
  }

  static long bit(int s) {
    return 1L << s;
  }

  static int first(long b) {
    return Long.numberOfTrailingZeros(b);
  }

  static int count(long b) {
    return Long.bitCount(b);
  }

  static int from(int m) {
    return m & 63;
  }

  static int to(int m) {
    return (m >>> 6) & 63;
  }

  static int promo(int m) {
    return (m >>> 12) & 7;
  }

  static int move(int s, int t) {
    return s | (t << 6);
  }

  static String square(int s) {
    return "" + (char) ('a' + s % 8) + (char) ('1' + s / 8);
  }

  static String uci(int m) {
    if (m == 0) return "0000";
    return square(from(m))
        + square(to(m))
        + (promo(m) == 0 ? "" : PIECES.substring(6 + promo(m), 7 + promo(m)));
  }

  static long axis(int s, long occ, int d) {
    long hi = RAY[d][s], lo = RAY[d + 4][s];
    int h = first(hi & occ), l = 63 - Long.numberOfLeadingZeros(lo & occ);
    return (hi ^ RAY[d][h]) | (lo ^ RAY[d + 4][l < 0 ? 64 : l]);
  }

  static long diagonal(int s, long occ) {
    return axis(s, occ, 2) | axis(s, occ, 3);
  }

  static long straight(int s, long occ) {
    return axis(s, occ, 0) | axis(s, occ, 1);
  }

  static long attacks(int type, int s, long occ) {
    switch (type) {
      case N:
        return KNIGHT[s];
      case B:
        return diagonal(s, occ);
      case R:
        return straight(s, occ);
      case Q:
        return diagonal(s, occ) | straight(s, occ);
      default:
        return KING[s];
    }
  }

  final int[] at = new int[64];
  final long[] pieces = new long[12], side = new long[2];
  long occ, key;
  int turn, ep, rights, clock, lastMove;

  Board() {}

  Board(String fen) {
    Arrays.fill(at, EMPTY);
    String[] fields = fen.trim().split(" +");
    int s = 56;
    for (int i = 0; i < fields[0].length(); i++) {
      char c = fields[0].charAt(i);
      if (c == '/') {
        if ((s & 7) != 0) throw new IllegalArgumentException(fen);
        s -= 16;
      } else if (c >= '1' && c <= '8') s += c - '0';
      else {
        int p = PIECES.indexOf(c);
        if (p < 0 || s < 0 || s > 63) throw new IllegalArgumentException(fen);
        add(p, s++);
      }
    }
    if (s != 8 || count(pieces[K]) != 1 || count(pieces[6 + K]) != 1)
      throw new IllegalArgumentException(fen);
    turn = fields[1].equals("b") ? 1 : 0;
    for (int i = 0; i < 4; i++) if (fields[2].indexOf("KQkq".charAt(i)) >= 0) rights |= 1 << i;
    ep = -1;
    if (!fields[3].equals("-")) {
      int t = fields[3].charAt(0) - 'a' + 8 * (fields[3].charAt(1) - '1');
      if (t / 8 != (turn == 0 ? 5 : 2)) throw new IllegalArgumentException(fen);
      if (at[t] == EMPTY && at[t ^ 8] == 6 * (1 - turn)) ep = t;
    }
    clock = fields.length > 4 ? Integer.parseInt(fields[4]) : 0;
    if (ep >= 0 && !canEp()) ep = -1;
    key ^= stateKey();
  }

  long stateKey() {
    return Z[768 + rights] ^ (ep < 0 ? 0 : Z[784 + ep % 8]) ^ (turn == 1 ? Z[792] : 0);
  }

  void add(int p, int s) {
    long b = bit(s);
    pieces[p] |= b;
    side[p / 6] |= b;
    occ |= b;
    at[s] = p;
    key ^= Z[p * 64 + s];
  }

  void remove(int p, int s) {
    long b = bit(s);
    pieces[p] ^= b;
    side[p / 6] ^= b;
    occ ^= b;
    at[s] = EMPTY;
    key ^= Z[p * 64 + s];
  }

  boolean attacked(int s, int by, long occupied) {
    int i = by * 6;
    if (((PAWN[1 - by][s] & pieces[i]) | (KNIGHT[s] & pieces[i + N]) | (KING[s] & pieces[i + K]))
        != 0) return true;
    long diag = pieces[i + B] | pieces[i + Q], ortho = pieces[i + R] | pieces[i + Q];
    return (diag != 0 && (diagonal(s, occupied) & diag) != 0)
        || (ortho != 0 && (straight(s, occupied) & ortho) != 0);
  }

  boolean check() {
    return attacked(first(pieces[6 * turn + K]), 1 - turn, occ);
  }

  // FIDE repetition includes en passant only when the capture is legal.
  private boolean canEp() {
    long candidates = PAWN[1 - turn][ep] & pieces[turn * 6];
    if (candidates == 0) return false;
    pieces[6 * (1 - turn)] ^= bit(ep ^ 8);
    boolean ok = false;
    for (; candidates != 0; candidates &= candidates - 1) {
      long occupancy = occ ^ Long.lowestOneBit(candidates) ^ bit(ep ^ 8) ^ bit(ep);
      if (!attacked(first(pieces[turn * 6 + K]), 1 - turn, occupancy)) {
        ok = true;
        break;
      }
    }
    pieces[6 * (1 - turn)] ^= bit(ep ^ 8);
    return ok;
  }

  boolean capture(int m) {
    return at[to(m)] != EMPTY || (m & EP) != 0;
  }

  int victim(int m) {
    return (m & EP) != 0 ? P : at[to(m)] % 6;
  }

  void copy(Board parent) {
    System.arraycopy(parent.at, 0, at, 0, 64);
    System.arraycopy(parent.pieces, 0, pieces, 0, 12);
    side[0] = parent.side[0];
    side[1] = parent.side[1];
    occ = parent.occ;
    turn = parent.turn;
    rights = parent.rights;
    clock = parent.clock;
    ep = parent.ep;
    key = parent.key;
    lastMove = parent.lastMove;
  }

  void pass(Board parent) {
    copy(parent);
    lastMove = 0;
    key ^= stateKey();
    turn ^= 1;
    ep = -1;
    key ^= stateKey();
  }

  boolean make(Board parent, int m) {
    copy(parent);
    lastMove = m;
    key ^= stateKey();
    int s = from(m), t = to(m), p = at[s], target = (m & EP) == 0 ? t : t ^ 8;
    clock = at[target] != EMPTY || p % 6 == P ? 0 : clock + 1;
    if (at[target] != EMPTY) remove(at[target], target);
    remove(p, s);
    add(promo(m) == 0 ? p : turn * 6 + promo(m), t);
    if ((m & CASTLE) != 0) {
      int rook = s + (t > s ? 3 : -4);
      remove(turn * 6 + R, rook);
      add(turn * 6 + R, (s + t) / 2);
    }
    rights &= RIGHTS[s] & RIGHTS[t];
    ep = p % 6 == P && Math.abs(s - t) == 16 ? (s + t) / 2 : -1;
    turn ^= 1;
    if (attacked(first(pieces[6 * (1 - turn) + K]), turn, occ)) return false;
    if (ep != -1 && !canEp()) ep = -1;
    key ^= stateKey();
    return true;
  }

  private static int pawnMoves(int[] out, int n, int s, int t) {
    if (t >= 8 && t < 56) out[n++] = move(s, t);
    else for (int p = Q; p >= N; p--) out[n++] = move(s, t) | (p << 12);
    return n;
  }

  int generate(int[] out, boolean tactical) {
    int n = 0, i = turn * 6, dir = turn == 0 ? 8 : -8;
    long enemy = side[1 - turn] & ~pieces[6 * (1 - turn) + K];
    long targets = tactical ? enemy : enemy | ~occ;
    for (long b = pieces[i]; b != 0; b &= b - 1) {
      int s = first(b), t = s + dir;
      if (t < 0 || t >= 64) continue;
      if (at[t] == EMPTY && (!tactical || t < 8 || t >= 56)) {
        n = pawnMoves(out, n, s, t);
        if ((s / 8 == (turn == 0 ? 1 : 6)) && at[t + dir] == EMPTY) out[n++] = move(s, t + dir);
      }
      for (long c = PAWN[turn][s] & enemy; c != 0; c &= c - 1) n = pawnMoves(out, n, s, first(c));
      if (ep >= 0 && (PAWN[turn][s] & bit(ep)) != 0) out[n++] = move(s, ep) | EP;
    }
    for (int type = N; type <= K; type++)
      for (long b = pieces[i + type]; b != 0; b &= b - 1) {
        int s = first(b);
        for (long c = attacks(type, s, occ) & targets; c != 0; c &= c - 1)
          out[n++] = move(s, first(c));
      }
    int k = 4 + turn * 56, flags = (rights >>> (2 * turn)) & 3;
    if (!tactical && flags != 0 && at[k] == i + K && !check()) {
      if ((flags & 1) != 0
          && at[k + 3] == i + R
          && at[k + 1] == EMPTY
          && at[k + 2] == EMPTY
          && !attacked(k + 1, 1 - turn, occ ^ bit(k))) out[n++] = move(k, k + 2) | CASTLE;
      if ((flags & 2) != 0
          && at[k - 4] == i + R
          && at[k - 1] == EMPTY
          && at[k - 2] == EMPTY
          && at[k - 3] == EMPTY
          && !attacked(k - 1, 1 - turn, occ ^ bit(k))) out[n++] = move(k, k - 2) | CASTLE;
    }
    return n;
  }

  int legalMove(String lan) {
    Board child = new Board();
    int[] options = new int[MAX_MOVES];
    int n = generate(options, false);
    for (int i = 0; i < n; i++)
      if (uci(options[i]).equals(lan) && child.make(this, options[i])) return options[i];
    throw new IllegalArgumentException("Illegal move " + lan);
  }

  boolean hasMove(int[] moves, Board child) {
    // A legal pawn push rules out stalemate; check the king ray for pins.
    long pushes = turn == 0 ? pieces[P] << 8 : pieces[6 + P] >>> 8;
    pushes &= ~occ;
    if (pushes != 0) {
      int t = first(pushes), s = t + (turn == 0 ? -8 : 8);
      if (!attacked(first(pieces[turn * 6 + K]), 1 - turn, occ ^ bit(t) ^ bit(s))) return true;
    }
    int n = generate(moves, false);
    for (int i = 0; i < n; i++) if (child.make(this, moves[i])) return true;
    return false;
  }

  boolean dead() {
    if ((pieces[P] | pieces[R] | pieces[Q] | pieces[6] | pieces[9] | pieces[10]) != 0) return false;
    long bishops = pieces[B] | pieces[6 + B], knights = pieces[N] | pieces[6 + N];
    if (count(bishops | knights) <= 1) return true;
    long dark = 0xaa55aa55aa55aa55L;
    return knights == 0 && ((bishops & dark) == 0 || (bishops & ~dark) == 0);
  }
}
