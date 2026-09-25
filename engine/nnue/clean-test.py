"""Fix the held-back split BEFORE running either engine on the test puzzles.
Read the first eligible replacements in source order, keeping the same rating
bins. Never remove any development rows or use results to choose test rows."""
import csv
from collections import Counter
from pathlib import Path
import sys

candidates, audit = map(Path, sys.argv[1:])
blocked = {line.split()[2] for line in audit.read_text().splitlines() if line.startswith('Overlap ')}
assert "Blocked matches 0." in audit.read_text()
numbers = Counter()
out = csv.writer(sys.stdout, lineterminator='\n')
with candidates.open() as source:
    rows = csv.reader(source)
    out.writerow(next(rows))
    for row in rows:
        split, identifier, rating = row[:3]
        band = int(rating) // 200
        if split == 'development':
            out.writerow(row)
            continue
        if identifier in blocked:
            if split=='test':
                print('Removed',identifier,file=sys.stderr)
            continue
        if numbers[band] < 120:
            if split == 'reserve':
                print('Inserted',identifier,file=sys.stderr)
            out.writerow(['test', *row[1:]])
            numbers[band] += 1
assert all(numbers[i] == 120 for i in range(8,14))

