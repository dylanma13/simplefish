package simplefish;

import static simplefish.Board.*;

import java.io.*;
import java.nio.*;
import java.nio.file.*;
import java.util.*;

/**
 * Build compact, deduplicated training shards from the Lichess evaluation dump. No account IDs, PGN
 * metadata or human ratings are used. The board here uses SimpleFish's independent legal move
 * generator. Training never needs the UCI engine.
 */
public final class Dataset {
  static final String MARK = "\"pvs\":[{";
  static final String DEPTH = "\"depth\":";
  static final String NODES = "\"knodes\":";
  static final String PV = "\"line\":\"";
  static final int PER_SHARD = 250000;
  static final int[] MATERIAL = {100, 320, 335, 510, 950, 0};
  static final int[] moves = new int[MAX_MOVES];
  static final Board next = new Board(), test = new Board();
  static final Search see = new Search(10);
  static long read,
      weak,
      extreme,
      invalid,
      volatilePositions,
      excluded,
      repeated,
      advanced,
      totalDepth;
  static long[] seen;
  static long mask, capacity;
  static final Set<Long> blocked = new HashSet<>();
  static final ByteBuffer row = ByteBuffer.allocate(32).order(ByteOrder.LITTLE_ENDIAN);

  static class Shards implements AutoCloseable {
    final Path dir;
    final String kind;
    int count, shard;
    BufferedOutputStream stream;
    Path part;

    Shards(Path folder, String kind) {
      dir = folder;
      this.kind = kind;
    }

    void emit(byte[] data) throws IOException {
      if (stream == null) {
        part = dir.resolve(String.format(Locale.ROOT, "%s-%05d.part", kind, shard++));
        stream =
            new BufferedOutputStream(
                Files.newOutputStream(part, StandardOpenOption.CREATE_NEW), 1 << 20);
      }
      stream.write(data);
      if (++count % PER_SHARD == 0) close();
    }

    public void close() throws IOException {
      if (stream == null) return;
      stream.close();
      Files.move(part, dir.resolve(part.getFileName().toString().replace(".part", ".bin")));
      stream = null;
    }
  }

  static Shards train, valid;

  // Use the same split for file mirrors, reversed colors and either side to
  // move. Castling and ep rights have no input feature, so ignore them too.
  static long identity(Board b) {
    long x = 0, y = 0, z = 0, w = 0;
    for (long u = b.occ; u != 0; u &= u - 1) {
      int s = first(u), p = b.at[s] * 64, q = ((b.at[s] + 6) % 12) * 64;
      x ^= Z[p + s];
      y ^= Z[p + (s ^ 7)];
      z ^= Z[q + (s ^ 56)];
      w ^= Z[q + (s ^ 63)];
    }
    return Math.min(Math.min(x, y), Math.min(z, w));
  }

  static boolean firstTime(long key) {
    if (key == 0) key = 1;
    int i = (int) (key & mask);
    while (seen[i] != 0) {
      if (seen[i] == key) return false;
      i = (int) ((i + 1) & mask);
    }
    if (train.count + valid.count >= capacity)
      throw new IllegalStateException("Increase table bits");
    seen[i] = key;
    return true;
  }

  static void save(Board b, int cp, int depth, int offset) throws IOException {
    long key = identity(b);
    if (blocked.contains(key)) {
      excluded++;
      return;
    }
    if (!firstTime(key)) {
      repeated++;
      return;
    }
    row.clear();
    row.putLong(b.occ);
    int mat = 0, last = 0, k = 0;
    long u = b.occ;
    for (; u != 0; u &= u - 1) {
      int piece = b.at[first(u)];
      mat += (piece < 6 ? 1 : -1) * MATERIAL[piece % 6];
      if ((k++ & 1) == 0) last = piece;
      else row.put((byte) (last + piece * 16));
    }
    if ((k & 1) != 0) row.put((byte) last);
    while (row.position() < 24) row.put((byte) 0);
    int sign = b.turn == 0 ? 1 : -1;
    row.putShort((short) (sign * cp))
        .putShort((short) Evaluation.evaluate(b, null))
        .putShort((short) (sign * mat))
        .put((byte) Math.min(depth, 255))
        .put((byte) (b.turn + offset * 2));
    ((key >>> 19) % 50 == 0 ? valid : train).emit(row.array());
    totalDepth += depth;
    if (offset > 0) advanced++;
  }

  static int number(String s, int i) {
    int j = i + (s.charAt(i) == '-' ? 1 : 0);
    while (j < s.length() && s.charAt(j) >= '0' && s.charAt(j) <= '9') j++;
    return Integer.parseInt(s, i, j, 10);
  }

  static boolean quiet(Board b) {
    if (b.check()) return false;
    int n = b.generate(moves, true);
    for (int i = 0; i < n; i++) {
      int m = moves[i];
      if (test.make(b, m) && (promo(m) != 0 || (b.capture(m) && see.exchange(b, m) > 0)))
        return false;
    }
    return true;
  }

  // Recover a stable board after a forcing exchange. Advance only through
  // checks, captures, promotions and evasions from the highest-depth PV.
  static void parse(String s) throws IOException {
    if (!s.startsWith("{\"fen\":\"") || !s.endsWith("]}")) {
      invalid++;
      return;
    }
    int best = -1, depth = 0;
    long nodes = 0;
    for (int i = s.indexOf(MARK); i >= 0; ) {
      int end = s.indexOf(MARK, i + MARK.length());
      int d = s.indexOf(DEPTH, i), n = s.indexOf(NODES, i);
      if (d < 0 || n < 0 || (end >= 0 && (d >= end || n >= end))) {
        invalid++;
        return;
      }
      int dep = number(s, d + DEPTH.length());
      long kn = number(s, n + NODES.length());
      if (dep > depth || dep == depth && kn > nodes) {
        best = i;
        depth = dep;
        nodes = kn;
      }
      i = end;
    }
    if (depth < 16 || nodes < 10 || best < 0) {
      weak++;
      return;
    }
    int start = best + MARK.length();
    if (!s.startsWith("\"cp\":", start)) {
      extreme++;
      return;
    }
    int cp = number(s, start + 5);
    if (Math.abs(cp) > 1800) {
      extreme++;
      return;
    }
    int i = s.indexOf(PV, start);
    if (i < 0) {
      invalid++;
      return;
    }
    i += PV.length();
    int last = s.indexOf('"', i);
    Board b = new Board(s.substring(8, s.indexOf('"', 8)));
    int size = count(b.occ);
    if (size > 32
        || size < 4
        || b.dead()
        || b.attacked(first(b.pieces[6 * (1 - b.turn) + K]), b.turn, b.occ)
        || ((b.pieces[P] | b.pieces[P + 6]) & 0xff000000000000ffL) != 0) {
      invalid++;
      return;
    }
    if (blocked.contains(identity(b))) {
      excluded++;
      return;
    }
    for (int j = 0; j <= 5 && i < last; j++) {
      int end = i;
      while (end < last && s.charAt(end) != ' ') end++;
      String token = s.substring(i, end);
      int move = b.legalMove(token);
      if (!next.make(b, move)) {
        invalid++;
        return;
      }
      if (!b.capture(move) && promo(move) == 0 && !b.check() && !next.check()) {
        if (quiet(b)) {
          save(b, cp, depth, j);
          return;
        }
        break;
      }
      b.copy(next);
      if (count(b.occ) < 4 || b.dead()) break;
      i = end + 1;
    }
    volatilePositions++;
  }

  static void status() {
    System.err.printf(
        Locale.ROOT,
        "read=%d train=%d valid=%d meanDepth=%.2f afterForcing=%d weak=%d extreme=%d volatile=%d"
            + " invalid=%d excluded=%d duplicate=%d%n",
        read,
        train.count,
        valid.count,
        totalDepth / (double) Math.max(1, train.count + valid.count),
        advanced,
        weak,
        extreme,
        volatilePositions,
        invalid,
        excluded,
        repeated);
  }

  public static void main(String[] args) throws IOException {
    Path dir = Files.createDirectories(Path.of(args[0]));
    if (Files.exists(dir.resolve("train-00000.bin")))
      throw new IOException("Use a fresh output directory");
    int bits = args.length > 2 ? Integer.parseInt(args[2]) : 27;
    seen = new long[1 << bits];
    mask = seen.length - 1;
    capacity = seen.length * 4L / 5;
    for (String fen : Files.readAllLines(Path.of(args[1])))
      if (!fen.isBlank()) blocked.add(identity(new Board(fen)));
    train = new Shards(dir, "train");
    valid = new Shards(dir, "valid");
    try (Shards a = train;
        Shards b = valid;
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in), 1 << 20)) {
      for (String line; (line = in.readLine()) != null; ) {
        read++;
        try {
          parse(line);
        } catch (IllegalArgumentException | IndexOutOfBoundsException e) {
          invalid++;
        }
        if (read % 250000 == 0) {
          valid.close();
          status();
        }
      }
    }
    status();
    if (read > 1000 && train.count < read / 10)
      throw new IOException("Unexpected data format or label distribution");
  }
}
