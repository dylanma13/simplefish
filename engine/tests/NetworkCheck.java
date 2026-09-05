package simplefish;

import static simplefish.Board.*;
import static simplefish.Verification.require;

import java.io.*;
import java.nio.*;
import java.nio.file.*;
import java.util.*;

/** Compare all accumulator lanes against rebuilding on every visited diagram. */
public final class NetworkCheck {
  private final Neural model;
  private final Board[] path = new Board[192];
  private final Neural independent;
  private long checked = 0;

  NetworkCheck(Neural.Model m) {
    for (int i = 0; i < path.length; i++) path[i] = new Board();
    model = new Neural(m, Neural.DEFAULT_PERCENT, path.length);
    independent = new Neural(m, 100, 1);
  }

  private void check(int i) {
    Board b = path[i];
    Neural.State current = model.ensure(path, i), clean = independent.ensure(new Board[] {b}, 0);
    require(
        Arrays.deepEquals(current.acc, clean.acc), "Incremental transformer disagrees at ply " + i);
    require(current.material == clean.material, "Material update at ply " + i);
    require(Arrays.equals(current.context, clean.context), "King bucket at ply " + i);
    int[] terms = new int[7];
    int value = model.explain(b, terms);
    require(value == model.score(path, i), "Search and interface disagree");
    require(
        value == 12 + (b.turn == 0 ? 1 : -1) * Arrays.stream(terms).sum(),
        "NNUE adjustment reconstruction");
    checked++;
  }

  private void moves(String fen) {
    path[0] = new Board(fen);
    int[] list = new int[MAX_MOVES];
    int n = path[0].generate(list, false);
    check(0);
    for (int i = 0; i < n; i++) {
      if (path[1].make(path[0], list[i])) {
        check(1);
        if (!path[1].check()) {
          path[2].pass(path[1]);
          check(2);
        }
      }
    }
  }

  private void randomGames() {
    Random rng = new Random(1401);
    int[] list = new int[MAX_MOVES];
    for (int game = 0; game < 128; game++) {
      path[0] = new Board(START);
      int end = 0;
      for (int i = 1; i < path.length; i++) {
        Board previous = path[i - 1];
        boolean found = false;
        int n = previous.generate(list, false);
        while (n > 0) {
          int k = rng.nextInt(n), m = list[k];
          list[k] = list[--n];
          if (path[i].make(previous, m)) {
            found = true;
            break;
          }
        }
        if (!found) break;
        end = i;
        // Simulate a branch that skips evaluation at several nodes.
        if (i % 7 == 0) check(i);
      }
      for (int i = end; i >= 0; i--) check(i);
    }
  }

  // Read a compact dataset shard and emit raw Java predictions to compare
  // with the independently implemented floating point/quantized reference.
  private void predict(Path sample) throws IOException {
    ByteBuffer buf = ByteBuffer.wrap(Files.readAllBytes(sample)).order(ByteOrder.LITTLE_ENDIAN);
    while (buf.hasRemaining()) {
      System.out.println(model.full(read(buf)));
    }
  }

  static Board read(ByteBuffer buf) {
    int start = buf.position();
    long bits = buf.getLong();
    Board b = new Board();
    Arrays.fill(b.at, EMPTY);
    int i = 0;
    for (long u = bits; u != 0; u &= u - 1) {
      int p = buf.get(start + 8 + i / 2) >>> ((i & 1) * 4) & 15;
      b.add(p, first(u));
      i++;
    }
    b.turn = buf.get(start + 31) & 1;
    b.ep = -1;
    b.key ^= b.stateKey();
    buf.position(start + 32);
    return b;
  }

  public static void main(String[] args) throws IOException {
    Neural.Model m =
        args.length == 0 ? Neural.BUILTIN : new Neural.Model(Files.readAllBytes(Path.of(args[0])));
    NetworkCheck t = new NetworkCheck(m);
    if (args.length > 1) {
      t.predict(Path.of(args[1]));
      return;
    }
    t.moves("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
    t.moves("r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1");
    t.moves("7k/8/8/3pP3/8/8/8/4K3 w - d6 0 1");
    t.moves("4k3/8/8/8/3Pp3/8/8/7K b - d3 0 1");
    t.moves("r6k/1P6/8/8/8/8/8/6K1 w - - 0 1");
    t.moves("4k3/8/8/8/8/8/1p6/R5K1 b - - 0 1");
    t.moves("7k/8/8/8/8/8/3K4/1R6 w - - 0 1");
    t.randomGames();
    try {
      new Neural.Model(new byte[40]);
      throw new AssertionError("Malformed weights accepted");
    } catch (IllegalArgumentException expected) {
    }
    System.out.println(t.checked + " NNUE incremental, rebuild and score checks passed");
  }
}
