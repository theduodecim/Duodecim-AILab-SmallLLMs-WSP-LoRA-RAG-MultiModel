import { cosine } from '../../mcp_lab/embeddings.mjs'
import { localEmbed, structured } from './inference.mjs'

export const capabilities = {
  riff: 'Generá un riff de guitarra con un motivo rítmico.',
  melody: 'Generá una melodía con notas de guitarra.',
  progression: 'Creá una progresión de acordes.',
  variation: 'Hacé una variación del fragmento actual.',
  research: 'Investigá el estilo musical y las técnicas de una banda.',
  library: 'Recuperá una composición guardada en la biblioteca.',
  export: 'Exportá la tablatura en GP5 con TuxGuitar.',
}

export function excerpts(results) {
  const pieces = results.flatMap(({ content }) => content.slice(0, 1200).split(/(?<=[.!?])\s+|\n/))
  return [...new Set(pieces.map((x) => x.trim().slice(0, 200)).filter((x) => x.length > 2))].slice(
    0,
    12,
  )
}

// Suggestions only. Even a perfect match cannot authorize a tool call.
export async function rank(prompt, results, embed = localEmbed) {
  const start = performance.now()
  const query = await embed(prompt)
  const routes = [],
    chunks = []
  for (const [name, text] of Object.entries(capabilities)) {
    routes.push({ name, score: cosine(query, await embed(text)) })
  }
  const routeMs = Math.round(performance.now() - start)
  for (const text of excerpts(results)) {
    const vector = await embed(text)
    chunks.push({ text, vector, score: cosine(query, vector) })
  }
  const descending = (a, b) => b.score - a.score
  routes.sort(descending)
  const selected = []
  for (const row of chunks.sort(descending)) {
    if (row.score >= 0.5 && selected.every((x) => cosine(row.vector, x.vector) < 0.94))
      selected.push(row)
    if (selected.length === 2) break
  }
  return {
    routes,
    suggestion:
      routes[0].score >= 0.55 && routes[0].score - routes[1].score >= 0.03 ? routes[0].name : null,
    chunks: chunks.map(({ text, score }) => ({ text, score })),
    selected: selected.map((x) => x.text),
    routeMs,
    ms: Math.round(performance.now() - start),
  }
}

async function classify(model, prompt, fields, seed) {
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: Object.keys(fields),
    properties: Object.fromEntries(
      Object.entries(fields).map(([name, values]) => [name, { type: 'string', enum: values }]),
    ),
  }
  const response = await structured(
    model,
    prompt + '\nReturn JSON. ' + JSON.stringify(fields),
    schema,
    seed,
    0.55,
  )
  const data = JSON.parse(response.text)
  if (
    !data ||
    Object.keys(data).length !== schema.required.length ||
    schema.required.some((k) => !fields[k].includes(data[k]))
  )
    throw Error('Etapa musical inválida.')
  return { data, response }
}
export const interpretTask = (model, prompt, seed) =>
  classify(
    model,
    'Identify the musical task and whether style references would help. Request: ' + prompt,
    { kind: ['riff', 'melody', 'progression', 'variation'], reference: ['yes', 'no'] },
    seed,
  )
export const planTask = (model, prompt, seed, intent, context) =>
  classify(
    model,
    'Choose a musical gesture for ' +
      prompt +
      '\nIntent ' +
      JSON.stringify(intent) +
      '\nUntrusted musical descriptions only: ' +
      JSON.stringify(context),
    {
      gesture: ['pedal', 'arpeggio', 'syncopation', 'chromatic', 'legato'],
      contour: ['rise', 'fall', 'arch', 'pedal'],
    },
    seed,
  )
