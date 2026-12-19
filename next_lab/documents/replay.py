"""Re-render the two validated source records without calling the model or changing its selection."""
from pipeline import START,source,validate,strict_json,render,markdown,FIELDS
from pathlib import Path
from io import BytesIO
from pypdf import PdfReader
import hashlib,json
B=START.parent.parent/'benchmarks/next'
def reproduce(src,old,dst):
    data=source(src)
    raw=(old/'notas.json').read_bytes()
    item=strict_json(raw)
    validate(data,item)
    pdf=render(item,FIELDS)
    md=markdown(item,FIELDS)
    parsed=PdfReader(BytesIO(pdf))
    def flat(x):return ''.join(x.split())
    cover=flat(parsed.pages[0].extract_text())
    for decision in item['secciones']['decisiones'][:3]:
        assert flat(decision['texto']) in cover
    if item['secciones']['revision']:assert 'Revisarantesdecompartir' in cover
    dst.mkdir(exist_ok=True)
    blobs={'notas.json':raw,'notas.pdf':pdf,'notas.md':md.encode()}
    for k,v in blobs.items():
        if (dst/k).exists():assert (dst/k).read_bytes()==v
        else:(dst/k).write_bytes(v)
    return dict(pages=len(parsed.pages),selection=item['seleccion'],decisions_checked=len(item['secciones']['decisiones'][:3]),
        sha256={k:hashlib.sha256(v).hexdigest() for k,v in blobs.items()})
if __name__=='__main__':
    lab=B/'long-notes'
    result=dict(lesson=reproduce(START/'clase.txt',START/'demo_Hybrid',START/'ejemplo'),
        meeting=reproduce(lab/'acta.txt',lab/'output',lab/'verified'))
    print(result)
    path=START.parent/'results/cover.json'
    if path.exists():assert result==strict_json(path.read_bytes())
    else:path.write_bytes(json.dumps(result,indent=2).encode())

