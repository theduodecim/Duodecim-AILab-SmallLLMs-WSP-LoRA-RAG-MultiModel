"""Offline, regenerable measurement panel. Document assistance is excluded."""
from measure import H,D,B,read,save,sha,stat
from run import metrics,gate
from collections import Counter
import csv,html,json,statistics as st
def new(rows):
    return {k:sum(r['g'][k] for r in rows) for k in ('strict','semantic','format','omitted','wrong','extra','unparsed','atoms','correct_atoms')}
def build():
    lock=read(H/'locked.json') if (H/'locked.json').exists() else {}
    teacher=[read(p) for p in sorted(D.glob('NGD*-teacher.json'))]
    reports=[]
    for v in ('control','v10','native','v1','WSP','Mixed','Curriculum','Hybrid','Half','Blend'):
        p=D/f'{v}-dev.json'
        if not p.exists():continue
        x=read(p)
        s=x['s3']['summary']
        n=x['new']
        m=metrics(v)
        item=dict(id=v,**m,sha256=x['sha256'],size=x['bytes'],params=x['bench'][1]['model_n_params'],mem_mib=x['mem'],
            categories={c:new([r for r in n if r['category']==c]) for c in dict.fromkeys(r['category'] for r in n)},
            ng1=new(n),s3_groups=s['groups'],speed=dict(tg=x['tg'],pp=x['pp']),sustained=s['sustained'],
            gpu=x['gpu_snapshot'],ram_available_mib=x['ram_available_mib'],passed=gate(v),capped=len(s['capped']))
        item['contexts']={str(l):{k:stat([r[k] for r in x['profile'] if r['repeats']==l]) for k in
            ('prompt','out','prefill','decode','ttft_ms','wall_ms')} for l in (6,140,460)}
        if teacher:item['overlap8']=new([r for r in n if r['id'] in {a['id'] for a in teacher}])
        for tag in ('final','professional'):
            path=D/f'{v}-{tag}.json'
            if path.exists():
                data=read(path)
                assert data['sha256']==x['sha256']==lock['models'][v]
                rows=data.get('new',data.get('rows'))
                item[tag]=new(rows)
                item[tag+'_groups']={c:new([r for r in rows if r['category']==c]) for c in dict.fromkeys(r['category'] for r in rows)}
                if tag=='professional':item['ppl']=data.get('ppl')
        reports.append(item)
    out=dict(models=reports,locked=lock,teacher=dict(n=len(teacher),**new(teacher)))
    save(H/'evolution.json',out)
    cols='id historical math logic instruction text s3 coverage conflict ng total tg passed size params sha256'.split()
    with (H/'evolution.csv').open('w',newline='',encoding='utf8') as f:
        w=csv.writer(f)
        w.writerow(cols+['ng_final','professional','ppl','gen_sd','pp512','medium_ttft','medium_decode','long_ttft','long_decode'])
        for m in reports:
            w.writerow([m[k] for k in cols]+[m.get(key,{}).get('strict') for key in ('final','professional')]+[m.get('ppl'),m['speed']['tg']['sd'],m['speed']['pp']['mean']]+[m['contexts'][length][metric]['median'] for length in ('140','460') for metric in ('ttft_ms','decode')])
    def table(headers,rows):
        return '<div><table><thead><tr>'+''.join('<th>'+s+'</th>' for s in headers.split('|'))+'</tr></thead><tbody>'+''.join('<tr>'+''.join('<td>'+str(z)+'</td>' for z in cells)+'</tr>' for cells in rows)+'</tbody></table></div>'
    def bar(num,total):
        return f'<span style="--value:{100*num/total:.1f}%">{num}</span>'
    def link(v,tag='dev'):return f'<a href="results/{v}-{tag}.json">{v}</a>'
    blocks=['''<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Duodecim · NG1</title><style>
body{margin:4vw auto;padding:0 4vw;background:#f5f4ef;color:#133338;font:16px/1.48 system-ui;max-width:1240px}h1{font-size:clamp(30px,4vw,58px);line-height:1.05;letter-spacing:-.04em;margin:18px 0}h2{margin:34px 0 7px;font-size:23px}
small{color:#017869;letter-spacing:.12em;font-weight:700}div{overflow:auto;border:1px solid #d2dfdb;border-radius:9px}table{width:100%;white-space:nowrap;font-variant-numeric:tabular-nums;border-collapse:collapse;background:white;font-size:14px}
td,th{padding:10px 12px;text-align:right;border-bottom:1px solid #e7edeb}td:first-child,th:first-child{text-align:left;font-weight:700}
th{color:white;background:#15383c;font-weight:500}a{color:#026858}span{display:block;min-width:44px;background:linear-gradient(90deg,#beebe0 var(--value),#f5f7f6 var(--value));padding:2px 7px;border-radius:4px}tr:hover{background:#f2fbf9}p{max-width:90ch}article{background:#e4eee9;padding:16px 24px;border-left:4px solid #117465}footer{margin:40px 0}</style>
<link rel="stylesheet" href="international/dashboard.css">
<section id="international" aria-label="Comparación internacional">
<p>Comparación internacional · <a href="../docs/progress/2026-12-19-international.md">Resultados y metodología</a></p>
</section>
<script src="international/results/dashboard.js"></script>
<script src="international/dashboard.js"></script>
<small id="ng1">DUODECIMMODEL &nbsp; / &nbsp; NEXT GENERATION &nbsp; / &nbsp; NG1</small><h1>Calidad y rendimiento local</h1>
<p>GTX 1660 Ti · llama.cpp b12977 · Q4_K_M · 354.483.968 parámetros. Abrí el nombre de un modelo para consultar las respuestas crudas de desarrollo.</p>''']
    if lock:
        blocks.append(f'<article>Referencia general <b>V10</b> · Candidato congelado <b>{lock["selected"]}</b> · Superaron los criterios de desarrollo <b>{", ".join(lock["eligible"]) or "ninguno"}</b>. El conjunto final no interviene en la selección.</article>')
    blocks+=['<h2>Resultados por banco</h2><p>Aciertos estrictos. Se ordenan por suma de los tres bancos de desarrollo. Los dos últimos bancos se abren después de congelar la selección. Los guiones indican mediciones pendientes.</p>',
        table('Variante|Hist. /100|S3 /36|Cobertura S3|Conflictos S3|NG /32|Final /32|Prof. /12|PPL local',[
        [link(m['id']),bar(m['historical'],100),bar(m['s3'],36),f"{100*m['coverage']:.1f}%",m['conflict'],bar(m['ng'],32)]+
        [bar(m[k]['strict'],32 if k=='final' else 12) if k in m else '—' for k in ('final','professional')]+[m.get('ppl') or '—'] for m in sorted(reports,key=lambda a:-a['total'])]),
        '<h2>Desarrollo histórico</h2>',table('Variante|Matemáticas /30|Lógica /30|Instrucciones /20|Español /20',[[m['id']]+[m[k] for k in ('math','logic','instruction','text')] for m in reports]),
        '<h2>NG1 por área</h2><p>Cuatro casos por categoría en desarrollo. Semántica y formato se contabilizan por separado sobre los 32 casos.</p>',
        table('Variante|Lógica|Mat.|Código|Instr.|Idioma|Estruct.|Docs.|Resumen|Semántica|Formato',[[m['id']]+[x['strict'] for x in m['categories'].values()]+[m['ng1']['semantic'],m['ng1']['format']] for m in reports])]
    if teacher:blocks.append('<p>Submuestra común, primer caso por área de NG1 dev. Aciertos estrictos sobre '+str(len(teacher))+'. Qwen4 '+str(new(teacher)['strict'])+' · '+' · '.join(m['id']+' '+str(m['overlap8']['strict']) for m in reports)+'.</p>')
    blocks+=['<h2>Rendimiento de inferencia</h2><p>Promedio y desviación muestral de generación, y promedio de prefill en tokens por segundo. Cinco pasadas sintéticas por modelo. Las tres últimas columnas son medianas del contexto largo, con tres repeticiones y hasta 128 tokens de salida.</p>',
        table('Variante|TG256 ± DE|PP512|VRAM total MiB|Entrada|TTFT ms|Generación tok/s',[
         [m['id'],f"{m['tg']:.1f} ± {m['speed']['tg']['sd']:.1f}",round(m['speed']['pp']['mean']),m['mem_mib']['loaded']]+[round(m['contexts']['460'][k]['median'],1) for k in ('prompt','ttft_ms','decode')] for m in reports]),
         '<footer><a href="evolution.csv">CSV</a> · <a href="evolution.json">Datos completos</a> · <a href="design.md">Diseño</a> · <a href="README.md">Informe</a></footer></html>']
    if lock and (D/'Hybrid-repeat.json').exists():
        blocks.insert(-1,'<h2>Decisión y comprobaciones</h2><p>Hybrid reprodujo las 168 respuestas de desarrollo. En el conjunto final sumó dos aciertos de lectura de código y uno de extracción frente a V10. Con tres diferencias sobre 32 y p = 0,25 no se demuestra superioridad general. Los diez modelos fallaron las 12 tareas profesionales estrictas. El ejemplo de PDF usa selección restringida de citas y reglas externas.</p><p><a href="documents/ejemplo/notas.pdf">Ejemplo de clase</a> · <a href="paired.json">Casos ganados y perdidos</a> · <a href="hashes.json">SHA-256</a> · <a href="results/Hybrid-repeat.json">Repetición</a> · <a href="results/Hybrid-tuning.json">Configuraciones de motor</a></p>')
        methods={'WSP':('native','Delta V10 en 6 tensores verificados'),'Mixed':('native','Respuestas de Qwen4 y repaso mezclados'),'Curriculum':('native','Mismos datos ordenados por dificultad'),'Hybrid':('Curriculum','Delta V10 posterior a LoRA'),'Half':('native','Mitad del vector Curriculum'),'Blend':('Half','Delta V10 posterior al escalado')}
        details=[]
        for name,(parent,method) in methods.items():
            a,b=metrics(name),metrics(parent)
            details.append([link(name,'weights'),parent,method,*[f'{a[k]-b[k]:+}' for k in ('historical','s3','ng')],link(name,'final'),link(name,'professional')])
        blocks.insert(-1,'<h2>Cambios frente al padre</h2><p>Diferencias en aciertos. La primera columna abre el registro de pesos.</p>'+table('Variante|Padre|Intervención|Hist.|S3|NG|Final|Prof.',details))
    (H/'index.html').write_bytes('\n'.join(blocks).encode())
if __name__=='__main__':build()

