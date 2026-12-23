import { retrieve, similarity } from '../../RAG/src/knowledge.mjs'
import { composeChain } from '../../RAG/src/studio-chain.mjs'
import { randomInt } from 'node:crypto'
import { generate } from './generator.mjs'
import { validate } from './music.mjs'
import { interpret, phrasing } from './intent.mjs'
import { services } from './services.mjs'
import { searchMusic } from './remote.mjs'
import { rank, excerpts, interpretTask, planTask } from './research.mjs'

// Only trusted code selects actions. Prompt, tuning and explicit controls stay outside model JSON.
export async function composeRequest(
  { fragment, options = {}, target, model, musicalRag, manualSearch, chain, semantic },
  { offlineSearch = false } = {},
) {
  const started = performance.now()
  validate(fragment)
  const { prompt, tuning, bars } = fragment
  if (!Array.isArray(bars) || typeof prompt !== 'string' || prompt.length > 1000)
    throw Error('Consigna inválida.')
  if (options.strategy === 'G · Prompt Chaining') {
    if (model !== 'remote' || musicalRag !== true) throw Error('G requiere Remoto y Musical RAG.')
    const result = await composeChain(fragment)
    validate(result.fragment)
    return result
  }
  const request = { fragment, options, target, model }
  if (!options.strategy || options.strategy === 'Local') return generate(request)
  const seed = options.seed ?? randomInt(1, 2147483647)
  if (!Number.isInteger(seed) || seed < 1 || seed > 2147483646) throw Error('Semilla inválida.')
  request.options = { ...options, seed }
  const flow = {
    prompt,
    detected: interpret(prompt),
    phrasing: phrasing(prompt),
    tools: [],
    warnings: [],
    retries: 0,
  }
  if (chain === true) {
    try {
      flow.intent = await interpretTask(model, prompt, seed)
    } catch {
      flow.warnings.push('Interpretación no disponible. Se mantienen los parámetros del editor.')
    }
  }
  flow.search = offlineSearch
    ? { ms: 0, results: [] }
    : await searchMusic(prompt, manualSearch === true)
  if (flow.search.error) flow.warnings.push(flow.search.error)
  if (flow.search.ms || flow.search.results.length) flow.tools.push('Tavily')
  let references = excerpts(flow.search.results)
  if (semantic === true && ['hybrid', 'v10'].includes(model)) {
    const switching = performance.now()
    try {
      await services({ action: 'ensureEmbeddings', model })
      flow.tools.push('Embeddings · sugerencias sin ejecución')
      flow.ranking = await rank(prompt, flow.search.results)
      if (flow.ranking.selected.length) references = flow.ranking.selected
    } catch {
      flow.warnings.push('Sin clasificación semántica. Se usan sólo etiquetas musicales.')
    } finally {
      await services({ action: 'ensureText', model })
      flow.semanticWithSwitchMs = Math.round(performance.now() - switching)
    }
  }
  flow.context = references.join(' ').slice(0, 600)
  if (musicalRag === true) {
    try {
      flow.music = await retrieve(prompt, {
        tuning,
        bpm: bars[0].bpm,
        meter: bars[0].meter,
        size: options.bars,
      })
      flow.tools.push('Musical RAG')
      if (!flow.music.semanticAvailable)
        flow.warnings.push('Ranking musical sin cobertura semántica completa.')
      if (flow.context) flow.context = 'Tavily: ' + flow.context
      flow.context += '\nMusical RAG: ' + flow.music.context
    } catch {
      flow.warnings.push('Musical RAG no disponible. Revisá el índice.')
    }
  }
  if (flow.intent) {
    try {
      if (flow.music) flow.music.planContext = flow.context
      flow.plan = await planTask(model, prompt, seed, flow.intent.data, flow.context)
      flow.context =
        JSON.stringify(flow.plan.data) + (flow.music ? '\nMusical RAG: ' + flow.music.context : '')
    } catch {
      flow.warnings.push('Plan inválido. Se conserva la referencia filtrada.')
    }
  }
  if (flow.music && model !== 'remote') {
    try {
      const response = await fetch('http://127.0.0.1:8091/tokenize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(1500),
        body: JSON.stringify({
          content: '\nMusical RAG: ' + flow.music.context,
          add_special: false,
        }),
      })
      const { tokens } = await response.json()
      if (Array.isArray(tokens)) flow.music.localTokensPerContext = tokens.length
    } catch {
      /* Keep the labelled estimate if this engine lacks a tokenizer endpoint. */
    }
  }
  const generationStart = performance.now()
  const result = await generate({ ...request, context: flow.context })
  flow.generationMs = Math.round(performance.now() - generationStart)
  const score = result.fragment
  if (flow.music) {
    flow.music.similarity = await similarity(score).catch(() => null)
    if (flow.music.similarity?.fraction >= 0.75)
      flow.warnings.push('Alta coincidencia de alturas. Revisá el fragmento antes de usarlo.')
  }
  const effective = result.trace.options
  if (
    score.prompt !== prompt ||
    score.tuning.some((n, i) => n !== tuning[i]) ||
    score.bars.length !== effective.bars ||
    score.bars.some(
      (b, i) => b.bpm !== bars[i % bars.length].bpm || b.meter !== bars[i % bars.length].meter,
    )
  )
    throw Error('La propuesta cambió las restricciones del editor.')
  if (!effective.strategy.startsWith('A')) {
    const flag = {
      'Palm mute': 'palmMute',
      Staccato: 'staccato',
      Tremolo: 'tremoloPicking',
      'Let ring': 'letRing',
    }[effective.technique]
    for (const bar of score.bars)
      for (const beat of bar.beats)
        for (const note of beat.notes) {
          if (
            (flag && !note[flag]) ||
            (effective.technique === 'Natural' &&
              Object.keys(note).some((k) => !['string', 'fret'].includes(k) && note[k]))
          )
            throw Error('Articulación inesperada.')
        }
  }
  result.trace.validation.push('Consigna, cantidad, afinación, tempo y métrica conservados')
  flow.totalMs = Math.round(performance.now() - started)
  result.trace.flow = flow
  return result
}
