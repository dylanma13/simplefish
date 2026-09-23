package simplefish;

import static simplefish.Board.*;

import java.io.*;
import java.nio.file.*;
import java.util.*;

/**
 * One independent first-solution search per puzzle. The first UCI move in the Lichess record
 * belongs to the opponent. No future moves reach Search.
 */
public class Puzzles {
  public static void main(String[] args) throws Exception {
    long limit = Long.parseLong(args[0]);
    String split = args[1];
    Search engine = new Search(19);
    if (args.length > 2)
      engine.configure(
          args.length > 3 ? new Neural.Model(Files.readAllBytes(Path.of(args[3]))) : Neural.BUILTIN,
          Integer.parseInt(args[2]));
    Set<Long> diagrams = new HashSet<>();
    int[] counts = new int[14], hits = new int[14];
    int positions = 0, solved = 0;
    long elapsed = System.nanoTime();
    System.out.println("id,rating,expected,actual,hit,depth,score,nodes");
    BufferedReader input = new BufferedReader(new InputStreamReader(System.in));
    input.readLine();
    for (String line; (line = input.readLine()) != null; ) {
      String[] data = line.split(",");
      if (!split.equals("all") && !split.equals(data[0])) continue;
      String[] moves = data[4].split(" ");
      engine.position(data[3], moves[0]);
      engine.reset();
      Board root = engine.pos[0];
      if (!diagrams.add(root.key)) throw new AssertionError("Duplicate puzzle root " + data[1]);
      Search.Result result = engine.go(64, 60000, limit, 1, null);
      String actual = uci(result.move);
      boolean hit = actual.equals(moves[1]);
      int bucket = Integer.parseInt(data[2]) / 200;
      positions++;
      counts[bucket]++;
      if (hit) {
        solved++;
        hits[bucket]++;
      }
      System.out.printf(
          "%s,%s,%s,%s,%d,%d,%d,%d%n",
          data[1],
          data[2],
          moves[1],
          actual,
          hit ? 1 : 0,
          result.depth,
          result.score,
          engine.nodes);
      // Check full solution legality after the search has finished.
      engine.position(data[3], data[4]);
    }
    System.err.printf(
        Locale.ROOT,
        "%s %d/%d first moves at %d nodes (%.1fs)%n",
        split,
        solved,
        positions,
        limit,
        (System.nanoTime() - elapsed) / 1e9);
    for (int i = 8; i <= 13; i++)
      System.err.printf("%d-%d %d/%d%n", i * 200, i * 200 + 199, hits[i], counts[i]);
  }
}
