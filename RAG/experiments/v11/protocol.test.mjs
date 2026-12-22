import test from 'node:test'
import assert from 'node:assert/strict'
import { parse, specs, weights } from './protocol.mjs'
test('predefined goals, weights and distinct prompts', () => {
  assert.equal(new Set(specs.map((x) => x.prompt)).size, 10)
  assert.equal(
    Object.values(weights).reduce((x, y) => x + y),
    100,
  )
  assert.ok(specs.every((x) => x.tags.length && x.goals.length >= 3))
})
test('one cell per attack, articulated dyads, silence and length', () => {
  const events = parse(Array(4).fill('p0 2 R q3 d4 t9 v2 H'), specs[0])[0]
  assert.deepEqual(
    events.map((x) => x.pitches),
    [[40], [43], [], [45, 52], [47, 50], [55], [43]],
  )
  assert.equal(events.at(-1).duration, 2)
  assert.equal(events.at(-1).time, 6)
  assert.equal(events[5].fx, 't')
})
test('reject duration overflow, attacks outside the grammar, empty bars and invalid holds', () => {
  for (const b of [
    '0 0 0',
    'R R R R R R R R',
    'H 0 0 0 0 0 0 0',
    '0 H H 0 0 0 0 0',
    '0 1 2 3 4 5 6 x9',
    '0-0-0-0-0-0-0-0',
    '1 R H 2 3 4 5 6',
  ]) {
    assert.throws(() => parse(Array(4).fill(b), specs[1]))
  }
})
