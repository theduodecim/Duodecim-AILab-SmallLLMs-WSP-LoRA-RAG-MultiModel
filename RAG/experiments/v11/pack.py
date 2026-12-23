from pathlib import Path
import importlib, json, zipfile,sys
module=importlib.import_module('export')
if '--confirm' not in sys.argv:
    raise SystemExit('Pass --confirm to write the blind set')
gp=module.gp
base=module.base
mapping=json.loads((base/'blind-key.json').read_text())
folder=base/'blind'
with zipfile.ZipFile(base/'escucha.zip','w',zipfile.ZIP_DEFLATED) as z:
    z.write(folder/'escucha.csv','escucha.csv')
    for entry in mapping:
        song=gp.parse(str(module.folder/entry['file']))
        original=module.readback(song)
        song.title=entry['code']
        path=folder/(song.title+'.gp5')
        gp.write(song,str(path),version=(5,1,0))
        check=gp.parse(str(path))
        assert check.title==song.title and check.tempo==song.tempo and module.readback(check)==original
        z.write(path,path.name)
print(len(mapping),'blind files verified')
