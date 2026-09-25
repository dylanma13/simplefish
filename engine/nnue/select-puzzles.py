"""Select a reproducible difficulty-stratified sample from the Lichess CC0 puzzle dump.
Input is CSV on stdin. No game metadata or player identifiers are retained."""
import csv
import sys
import collections
import argparse

parser=argparse.ArgumentParser()
parser.add_argument('--reserve',type=int,default=0,help='Extra rows per band to replace overlapping test roots')
args=parser.parse_args()
per_band=240+args.reserve
assert 0<=args.reserve<=90

count=collections.Counter()
used=set()
out=csv.writer(sys.stdout,lineterminator='\n')
out.writerow(['split','id','rating','fen','moves','themes'])
for row in csv.DictReader(sys.stdin):
    if not row.get('Themes'):
        continue
    bucket=int(row['Rating'])//200
    if not 8<=bucket<=13 or count[bucket]>=per_band:
        continue
    if int(row['Popularity'])<85 or int(row['NbPlays'])<100 or int(row['RatingDeviation'])>100:
        continue
    if len(row['Moves'].split())<4 or 'mateIn1' in row['Themes']:
        continue
    key=row['FEN'].split()[0]
    if key in used:
        continue
    used.add(key)
    out.writerow(['development' if count[bucket]<120 else 'test' if count[bucket]<240 else 'reserve',row['PuzzleId'],row['Rating'],row['FEN'],row['Moves'],row['Themes']])
    count[bucket]+=1
    if sum(count.values())==per_band*6:
        break
print(count,file=sys.stderr)
assert sum(count.values())==per_band*6
