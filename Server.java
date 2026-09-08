import com.sun.net.httpserver.*;
import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;

class Server {
  static final Path root = Path.of("dist").toAbsolutePath().normalize();
  static final Map<String, String> types =
      Map.of(
          "html",
          "text/html",
          "css",
          "text/css",
          "js",
          "text/javascript",
          "woff2",
          "font/woff2",
          "wasm",
          "application/wasm",
          "txt",
          "text/plain");

  // Verification returns a quality category, never raw engine output.
  static Process engine;
  static PrintWriter commands;
  static BufferedReader output;
  static final ScheduledExecutorService timer = Executors.newSingleThreadScheduledExecutor();

  static synchronized String verify(String moves) throws IOException {
    if (engine == null || !engine.isAlive()) {
      engine =
          new ProcessBuilder("node", "verifier/local.mjs")
              .redirectError(ProcessBuilder.Redirect.INHERIT)
              .start();
      commands = new PrintWriter(engine.getOutputStream(), true);
      output = engine.inputReader();
    }
    var timeout = timer.schedule(engine::destroyForcibly, 12, TimeUnit.SECONDS);
    try {
      commands.println(moves);
      String answer = output.readLine();
      if ("invalid".equals(answer)) throw new IllegalArgumentException();
      if (answer == null
          || !answer.matches("sound|winning|lost|allows-mate|missed-mate|playable|inaccuracy|mistake|blunder")) {
        engine.destroyForcibly();
        throw new IOException("Verifier unavailable");
      }
      return answer;
    } finally {
      timeout.cancel(false);
    }
  }
  static void handle(HttpExchange request) throws IOException {
    try (request) {
      String path = request.getRequestURI().getPath();
      byte[] body;
      String type;
      if ((path.equals("/verify")
              || path.equals("/simplefish")
              || path.equals("/review")
              || path.equals("/play"))
          && request.getRequestMethod().equals("POST")) {
        String moves = new String(request.getRequestBody().readNBytes(4097));
        if (moves.length() > 4096
            || (!moves.isEmpty()
                && Arrays.stream(moves.split(" ", -1))
                    .anyMatch(m -> !m.matches("[a-h][1-8][a-h][1-8][qrbn]?")))) {
          request.sendResponseHeaders(400, -1);
          return;
        }
        try {
          body =
              (path.equals("/verify")
                      ? verify(moves)
                      : simplefish.Analysis.analyze(
                          moves, path.equals("/play"), path.equals("/review")))
                  .getBytes(java.nio.charset.StandardCharsets.UTF_8);
        } catch (IllegalArgumentException e) {
          request.sendResponseHeaders(400, -1);
          return;
        } catch (IOException e) {
          request.sendResponseHeaders(503, -1);
          return;
        }
        type = "text/plain";
      } else {
        Path file = root.resolve(path.equals("/") ? "index.html" : path.substring(1)).normalize();
        String ext = path.equals("/") ? "html" : path.substring(path.lastIndexOf('.') + 1);
        if (!file.startsWith(root) || !types.containsKey(ext) || !Files.isRegularFile(file)) {
          request.sendResponseHeaders(404, -1);
          return;
        }
        body = Files.readAllBytes(file);
        if (ext.equals("html")) {
          String meta = "<meta name=java>";
          if (Files.exists(Path.of("supabase/local/enabled"))) meta += "<meta name=local-auth>";
          body =
              new String(body, java.nio.charset.StandardCharsets.UTF_8)
                  .replace("</head>", meta + "</head>")
                  .getBytes(java.nio.charset.StandardCharsets.UTF_8);
        }
        type = types.get(ext);
      }
      request
          .getResponseHeaders()
          .set("Content-Type", type.startsWith("text/") ? type + "; charset=utf-8" : type);
      request.sendResponseHeaders(200, body.length);
      request.getResponseBody().write(body);
    }
  }

  public static void main(String[] args) throws IOException {
    int port = args.length == 0 ? 8080 : Integer.parseInt(args[0]);
    var server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
    server.createContext("/", Server::handle);
    server.setExecutor(Executors.newFixedThreadPool(6));
    Runtime.getRuntime()
        .addShutdownHook(
            new Thread(
                () -> {
                  if (engine != null) engine.destroy();
                }));
    server.start();
    System.out.println("SimpleFish running at http://127.0.0.1:" + port);
  }
}
