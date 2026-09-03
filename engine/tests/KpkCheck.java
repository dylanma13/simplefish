package simplefish;

import static simplefish.Board.*;

import java.util.Arrays;

/** Independent proof by one-ply minimax over the real Java move generator. */
public final class KpkCheck {
  private static Board state(int pawn, int own, int enemy, int turn, int flip) {
    Board b = new Board();
    Arrays.fill(b.at, EMPTY);
    b.ep = -1;
    int color = (flip & 56) == 0 ? 0 : 1;
    b.add(6 * color, pawn ^ flip);
    b.add(6 * color + K, own ^ flip);
    b.add(6 * (1 - color) + K, enemy ^ flip);
    b.turn = turn ^ color;
    b.key ^= b.stateKey();
    return b;
  }

  private static boolean promotes(Board b, int m, int[] replies, Board next) {
    if (promo(m) != Q && promo(m) != R) return false;
    int n = b.generate(replies, false);
    boolean canMove = false;
    for (int j = 0; j < n; j++) {
      if (!next.make(b, replies[j])) continue;
      if (b.capture(replies[j])) return false;
      canMove = true;
    }
    return canMove || b.check();
  }

  public static void main(String[] args) {
    int n = 0, wins = 0;
    Board child = new Board(), next = new Board();
    int[] moves = new int[MAX_MOVES], replies = new int[MAX_MOVES];
    for (int p = 8; p < 56; p++) {
      if (p % 8 > 3) continue;
      for (int w = 0; w < 64; w++)
        for (int k = 0; k < 64; k++) {
          if (w == k || w == p || k == p || (KING[w] & bit(k)) != 0) continue;
          for (int turn = 0; turn < 2; turn++) {
            if (turn == 0 && (PAWN[0][p] & bit(k)) != 0) continue;
            Board b = state(p, w, k, turn, 0);
            int d = Kpk.distance(b), count = b.generate(moves, false);
            int best = turn == 0 ? 999 : 0;
            for (int i = 0; i < count; i++) {
              int m = moves[i];
              if (!child.make(b, m)) continue;
              int val;
              if (b.capture(m)) val = 0;
              else if (promo(m) != 0) val = promotes(child, m, replies, next) ? 1 : 0;
              else {
                int sub = Kpk.distance(child);
                val = sub == 0 ? 0 : sub + 1;
              }
              if (turn == 0 && val > 0) best = Math.min(val, best);
              if (turn == 1) {
                if (val == 0) {
                  best = 0;
                  break;
                }
                best = Math.max(best, val);
              }
            }
            if (best == 999) best = 0;
            if (d != best)
              throw new AssertionError(
                  "KPK "
                      + square(p)
                      + " "
                      + square(w)
                      + " "
                      + square(k)
                      + " "
                      + turn
                      + " got "
                      + d
                      + " expected "
                      + best);
            for (int flip : new int[] {7, 56, 63})
              if (Kpk.distance(state(p, w, k, turn, flip)) != d) throw new AssertionError("Mirror");
            n++;
            if (d != 0) wins++;
          }
        }
    }
    if (n != 165676 || wins != 111282) throw new AssertionError("Counts");
    System.out.println(
        n + " canonical KPK states and all reflected positions checked, " + wins + " wins");
  }
}
