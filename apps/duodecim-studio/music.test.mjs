import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { exportGp5, inspect, validate } from './music.mjs'

const firstContact = {
    title: 'Duodecim - First Contact', tuning: [64, 59, 55, 50, 45, 40, 35],
    meter: '4/4', bpm: 160, frets: [0, 0, 3, 0, 5, 0, 6, 5]
}

test('one complete bar with valid tuning, tempo and frets', () => {
    validate(firstContact)
    validate({ ...firstContact, meter: '6/8', tuning: firstContact.tuning.slice(0, 6),
        frets: firstContact.frets.slice(0, 6) })
    for (const change of [
        { title: '' }, { bpm: 241 }, { bpm: '60' }, { meter: '3/4' }, { meter: '8/8' },
        { tuning: [40, 40, 40, 40, 40, 40] }, { frets: Array(8).fill(25) }, { frets: [] }
    ]) assert.throws(() => validate({ ...firstContact, ...change }))
})

test('require explicit confirmation before connecting', async () => {
    for (const flag of [false, undefined, 'true', 1])
        await assert.rejects(exportGp5(firstContact, flag), /confirmación/)
})

test('First Contact GP5 regression', { skip: process.env.STUDIO_EXPORT_TEST !== '1' }, async () => {
    assert.ok((await inspect()).includes('save_song'))
    const { file } = await exportGp5(firstContact, true)
    assert.match(file, /^mcp_lab\/sandbox\/studio-\w+\/fragment\.gp5$/)
    const actual = await readFile(new URL('../../' + file, import.meta.url))
    const expected = await readFile(new URL('../../mcp_lab/exports/first-contact.gp5', import.meta.url))
    console.log(file, actual.length, 'bytes')
    assert.ok(actual.equals(expected), 'GP5 differs from historical export')
})
