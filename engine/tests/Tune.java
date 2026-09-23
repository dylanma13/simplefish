package simplefish;

import static simplefish.Board.*;

import java.io.*;
import java.util.*;

/**
 * Offline fitting only. Run against the 1.2 engine classpath. Read unannotated, standard Lichess
 * PGN exports on stdin. No game data is used during play.
 */
public final class Tune {
  static final Search test = new Search(12);
  static final int[] list = new int[MAX_MOVES];
  static final Board child = new Board();

  static int san(Board b, String token) {
    String s = token.replace("+", "").replace("#", "");
    if (s.startsWith("O"))
      return b.legalMove(
          (b.turn == 0 ? "e1" : "e8") + (s.equals("O-O") ? "g" : "c") + (b.turn == 0 ? 1 : 8));
    int promotion = 0;
    if (s.contains("=")) {
      promotion = PIECES.indexOf(s.charAt(s.length() - 1));
      s = s.substring(0, s.length() - 2);
    }
    int end = s.length() - 2;
    if (end < 0) return -1;
    int dest = s.charAt(end) - 'a' + 8 * (s.charAt(end + 1) - '1');
    int type = Character.isUpperCase(s.charAt(0)) ? PIECES.indexOf(s.charAt(0)) : P;
    int n = b.generate(list, false);
    outer:
    for (int i = 0; i < n; i++) {
      int m = list[i], source = from(m);
      if (to(m) != dest || promo(m) != promotion || b.at[source] % 6 != type) continue;
      for (int j = type == P ? 0 : 1; j < end; j++) {
        char c = s.charAt(j);
        if (c != 'x' && c != 'a' + source % 8 && c != '1' + source / 8) continue outer;
      }
      if (child.make(b, m)) return m;
    }
    return -1;
  }

  static boolean quiet(Board b) {
    if (b.check() || b.dead() || count(b.occ) < 5) return false;
    int n = b.generate(list, true);
    for (int i = 0; i < n; i++) {
      int m = list[i];
      if (child.make(b, m) && (promo(m) != 0 || (b.capture(m) && test.exchange(b, m) > 0)))
        return false;
    }
    return true;
  }

  // Encode signed piece-square differences. Positions sharing an identical
  // square for both colors cancel in the gradient.
  static final int SIZE = 384;
  static final List<short[]> train = new ArrayList<>(), validation = new ArrayList<>();

  static void sample(Board b, int outcome, boolean held) {
    int score = Evaluation.evaluate(b, null) * (b.turn == 0 ? 1 : -1);
    if (Math.abs(score) > 900) return;
    short[] row = new short[count(b.occ) + 3];
    row[0] = (short) score;
    row[1] = (short) outcome;
    int j = 3;
    for (int piece = 0; piece < 12; piece++) {
      row[2] += Evaluation.WEIGHT[piece % 6] * count(b.pieces[piece]);
      for (long u = b.pieces[piece]; u != 0; u &= u - 1) {
        int slot = (piece % 6) * 64 + (first(u) ^ (piece < 6 ? 0 : 56));
        row[j++] = (short) (piece < 6 ? slot + 1 : -slot - 1);
      }
    }
    (held ? validation : train).add(row);
  }

  static void read() throws IOException {
    BufferedReader in = new BufferedReader(new InputStreamReader(System.in));
    int games = 0, white = 0, black = 0;
    boolean normal = false;
    for (String line; (line = in.readLine()) != null; ) {
      if (line.startsWith("[WhiteElo ")) white = rating(line);
      if (line.startsWith("[BlackElo ")) black = rating(line);
      if (line.startsWith("[Termination ")) normal = line.contains("Normal");
      if (!line.startsWith("1. ")
          || !normal
          || Math.min(white, black) < 1450
          || Math.abs(white - black) > 300
          || line.contains("{")
          || line.contains("(")) continue;
      String[] tokens = line.split(" ");
      int outcome =
          switch (tokens[tokens.length - 1]) {
            case "1-0" -> 2;
            case "0-1" -> 0;
            case "1/2-1/2" -> 1;
            default -> -1;
          };
      if (outcome < 0) continue;
      Board b = new Board(START), swap = new Board();
      int ply = 0;
      games++;
      boolean held = games % 10 == 0;
      for (int i = 0; i < tokens.length - 1; i++) {
        if (tokens[i].endsWith(".") || tokens[i].isEmpty()) continue;
        int m = san(b, tokens[i]);
        if (m < 0 || !swap.make(b, m)) break;
        Board temp = b;
        b = swap;
        swap = temp;
        ply++;
        if (ply >= 14 && (ply + games) % 5 == 0 && quiet(b)) sample(b, outcome, held);
      }
    }
    System.err.printf(
        "Games %d training %d validation %d%n", games, train.size(), validation.size());
  }

  static int rating(String line) {
    try {
      return Integer.parseInt(line.split("\\\"")[1]);
    } catch (Exception ex) {
      return 0;
    }
  }

  // Fit an opening/endgame offset per square with full-batch Adam updates.
  // Learn the conversion from centipawns to win probability separately.
  static double loss(List<short[]> data, double[] w, double[] grad) {
    double loss = 0;
    for (short[] r : data) {
      double mg = Math.min(24, r[2]) / 24., eg = 1 - mg;
      double score = r[0];
      for (int j = 3; j < r.length; j++) {
        int k = Math.abs(r[j]) - 1;
        score += (r[j] > 0 ? 1 : -1) * (mg * w[k] + eg * w[k + SIZE]);
      }
      int scale = 2 * SIZE;
      double x = score * (w[scale] * mg + w[scale + 1] * eg) * .0001;
      double p = 1 / (1 + Math.exp(-x)), y = r[1] * .5;
      loss += Math.log1p(Math.exp(x)) - y * x;
      if (grad == null) continue;
      double d = (p - y) * .0001;
      grad[scale] += d * score * mg;
      grad[scale + 1] += d * score * eg;
      double v = d * (w[scale] * mg + w[scale + 1] * eg);
      for (int j = 3; j < r.length; j++) {
        int k = Math.abs(r[j]) - 1;
        double delta = r[j] > 0 ? v : -v;
        grad[k] += delta * mg;
        grad[k + SIZE] += delta * eg;
      }
    }
    return loss / data.size();
  }

  public static void main(String[] args) throws IOException {
    read();
    if (train.isEmpty() || validation.isEmpty())
      throw new IllegalArgumentException("Missing games");
    int n = SIZE * 2 + 2;
    double[] w = new double[n], m = new double[n], s = new double[n], best = w.clone();
    double min = Double.MAX_VALUE;
    w[n - 1] = w[n - 2] = 30;
    for (int e = 0; e <= 65; e++) {
      double[] g = new double[n];
      double fit = loss(train, w, g), val = loss(validation, w, null);
      if (val < min) {
        best = w.clone();
        min = val;
      }
      if (e % 5 == 0)
        System.err.printf(
            "%d train %.6f validation %.6f slopes %.3f %.3f%n", e, fit, val, w[n - 2], w[n - 1]);
      for (int i = 0; i < n; i++) {
        if (i < n - 2) g[i] += .003 * w[i];
        m[i] = .9 * m[i] + .1 * g[i];
        s[i] = .99 * s[i] + .01 * g[i] * g[i];
        w[i] -= (e < 35 ? 1.4 : .45) * m[i] / (Math.sqrt(s[i]) + 1e-8);
      }
    }
    System.out.println(
        Arrays.toString(Arrays.stream(best).mapToInt(x -> (int) Math.round(x)).toArray()));
  }
}
