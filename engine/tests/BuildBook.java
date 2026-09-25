package simplefish;

import static simplefish.Board.*;

import java.io.*;
import java.util.*;

/** Verify every book move with the native generator before serializing. */
public final class BuildBook {
  public static void main(String[] args) throws Exception {
    Map<Long, int[]> entries = new TreeMap<>();
    BufferedReader in = new BufferedReader(new InputStreamReader(System.in));
    for (String s; (s = in.readLine()) != null; ) {
      String[] parts = s.split("\\t");
      Board b = new Board(parts[0] + " 0 1");
      String[] choices = parts[1].split(" ");
      int[] values = new int[choices.length];
      Set<Integer> unique = new HashSet<>();
      for (int i = 0; i < choices.length; i++) {
        String[] pair = choices[i].split(",");
        int weight = Integer.parseInt(pair[1]), move = b.legalMove(pair[0]);
        if (!unique.add(move) || weight <= 0 || weight > 0x3fff)
          throw new IllegalArgumentException(s);
        values[i] = (weight << 17) | move;
      }
      if (entries.put(b.key, values) != null)
        throw new IllegalArgumentException("Duplicate key " + s);
    }
    ByteArrayOutputStream data = new ByteArrayOutputStream();
    DataOutputStream out = new DataOutputStream(data);
    out.writeInt(entries.size());
    for (var entry : entries.entrySet()) {
      out.writeLong(entry.getKey());
      out.writeInt(entry.getValue().length);
      for (int value : entry.getValue()) out.writeInt(value);
    }
    System.out.println(Base64.getEncoder().encodeToString(data.toByteArray()));
  }
}
