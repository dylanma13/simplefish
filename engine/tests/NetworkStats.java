package simplefish;

import static simplefish.Board.*;

import java.io.*;
import java.nio.*;
import java.nio.file.*;
import java.util.*;

/**
 * Score quantized inference on validation and a later, untouched archive segment. Separately check
 * puzzle-root overlap with the actual training cut. Arguments: data trainShards holdoutShards
 * puzzles.csv blocked.fen [network [percent]]
 */
public final class NetworkStats {
  static final class Group {
    long positions, close;
    final long[] errors = new long[3], near = new long[3], mean = new long[3];
    final double[] mse = new double[3];

    static double p(int v) {
      return 1 / (1 + Math.exp(-.0055 * v));
    }

    void record(int target, int[] scores) {
      positions++;
      if (Math.abs(target) <= 250) close++;
      for (int i = 0; i < 3; i++) {
        int delta = scores[i] - target;
        errors[i] += Math.abs(delta);
        if (Math.abs(target) <= 250) near[i] += Math.abs(delta);
        mean[i] += delta;
        double d = p(scores[i]) - p(target);
        mse[i] += d * d;
      }
    }

    void print(String group) {
      String[] label = {"classic", "quantized", "deployed"};
      for (int i = 0; i < 3; i++)
        System.out.printf(
            Locale.ROOT,
            "%s,%s,%d,%d,%.4f,%.4f,%.4f,%.7f%n",
            group,
            label[i],
            positions,
            close,
            (double) errors[i] / positions,
            (double) near[i] / close,
            (double) mean[i] / positions,
            mse[i] / positions);
    }
  }

  static long identity(ByteBuffer b, int offset) {
    long x = 0, y = 0, z = 0, w = 0;
    int i = 0;
    for (long u = b.getLong(offset); u != 0; u &= u - 1) {
      int piece = (b.get(offset + 8 + i / 2) >>> ((i & 1) * 4)) & 15;
      int s = first(u), p = piece * 64, q = ((piece + 6) % 12) * 64;
      x ^= Z[p + s];
      y ^= Z[p + (s ^ 7)];
      z ^= Z[q + (s ^ 56)];
      w ^= Z[q + (s ^ 63)];
      i++;
    }
    return Math.min(Math.min(x, y), Math.min(z, w));
  }

  static void assess(String set, List<Path> files, Neural net, boolean validation)
      throws IOException {
    Group[] groups = {new Group(), new Group(), new Group(), new Group(), new Group()};
    String[] bins = {"all", "4–9", "10–17", "18–25", "26–32"};
    Board[] pos = new Board[1];
    for (Path file : files) {
      ByteBuffer data = ByteBuffer.wrap(Files.readAllBytes(file)).order(ByteOrder.LITTLE_ENDIAN);
      while (data.hasRemaining()) {
        int offset = data.position();
        int target = data.getShort(offset + 24), classic = data.getShort(offset + 26);
        Board b = pos[0] = NetworkCheck.read(data);
        long key = identity(data, offset);
        if (key != Dataset.identity(b) || (((key >>> 19) % 50 == 0) != validation))
          throw new AssertionError("Problem with data split");
        if (Evaluation.evaluate(b, null) != classic)
          throw new AssertionError("Classical evaluator drift");
        int[] scores = {classic, net.full(b), net.score(pos, 0)};
        groups[0].record(target, scores);
        groups[1 + Math.min(3, (count(b.occ) - 2) / 8)].record(target, scores);
      }
    }
    for (int i = 0; i < groups.length; i++) groups[i].print(set + "-" + bins[i]);
  }

  public static void main(String[] args) throws Exception {
    Path dir = Path.of(args[0]);
    int n = Integer.parseInt(args[1]), tail = Integer.parseInt(args[2]);
    List<Path> train, valid;
    try (var stream = Files.list(dir)) {
      var files = stream.sorted().filter(f -> f.toString().endsWith(".bin")).toList();
      train = files.stream().filter(f -> f.getFileName().toString().startsWith("train-")).toList();
      valid = files.stream().filter(f -> f.getFileName().toString().startsWith("valid-")).toList();
    }
    if (n < 1 || tail < 0 || train.size() < n + tail)
      throw new IOException("Missing requested shards");
    Neural net =
        new Neural(
            args.length > 5
                ? new Neural.Model(Files.readAllBytes(Path.of(args[5])))
                : Neural.BUILTIN,
            args.length > 6 ? Integer.parseInt(args[6]) : Neural.DEFAULT_PERCENT,
            1);
    Set<Long> excluded = new HashSet<>();
    for (String fen : Files.readAllLines(Path.of(args[4])))
      if (!fen.isBlank()) excluded.add(Dataset.identity(new Board(fen)));
    Map<Long, String> puzzles = new HashMap<>();
    Search probe = new Search(10);
    for (String row : Files.readAllLines(Path.of(args[3]))) {
      String[] cols = row.split(",");
      if (cols[0].equals("split")) continue;
      probe.position(cols[3], cols[4].split(" ")[0]);
      puzzles.put(Dataset.identity(probe.pos[0]), cols[0] + " " + cols[1]);
    }
    int matches = 0;
    long rows = 0;
    for (Path f : train.subList(0, n)) {
      ByteBuffer b = ByteBuffer.wrap(Files.readAllBytes(f)).order(ByteOrder.LITTLE_ENDIAN);
      for (int i = 0; i < b.capacity(); i += 32) {
        long key = identity(b, i);
        if ((key >>> 19) % 50 == 0 || excluded.contains(key))
          throw new AssertionError("Excluded position in training data");
        if (puzzles.containsKey(key)) {
          System.err.println("Overlap " + puzzles.get(key));
          matches++;
        }
        rows++;
      }
    }
    System.err.println(
        rows + " training records checked. Blocked matches 0. Puzzle-root overlaps " + matches);
    System.out.println("set,model,positions,closePositions,maeCp,closeMaeCp,biasCp,probabilityMse");
    assess("validation", valid, net, true);
    if (tail > 0) assess("unseen", train.subList(n, n + tail), net, false);
  }
}
