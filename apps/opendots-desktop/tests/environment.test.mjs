import { deepEqual, equal, ok } from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

const probe = readFileSync(new URL('../scripts/inspect-env.cjs', import.meta.url), 'utf8')
const keys = ['OPENAI_BASE_URL', 'OPENAI_API_KEY', 'OPENAI_MODEL']

function fixture(t, contents) {
  const dir = mkdtempSync(join(tmpdir(), 'OpenDots Desktop test '))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const path = join(dir, '.env')
  writeFileSync(path, contents)
  return path
}

test('OpenDots CLI flags honor all three process variables and keep the original file', (t) => {
  const originals = ['https://original.invalid/v1', 'synthetic-original-key', 'original-model']
  const profile = ['http://127.0.0.1:8092/v1', 'synthetic-profile-key', 'fixture-model']
  const contents = keys.map((key, index) => key + '=' + originals[index]).join('\n')
  const path = fixture(t, contents)
  const env = { ...process.env }
  for (const key of Object.keys(env)) {
    if (keys.includes(key.toUpperCase()) || key.toUpperCase() === 'NODE_OPTIONS') delete env[key]
  }
  const overrides = Object.fromEntries(keys.map((key, index) => [key, profile[index]]))
  const script = 'console.log(JSON.stringify(' + JSON.stringify(keys) + '.map(key => process.env[key])))'
  const run = (childEnv) => JSON.parse(execFileSync(process.execPath,
    ['--env-file-if-exists=' + path, '-e', script], { env: childEnv, encoding: 'utf8' }))
  deepEqual(run(env), originals)
  deepEqual(run({ ...env, ...overrides }), profile)
  deepEqual(run(env), originals)
  equal(readFileSync(path, 'utf8'), contents)
})

test('the inspection probe returns status only and treats dotenv as data', (t) => {
  const contents = [
    'PORT="4470"',
    'HOST=127.0.0.1',
    'OPENAI_MODEL=synthetic-model',
    'OPENAI_API_KEY=synthetic-private-key',
    'INTELLIGENCE_API_KEY=synthetic-project-key',
    'NODE_OPTIONS=--require=missing-should-never-run.cjs',
    'DATABASE_PATH="data/test sqlite.db"',
  ].join('\r\n')
  const path = fixture(t, contents)
  const output = execFileSync(process.execPath, ['-e', probe, '--', path], { encoding: 'utf8' })
  const report = JSON.parse(output)
  equal(report.port, 4470)
  equal(report.loopback, true)
  equal(report.database, 'data/test sqlite.db')
  equal(report.intelligence, true)
  equal(report.model, true)
  ok(!/synthetic|missing-should-never-run/.test(output))
  equal(readFileSync(path, 'utf8'), contents)
})
