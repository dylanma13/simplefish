"""Build the self-contained results reader from the checked-in benchmark files."""
from pathlib import Path
import json, csv, gzip, sys, re
here=Path(__file__).resolve().parent
directory=here.parent/'benchmarks'
def read(name):
    return (directory/name).read_text(encoding='utf-8')
def csvrows(name):
    return list(csv.DictReader(read(name+'-1.4.csv').splitlines()))
games=[]
controls=[]
for slug,label in [('nodes','20k nodes'),('timed','75 ms'),('long','250 ms'),('duel','Duel with 1.3'),('challenge','Challenge'),('full','No limiter')]:
    summary=json.loads(read(slug+'-1.4.json'))
    controls.append(dict(label=label,slug=slug,**summary))
    matches=re.split(r'\n\s*\n(?=\[Event )',read(slug+'-1.4.pgn').strip())
    assert len(matches)==summary['n']
    for match in matches:
        headers=dict(re.findall(r'^\[(\w+) "(.*)"\]$',match,flags=re.M))
        side='White' if headers['White']=='SimpleFish 1.4' else 'Black'
        assert headers[side]=='SimpleFish 1.4'
        result=headers['Result']
        outcome='Draw' if result=='1/2-1/2' else 'Win' if (result=='1-0')==(side=='White') else 'Loss'
        opponent=headers['White' if side=='Black' else 'Black'].split()[-1]
        games.append([slug,opponent,side,outcome,headers['Opening'],match])
print(len(games),'match scores')
def compare(name,keys):
    rows=csvrows(name)
    region=['GM' if int(r['fixture'])<13 else 'Club' for r in rows] if name=='replay' else [r['sample']for r in rows]
    groups=[]
    for split in list(dict.fromkeys(region))+['All']:
        subset=[r for r,s in zip(rows,region)if split=='All'or s==split]
        def counts(prefix):
            if name=='replay':
                ranks=[int(r[prefix+'Rank'])for r in subset]
                return [ranks.count(1),sum(t>0 for t in ranks)]
            if name=='agreement':
                return [sum(r[prefix]==r['stockfish1'] for r in subset),
                        sum(r[prefix] in [r['stockfish1'],r['stockfish2'],r['stockfish3']]for r in subset)]
            return [sum(int(r[prefix])for r in subset)]
        groups.append([split,len(subset),*counts(keys[0]),*counts(keys[1])])
    return groups
lessons=json.loads(gzip.decompress((directory/'lessons-1.4.json.gz').read_bytes()))
assert sum(len(game['rows'])for game in lessons)==2337
data=dict(games=games,controls=controls,lessons=lessons,position=csvrows('validation'),network=json.loads(read('network-1.4.json')),
          agreement=compare('agreement',['v13','v14']),replay=compare('replay',['old','new']),puzzles=compare('tactics',['hit13','hit14']))
contents=json.dumps(data,separators=(',',':'),ensure_ascii=False).replace('<','\\u003c')
out=Path(sys.argv[1])
out.write_text((here/'report.html').read_text(encoding='utf-8').replace('__RESULTS__',contents),encoding='utf-8')
print(out,out.stat().st_size,'bytes')

