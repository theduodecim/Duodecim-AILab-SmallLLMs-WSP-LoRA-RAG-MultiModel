import { specs, has, load, save } from './protocol.mjs'
import { measure } from './measure.mjs'
for (const { id } of specs) {
  const ref = load('ref-' + id)
  for (const arm of 'ABCDXFGH') {
    const name = id + arm
    if (!has(name) || has(name + '-music')) continue
    const { error, result } = load(name)
    if (!error) save(name + '-music', measure(result.bars, ref))
  }
  if (has(id + 'E') || !has(id + 'D') || !has(id + 'X')) continue
  const candidates = ['D', 'X']
    .map((x) => id + x)
    .filter((x) => has(x + '-music'))
    .map((x) => ({ name: x, score: load(x + '-music').selector }))
    .sort((a, b) => b.score - a.score)
  const winner = candidates[0]?.name
  const choice = { candidates, winner }
  if (winner) {
    const m = load(winner + '-music')
    choice.bars = load(winner).result.bars
    choice.feedback = m.feedback
    save(id + 'E-music', m)
  }
  save(id + 'E', choice)
}
