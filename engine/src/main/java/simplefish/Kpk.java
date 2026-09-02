package simplefish;

import static simplefish.Board.*;

import java.util.Base64;

/** Distance to winning promotion for king and pawn against a lone king. */
final class Kpk {
  private static final byte[] DISTANCE = Base64.getDecoder().decode(String.join("", KpkData.DATA));

  static int distance(Board b) {
    int color = b.pieces[P] != 0 ? 0 : 1;
    int pawn = first(b.pieces[color * 6]);
    int mirror = (color * 56) ^ ((pawn & 7) > 3 ? 7 : 0);
    int p = pawn ^ mirror;
    int us = first(b.pieces[6 * color + K]) ^ mirror,
        them = first(b.pieces[6 * (1 - color) + K]) ^ mirror;
    int slot = ((p >> 3) - 1) * 4 + (p & 7);
    if (slot < 0 || slot >= 24) return -1;
    return DISTANCE[(((slot * 64 + us) * 64 + them) * 2) + (b.turn ^ color)];
  }

  static boolean eligible(Board b) {
    return count(b.occ) == 3 && (b.pieces[P] | b.pieces[6 + P]) != 0;
  }

  // Value from the mover's perspective. A rook can win where a queen
  // stalemates, and both can fail if the king can take immediately.
  static int value(Board b, int m, Board child, Board next, int[] replies) {
    if (b.capture(m)) return 0;
    if (promo(m) != 0) {
      if (promo(m) != Q && promo(m) != R) return 0;
      int n = child.generate(replies, false);
      boolean legal = false;
      for (int i = 0; i < n; i++) {
        if (!next.make(child, replies[i])) continue;
        if (child.capture(replies[i])) return 0;
        legal = true;
      }
      return legal || child.check() ? 800 : 0;
    }
    return -horizon(child);
  }

  static int horizon(Board b) {
    int d = distance(b);
    if (d == 0) return 0;
    // Do not assume conversion when a fifty-move claim may come first.
    // The score encodes preference for faster wins, not a mate distance.
    if (d < 0 || b.clock + d > 100) return Evaluation.evaluate(b, null);
    return b.pieces[6 * b.turn] != 0 ? 800 - d : d - 800;
  }
}
