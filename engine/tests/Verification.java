package simplefish;

import static simplefish.Board.*;

import java.io.BufferedReader;
import java.io.InputStreamReader;

public class Verification {
  static void require(boolean condition, String message) {
    if (!condition) throw new AssertionError(message);
  }

  static void identity(Board b) {
    long signature = b.stateKey();
    long empty = -1L;
    for (int s = 0; s < 64; s++)
      if (b.at[s] != EMPTY) {
        int p = b.at[s];
        signature ^= Z[64 * p + s];
        require((b.pieces[p] & b.side[p / 6] & bit(s)) != 0, "Wrong piece mask");
        empty ^= bit(s);
      }
    require(signature == b.key && empty == ~b.occ, "Incremental state mismatch");
  }

  static void invariants() {
    Search e = new Search(15);
    Board swap = new Board("k7/8/2p5/3p4/8/8/8/3Q3K w - - 0 1");
    require(e.exchange(swap, swap.legalMove("d1d5")) == -870, "Queen for pawn");
    Board rook = new Board("3r3k/8/8/3p4/8/8/3R4/3R3K w - - 0 1");
    require(e.exchange(rook, rook.legalMove("d2d5")) == 100, "Hidden second rook");
    Board race = new Board("8/8/8/P2k4/8/8/8/7K w - - 0 1");
    int[] first = new int[6], second = new int[6];
    Evaluation.evaluate(race, first);
    race.turn = 1;
    Evaluation.evaluate(race, second);
    require(first[4] > second[4], "Defender can enter the square only with the move");
    e.position(START, "g1f3 g8f6 f3g1 f6g8");
    require(!e.repeated(0, 0), "Two occurrences are not three");
    e.position(START, "g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8");
    require(e.repeated(0, 0), "Missing repetition");
    Board pinned = new Board("4r2k/8/8/3pP3/8/8/8/4K3 w - d6 0 1");
    require(pinned.ep == -1, "Illegal en passant changes key");
    require(pinned.key == new Board("4r2k/8/8/3pP3/8/8/8/4K3 w - - 0 1").key, "Incorrect EP hash");
    require(new Board("7k/8/8/3pP3/8/8/8/4K3 w - d6 0 1").ep >= 0, "Legal en passant dropped");
    require(new Board("8/8/8/2k5/8/4B3/4K3/8 w - - 0 1").dead(), "KB v K");
    require(!new Board("8/8/8/2k5/8/4BN2/4K3/8 w - - 0 1").dead(), "KBN v K");
    e.position("7k/8/8/8/8/8/4R3/4K3 w - - 99 1", "");
    require(e.go(4, 1000, 50000, 1, null).score == 0, "Fifty move rule");
    e.position("7k/8/5KQ1/8/8/8/8/8 w - - 99 1", "");
    require(e.go(3, 1000, 50000, 1, null).score == Search.MATE - 1, "Checkmate takes priority");
    e.position(START, "");
    e.reset();
    require(e.go(5, 5000, 500000, 3, null).depth == 5, "Incomplete depth");
    e.reset();
    require(e.go(12, 5000, 2500, 3, null).depth < 12, "Node limit ignored");
  }

  public static void main(String[] args) throws Exception {
    invariants();
    BufferedReader in = new BufferedReader(new InputStreamReader(System.in));
    int[] list = new int[MAX_MOVES];
    Board child = new Board();
    for (String fen; (fen = in.readLine()) != null; ) {
      Board board = new Board(fen);
      int n = board.generate(list, false);
      StringBuilder response = new StringBuilder();
      for (int j = 0; j < n; j++) {
        if (!child.make(board, list[j])) continue;
        identity(child);
        response.append(uci(list[j])).append(" ");
      }
      require(board.hasMove(list, child) == (response.length() > 0), "Move availability: " + fen);
      int[] terms = new int[6];
      int score = Evaluation.evaluate(board, terms);
      require(
          score == 12 + (board.turn == 0 ? 1 : -1) * java.util.Arrays.stream(terms).sum(),
          "Score reconstruction");
      System.out.println(response.toString().trim());
    }
  }
}
