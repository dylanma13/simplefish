"""Assemble the UCI-only Java 21 executable without app, tests or trainer."""
from pathlib import Path
import zipfile
import sys

src=Path(sys.argv[1] if len(sys.argv)>1 else 'engine/out')/'simplefish'
out=Path(sys.argv[2] if len(sys.argv)>2 else 'SimpleFish-1.4.jar')
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as jar:
    jar.writestr('META-INF/MANIFEST.MF','Manifest-Version: 1.0\r\nMain-Class: simplefish.Uci\r\n\r\n')
    for name in 'Board Book BookData Evaluation Kpk KpkData Neural NetworkData Search Uci'.split():
        path=src/(name+'.class')
        if not path.is_file():
            raise FileNotFoundError(path)
        for file in [path,*sorted(src.glob(name+'$*.class'))]:
            jar.write(file,'simplefish/'+file.name)
