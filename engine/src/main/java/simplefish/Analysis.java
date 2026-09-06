package simplefish;

/**
 * Shared JVM and browser response. The breakdown describes the immediate board after each
 * candidate, not the minimax score of the variation.
 */
public final class Analysis {
  private static class Local {
    static final Search ENGINE = new Search(20);
  }

  public static synchronized String analyze(String moves, boolean playing, boolean review) {
    Search jvm = Local.ENGINE;
    jvm.position(Board.START, moves);
    jvm.reset();
    return run(jvm, playing ? 1800 : review ? 240 : 1150, 17, playing ? 1 : 3);
  }

  static String run(Search engine, int time, int depth, int multi) {
    return format(engine, engine.go(depth, time, Long.MAX_VALUE, multi, null, multi == 1));
  }

  private static void appendTerms(Neural network, StringBuilder response, Board board) {
    int[] breakdown = new int[7];
    network.explain(board, breakdown);
    response.append(" |");
    for (int v : breakdown) response.append(" ").append(v);
  }

  // Static snapshots are White-relative and separate from the search score.
  static String format(Search engine, Search.Result result) {
    Board start = engine.pos[0], child = new Board();
    if (result.text.isEmpty()) return "";
    StringBuilder response = new StringBuilder();
    for (String line : result.text.split("\n")) {
      String[] pv = line.substring(line.indexOf(" pv ") + 4).split(" ");
      child.make(start, start.legalMove(pv[0]));
      response.append(line);
      appendTerms(engine.network, response, child);
      appendTerms(engine.network, response, start);
      if (pv.length > 1) {
        Board reply = new Board();
        reply.make(child, child.legalMove(pv[1]));
        appendTerms(engine.network, response, reply);
      }
      response.append("\n");
    }
    return response.toString().trim();
  }
}
