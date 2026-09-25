"""Numerical parity test. Compares Java's exact predictions with reference
Python inference and reports errors introduced by quantization."""
import math
from pathlib import Path
import random
import struct
import subprocess
import sys
import tempfile

weights,packed,shards=map(Path,sys.argv[1:4])
raw=weights.read_bytes()
binary=packed.read_bytes()
_,h,k,heads,epoch,steps,n,flags0=struct.unpack_from('<8i',raw)
assert struct.unpack_from('<7i',binary)==struct.unpack_from('<7i',raw)
w=struct.unpack_from(f'<{n}f',raw,32)
q=struct.unpack_from(f'<{n}h',binary,32)
b0=768*k*h

def predict(data):
    bits,pieces,target,classic,material,_,flags=struct.unpack('<Q16shhhBB',data)
    board=[]
    for sq in range(64):
        if (bits>>sq)&1:
            i=len(board)
            board.append((sq,(pieces[i//2]>>(4*(i%2)))&15))
    phase=(len(board)-2)//8
    total=0
    floating=0
    for view in range(2):
        color=(flags&1)^view
        king=next(s^(56*color) for s,p in board if p==5+6*color)
        mirror=7 if king%8<4 else 0
        zone=0 if k==1 else 2*int(king>=16)+int((king^mirror)%8>=6)
        offsets=[b0]
        for s,p in board:
            offset=(zone*768+((p+6*color)%12)*64+(s^(56*color)^mirror))*h
            offsets.append(offset)
        output=b0+h+(phase*2+view)*h
        for j in range(h):
            x=max(0,min(512,sum(q[o+j]for o in offsets)))
            z=max(0,min(1,sum(w[o+j]for o in offsets)))
            total+=(x*x+64)//128*q[output+j]
            floating+=z*z*w[output+j]
    v=material+q[n-4+phase]+(total*400+(1<<20))//(1<<21)
    prior=int((classic-material)*(flags0>>8)/100)
    return v+prior,material+prior+400*(floating+w[n-4+phase]),target,classic

rng=random.Random(1401)
files=sorted(shards.glob("valid-*.bin"))
with tempfile.TemporaryDirectory() as tmp:
    path=Path(tmp)/'sample.bin'
    data=[]
    for i in range(512):
        file=rng.choice(files)
        with file.open('rb') as f:
            f.seek(rng.randrange(file.stat().st_size//32)*32)
            data.append(f.read(32))
    path.write_bytes(b''.join(data))
    values=subprocess.check_output(['java','-cp','engine/out','simplefish.NetworkCheck',str(packed),str(path)],text=True)
    results=[predict(row) for row in data]
    assert [int(v)for v in values.splitlines()]==[r[0]for r in results]
    errors=[abs(r[0]-r[1])for r in results]
    print(f'{len(data)} exact predictions, rounding MAE {sum(errors)/len(errors):.3f} cp, max {max(errors):.3f} cp')
    assert sum(errors)/len(errors)<6 and max(errors)<35
    score=lambda j:sum(abs(r[j]-r[2])for r in results)/len(results)
    print(f'Validation sample teacher MAE, quantized {score(0):.2f} cp, float {score(1):.2f} cp, classical {score(3):.2f} cp')
