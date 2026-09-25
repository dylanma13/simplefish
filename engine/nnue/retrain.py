"""Run the SimpleFish 1.4 training curriculum. No pretrained inputs needed.

From the project root use python3 engine/nnue/retrain.py SHARD_DIR WORK_DIR
to train in a new directory. Use --stop 1 to reproduce the 8M stage only.
"""
from pathlib import Path
import argparse
import hashlib
import os
import subprocess
import sys

here = Path(__file__).resolve().parent

def run(*cmd, **options):
    subprocess.run(list(map(str, cmd)), check=True, **options)

def execute(a):
    # Label, width, buckets, data files, validation files, epochs, rate, seed,
    # batch, threads. Each data file contains 250,000 positions.
    stages = [
        ('base',256,1,32,81,24,.002,1401,8192,2),
        ('king',256,4,56,132,11,.00050,1401,8192,2),
        ('refine',256,4,88,195,14,.00060,1410,12288,2),
        ("final",256,4,144,320,11,.00042,1414,16384,3),
    ]
    a.work.mkdir(exist_ok=True,parents=True)
    for index, (tag,h,k,train,valid,epochs,lr,seed,batch,threads) in enumerate(stages[:a.stop]):
        if a.smoke:
            train,valid,epochs=1,1,1
        path = a.work/tag
        if (path/'complete').is_file():
            print('Using completed stage',tag,flush=True)
            continue
        path.mkdir(exist_ok=True)
        binary=(path/'train').resolve()
        run(a.compiler,'-std=c++20','-O3','-ffast-math','-march=native','-fopenmp',
            '-DHIDDEN='+str(h),'-DKING_BUCKETS='+str(k),'-DSHARED_GRAD='+str(70 if k==4 else 0),
            here/'train.cpp','-o',binary)
        if index==0:
            start='-'
        elif index==1:
            start=path/'initial.bin'
            run(sys.executable,here/'expand.py',a.work/'base'/'best.bin',start)
        else:
            start=a.work/stages[index-1][0]/'resume.bin'
        with (path/'training.log').open('w') as log:
            run(binary,a.data,path,epochs,lr,seed,start,train,batch,valid,
                env={**os.environ,'OMP_NUM_THREADS':str(threads)},stdout=log)
        run(sys.executable,here/'export.py',path/'best.bin',path/'model.nnue')
        print(tag,hashlib.sha256((path/'model.nnue').read_bytes()).hexdigest(),flush=True)
        (path/'complete').write_text('smoke' if a.smoke else 'training')
    final=a.work/stages[a.stop-1][0]
    if a.install:
        run(sys.executable,here/'export.py',final/'best.bin',final/'model.nnue',
            '--java',here.parent/'src/main/java/simplefish/NetworkData.java')

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('data',type=Path)
    p.add_argument('work',type=Path)
    p.add_argument('--stop',type=int,choices=[1,2,3,4],default=4)
    p.add_argument('--compiler',default='g++')
    p.add_argument('--smoke',action='store_true')
    p.add_argument('--install',action='store_true',help='Replace the Java weight source with the resulting network')
    args=p.parse_args()
    if args.smoke and args.install:
        p.error('A smoke test does not produce a playing model')
    mode='smoke' if args.smoke else 'training'
    for file in args.work.glob('*/complete'):
        if file.read_text()!=mode:
            p.error('Use separate smoke and training directories')
    execute(args)

