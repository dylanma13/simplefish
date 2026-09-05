package simplefish;

import static simplefish.Board.*;
import static simplefish.Verification.require;

import java.nio.file.*;
import java.util.*;

/**
 * Check the actual packaged Java repertoire against independently replayable moves and weights from
 * the build. Exercise each edge of every interval.
 */
public final class BookCheck {
  public static void main(String[] args) throws Exception {
    var groups = new LinkedHashMap<String, List<String[]>>();
    int moves = 0;
    for (String line : Files.readAllLines(Path.of("engine/benchmarks/book-1.4.csv"))) {
      if (line.startsWith("position,")) continue;
      String[] fields = line.split(",");
      require(fields.length == 10 && Integer.parseInt(fields[3]) >= 15, "Missing verification");
      int best = Integer.parseInt(fields[4]), score = Integer.parseInt(fields[5]);
      require(Math.abs(best) <= 105 && score >= -65 && best - score <= 32, "Bad threshold " + line);
      groups.computeIfAbsent(fields[0], ignored -> new ArrayList<>()).add(fields);
      moves++;
    }
    for (var entry : groups.entrySet()) {
      Board b = new Board(entry.getKey() + " 0 1");
      int sum = entry.getValue().stream().mapToInt(r -> Integer.parseInt(r[6])).sum();
      int total = 0;
      for (String[] row : entry.getValue()) {
        int expected = b.legalMove(row[1]), weight = Integer.parseInt(row[6]);
        require(weight > 0 && expected != 0, "Invalid book entry " + row[1]);
        require(Book.pick(b, (total + .001) / sum) == expected, "Lower boundary " + row[1]);
        total += weight;
        require(Book.pick(b, (total - .001) / sum) == expected, "Upper boundary " + row[1]);
      }
      b.clock = 72;
      require(Book.pick(b, .5) == 0, "Book used near a draw claim");
    }
    require(Book.pick(new Board(START.replace("KQkq", "-")), .5) == 0, "Wrong castling rights");
    Search active = new Search(18);
    active.position(START, "");
    String normal = active.go(5, 30000, 30000, 3, null, false).text;
    active.reset();
    active.position(START, "");
    String book = active.go(5, 30000, 30000, 3, null, true).text;
    require(
        normal
            .replaceAll("time [0-9]+|nps [0-9]+", "")
            .equals(book.replaceAll("time [0-9]+|nps [0-9]+", "")),
        "Book restricted analysis lines");
    require(groups.size() == 2059 && moves == 3254, "Incomplete book");
    System.out.println(
        groups.size()
            + " positions, "
            + moves
            + " weighted moves, both boundaries and unrestricted analysis checked");
  }
}
