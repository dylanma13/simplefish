package simplefish;

import java.util.*;

// Reference positions and counts from chessprogramming.org/Perft_Results.
public class Perft {
  static final Board[] stack = new Board[10];
  static final int[][] lists = new int[10][Board.MAX_MOVES];

  static {
    Arrays.setAll(stack, i -> new Board());
  }

  static long walk(Board b, int depth) {
    if (depth == 0) return 1;
    Board child = stack[depth];
    int[] moves = lists[depth];
    int n = b.generate(moves, false);
    long sum = 0;
    for (int i = 0; i < n; i++) if (child.make(b, moves[i])) sum += walk(child, depth - 1);
    return sum;
  }

  static void verify(String fen, int depth, long expected) {
    long start = System.nanoTime();
    long actual = walk(new Board(fen), depth);
    if (actual != expected)
      throw new AssertionError(
          fen + " depth " + depth + " expected " + expected + " got " + actual);
    System.out.printf(
        "depth %d %,d nodes (%.2f seconds)%n", depth, actual, (System.nanoTime() - start) * 1e-9);
  }

  public static void main(String[] args) {
    verify(Board.START, 5, 4865609);
    verify("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", 4, 4085603);
    verify("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", 5, 674624);
    verify("r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", 4, 422333);
    verify("rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", 4, 2103487);
    verify("r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10", 4, 3894594);
    if (args.length > 0) verify(Board.START, 6, 119060324);
  }
}
