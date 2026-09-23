package simplefish;

import java.io.*;

/** Score-independent move sampling. The search receives only LAN histories. */
public final class Agreement {
  public static void main(String[] args) throws Exception {
    long nodes = Long.parseLong(args[0]);
    BufferedReader reader = new BufferedReader(new InputStreamReader(System.in));
    Search engine = new Search(20);
    if (args.length >= 2)
      engine.configure(
          args.length >= 3
              ? new Neural.Model(java.nio.file.Files.readAllBytes(java.nio.file.Path.of(args[2])))
              : Neural.BUILTIN,
          Integer.parseInt(args[1]));
    for (String history; (history = reader.readLine()) != null; ) {
      engine.position(Board.START, history);
      engine.reset();
      Search.Result result = engine.go(80, 60000, nodes, 1, null);
      System.out.println(
          Board.uci(result.move)
              + " "
              + result.depth
              + " "
              + result.score
              + " "
              + result.text.substring(result.text.indexOf(" pv ") + 4));
    }
  }
}
