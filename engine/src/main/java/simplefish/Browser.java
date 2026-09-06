package simplefish;

import org.teavm.jso.JSExport;

public final class Browser {
  private static final Search search = new Search(18);

  @JSExport
  public static String analyze(String moves, int time, int depth, int multi) {
    search.position(Board.START, moves);
    search.reset();
    return Analysis.run(search, time, depth, multi);
  }

  public static void main(String[] args) {}
}
