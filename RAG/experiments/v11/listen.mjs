import { load, out } from './protocol.mjs'
import { join } from 'node:path'
import { writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
const { rows, summary } = load('rank')
const hash = (x) => createHash('sha256').update(x).digest('hex')
const folder = join(out, 'blind')
mkdirSync(folder, { recursive: true })
const unique = new Map()
for (const r of rows.filter((x) => x.valid && x.arm !== 'X')) {
  const key = hash(r.id + JSON.stringify(load(r.id + r.arm + '-gp5').actual))
  if (!unique.has(key)) unique.set(key, [])
  unique.get(key).push(r)
}
const map = []
for (const [k, group] of unique) {
  const code = k.slice(0, 10)
  // The title is embedded in GP5. Create neutral titles in the separate Python packager.
  map.push({
    code,
    file: group[0].file,
    arms: group.map((r) => r.id + r.arm),
    prompt: load('ref-' + group[0].id).s.prompt,
  })
}
map.sort((a, b) => a.code.localeCompare(b.code))
writeFileSync(join(out, 'blind-key.json'), JSON.stringify(map, null, 2))
writeFileSync(
  join(folder, 'escucha.csv'),
  '\ufeffarchivo,consigna,fraseo_1a5,ritmo_1a5,armonia_1a5,estilo_1a5,originalidad_1a5,tocabilidad_1a5,notas\r\n' +
    map.map((r) => r.code + '.gp5,"' + r.prompt + '",,,,,,,').join('\r\n'),
)
const esc = (s) =>
  String(s ?? '—')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const cell = (x, tag = 'td') => '<' + tag + '>' + esc(x) + '</' + tag + '>'
const cols = ['arm', 'score', 'validScore', 'common', 'valid', 'calls', 'ms', 'input', 'output']
const dims = [
  'recovery',
  'adherence',
  'rhythm',
  'melody',
  'harmony',
  'technique',
  'style',
  'diversity',
  'fidelity',
  'originality',
]
const labels = [
  'Recuperación',
  'Adherencia',
  'Ritmo',
  'Melodía',
  'Armonía',
  'Técnica',
  'Estilo',
  'Diversidad',
  'Fidelidad',
  'Originalidad',
]
const head = (xs) => '<tr>' + xs.map((x) => cell(x, 'th')).join('') + '</tr>'
const title = [
  'Variante',
  'Operativa',
  'Válidas',
  'Común',
  'N válidas',
  'Llamadas',
  'ms/consigna',
  'Entrada',
  'Salida',
]
const table = (data, keys, headers) =>
  '<div><table>' +
  head(headers) +
  data.map((r) => '<tr>' + keys.map((k) => cell(r[k])).join('') + '</tr>').join('') +
  '</table></div>'
let html = `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Musical RAG 1.1</title>
<style>body{background:#11151b;color:#e3ecf3;font:16px/1.5 system-ui;max-width:1200px;margin:auto;padding:24px}a,strong,h2{color:#8ce6d6}div{overflow:auto}table{border-collapse:collapse;width:100%;font-size:14px}td,th{padding:8px;text-align:right;border-bottom:1px solid #314153;white-space:nowrap}th{text-align:right;color:#8ce6d6}summary{cursor:pointer;padding:12px 0}p{max-width:85ch}details{border-bottom:1px solid #314153}pre{white-space:pre-wrap;overflow-wrap:anywhere}h1{font-weight:600}</style>
<h1>Musical RAG · 1.1</h1><p>Informe local privado. Abrí primero la carpeta blind para escuchar sin ver las variantes. Cada GP5 requiere un lector de tablaturas.</p>
<p>A sin referencias · B etiquetas · C perfil · D ejemplos · X réplica de D · E selección de D y X · F revisión de E · G plan previo a D · H perfil de C sin ejemplo de sintaxis.</p>
<h2>Comparación automática</h2><p>La nota operativa cuenta ausencias y fallos como cero. La común excluye recuperación y usa sólo GP5 válidos. Los costes incluyen candidatos y planes compartidos y excluyen esperas entre llamadas. Tokens informados por el proveedor.</p>`
html += table(summary, cols, title) + table(summary, ['arm', ...dims], ['Variante', ...labels])
html +=
  '<h2>Repetición entre consignas</h2><p>Control posterior sin efecto en la nota. Se descuenta la octava fijada por el pedido y se omite el tempo. El ejemplo mide piezas que reutilizaron el compás de sintaxis.</p>'
html += table(
  load('audit').crossPrompt,
  ['arm', 'valid', 'unique', 'slotExample', 'medianValidMs'],
  ['Variante', 'Válidas', 'Secuencias distintas', 'Con ejemplo', 'Mediana ms válidas'],
)
html += '<h2>Composiciones por consigna</h2>'
for (const { id, prompt } of load('design').specs) {
  const ref = load('ref-' + id)
  html +=
    '<h3>' +
    id +
    ' · ' +
    esc(prompt) +
    '</h3><p>' +
    esc(ref.s.bpm) +
    ' BPM · ' +
    esc(ref.support) +
    ' ventanas de guitarra con las etiquetas buscadas. <a href="ref-' +
    id +
    '.json">Fuentes y perfil</a></p>'
  for (const r of rows.filter((x) => x.id === id)) {
    const n = id + r.arm
    html +=
      '<details><summary>' +
      esc(r.arm) +
      ' · ' +
      (r.valid ? esc(r.score) + ' / 100' : esc(r.reason)) +
      ' · ' +
      esc(r.model) +
      '</summary>'
    if (r.valid) {
      html +=
        '<a href="listen/' +
        n +
        '.gp5">Abrir GP5</a> · <a href="' +
        n +
        '-music.json">Eventos y metas</a> · <a href="' +
        n +
        '-gp5.json">Relectura</a>'
      html += table([r], dims, labels)
    }
    if (r.source && r.model) {
      const call = load(r.source)
      html +=
        '<p>Fuente ' +
        esc(r.source) +
        ' · ' +
        esc(r.calls) +
        ' llamadas · ' +
        esc(r.ms) +
        ' ms · Metas pendientes ' +
        esc(r.missed || 'ninguna') +
        '</p><pre>' +
        esc(call.trace.prompt) +
        '\n\n' +
        esc(call.trace.raw) +
        '</pre>'
    }
    html += '</details>'
  }
}
writeFileSync(join(out, 'index.html'), html + '</html>')
