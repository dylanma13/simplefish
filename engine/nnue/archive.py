"""Stream a pinned Lichess evaluation dump in verified byte ranges.

Usage: python3 engine/nnue/archive.py CACHE > stream.zst
Use a pipe to zstd -dc to avoid storing the full compressed dump. Old consumed
chunks are evicted once the rolling cache reaches 512 MiB. To stage chunks before
starting a consumer, use --prefetch N, with N a count of 8 MiB chunks.
"""
import argparse
import concurrent.futures

from pathlib import Path
import re
import subprocess
import sys
import time

URL = 'https://database.lichess.org/lichess_db_eval.jsonl.zst'
CHUNK = 8 * 1024 * 1024

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('cache', type=Path)
    parser.add_argument('--prefetch', type=int)
    parser.add_argument('--workers', type=int, default=3)
    parser.add_argument('--chunks',type=int)
    args = parser.parse_args()
    cache = args.cache
    cache.mkdir(exist_ok=True,parents=True)
    head = subprocess.check_output(['curl','-fsSLI','--retry','4',URL]).decode()
    size = int(re.findall(r'(?im)^content-length: (\d+)',head)[-1])
    etag = re.findall(r'(?im)^etag: (\S+)',head)[-1]
    info = f'{URL}\n{size}\n{etag}\n'
    meta = cache/'archive.txt'
    if meta.exists() and meta.read_text()!=info:
        raise SystemExit('Monthly dump changed. Use a new cache directory.')
    meta.write_text(info)
    total = (size+CHUNK-1)//CHUNK
    stop = min(total,args.prefetch or args.chunks or total)
    def path(i):
        return cache/f'chunk-{i:05d}.zst'
    def fetch(i):
        file = path(i)
        a,b = i*CHUNK,min((i+1)*CHUNK,size)-1
        if file.exists() and file.stat().st_size == b-a+1:
            return file
        part = file.with_suffix('.part')
        headers = file.with_suffix('.hdr')
        for attempt in range(12):
            status = subprocess.run(['curl','--connect-timeout','20','-m','600','-fsSL',
                '-H','If-Range: '+etag,'--range',f'{a}-{b}','-D',str(headers),
                '--max-filesize',str(b-a+1),'-o',str(part),URL]).returncode
            if not status and part.stat().st_size==b-a+1:
                header = headers.read_text().lower()
                if f'content-range: bytes {a}-{b}/{size}' not in header or 'etag: '+etag.lower() not in header:
                    raise RuntimeError('Unexpected range or changed source')
                part.replace(file)
                headers.unlink()
                return file
            print('retry',i,status,file=sys.stderr,flush=True)
            time.sleep(min(60,2**attempt))
        raise RuntimeError(f'Failed range {a}-{b}')
    started = time.monotonic()
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        jobs={}
        def schedule(i):
            if i<stop:
                jobs[i]=pool.submit(fetch,i)
        for i in range(args.workers+1):
            schedule(i)
        for i in range(stop):
            file = jobs.pop(i).result()
            if not args.prefetch:
                with open(file,'rb') as stream:
                    while block:=stream.read(1024*1024):
                        sys.stdout.buffer.write(block)
                if i>=64:
                    path(i-64).unlink(missing_ok=True)
            schedule(i+args.workers+1)
            print(f'{i+1}/{stop}  {time.monotonic()-started:.1f} s',file=sys.stderr,flush=True)

if __name__=='__main__':
    main()
