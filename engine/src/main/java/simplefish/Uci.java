package simplefish;

import static simplefish.Board.*;

import java.io.*;

public final class Uci {
  private final Search engine = new Search(20);
  private Thread job;
  private int multi = 1;
  private boolean ownBook;

  private void finish() throws InterruptedException {
    if (job != null) {
      engine.stopped = true;
      job.join();
      job = null;
    }
  }

  private static long option(String[] args, String name, long fallback) {
    for (int i = 0; i + 1 < args.length; i++)
      if (args[i].equals(name)) return Long.parseLong(args[i + 1]);
    return fallback;
  }

  private void go(String[] args) {
    int depth = (int) Math.min(80, Math.max(1, option(args, "depth", 80)));
    long nodes = option(args, "nodes", Long.MAX_VALUE);
    String side = engine.pos[0].turn == 0 ? "w" : "b";
    long left = option(args, side + "time", -1), inc = option(args, side + "inc", 0);
    long time = option(args, "movetime", 86400000L);
    if (left >= 0)
      time =
          Math.max(
              1,
              Math.min(
                  left / 3, left / Math.max(2, option(args, "movestogo", 30)) + inc * 3 / 4 - 10));
    long millis = time;
    engine.stopped = false;
    job =
        new Thread(
            () -> {
              Search.Result r =
                  engine.go(depth, millis, nodes, multi, System.out::println, ownBook);
              System.out.println("bestmove " + uci(r.move));
            });
    job.start();
  }

  private void run() throws IOException, InterruptedException {
    BufferedReader input = new BufferedReader(new InputStreamReader(System.in));
    engine.position(START, "");
    for (String line; (line = input.readLine()) != null; ) {
      String[] args = line.trim().split("\\s+");
      try {
        switch (args[0]) {
          case "uci":
            System.out.println(
                "id name SimpleFish 1.4\n"
                    + "id author SimpleFish\n"
                    + "option name MultiPV type spin default 1 min 1 max 10\n"
                    + "option name NNUEPercent type spin default "
                    + Neural.DEFAULT_PERCENT
                    + " min 0 max 100\n"
                    + "option name OwnBook type check default false\n"
                    + "uciok");
            break;
          case "isready":
            System.out.println("readyok");
            break;
          case "ucinewgame":
            finish();
            engine.reset();
            break;
          case "setoption":
            finish();
            if (line.contains("OwnBook")) ownBook = Boolean.parseBoolean(args[args.length - 1]);
            if (line.contains("NNUEPercent"))
              engine.configure(
                  Neural.BUILTIN,
                  (int) Math.max(0, Math.min(100, option(args, "value", Neural.DEFAULT_PERCENT))));
            if (line.contains("MultiPV"))
              multi = (int) Math.max(1, Math.min(10, option(args, "value", 1)));
            break;
          case "position":
            finish();
            String[] parts = line.trim().split("\\s+moves\\s*", 2);
            String fen = parts[0].replaceFirst("^position\\s+fen\\s+", "");
            engine.position(
                args[1].equals("startpos") ? START : fen, parts.length > 1 ? parts[1] : "");
            break;
          case "go":
            finish();
            go(args);
            break;
          case "stop":
            finish();
            break;
          case "quit":
            finish();
            return;
        }
      } catch (RuntimeException ex) {
        System.out.println("info string Invalid command: " + ex.getMessage());
      }
    }
    if (job != null) job.join();
  }

  public static void main(String[] args) throws Exception {
    new Uci().run();
  }
}
