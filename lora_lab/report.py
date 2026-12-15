"""Build the standalone session-four panel from completed evaluations only."""
from native import LAB, WORK, dump, read
from evaluate_local import RESULTS, score, rt
import html, csv

def rows():
    records={}
    for v in ['control','v10','native','v1']:
        path=RESULTS/f'{v}.json'
        if not path.exists():continue
        data=read(path)
        h=data['historical']['summary']
        s=data['coverage']['summary']
        timing=data['speed'][1]
        result=dict(id=v,history=h['correct'],categories={k:d['correct'] for k,d in h['categories'].items()},
            strict=s['strict'],coverage=s['coverage'],facts=s['factual'],conflicts=s['conflict'],format=s['format'],
            semantic=s['semantic'],groups={k:g['coverage'] for k,g in s['groups'].items()},
            long=s['sustained'],prefill=data['speed'][0]['avg_ts'],tg=timing['avg_ts'],sd=timing['stddev_ts'],
            ms=s['median_wall_ms'],vram=data['coverage']['vram_mib'],bytes=data['config']['bytes'],
            sha256=data['config']['sha256'],params=timing['model_n_params'])
        for stage in ('probes','internal'):
            f=RESULTS/f'{stage}-{v}.json'
            if f.exists():
                item=read(f)
                assert item['config']['sha256']==result['sha256']
                result[stage]=item['summary']['strict'] if stage=='probes' else item['correct']
        if v!='v10':
            ref=read(RESULTS/'v10.json')
            result['vs_v10']=score.compare(data['coverage']['graded'],ref['coverage']['graded'])
        records[v]=result
    return records

def decision(records):
    if 'native' not in records or 'v1' not in records:return None
    w,b,m=[records[x] for x in ('v10','native','v1')]
    checks=dict(coverage=m['coverage']>=w['coverage']+.1-1e-6,above_conversion=m['coverage']>b['coverage'],
        conflicts=m['conflicts']<=w['conflicts'],
        groups=all(m['groups'][k]>w['groups'][k] for k in ('restricciones','completitud')),
        historical=all(m['categories'][k]>=x for k,x in w['categories'].items()),
        size=abs(m['bytes']/w['bytes']-1)<=.03,parameters=m['params']==354483968,
        speed=m['tg']>=200,long_answers=bool(m['long']) and min(m['long'].values())>=200)
    frozen=dict(id='v1',sha256=m['sha256'],checks=checks,eligible=all(checks.values()),promoted=False,
                development=rt.digest(records))
    dest=LAB/'selection.json'
    if dest.exists():assert read(dest)==frozen
    else:dump(dest,frozen)
    return frozen

def pct(n):return f'{n*100:.2f} %'.replace('.',',')
def publish():
    models=rows()
    freeze=decision(models)
    corpus=read(LAB/'data/manifest.json')
    attempt=read(RESULTS/'preflight.json')
    data=dict(reference='v10',models=models,selection=freeze,first_attempt=attempt)
    dump(LAB/'comparison.json',data)
    with (LAB/'comparison.csv').open('w',encoding='utf-8-sig',newline='') as f:
        fields='id history math logic instruction text coverage facts strict semantic format conflicts probes internal tg sd prefill ms bytes params sha256'.split()
        writer=csv.DictWriter(f,fieldnames=fields,extrasaction='ignore')
        writer.writeheader()
        for r in models.values():writer.writerow({**r,**r['categories']})
    names={'control':'V0 · original','v10':'V10 · WSP','native':'Control convertido','v1':'LoRA V1'}
    def cell(v):
        return f'<td>{html.escape(str(v))}</td>'
    def row(v,r):
        return '<tr><th><a href="results/'+v+'.json">'+names[v]+'</a></th>'+''.join(map(cell,[
            r['history'],*r['categories'].values(),pct(r['coverage']),pct(r['facts']),r['strict'],r['semantic'],
            r['format'],r['conflicts'],f"{r['tg']:.2f} ± {r['sd']:.2f}",f"{r['ms']:.0f}"]))+'</tr>'
    body=''.join(row(v,r) for v,r in models.items())
    charts=''
    for k in models['v10']['groups']:
        charts+='<section><h3>'+html.escape(k.capitalize())+'</h3>'
        for v,r in models.items():
            q=r['groups'][k]
            charts+=f'<div class="bar {v}"><span>{names[v]}</span><div><i style="width:{100*q:.3f}%"></i></div><b>{pct(q)}</b></div>'
        charts+='</section>'
    diagnostics=''
    for v,r in models.items():
        diagnostics+=f'<p><strong>{names[v]}</strong> · <a href="results/probes-{v}.json">{r.get("probes","—")}/32 nuevas</a> · <a href="results/internal-{v}.json">{r.get("internal","—")}/48 internas</a></p>'
    blocked=not (WORK/'smoke/pass.json').exists() and freeze is None
    stage='Bloqueado antes del primer paso' if blocked else ('Piloto congelado para revisión' if freeze else 'En evaluación')
    reason=('Sin acceso a los pesos nativos ni a PyTorch desde la terminal. El entrenamiento y la exportación están pendientes.'
            if blocked else 'V10 permanece congelado hasta completar una validación posterior al cierre de selección.')
    text=(LAB/'panel.in').read_text(encoding='utf-8-sig')
    for key,value in dict(BODY=body,CHARTS=charts,TESTS=diagnostics,STATUS=stage,DETAIL=reason,
        COVER=pct(models['v10']['coverage']),TRAIN=str(corpus['splits']['train']['n']),
        VALID=str(corpus['splits']['valid']['n'])).items():
        text=text.replace('@@'+key+'@@',value)
    assert '@@' not in text
    (LAB/'index.html').write_text(text,encoding='utf-8')
if __name__=='__main__':publish()
