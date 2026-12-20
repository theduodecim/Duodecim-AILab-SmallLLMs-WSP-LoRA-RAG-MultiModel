"""Build the offline dashboard from independently auditable scores. No GPU or network."""
import csv
import json
from pathlib import Path

import published as pub

HERE = Path(__file__).resolve().parent
LAB = HERE.parent
ROOT = LAB.parent
RESULTS = HERE/'results'
MCP = ROOT/'mcp_lab/results'
NAMES = {'control': 'Original GGUF', 'v10': 'WSP V10', 'Hybrid': 'Next Hybrid',
         'native': 'Nativo reconvertido', 'v1': 'LoRA V1', 'WSP': 'WSP reconvertido'}
MODELS = ('control', 'v10', 'Hybrid')
M = 354.483968
TABLES = {
    'A': 'General · ≤500 M', 'B': 'General · ≤1.000 M', 'C': 'Matemáticas', 'D': 'Código',
    'E': 'Instrucciones', 'F': 'Conocimiento', 'G': 'Herramientas', 'H': 'Embeddings',
    'I': 'Evolución', 'J': 'Comparación directa', 'K': 'Eficiencia', 'L': 'SMTR y MCP'
}
GROUPS = []


def read(path):
    return json.loads(path.read_bytes())


def csv_rows(path):
    with path.open(encoding='utf-8-sig', newline='') as handle:
        return list(csv.DictReader(handle))


def block(key, title, note, columns, rows, sources, status='Publicado', order='rank', **extra):
    assert rows and all(len(row) == len(columns)+2 for row in rows), title
    assert all(isinstance(row[1], (int, float)) for row in rows)
    GROUPS.append(dict(key=key, title=title, note=note, columns=columns, rows=rows,
                       sources=sources, status=status, order=order, **extra))


def select(rows, *indices):
    return [[name, m, *[vals[i] for i in indices]] for name, m, *vals in rows]


def external():
    for key, limit in [('A', 500), ('B', 1000)]:
        block(key, 'OlmoBaseEval · modelos base',
              'Media de cinco áreas. Tamaños redondeados de Ai2. La tabla histórica omitía Qwen2.5-0.5B. '
              'El 30,5 pertenece a LFM2.5-350M-Base. Los tres GGUF locales son derivados instruct y quedan sin puesto.',
              ['Media', 'STEM', 'Otras MC', 'QA', 'Matemáticas', 'Código'],
              [row for row in pub.BASE if row[1] <= limit],
              [pub.AI, ('Protocolo', 'https://github.com/allenai/olmicro/blob/main/docs/evaluation.md')])
        block(key, 'Sphota · modelos posentrenados',
              'BF16 en vLLM. La primera media da cuatro votos a IFEval. La segunda promedia seis áreas. '
              'Los GGUF locales no completaron las 16 métricas y quedan sin puesto.',
              ['16 métricas', '6 áreas'], select([r for r in pub.CHAT if r[1] <= limit], 0, 1), [pub.SP])
    block('C', 'Meta · razonamiento e instruct', 'Sin ejemplos, pass@1. Incluye modelos de razonamiento. '
          'No se igualó el presupuesto de generación con el experimento local.',
          ['GSM8K', 'MATH500'], select(pub.REASONING, 0, 1), [pub.META])
    block('C', 'Sphota · GSM8K estricto', 'Cinco ejemplos, greedy, chat y BF16. Cambian el motor, '
          'la cuantización y posiblemente los ejemplos frente al ensayo local.', ['GSM8K'], select(pub.CHAT, 6), [pub.SP])
    block('D', 'Meta · LiveCodeBench v6', 'Sin ejemplos. Pass@1 medio de 16 corridas. No se ejecutó código local.',
          ['LiveCodeBench'], select(pub.REASONING, 2), [pub.META])
    block('D', 'Sphota · programación', 'Evaluación de generación de código con tareas de lm-eval.',
          ['MBPP', 'HumanEval'], select(pub.CHAT, 7, 8), [pub.SP])
    block('E', 'Sphota · IFEval', 'Por prompt e instrucción, estricto y flexible. Sin ejemplos, greedy, '
          'hasta 1.024 tokens, BF16. Contraste externo independiente de la ficha de Liquid.',
          ['Prompt estricto', 'Prompt flexible', 'Instr. estricta', 'Instr. flexible'], select(pub.CHAT, 2, 3, 4, 5), [pub.SP])
    for key, note, cols, idx in [
        ('E', 'Liquid no identifica todas las condiciones ni la agregación del 76,96. No se puede restar del porcentaje local de prompts estrictos.',
         ['IFEval', 'IFBench', 'Multi-IF'], [2, 3, 4]),
        ('F', 'MMLU-Pro y GPQA Diamond son pruebas distintas. Liquid no publica MMLU-Pro para Qwen3.5 Thinking en esta tabla.',
         ['GPQA Diamond', 'MMLU-Pro'], [0, 1]),
        ('G', 'Las dos versiones de BFCL tienen coberturas diferentes. CaseReportBench mide extracción estructurada. Ninguna columna mide SMTR.',
         ['BFCL v3', 'BFCL v4', 'CaseReportBench'], [5, 6, 7])
    ]:
        block(key, 'Liquid AI · fichas de modelos', note, cols, select(pub.LIQUID, *idx), [pub.LIQ, pub.SMALL])
    block('G', 'Google · especialista en herramientas', 'Categorías de una sola interacción, sin ejemplos. '
          'No equivalen al total de BFCL v3 o v4.', ['Simple', 'Multiple', 'Parallel', 'Irrelevancia'],
          [['FunctionGemma 270M IT', 268.098, 61.6, 63.5, 39, 73.7]], [pub.FUNCTION])
    block('H', 'Snowflake · embeddings especializados',
          'SICK-R test, misma revisión y coseno. Resultados declarados en las fichas, divididos por 100. '
          'Los codificadores y la implementación difieren. No se mezclan en un ranking con los GGUF.',
          ['Spearman ρ'], [['Arctic Embed S', 33.212, .6966114097154585],
                           ['Arctic Embed M', 108.892, .6912484963763646]], pub.SNOW, digits=4)


def measurements():
    ci = read(RESULTS/'intervals.json')
    evidence = []
    details = []
    primary = {v: [] for v in MODELS}
    metrics = [
        ('ifeval', 'E', 'IFEval · 541 prompts y 834 instrucciones',
         ['Prompt estricto', 'Prompt flexible', 'Instr. estricta', 'Instr. flexible'],
         ['prompt_strict', 'prompt_loose', 'instruction_strict', 'instruction_loose'],
         'Evaluador de Google. Los cortes por longitud se puntúan tal como llegaron. '
         'El detector de idioma aceptó el caso 3112 por excepción en los tres modelos.'),
        ('sickr', 'H', 'SICK-R · 9.927 pares en inglés', ['Spearman ρ'], ['rho'],
         'Coseno entre vectores de 1.024 dimensiones con pooling medio. Correlación en escala de −1 a 1. '
         'Es una tarea individual de MTEB. No mide recuperación ni uso de herramientas.'),
        ('gsm8k', 'C', 'GSM8K · 1.319 problemas', ['Estricto', 'Flexible', 'Marcador válido'],
         ['strict', 'flexible', 'marker'],
         'Cinco ejemplos fijos. La primera cifra exige el formato ####. La segunda extrae el último número. '
         'La tercera solo mide presencia del patrón, sin comprobar la respuesta.')]
    for task, key, title, cols, names, note in metrics:
        path = RESULTS/(task+'.json')
        shown = 2 if task == 'gsm8k' else 1
        if not path.exists():
            for v in MODELS:
                primary[v].extend([None]*shown)
            continue
        source = (task, 'international/results/'+path.name)
        evidence.append(source)
        data = read(path)
        rho = task == 'sickr'
        rows = []
        for v in MODELS:
            model = data['models'][v]
            values = [model['rho']] if rho else [model['metrics'][k]['pct'] for k in names]
            primary[v].extend(values[:shown])
            rows.append([NAMES[v], M, *values])
        block(key, title, note, cols, rows, [source], 'Verificado local', digits=4 if rho else 2)
        for col, metric in enumerate(names[:shown], 2):
            tag = 'gsm8k_flexible' if metric == 'flexible' else task
            intervals = ci[task]['flexible'] if metric == 'flexible' else ci[task]
            for j, v in enumerate(MODELS[1:], 1):
                pair = 'control-'+v
                contrast = data['paired'][pair]
                stats = contrast if rho else contrast[metric]
                delta = stats['delta_rho' if rho else 'delta_pp']
                details.append(dict(task=tag, label=NAMES[v], base=rows[0][col], value=rows[j][col],
                                    delta=delta, relative=stats['relative_pct'], interval=intervals['paired'][pair],
                                    wins=stats.get('wins'), losses=stats.get('losses'), p=stats.get('p_exact')))
    evidence.append(('Intervalos', 'international/results/intervals.json'))
    rows = [[NAMES[v], M, *primary[v]] for v in MODELS]
    block('J', 'Tres modelos congelados', 'Los tres GGUF comparten arquitectura y vocabulario. '
          'GSM8K estricto exige el formato de respuesta. El diagnóstico flexible busca el último número '
          'en las mismas respuestas. La diferencia cambia de signo para Hybrid.',
          ['IFEval estricto %', 'SICK-R ρ', 'GSM8K estricto %', 'GSM8K flexible %'],
          rows, evidence, 'Verificado local', 'fixed')
    return details


def history():
    rows = read(LAB/'evolution.json')['models']
    block('I', '19 dic · NG1 por HTTP', 'Desarrollo histórico, retención S3, evaluación final independiente y casos profesionales. '
          'El control nativo es una reconversión sin entrenamiento. Las diez variantes terminaron con 0/12 en el banco profesional.',
          ['Hist. /100', 'S3 /36', 'Cobertura %', 'Final /32', 'Prof. /12'],
          [[NAMES.get(x['id'], x['id']), M, x['historical'], x['s3'], x['coverage']*100, x['final']['strict'],
            x['professional']['strict']] for x in rows], [('NG1', 'evolution.csv')], 'Interno', 'fixed')
    wsp = csv_rows(ROOT/'wsp_lab/evolution.csv')
    block('I', '14 dic · WSP V1–V12 por CLI', 'Controles emparejados por CLI. En este protocolo V10 pasa de 35 a 43. '
          'V11 retrocede en lógica y matemática. Las barras conservan el orden de intervención.',
          ['Hist. /100', 'Mat. /30', 'Lógica /30', 'Instr. /20', 'Esp. /20'],
          [['Original' if x['version']=='control' else 'WSP '+x['version'].upper(), M,
            *[int(x[k]) for k in ('dev_pct', 'math', 'logic', 'instruction', 'text')]] for x in wsp],
          [('WSP', '../wsp_lab/evolution.csv')], 'Interno', 'fixed')
    s3 = csv_rows(ROOT/'wsp_lab/s3/ranking.csv')
    block('I', '14 dic · WSP V13–V21 por HTTP', 'V10 continúa como referencia general. Ninguna de estas variantes '
          'superó los criterios de retención.', ['Hist. /100', 'S3 /36', 'Cobertura %', 'Conflictos'],
          [['Original' if x['modelo']=='control' else 'WSP '+x['modelo'].upper(), M,
            *[float(x[k]) for k in ('histórico', 'estricto', 'cobertura_pct', 'conflictos')]] for x in s3],
          [('S3', '../wsp_lab/s3/ranking.csv')], 'Interno', 'fixed')
    block('K', 'Motor · GTX 1660 Ti, 6 GB', 'PP512 y TG256 sintéticos, cinco repeticiones. '
          'La lectura de VRAM es global con el servidor cargado. MB decimales de archivo completo.',
          ['TG256 tok/s', 'DE', 'PP512 tok/s', 'MB', 'VRAM MiB'],
          [[NAMES.get(x['id'], x['id']), M, x['tg'], x['speed']['tg']['sd'], x['speed']['pp']['mean'],
            x['size']/1e6, x['mem_mib']['loaded']] for x in rows], [('NG1', 'evolution.json')], 'Interno', 'fixed')
    stream = []
    for x in rows:
        c = x['contexts']['460']
        stream.append([NAMES.get(x['id'], x['id']), M,
                       *[c[k]['median'] for k in ['decode', 'ttft_ms', 'prompt', 'out']]])
    block('K', 'Cliente · streaming largo', 'Medianas de tres consultas libres. La respuesta de Hybrid tiene '
          'solo 11 tokens de salida en la mediana. No demuestra velocidad sostenida en textos largos y correctos.',
          ['Generación tok/s', 'TTFT ms', 'Entrada', 'Salida'], stream, [('NG1', 'evolution.json')], 'Interno', 'fixed')


def system():
    def source(text, filename):
        return (text, '../mcp_lab/results/'+filename)
    dev = 'benchmark-queries-2026-12-19T17-40-37-283Z.json'
    val = 'benchmark-validation-2026-12-19T17-40-42-713Z.json'
    ensemble = 'ensemble-benchmark-2026-12-19T16-49-12-928Z.json'
    records = [read(MCP/name)['results'] for name in (dev, val)]
    labels = {'A': 'Nombre', 'B': 'Descripción', 'C': 'Bilingüe', 'D': 'Multivector', 'E': 'Fusión 70/30',
              'F': 'Híbrido inicial', 'G': 'Léxico inicial', 'H': 'Híbrido corregido', 'I': 'Léxico corregido'}
    rows = []
    for letter, label in labels.items():
        if letter == 'E':
            selected = next(r for r in read(MCP/ensemble)['experiments'] if r['weightC'] == .7)
            values = [selected['top1']*100, selected['top3']*100, None, None]
        else:
            values = []
            for split in records:
                record = next(x for k, x in split.items() if k.startswith(letter+'_'))
                assert record['validQueries'] == 26
                values.extend([record['top1']*100, record['top3']*100])
        rows.append([letter+' · '+label, M, *values])
    block('L', 'SMTR · selección entre 13 herramientas', '26 consultas válidas por partición. '
          'H supera a I por 3 aciertos en validación (+11,54 pp) y pierde 1 en desarrollo. '
          'La comparación F/G anterior fue 19 frente a 15. No se midió E en validación.',
          ['Dev Top 1 %', 'Dev Top 3 %', 'Val Top 1 %', 'Val Top 3 %'], rows,
          [source('Desarrollo', dev), source('Validación', val), source('Fusión', ensemble)], 'Sistema', 'fixed')
    reject, links = [], []
    for name, file in [('F', 'rejection-results.json'), ('H', 'rejection-fixed-results.json')]:
        data = read(MCP/file)
        links.append(source(name, file))
        for k, label in [('best', 'desarrollo'), ('validation', 'validación')]:
            x = data[k]
            reject.append([name+' · '+label, M, 100*x['precision'], 100*x['coverage'], x['threshold'],
                           x['margin'], x['correct'], x['wrong'], x['rejected'], x['falseAccept'], x['trueReject']])
    block('L', 'Confianza y rechazo', 'Precisión entre aceptadas y cobertura sobre todas. '
          'Negativas en desarrollo y validación, 4 y 14 respectivamente. La confianza es una puntuación de ranking. '
          'Los umbrales de H se evaluaron aparte del cliente universal.',
          ['Precisión %', 'Cobertura %', 'Umbral', 'Margen', 'Aciertos', 'Errores válidos', 'Válidas rechaz.', 'Falsas acept.', 'Neg. rechaz.'],
          reject, links, 'Sistema', 'fixed')
    log = ('Bitácora SMTR', '../docs/progress/2026-12-19-smtr-lab.md')
    block('L', 'Universal MCP v0.3 · MVP experimental',
          'Se verificaron ping, descubrimiento de directorios permitidos y lectura de un texto del sandbox. '
          'Argumentos por reglas y AJV. Sin validación autónoma ni calibración entre dominios. '
          'La versión musical v0.2 conserva la confirmación de escritura.',
          ['TuxGuitar', 'Filesystem', 'Descubiertas', 'Autorizadas de lectura'],
          [['2 servidores', M, 13, 14, 27, 6]], [log, ('Cliente', '../mcp_lab/universal.mjs'),
          ('Atlas', '../docs/architecture/index.html')], 'Sistema', 'fixed')
    files = sorted(MCP.glob('concurrency-2026-12-19T17-*.json'))
    concurrency = []
    for i, f in enumerate(files):
        x = read(f)
        peak = max(x['summary'], key=lambda r: r['requestsPerSecond'])
        count = sum(r['requests'] for r in x['summary'])
        errors = sum(r['errors'] for r in x['summary'])
        concurrency.append([f"Serie {i+1}", M, peak['requestsPerSecond'], x['serverSlots'],
                            x.get('serverBatch', 512), peak['concurrency'], peak['p95Ms'], count, errors])
    assert len(files) == 6 and sum(row[-2] for row in concurrency) == 4500
    block('K', 'SMTR · concurrencia del enrutador F', 'Incluye embedding y ranking, sin invocar herramientas. '
          'Una pasada por configuración. Lote 512 reconstruido de la bitácora para las primeras cuatro series. '
          'Las columnas de concurrencia y p95 corresponden al máximo de cada serie.',
          ['Pico solic./s', 'Slots', 'Lote', 'Concurrentes', 'p95 ms', 'Solicitudes', 'Errores'],
          concurrency, [log]+[source(str(i+1), p.name) for i, p in enumerate(files)], 'Sistema', 'fixed')
    perf = 'performance-hybrid-2026-12-19T17-35-47-083Z.json'
    seq = read(MCP/perf)
    block('K', 'SMTR · latencia secuencial', '150 consultas en el recorrido de F. Medias por etapa con un índice precalculado.',
          ['Total ms', 'Embedding ms', 'Ranking ms', 'Total p95 ms', 'Solic./s'],
          [['Hybrid + F', M, seq['total']['mean'], seq['embedding']['mean'], seq['ranking']['mean'],
            seq['total']['p95'], seq['requestsPerSecond']]], [source('Medición', perf)], 'Sistema', 'fixed')


def build():
    GROUPS.clear()
    details = measurements()
    external()
    history()
    system()
    embedded = dict(tables=TABLES, groups=GROUPS, comparisons=details)
    content = 'globalThis.duodecimData = '+json.dumps(embedded, ensure_ascii=False, allow_nan=False, indent=1)+';\n'
    (RESULTS/'dashboard.js').write_bytes(content.encode('utf8'))
    with (RESULTS/'comparison.csv').open('w', encoding='utf-8-sig', newline='') as out:
        writer = csv.writer(out)
        writer.writerow(['tabla', 'grupo', 'estado', 'modelo_o_serie', 'M', 'métrica', 'valor',
                         'puesto_en_grupo', 'n_con_dato', 'fuentes', 'diferencia_vs_original',
                         'unidad_diferencia', 'relativa_pct', 'IC95_inf', 'IC95_sup', 'gana', 'pierde', 'p_exacta'])
        paired = {(c['task'], c['label']): c for c in details}
        for group in sorted(GROUPS, key=lambda g: g['key']):
            sources = [url if url.startswith('https://') else '../../'+url for _, url in group['sources']]
            for i, label in enumerate(group['columns'], 2):
                valid = [r[i] for r in group['rows'] if r[i] is not None]
                for row in group['rows']:
                    value = row[i]
                    rank = 1+sum(x > value for x in valid) if group['order']=='rank' and value is not None else ''
                    extra = [None]*8
                    if group['key'] == 'J':
                        task = ('ifeval', 'sickr', 'gsm8k', 'gsm8k_flexible')[i-2]
                        c = paired.get((task, row[0]))
                        if c:
                            extra = [c['delta'], 'rho' if task == 'sickr' else 'pp', c['relative'],
                                     *(c['interval'] or (None, None)), c['wins'], c['losses'], c['p']]
                    writer.writerow([group['key'], group['title'], group['status'], *row[:2], label, value,
                                     rank, len(valid), ' | '.join(sources), *extra])
    print(len(GROUPS), 'groups,', len(details), 'paired comparisons')


if __name__ == '__main__':
    build()
