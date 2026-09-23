package simplefish;

import java.io.*;

/** One LAN history per line. Blank input requests the initial position. */
public final class Corpus {
  public static void main(String[] args) throws Exception {
    Search engine = new Search(18);
    long budget = Long.parseLong(args[0]);
    BufferedReader input = new BufferedReader(new InputStreamReader(System.in));
    for (String history; (history = input.readLine()) != null; ) {
      engine.position(Board.START, history);
      engine.reset();
      System.out.println(
          Analysis.format(engine, engine.go(17, 30000, budget, 3, null)).replace('\n', '\t'));
    }
  }
}
