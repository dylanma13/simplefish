package simplefish;

import static simplefish.Board.*;

/**
 * All feature scores use centipawns. Blend opening and endgame values continuously, using the same
 * function for search and the UI breakdown.
 */
final class Evaluation {
  static final int[] VALUE = {100, 325, 340, 510, 970, 0};
  static final int[] WEIGHT = {0, 1, 1, 2, 4, 0};
  static final int[] PASS = {0, 6, 12, 21, 36, 63, 116, 0};
  static final int[] MOB = {0, 4, 5, 3, 1, 0},
      BASE = {0, 4, 6, 6, 10, 0},
      FORCE = {0, 3, 3, 4, 6, 0};
  static final int[][] OPEN = new int[6][64], END = new int[6][64];
  static final long[][] AHEAD = new long[2][64], FRONT = new long[2][64];
  static final long[] ADJ = new long[8];

  static {
    for (int f = 0; f < 8; f++) ADJ[f] = (f > 0 ? FILE[f - 1] : 0) | (f < 7 ? FILE[f + 1] : 0);
    for (int s = 0; s < 64; s++) {
      int x = s % 8,
          y = s / 8,
          c = 7 - Math.abs(7 - x * 2),
          r = 7 - Math.abs(7 - y * 2),
          mid = r + c;
      OPEN[P][s] = y * 5 + (y >= 3 ? c * 3 : 0) - ((x == 3 || x == 4) && y == 1 ? 16 : 0);
      END[P][s] = y * y * 2;
      OPEN[N][s] = mid * 5 - 40 + (y >= 3 && y <= 5 ? 10 : 0) - (y == 0 ? 9 : 0);
      END[N][s] = mid * 4 - 30;
      OPEN[B][s] = mid * 2 - 16 + (y > 0 ? 6 : -6);
      END[B][s] = mid * 2 - 14;
      OPEN[R][s] = c + (y == 6 ? 18 : 0);
      END[R][s] = c + (y == 6 ? 20 : 0);
      OPEN[Q][s] = mid - 8 - (y > 2 ? 6 : 0);
      END[Q][s] = mid * 2 - 16;
      OPEN[K][s] = -y * 12 - c * 5 + (y == 0 && (x == 6 || x == 2 || x == 1) ? 20 : 0);
      END[K][s] = mid * 5 - 38;
      for (int t = 0; t < 64; t++)
        if (t / 8 != y && Math.abs(t % 8 - x) <= 1) {
          AHEAD[t > s ? 0 : 1][s] |= bit(t);
          if (t % 8 == x) FRONT[t > s ? 0 : 1][s] |= bit(t);
        }
    }
  }

  static int distance(int a, int b) {
    return Math.max(Math.abs(a % 8 - b % 8), Math.abs(a / 8 - b / 8));
  }

  static int evaluate(Board b, int[] detail) {
    int phase = 0;
    for (int i = 0; i < 12; i++) phase += WEIGHT[i % 6] * count(b.pieces[i]);
    phase = Math.min(24, phase);
    int total = 0;
    for (int color = 0; color < 2; color++) {
      int us = color * 6, them = 6 - us, sign = color == 0 ? 1 : -1;
      int king = first(b.pieces[us + K]), enemy = first(b.pieces[them + K]);
      long zone = KING[enemy] | bit(enemy), pawns = b.pieces[us], opp = b.pieces[them];
      long enemyPawnAttacks =
          color == 0
              ? ((opp & ~FILE[0]) >>> 9) | ((opp & ~FILE[7]) >>> 7)
              : ((opp & ~FILE[0]) << 7) | ((opp & ~FILE[7]) << 9);
      int material = 0, mg = 0, eg = 0, mob = 0, structure = 0, passed = 0, shield = 0, attack = 0;
      int pair = count(b.pieces[us + B]) >= 2 ? 32 : 0;
      for (int type = P; type <= K; type++) {
        long units = b.pieces[us + type];
        material += VALUE[type] * count(units);
        for (; units != 0; units &= units - 1) {
          int s = first(units), rel = s ^ (color * 56), x = s % 8, y = rel / 8;
          mg += OPEN[type][rel];
          eg += END[type][rel];
          if (type == P) {
            boolean supported = (PAWN[1 - color][s] & pawns) != 0;
            boolean isolated = (ADJ[x] & pawns) == 0;
            boolean doubled = (FRONT[color][s] & pawns) != 0;
            if (isolated) structure -= 13;
            if (doubled) structure -= 15;
            if (supported) structure += 5 + 2 * y;
            if (!doubled && (AHEAD[color][s] & opp) == 0) {
              int advance = s + sign * 8;
              int bonus = PASS[y] + (supported ? y * 3 : 0);
              if (y > 2 && y < 7) {
                if (b.at[advance] != EMPTY) bonus = bonus * 2 / 3;
                else if ((enemyPawnAttacks & bit(advance)) == 0) bonus += y * 3;
                bonus +=
                    ((distance(enemy, advance) - distance(king, advance)) * y * (24 - phase)) / 24;
              }
              if (y >= 3 && y < 7) {
                long behind = FRONT[1 - color][s] & straight(s, b.occ);
                if ((behind & b.pieces[us + R]) != 0) bonus += 3 * y;
                if ((behind & b.pieces[them + R]) != 0) bonus -= 3 * y;
                if ((FRONT[color][s] & bit(enemy)) != 0) bonus = bonus * 2 / 3;
                // In a pawn ending count the defending king's available
                // tempi, including whose turn it is. The route must be clear.
                int steps = 7 - y;
                if (phase == 0
                    && (FRONT[color][s] & b.occ) == 0
                    && distance(enemy, s + sign * steps * 8) > steps - (b.turn == color ? 1 : 0))
                  bonus += 80 + 12 * y;
              }
              passed += bonus * (36 - phase) / 24;
            }
          } else if (type != K) {
            long moves = attacks(type, s, b.occ);
            mob += MOB[type] * (count(moves & ~b.side[color] & ~enemyPawnAttacks) - BASE[type]);
            attack += FORCE[type] * count(moves & zone);
            if (type == R && (FILE[x] & pawns) == 0) mob += (FILE[x] & opp) == 0 ? 22 : 11;
            if ((type == N || type == B)
                && y >= 3
                && y < 6
                && (PAWN[1 - color][s] & pawns) != 0
                && (AHEAD[color][s] & ADJ[x] & opp) == 0) mob += type == N ? 24 : 12;
            if ((enemyPawnAttacks & bit(s)) != 0) mob -= type >= R ? 32 : 20;
          }
        }
      }
      for (int x = Math.max(0, king % 8 - 1); x <= Math.min(7, king % 8 + 1); x++) {
        long cover = FILE[x] & pawns;
        if (cover == 0) shield -= 13;
        else {
          int d =
              (color == 0 ? first(cover) / 8 : 7 - Long.numberOfLeadingZeros(cover) / 8) - king / 8;
          shield += d == sign ? 10 : d == 2 * sign ? 3 : -6;
        }
      }
      int safety = (shield + Math.min(190, attack * attack / 5)) * phase / 24;
      int placement = (mg * phase + eg * (24 - phase)) / 24;
      // Guide the stronger king toward its opponent when mating a bare king.
      if (phase <= 4 && material >= 500 && b.side[1 - color] == b.pieces[them + K])
        placement += 14 * (7 - distance(king, enemy));
      total += sign * (material + placement + mob + pair + structure + passed + safety);
      if (detail != null) {
        detail[0] += sign * material;
        detail[1] += sign * placement;
        detail[2] += sign * (mob + pair);
        detail[3] += sign * structure;
        detail[4] += sign * passed;
        detail[5] += sign * safety;
      }
    }
    return (b.turn == 0 ? total : -total) + 12;
  }
}
