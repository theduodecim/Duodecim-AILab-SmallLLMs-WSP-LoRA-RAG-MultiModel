import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, mkdtemp, rm, writeFile, readdir, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const work = await mkdtemp(join(tmpdir(),'studio-test-'))
process.env.STUDIO_EXPORT_TEST_DIR = work
test.after(() => rm(work,{recursive:true,force:true}))
const { exportGp5, inspect, openGp5, validate } = await import('./music.mjs')
const { gp5Name, temporaryGp5, publishGp5, recentGp5, exportFolder } = await import('./exports.mjs')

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
        assert.equal(file,join(work,gp5Name(multi.title)))
    })

test('First Contact GP5 regression', { skip: process.env.STUDIO_EXPORT_TEST !== '1' }, async () => {
    assert.ok((await inspect()).includes('save_song'))
    const { file } = await exportGp5(firstContact, true)
    assert.equal(file,join(work,gp5Name(firstContact.title)))
    const actual = await readFile(file)
    const expected = await readFile(new URL('../../mcp_lab/exports/first-contact.gp5', import.meta.url))
    console.log(file, actual.length, 'bytes')
    assert.ok(actual.equals(expected), 'GP5 differs from historical export')
})

test('temporary sessions always release their own sandbox, including failures',async()=>{
    for(const fail of [false,true,false]){
        let current
        const promise=temporaryGp5(async path=>{
            current=path
            await mkdir(join(path,'tuxguitar-mcp'))
            await writeFile(join(path,'tuxguitar-mcp','song.json'),'{}')
            await writeFile(join(path,'bridge.gp5'),'')
            if(fail) throw Error('test failure')
        })
        if(fail) await assert.rejects(promise,/test failure/)
        else await promise
        await assert.rejects(readdir(current),{code:'ENOENT'})
    }
})
test('folder is server-owned and overwrite consent is single-use and destination-bound',async()=>{
    assert.equal(gp5Name('CON'),'_CON.gp5')
    assert.equal(gp5Name('prueba: Sol / La?'),'prueba- Sol - La-.gp5')
    assert.equal((await exportFolder({folder:'X:/'})).folder,work)
    await assert.rejects(exportFolder({action:'choose'}),/confirmación/)
    const save=(value,token)=>publishGp5('Música',token,async()=>Buffer.from(value))
    const {file}=await save('old')
    assert.equal(await recentGp5(file),file)
    const {overwrite}=await save('new',true)
    assert.ok(overwrite)
    assert.equal(await readFile(file,'utf8'),'old')
    await writeFile(file,'changed outside')
    await assert.rejects(recentGp5(file))
    const fresh=await save('new',overwrite)
    assert.ok(fresh.conflict)
    assert.equal(await readFile(file,'utf8'),'changed outside')
    assert.deepEqual(await save('new',fresh.overwrite),{file})
    assert.equal(await readFile(file,'utf8'),'new')
    assert.ok((await save('old',fresh.overwrite)).conflict)
    assert.deepEqual((await readdir(work)).filter(n=>n.endsWith('.part')),[])
})

test('native picker persists only its selected directory across backend reloads', async()=>{
    const profile = process.env.LOCALAPPDATA
    const desktop = process.env.STUDIO_DESKTOP_EXE
    const selected = join(work,'Elegida por el músico')
    await mkdir(selected)
    const config = join(work,'Duodecim Studio')
    await mkdir(config)
    await writeFile(join(config,'export-folder.txt'),work)
    delete process.env.STUDIO_EXPORT_TEST_DIR
    process.env.LOCALAPPDATA = work
    process.env.STUDIO_DESKTOP_EXE = join(work,'duodecim-studio.exe')
    const launch = async(_exe,args,options)=>{
        assert.equal(options.env.DUODECIM_FOLDER,work)
        assert.deepEqual(args,['--choose-folder'])
        return {stdout:selected}
    }
    try{
        const first = await import('./exports.mjs?picker')
        assert.equal((await first.exportFolder({action:'choose',confirmed:true},launch)).folder,selected)
        const reloaded = await import('./exports.mjs?reload')
        assert.equal((await reloaded.exportFolder({})).folder,selected)
    }finally{
        process.env.STUDIO_EXPORT_TEST_DIR = work
        if(profile) process.env.LOCALAPPDATA = profile
        else delete process.env.LOCALAPPDATA
        if(!desktop) delete process.env.STUDIO_DESKTOP_EXE
        else process.env.STUDIO_DESKTOP_EXE=desktop
    }
})
