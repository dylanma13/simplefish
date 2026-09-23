package simplefish;

import static simplefish.Board.*;

import java.io.*;
import java.util.*;

/**
 * Count legal opening moves in standard, normally completed games. No username or game identifier
 * is read into the frequency table.
 */
public final class BookGames {
  static final class Choice {
    int count;
    final String line;

    Choice(String line) {
      this.line = line;
    }
  }

  public static void main(String[] args) throws IOException {
    Map<Long, Map<String, Choice>> data = new HashMap<>();
    int white = 0, black = 0, games = 0;
    boolean normal = false;
    BufferedReader in = new BufferedReader(new InputStreamReader(System.in));
    for (String line; (line = in.readLine()) != null; ) {
      if (line.startsWith("[Event ")) {
        white = black = 0;
        normal = false;
      }
      if (line.startsWith("[WhiteElo ")) white = Tune.rating(line);
      if (line.startsWith("[BlackElo ")) black = Tune.rating(line);
      if (line.startsWith("[Termination ")) normal = line.contains("Normal");
      if (!line.startsWith("1. ")
          || !normal
          || Math.min(white, black) < 1800
          || line.contains("{")
          || line.contains("(")) continue;
      Board b = new Board(START), child = new Board();
      StringJoiner joined = new StringJoiner(" ");
      int ply = 0;
      games++;
      for (String token : line.split(" ", 34)) {
        if (token.endsWith(".") || token.isBlank() || token.contains("-")) {
          if (!token.startsWith("O-")) continue;
        }
        int m = Tune.san(b, token);
        if (m < 0 || !child.make(b, m)) break;
        joined.add(token);
        Map<String, Choice> moves = data.computeIfAbsent(b.key, x -> new HashMap<>());
        moves.computeIfAbsent(uci(m), x -> new Choice(joined.toString())).count++;
        b.copy(child);
        if (++ply == 20) break;
      }
    }
    int emitted = 0;
    ArrayList<String> output = new ArrayList<>();
    for (Map<String, Choice> entries : data.values()) {
      int total = entries.values().stream().mapToInt(e -> e.count).sum();
      for (Choice c : entries.values())
        if (c.count >= 4 && c.count * 100 >= total) {
          output.add(c.count + "\t" + total + "\t" + c.line);
          emitted++;
        }
    }
    Collections.sort(output);
    for (String s : output) System.out.println(s);
    System.err.println(games + " games, " + emitted + " candidate moves");
  }
}
