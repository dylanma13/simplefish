package simplefish;

import java.util.Arrays;
import java.util.Base64;

/** Position-based repertoire. Search and UCI matches bypass it unless requested. */
final class Book {
  private static class Table {
    final long[] keys;
    final int[][] entries;

    Table() {
      byte[] data = Base64.getDecoder().decode(String.join("", BookData.DATA));
      keys = new long[readInt(data, 0)];
      entries = new int[keys.length][];
      int offset = 4;
      for (int i = 0; i < keys.length; i++) {
        keys[i] = ((long) readInt(data, offset) << 32) | (readInt(data, offset + 4) & 0xffffffffL);
        entries[i] = new int[readInt(data, offset + 8)];
        offset += 12;
        for (int j = 0; j < entries[i].length; j++) {
          entries[i][j] = readInt(data, offset);
          offset += 4;
        }
      }
      if (offset != data.length) throw new IllegalStateException("Malformed book");
    }
  }

  private static int readInt(byte[] a, int i) {
    return (a[i] << 24) | ((a[i + 1] & 255) << 16) | ((a[i + 2] & 255) << 8) | (a[i + 3] & 255);
  }

  private static final Table DATA = new Table();

  static int pick(Board b, double sample) {
    if (b.clock >= 72) return 0;
    int index = Arrays.binarySearch(DATA.keys, b.key);
    if (index < 0) return 0;
    int[] choices = DATA.entries[index];
    int sum = 0;
    for (int choice : choices) sum += choice >>> 17;
    int target = (int) (sample * sum);
    for (int choice : choices) {
      target -= choice >>> 17;
      if (target < 0) return choice & 0x1ffff;
    }
    return 0;
  }
}
