package simplefish;

import static simplefish.Board.*;
import static simplefish.Evaluation.*;

import java.util.Arrays;

/**
 * Iterative deepening negamax. The search has no connection to Stockfish. Only fully completed root
 * iterations are published.
 */
final class Search {
  static final int LIMIT = 96, INF = 32000, MATE = 31000, WIN = MATE - LIMIT;
  static final byte EXACT = 1, LOWER = 2, UPPER = 3;

  private static final int[][] REDUCE = new int[LIMIT + 1][MAX_MOVES + 1];

  static {
    for (int d = 1; d < REDUCE.length; d++)
      for (int n = 1; n <= MAX_MOVES; n++)
        REDUCE[d][n] = (int) (0.78 + Math.log(d) * Math.log(n) / 1.92);
  }

  static final class Halt extends RuntimeException {}

  final Board[] pos = new Board[LIMIT + 2];
  final int[][] moves = new int[LIMIT + 2][MAX_MOVES], scores = new int[LIMIT + 2][MAX_MOVES];
  final int[][] pv = new int[LIMIT + 2][LIMIT + 2], killers = new int[LIMIT + 2][2];
  final int[] lengths = new int[LIMIT + 2], history = new int[12 * 64];
  // Countermove heuristic.
  final int[] previous = new int[LIMIT + 2], counter = new int[12 * 64];
  // Bounded history for quiet cutoffs after specific incoming pieces.
  private final short[] replies = new short[769 * 768];
  private final short[] captures = new short[768 * 6];

  private static void learn(short[] table, int key, int bonus) {
    int old = table[key];
    table[key] = (short) (old + bonus - old * Math.abs(bonus) / 8192);
  }

  private int quietScore(int p, int slot) {
    return history[slot]
        + replies[previous[p] * 768 + slot]
        + (p > 1 ? replies[previous[p - 1] * 768 + slot] / 2 : 0);
  }

  final int[] estimates = new int[LIMIT + 2];
  final long[] path = new long[4096 + LIMIT + 2];
  // Cache static scores even when a transposition bound cannot cut off search.
  private final long[] evalKeys = new long[65536];
  private final int[] evalValues = new int[65536];

  Neural network = new Neural(Neural.BUILTIN, Neural.DEFAULT_PERCENT, LIMIT + 2);

  void configure(Neural.Model model, int percent) {
    network = new Neural(model, percent, LIMIT + 2);
    reset();
    Arrays.fill(evalKeys, 0);
  }

  private int cached(int ply) {
    Board b = pos[ply];
    int slot = (int) b.key & 65535;
    if (b.key != 0 && evalKeys[slot] == b.key) return evalValues[slot];
    evalKeys[slot] = b.key;
    return evalValues[slot] = network.score(pos, ply);
  }

  final int mask;
  final long[] keys;
  final int[] hashMoves, values;
  final byte[] depths, flags;
  int rootIndex, selDepth;
  long nodes, nodeLimit, deadline, start;
  volatile boolean stopped;

  Search(int bits) {
    for (int i = 0; i < pos.length; i++) pos[i] = new Board();
    int n = 1 << bits;
    mask = n - 1;
    keys = new long[n];
    hashMoves = new int[n];
    values = new int[n];
    depths = new byte[n];
    flags = new byte[n];
  }

  void reset() {
    Arrays.fill(flags, (byte) 0);
    Arrays.fill(history, 0);
    Arrays.fill(counter, 0);
    Arrays.fill(replies, (short) 0);
    Arrays.fill(captures, (short) 0);
    for (int[] k : killers) Arrays.fill(k, 0);
  }

  void position(String fen, String lan) {
    Board current = new Board(fen), child = new Board();
    rootIndex = 0;
    path[0] = current.key;
    if (!lan.trim().isEmpty())
      for (String token : lan.trim().split(" +")) {
        int m = current.legalMove(token);
        child.make(current, m);
        Board swap = current;
        current = child;
        child = swap;
        if (current.clock == 0) rootIndex = 0;
        else if (++rootIndex >= 4096)
          throw new IllegalArgumentException("Too many reversible moves");
        path[rootIndex] = current.key;
      }
    pos[0].copy(current);
  }

  boolean repeated(int ply, int floor) {
    Board b = pos[ply];
    int i = rootIndex + ply, n = 0;
    int min = Math.max(floor, i - b.clock);
    for (int j = i - 4; j >= min; j -= 2)
      if (path[j] == b.key && (j >= rootIndex || ++n >= 2)) return true;
    return false;
  }

  private void tick(int ply) {
    nodes++;
    lengths[ply] = ply;
    if (ply > selDepth) selDepth = ply;
    if (nodes > nodeLimit
        || ((nodes & 511) == 0 && (stopped || System.currentTimeMillis() >= deadline)))
      throw new Halt();
  }

  private void savePV(int ply, int m) {
    pv[ply][ply] = m;
    int end = lengths[ply + 1];
    lengths[ply] = end;
    if (end > ply + 1) System.arraycopy(pv[ply + 1], ply + 1, pv[ply], ply + 1, end - ply - 1);
  }

  // Static exchange on the destination square. Recompute slider rays as
  // attackers disappear. This is a heuristic: a pinned attacker or an
  // intermediate check can completely change the actual outcome.
  private final int[] swap = new int[33];

  int exchange(Board b, int m) {
    int target = to(m), victim = b.at[from(m)] % 6, color = 1 - b.turn;
    long occupied = b.occ & ~bit(from(m));
    int n = 0;
    swap[0] = b.capture(m) ? VALUE[b.victim(m)] : 0;
    for (; ; ) {
      int i = color * 6;
      long pool = b.side[color] & occupied;
      long attackers =
          (PAWN[1 - color][target] & b.pieces[i])
              | (KNIGHT[target] & b.pieces[i + N])
              | (KING[target] & b.pieces[i + K])
              | (diagonal(target, occupied) & (b.pieces[i + B] | b.pieces[i + Q]))
              | (straight(target, occupied) & (b.pieces[i + R] | b.pieces[i + Q]));
      attackers &= pool;
      if (attackers == 0) break;
      int t = P;
      while ((attackers & b.pieces[i + t]) == 0) t++;
      long source = Long.lowestOneBit(attackers & b.pieces[i + t]);
      if (t == K && b.attacked(target, 1 - color, occupied & ~source) && n == 0) break;
      swap[n + 1] = VALUE[victim] - swap[n];
      n++;
      if (t == K) break;
      occupied ^= source;
      victim = t;
      color = 1 - color;
    }
    while (n > 0) {
      swap[n - 1] = Math.min(swap[n - 1], -swap[n]);
      n--;
    }
    return swap[0];
  }

  private int order(Board b, int move, int best, int ply) {
    if (move == best) return 2000000;
    int a = b.at[from(move)], type = a % 6;
    int gain = promo(move) == 0 ? 0 : VALUE[promo(move)] - 100;
    if (b.capture(move)) {
      int victim = VALUE[b.victim(move)];
      int score =
          1000000
              + victim * 12
              - VALUE[type]
              + gain
              + captures[(64 * a + to(move)) * 6 + b.victim(move)];
      if (gain == 0 && victim < VALUE[type] && exchange(b, move) < 0) score -= 1050000;
      return score;
    }
    if (gain > 0) return 900000 + gain;
    if (move == killers[ply][0]) return 60000;
    if (move == killers[ply][1]) return 50000;
    if (previous[ply] != 0 && counter[previous[ply] - 1] == move) return 40000;
    return quietScore(ply, 64 * a + to(move));
  }

  private int generate(int p, int best, boolean captures) {
    int n = pos[p].generate(moves[p], captures);
    for (int i = 0; i < n; i++) scores[p][i] = order(pos[p], moves[p][i], best, p);
    return n;
  }

  private int pick(int ply, int i, int n) {
    int[] list = moves[ply], rank = scores[ply];
    int k = i;
    for (int j = i + 1; j < n; j++) if (rank[j] > rank[k]) k = j;
    int m = list[k];
    list[k] = list[i];
    list[i] = m;
    rank[k] = rank[i];
    return m;
  }

  private void record(Board b, int ply, int m, int depth, int i) {
    if (previous[ply] != 0) counter[previous[ply] - 1] = m;
    if (killers[ply][0] != m) {
      killers[ply][1] = killers[ply][0];
      killers[ply][0] = m;
    }
    int bonus = Math.min(2048, depth * depth * 16);
    for (int j = 0; j <= i; j++) {
      int t = moves[ply][j];
      if (!b.capture(t) && promo(t) == 0) {
        int slot = b.at[from(t)] * 64 + to(t);
        int change = t == m ? bonus : -bonus / 2;
        if (previous[ply] != 0) learn(replies, previous[ply] * 768 + slot, change);
        if (ply > 1 && previous[ply - 1] != 0)
          learn(replies, previous[ply - 1] * 768 + slot, change / 2);
        history[slot] += (t == m ? bonus : -bonus / 2) - history[slot] * bonus / 16384;
      }
    }
  }

  private int search(int p, int depth, int alpha, int beta, boolean allowNull, int floor) {
    tick(p);
    Board b = pos[p], child = pos[p + 1];
    path[rootIndex + p] = b.key;
    boolean check = b.check();
    if (b.clock >= 100) return check && !b.hasMove(moves[p], child) ? p - MATE : 0;
    if (b.dead() || repeated(p, floor)) return 0;
    if (p >= LIMIT) return cached(p);
    alpha = Math.max(alpha, p - MATE);
    beta = Math.min(beta, MATE - p - 1);
    if (alpha >= beta) return alpha;
    if (check && depth > 0 && p < 48) depth++;
    boolean quietSearch = depth <= 0;
    if (quietSearch && Kpk.eligible(b)) return Kpk.horizon(b);
    boolean wide = beta > alpha + 1;
    int initial = alpha;
    // Separate positions near the fifty-move boundary.
    long key = b.key ^ (b.clock > 75 ? 0x6a09e667f3bcc909L * b.clock : 0);
    int index = (int) key & mask;
    boolean found = flags[index] != 0 && keys[index] == key;
    int hash = found ? hashMoves[index] : 0;
    if (found && !wide && depths[index] >= Math.max(0, depth)) {
      int v = values[index];
      v = v >= WIN ? v - p : v <= -WIN ? v + p : v;
      if (flags[index] == EXACT || (flags[index] == LOWER ? v >= beta : v <= alpha)) return v;
    }
    int best = -INF, choice = 0, staticEval = 0;
    estimates[p] = -INF;
    boolean improving = false;
    if (!check) {
      staticEval = cached(p);
      estimates[p] = staticEval;
      improving = p >= 3 && estimates[p - 2] != -INF && staticEval > estimates[p - 2];
      // Only use a bound that tightens the static score in its valid direction.
      // Mate values are adjusted by ply and must never act as an evaluation.
      if (found
          && Math.abs(values[index]) < WIN
          && (flags[index] == EXACT
              || (flags[index] == LOWER ? values[index] > staticEval : values[index] < staticEval)))
        staticEval = values[index];
      if (quietSearch) {
        // Stalemate has no stand-pat score. Check it even at the horizon.
        if (!b.hasMove(moves[p], child)) return 0;
        best = staticEval;
        if (best >= beta) return best;
        alpha = Math.max(alpha, best);
      } else if (!wide
          && Math.abs(beta) < WIN
          && count(b.side[b.turn] & ~b.pieces[6 * b.turn]) > 1) {
        if (depth <= 5
            && staticEval - (improving ? 60 : 78) * depth >= beta
            && b.hasMove(moves[p], child)) return staticEval;
        if (allowNull
            && count(b.occ) > 7
            && depth >= 3
            && staticEval >= beta
            && b.hasMove(moves[p], child)) {
          child.pass(b);
          previous[p + 1] = 0;
          int v =
              -search(
                  p + 1,
                  depth - 3 - depth / 4 - Math.min(2, (staticEval - beta) / 200),
                  -beta,
                  -beta + 1,
                  false,
                  rootIndex + p + 1);
          if (v >= beta) return v >= WIN ? beta : v;
        }
      }
    }
    if (!wide && depth >= 5 && hash == 0 && !check && count(b.occ) > 7) depth--;
    int n = generate(p, hash, quietSearch && !check), legal = 0, quietCount = 0;
    boolean sparse = count(b.occ) <= 7;
    for (int i = 0; i < n; i++) {
      int m = pick(p, i, n);
      previous[p + 1] = 1 + b.at[from(m)] * 64 + to(m);
      if (!child.make(b, m)) continue;
      legal++;
      boolean quiet = !b.capture(m) && promo(m) == 0;
      if (quiet) quietCount++;
      boolean givesCheck = child.check();
      // Protect pawn races and forcing threats one step from promotion.
      boolean advanced = b.at[from(m)] % 6 == P && (to(m) ^ (56 * b.turn)) >= 40;
      if (quietSearch
          && !check
          && !givesCheck
          && promo(m) == 0
          && staticEval + VALUE[b.victim(m)] + 170 < alpha
          && count(b.occ) > 6) continue;
      // Keep checks and promotions. In a narrow window a losing capture
      // that does not recover its cost is unlikely to raise alpha.
      if (!wide
          && !check
          && !sparse
          && !givesCheck
          && !quiet
          && promo(m) == 0
          && depth <= 2
          && (quietSearch || best > -WIN)
          && VALUE[b.victim(m)] < VALUE[b.at[from(m)] % 6]
          && exchange(b, m) < (quietSearch ? -50 : -110 * depth)) continue;
      // Reduce the tail of quiet move lists only in narrow windows.
      // Never discard an evasion, a check, a promotion race or the first move.
      if (!wide
          && !quietSearch
          && !check
          && !sparse
          && !advanced
          && quiet
          && !givesCheck
          && depth <= 4
          && best > -WIN
          && quietCount > (improving ? 4 + depth * depth : 3 + depth * depth / 2)) continue;
      if (!wide
          && !sparse
          && !quietSearch
          && quiet
          && !advanced
          && !check
          && !givesCheck
          && legal > 3
          && depth <= 2
          && staticEval + 95 * depth < alpha
          && best > -WIN) continue;
      // Quiet exchange pruning only after viable alternatives, with checks,
      // pawn races and sparse endgames protected.
      if (!wide
          && !check
          && !quietSearch
          && !givesCheck
          && quiet
          && !advanced
          && !sparse
          && legal > 2
          && best > -WIN
          && depth <= 5
          && exchange(b, m) < -55 * depth) continue;
      int v;
      if (legal == 1 || quietSearch) v = -search(p + 1, depth - 1, -beta, -alpha, true, floor);
      else {
        int reduction = 0;
        if (!check
            && quiet
            && !advanced
            && !givesCheck
            && depth >= 3
            && legal >= 3
            && m != killers[p][0]) {
          reduction = REDUCE[Math.min(depth, LIMIT)][legal];
          int h = quietScore(p, previous[p + 1] - 1);
          if (wide) reduction--;
          if (h > 3400) reduction--;
          if (h < -2300 && !improving) reduction++;

          reduction = Math.max(0, Math.min(depth - 2, reduction));
        }
        v = -search(p + 1, depth - 1 - reduction, -alpha - 1, -alpha, true, floor);
        if (v > alpha && reduction > 0)
          v = -search(p + 1, depth - 1, -alpha - 1, -alpha, true, floor);
        if (v > alpha && v < beta) v = -search(p + 1, depth - 1, -beta, -alpha, true, floor);
      }
      if (v > best) {
        best = v;
        choice = m;
      }
      if (v > alpha) {
        alpha = v;
        savePV(p, m);
        if (v >= beta) {
          if (quiet && !quietSearch) record(b, p, m, depth, i);
          if (!quietSearch && b.capture(m)) {
            int reward = Math.min(1200, depth * depth * 24);
            for (int j = 0; j <= i; j++) {
              int t = moves[p][j];
              if (b.capture(t))
                learn(
                    captures,
                    (b.at[from(t)] * 64 + to(t)) * 6 + b.victim(t),
                    m == t ? reward : -reward / 2);
            }
          }
          break;
        }
      }
    }
    if (legal == 0 && (!quietSearch || check)) return check ? p - MATE : 0;
    if (!found || depth >= depths[index] - 2 || wide && !quietSearch) {
      keys[index] = key;
      hashMoves[index] = choice;
      values[index] = best >= WIN ? best + p : best <= -WIN ? best - p : best;
      depths[index] = (byte) Math.max(0, depth);
      flags[index] = best <= initial ? UPPER : best >= beta ? LOWER : EXACT;
    }
    return best;
  }

  interface Listener {
    void send(String line);
  }

  static final class Result {
    int depth, score, move;
    String text = "";
  }

  String format(int depth, int rank, int v, String variation) {
    long elapsed = Math.max(1, System.currentTimeMillis() - start);
    String score =
        Math.abs(v) >= WIN
            ? "mate " + ((v > 0 ? 1 : -1) * ((MATE - Math.abs(v) + 1) / 2))
            : "cp " + v;
    String line =
        "info depth "
            + depth
            + " seldepth "
            + selDepth
            + " multipv "
            + rank
            + " score "
            + score
            + " nodes "
            + nodes
            + " time "
            + elapsed
            + " nps "
            + (nodes * 1000 / elapsed)
            + " pv";
    return line + variation;
  }

  // Rank every legal move by the solved outcome and promotion distance.
  // Continue the line until promotion, capture, repetition or requested depth.
  private Result solved(int[] root, int count, int multi, int depth, Listener listener) {
    Result out = new Result();
    int[] values = new int[count];
    for (int i = 0; i < count; i++) {
      pos[1].make(pos[0], root[i]);
      values[i] = Kpk.value(pos[0], root[i], pos[1], pos[2], moves[1]);
      nodes++;
    }
    for (int rank = 0; rank < multi; rank++) {
      for (int j = rank + 1; j < count; j++)
        if (values[j] > values[rank]) {
          int t = values[j];
          values[j] = values[rank];
          values[rank] = t;
          t = root[j];
          root[j] = root[rank];
          root[rank] = t;
        }
      int m = root[rank];
      StringBuilder line = new StringBuilder();
      for (int p = 1; p <= Math.min(39, depth); p++) {
        line.append(' ').append(uci(m));
        Board b = pos[p];
        b.make(pos[p - 1], m);
        path[rootIndex + p] = b.key;
        selDepth = Math.max(selDepth, p);
        if (!Kpk.eligible(b) || repeated(p, 0) || b.clock > 61 || p == depth) break;
        int n = b.generate(moves[p], false), best = -INF;
        m = 0;
        for (int j = 0; j < n; j++) {
          int move = moves[p][j];
          if (!pos[p + 1].make(b, move)) continue;
          nodes++;
          int val = Kpk.value(b, move, pos[p + 1], pos[p + 2], moves[p + 1]);
          if (val > best) {
            m = move;
            best = val;
          }
        }
        if (m == 0) break;
      }
      out.text += (rank == 0 ? "" : "\n") + format(1, rank + 1, values[rank], line.toString());
    }
    out.depth = 1;
    out.move = root[0];
    out.score = values[0];
    if (listener != null) listener.send(out.text);
    return out;
  }

  // A long sequence of captures can exhaust a small analysis budget before
  // the first *complete* MultiPV batch. Never mix partial search bounds with
  // static estimates. Label a one-move snapshot explicitly as depth zero.
  private Result snapshot(int[] root, int count, int multi, Listener listener) {
    Result out = new Result();
    int[] values = new int[count];
    Board child = pos[1];
    for (int i = 0; i < count; i++) {
      int move = root[i];
      child.make(pos[0], move);
      path[rootIndex + 1] = child.key;
      int score;
      if (!child.hasMove(moves[1], pos[2])) score = child.check() ? MATE - 1 : 0;
      else if (child.dead() || child.clock >= 100 || repeated(1, 0)) score = 0;
      else score = -cached(1);
      int slot = i;
      while (slot > 0 && values[slot - 1] < score) {
        root[slot] = root[slot - 1];
        values[slot] = values[slot - 1];
        slot--;
      }
      root[slot] = move;
      values[slot] = score;
    }
    out.score = values[0];
    out.move = root[0];
    for (int i = 0; i < multi; i++)
      out.text += (i == 0 ? "" : "\n") + format(0, i + 1, values[i], " " + uci(root[i]));
    if (listener != null) listener.send(out.text);
    return out;
  }

  // Re-search the root once per rank, excluding all previous winners.
  // Commit the batch only if every requested line finished at this depth.
  Result go(int maxDepth, long millis, long budget, int multi, Listener listener) {
    return go(maxDepth, millis, budget, multi, listener, false);
  }

  Result go(int maxDepth, long millis, long budget, int multi, Listener listener, boolean ownBook) {
    start = System.currentTimeMillis();
    deadline = start + millis;
    nodeLimit = budget;
    nodes = 0;
    selDepth = 0;
    Board b = pos[0];
    Result result = new Result();
    int[] root = new int[MAX_MOVES];
    int n = generate(0, 0, false), count = 0;
    for (int i = 0; i < n; i++) {
      int m = pick(0, i, n);
      if (pos[1].make(b, m)) root[count++] = m;
    }
    if (count == 0) return result;
    // A selected book move is still searched so the returned score and line
    // are genuine. Never restrict analysis, or an already repeated position.
    if (ownBook && multi == 1 && count > 1) {
      int chosen = Book.pick(b, Math.random());
      for (int i = rootIndex - 4; i >= 0; i -= 2) if (path[i] == b.key) chosen = 0;
      for (int i = 0; i < count; i++)
        if (root[i] == chosen) {
          root[0] = chosen;
          count = 1;
          deadline = Math.min(deadline, start + 250);
          break;
        }
    }
    result.move = root[0];
    boolean analysis = multi > 1;
    multi = Math.min(multi, count);
    if (Kpk.eligible(b) && b.clock <= 61 && Kpk.distance(b) >= 0)
      return solved(root, count, multi, maxDepth, listener);
    try {
      for (int d = 1; d <= maxDepth; d++) {
        Result iteration = new Result();
        iteration.depth = d;
        String[] variations = new String[multi];
        int[] results = new int[multi];
        for (int rank = 0; rank < multi; rank++) {
          int best = -INF, idx = rank;
          String line = "";
          for (int i = rank; i < count; i++) {
            int m = root[i];
            pos[1].make(b, m);
            previous[1] = 1 + b.at[from(m)] * 64 + to(m);
            int v;
            if (i == rank) {
              // A narrow first search saves work in stable positions. Widen both
              // bounds on failure and never commit a bound as an exact score.
              int width = d >= 5 && rank == 0 && Math.abs(result.score) < WIN ? 32 : INF;
              for (; ; ) {
                int lo = width == INF ? -INF : Math.max(-INF, result.score - width);
                int hi = width == INF ? INF : Math.min(INF, result.score + width);
                v = -search(1, d - 1, -hi, -lo, true, 0);
                if (v > lo && v < hi) break;
                width = width >= 256 ? INF : width * 3;
              }
            } else {
              boolean reduce =
                  d >= 7
                      && i >= rank + 5
                      && !b.check()
                      && !b.capture(m)
                      && promo(m) == 0
                      && !pos[1].check()
                      && b.at[from(m)] % 6 != P;
              v = -search(1, d - 1 - (reduce ? 1 : 0), -best - 1, -best, true, 0);
              if (reduce && v > best) v = -search(1, d - 1, -best - 1, -best, true, 0);
            }
            if (i > rank && v > best) v = -search(1, d - 1, -INF, -best, true, 0);
            if (v > best) {
              best = v;
              idx = i;
              savePV(0, m);
              StringBuilder variation = new StringBuilder();
              for (int j = 0; j < lengths[0]; j++) variation.append(' ').append(uci(pv[0][j]));
              line = variation.toString();
            }
          }
          int chosen = root[idx];
          root[idx] = root[rank];
          root[rank] = chosen;
          // Reductions and hash moves can change estimates between passes.
          int slot = rank;
          while (slot > 0 && best > results[slot - 1]) {
            results[slot] = results[slot - 1];
            variations[slot] = variations[slot - 1];
            root[slot] = root[slot - 1];
            slot--;
          }
          results[slot] = best;
          variations[slot] = line;
          root[slot] = chosen;
        }
        iteration.move = root[0];
        iteration.score = results[0];
        for (int i = 0; i < multi; i++)
          iteration.text += (i == 0 ? "" : "\n") + format(d, i + 1, results[i], variations[i]);
        result = iteration;
        if (listener != null) listener.send(result.text);
        if (stopped
            || System.currentTimeMillis() >= deadline
            || Math.abs(result.score) >= WIN && multi == 1) break;
      }
    } catch (Halt interrupted) {
      if (analysis && result.depth == 0) return snapshot(root, count, multi, listener);
    }
    return result;
  }
}
