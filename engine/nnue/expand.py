"""Initialize four independent king buckets from a one-bucket checkpoint."""
from pathlib import Path
import argparse
import struct

def expand(source, target):
    data = source.read_bytes()
    magic, h, k, phases, epoch, _, n, flags = struct.unpack('<8i', data[:32])
    if (magic != 0x314E4653 or not 16 <= h <= 256 or h % 16 or k != 1
            or phases != 4 or n != 777*h + 4 or len(data) < 32 + 4*n):
        raise ValueError('Expected a floating-point single-bucket model')
    # Preserve function at step zero. Discard old optimizer statistics as
    # only some examples now contribute to each input row.
    stop = 32 + 4*768*h
    header = struct.pack('<8i', magic, h, 4, phases, epoch, 0,
                         n + 3*768*h, flags & -2)
    target.write_bytes(header + data[32:stop]*4 + data[stop:32+4*n])

if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('source', type=Path)
    p.add_argument('target', type=Path)
    a = p.parse_args()
    expand(a.source, a.target)

