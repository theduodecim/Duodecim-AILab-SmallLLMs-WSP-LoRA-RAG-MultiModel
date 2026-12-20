import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { exportGp5, inspect, openGp5, validate } from './music.mjs'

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
    for (const flag of [false, undefined, 'true', 1]) {
        await assert.rejects(exportGp5(firstContact, flag), /confirmación/)
        await assert.rejects(openGp5('mcp_lab/sandbox/studio-123456/fragment.gp5', flag), /confirmación/)
    }
    for (const path of ['../fragment.gp5', 'mcp_lab/exports/first-contact.gp5',
        'mcp_lab/sandbox/studio-123456/../fragment.gp5', 'mcp_lab/sandbox/studio-123456/cmd.exe'])
        await assert.rejects(openGp5(path, true), /GP5/)
})

const beat = (duration, ...notes) => ({ duration, notes })
const note = (fret, flags = {}) => ({ string: 6, fret, ...flags })
const multi = {
    title: 'Studio multibar', tuning: [64, 59, 55, 50, 45, 38], prompt: '',
    bars: [
        { bpm: 160, meter: '4/4', beats: [
            beat('quarter', note(2, { palmMute: true }), { string: 5, fret: 4 }),
            beat('eighth'), beat('eighth', note(3, { hammer: true })), beat('half', note(5))
        ] },
        { bpm: 120, meter: '3/4', beats: [
            beat('sixteenth', note(5, { slide: true })), beat('sixteenth', note(7)),
            beat('eighth'), beat('half', note(3))
        ] },
        { bpm: 90, meter: '6/8', beats: [beat('half'), beat('quarter')] }
    ]
}

test('validate all measures, durations, voices and effects before modifications', () => {
    validate(multi)
    for (const bars of [null, [], Array(17).fill(multi.bars[0])]) assert.throws(() => validate({ ...multi, bars }))
    for (const invalid of [beat('32nd'), beat('whole', note(4)), beat('quarter'),
        beat('half', note(1), note(3)), beat('half', { string: 7, fret: 1 }),
        beat('half', note(1, { slide: 1 })), beat('half', note(1, { unknown: true }))]) {
        const last = { ...multi.bars[2], beats: [invalid, beat('quarter')] }
        assert.throws(() => validate({ ...multi, bars: [...multi.bars.slice(0, 2), last] }))
    }
})

test('TuxGuitar reads back chords, rests, effects and changing meters and tempi',
    { skip: process.env.STUDIO_EXPORT_TEST !== '1' }, async () => {
        const { file } = await exportGp5(multi, true)
        console.log(file)
        assert.match(file, /^mcp_lab\/sandbox\/studio-\w+\/fragment\.gp5$/)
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
