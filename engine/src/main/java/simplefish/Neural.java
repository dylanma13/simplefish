package simplefish;

import static simplefish.Board.*;

import java.util.Arrays;
import java.util.Base64;

/**
 * Integer NNUE. Both perspectives share a piece-square transformer. Each perspective normalizes its
 * own king to the right half of the board. The two squared clipped activations feed one of four
 * material-count heads. Model parameters are immutable. Accumulators belong to a single search.
 */
final class Neural {
  static final int DEFAULT_PERCENT = 80;
  static final int[] MATERIAL = {100, 320, 335, 510, 950, 0, -100, -320, -335, -510, -950, 0};

  static final class Model {
    final int hidden, buckets, skip;
    final int[][] input, output;
    final int[] bias, offset;

    private static int word(byte[] data, int n) {
      int i = 4 * n;
      return (data[i] & 255)
          | ((data[i + 1] & 255) << 8)
          | ((data[i + 2] & 255) << 16)
          | (data[i + 3] << 24);
    }

    private static int[] vector(byte[] data, int from, int n, int bound) {
      int[] values = new int[n];
      for (int i = 0; i < n; i++) {
        int j = 32 + (from + i) * 2;
        values[i] = (data[j] & 255) | (data[j + 1] << 8);
        if (Math.abs(values[i]) > bound)
          throw new IllegalArgumentException("Network weight outside range");
      }
      return values;
    }

    Model(byte[] data) {
      if (data.length < 32
          || word(data, 0) != 0x314e4653
          || (word(data, 7) & 255) != 1
          || (word(data, 7) >>> 8) > 100)
        throw new IllegalArgumentException("Unknown SimpleFish network");
      skip = word(data, 7) >>> 8;
      hidden = word(data, 1);
      buckets = word(data, 2);
      int rows = 768 * buckets;
      int n = (rows + 9) * hidden + 4;
      if (hidden < 16
          || hidden > 256
          || hidden % 16 != 0
          || (buckets != 1 && buckets != 4)
          || word(data, 3) != 4
          || n != word(data, 6)
          || data.length != 32 + 2 * n)
        throw new IllegalArgumentException("Invalid network dimensions");
      input = new int[rows][];
      for (int i = 0; i < rows; i++) input[i] = vector(data, i * hidden, hidden, 768);
      bias = vector(data, rows * hidden, hidden, 768);
      output = new int[4][];
      for (int i = 0; i < 4; i++)
        output[i] = vector(data, (rows + 1 + 2 * i) * hidden, 2 * hidden, 1536);
      offset = vector(data, n - 4, 4, 600);
    }
  }

  static final Model BUILTIN =
      new Model(Base64.getDecoder().decode(String.join("", NetworkData.DATA)));

  static final class State {
    final int[][] acc;
    final int[] context = new int[2];
    int material;
    long key;
    boolean ready;

    State(int width) {
      acc = new int[2][width];
    }
  }

  private final Model net;
  private final State[] stack;
  final int percent;

  Neural(Model net, int percent, int plies) {
    this.net = net;
    if (percent < 0 || percent > 100)
      throw new IllegalArgumentException("Invalid NNUE contribution");
    this.percent = percent;
    stack = new State[plies];
    for (int i = 0; i < plies; i++) stack[i] = new State(net.hidden);
  }

  private int context(Board b, int side) {
    int square = first(b.pieces[side * 6 + K]) ^ (side * 56);
    int mirror = (square & 4) == 0 ? 7 : 0;
    int bucket =
        net.buckets == 1 ? 0 : ((square >= 16 ? 2 : 0) + ((square ^ mirror) % 8 >= 6 ? 1 : 0));
    return (bucket << 6) | (side * 56 ^ mirror);
  }

  private int[] row(int context, int piece, int square) {
    int relative = (context & 56) == 0 ? piece : (piece < 6 ? piece + 6 : piece - 6);
    return net.input[(context >>> 6) * 768 + relative * 64 + ((context ^ square) & 63)];
  }

  private void refresh(Board board, State s, int side) {
    int c = s.context[side] = context(board, side);
    int[] acc = s.acc[side];
    System.arraycopy(net.bias, 0, acc, 0, acc.length);
    for (long u = board.occ; u != 0; u &= u - 1) {
      int sq = first(u);
      int[] w = row(c, board.at[sq], sq);
      for (int h = 0; h < acc.length; h++) acc[h] += w[h];
    }
  }

  private void rebuild(Board b, State s) {
    s.material = 0;
    for (long u = b.occ; u != 0; u &= u - 1) s.material += MATERIAL[b.at[first(u)]];
    refresh(b, s, 0);
    refresh(b, s, 1);
    s.key = b.key;
    s.ready = true;
  }

  // No array copies for ordinary moves. When the king crosses a feature
  // boundary, only its own perspective needs a fresh sum.
  private void advance(Board before, Board b, State parent, State child) {
    int m = b.lastMove;
    int from = from(m), to = to(m);
    int victimSquare = (m & EP) != 0 ? to ^ 8 : to;
    int removed = m == 0 ? EMPTY : before.at[victimSquare];
    child.material = parent.material;
    if (m != 0) child.material += MATERIAL[b.at[to]] - MATERIAL[before.at[from]];
    if (removed != EMPTY) child.material -= MATERIAL[removed];
    for (int side = 0; side < 2; side++) {
      int c = child.context[side] = parent.context[side];
      int[] src = parent.acc[side], dest = child.acc[side];
      if (m == 0) {
        System.arraycopy(src, 0, dest, 0, src.length);
        continue;
      }
      if (before.at[from] == side * 6 + K && context(b, side) != c) {
        refresh(b, child, side);
        continue;
      }
      int[] out = row(c, before.at[from], from), in = row(c, b.at[to], to);
      if (removed != EMPTY) {
        int[] take = row(c, removed, victimSquare);
        for (int i = 0; i < dest.length; i++) dest[i] = src[i] - out[i] + in[i] - take[i];
      } else if ((m & CASTLE) != 0) {
        int rook = before.turn * 6 + R;
        int[] leave = row(c, rook, from + (to > from ? 3 : -4)),
            arrive = row(c, rook, (from + to) / 2);
        for (int i = 0; i < dest.length; i++)
          dest[i] = src[i] - out[i] + in[i] - leave[i] + arrive[i];
      } else {
        for (int i = 0; i < dest.length; i++) dest[i] = src[i] - out[i] + in[i];
      }
    }
    child.key = b.key;
    child.ready = true;
  }

  State ensure(Board[] pos, int ply) {
    State s = stack[ply];
    if (!s.ready || s.key != pos[ply].key) {
      if (ply == 0) rebuild(pos[0], s);
      else advance(pos[ply - 1], pos[ply], ensure(pos, ply - 1), s);
    }
    return s;
  }

  // Q9 inputs and Q10 output weights. Squaring and right-shifting by
  // seven leaves Q11. The dot product fits a signed int even for H=256.
  private int predict(Board b, State state, int classic) {
    int head = Math.min(3, (count(b.occ) - 2) >>> 3);
    int[] weights = net.output[head], us = state.acc[b.turn], them = state.acc[1 - b.turn];
    int sum = 0, n = net.hidden;
    for (int i = 0; i < n; i++) {
      int x = Math.max(0, Math.min(512, us[i])), y = Math.max(0, Math.min(512, them[i]));
      sum += ((x * x + 64) >>> 7) * weights[i] + ((y * y + 64) >>> 7) * weights[n + i];
    }
    int material = b.turn == 0 ? state.material : -state.material;
    int prior = (classic - material) * net.skip / 100;
    return material + prior + net.offset[head] + (int) ((sum * 400L + (1L << 20)) >> 21);
  }

  int full(Board b) {
    return full(b, net.skip == 0 ? 0 : Evaluation.evaluate(b, null));
  }

  private int full(Board b, int classic) {
    State s = new State(net.hidden);
    rebuild(b, s);
    return predict(b, s, classic);
  }

  private int share(Board b) {
    // Keep the solved pawn endings and bare-king conversion logic intact.
    if (percent == 0 || count(b.occ) <= 3 || count(b.side[0]) == 1 || count(b.side[1]) == 1)
      return 0;
    return percent;
  }

  int score(Board[] pos, int ply) {
    Board b = pos[ply];
    int part = share(b);
    if (part == 0) return Evaluation.evaluate(b, null);
    int classic = part == 100 && net.skip == 0 ? 0 : Evaluation.evaluate(b, null);
    int value = predict(b, ensure(pos, ply), classic);
    return part == 100 ? value : (value * part + classic * (100 - part)) / 100;
  }

  // Expose the NNUE adjustment, not labels for individual neurons.
  int explain(Board b, int[] terms) {
    Arrays.fill(terms, 0);
    int classic = Evaluation.evaluate(b, terms), part = share(b);
    int score = part == 0 ? classic : (full(b, classic) * part + classic * (100 - part)) / 100;
    terms[6] = (score - classic) * (b.turn == 0 ? 1 : -1);
    return score;
  }
}
