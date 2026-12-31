import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { previewErrors, standaloneErrors } from '../scripts/check-resources.mjs'

test('Preview ships exactly the SQLite patch and the five gateway modules', () => {
  const config = JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url)))
  assert.deepEqual(previewErrors(config), [])
  config.bundle.resources['../.local/'] = 'backend/'
  assert.ok(previewErrors(config).length)
})

test('a clean checkout cannot pass the standalone check', () => {
  const errors = standaloneErrors(join(tmpdir(), 'missing-opendots-' + process.pid))
  for (const file of ['package-lock.json', 'sqlite-agent-runner.js', 'node.exe', 'npm-cli.js']) {
    assert.ok(errors.some(error => error.includes(file)))
  }
})

test('structural checks reject incomplete, mismatched or private resources without running them', t => {
  const root = mkdtempSync(join(tmpdir(), 'opendots-resources-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  function put(file, value = 'fixture') {
    const path = join(root, file)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, Buffer.isBuffer(value) ? value : JSON.stringify(value))
  }
  const pkg = {
    name: 'opendots', version: '0.1.0', dependencies: { '@hono/node-server': '^1' },
    scripts: { start: 'node --env-file-if-exists=.env dist/server/server/index.js' },
  }
  const dep = 'node_modules/@hono/node-server'
  put('opendots/package.json', pkg)
  put('opendots/package-lock.json', { packages: { '': pkg, [dep]: { version: '1.0.0' } } })
  put('opendots/dist/client/index.html')
  for (const name of ['index', 'sqlite-agent-runner', 'local-database']) {
    put('opendots/dist/server/server/' + name + '.js')
  }
  put('runtime/node_modules/npm/bin/npm-cli.js')
  put('runtime/node_modules/npm/package.json', { name: 'npm', version: '11.0.0' })
  const header = Buffer.alloc(70)
  header.write('MZ')
  header.writeUInt32LE(64, 60)
  header.write('PE', 64)
  header.writeUInt16LE(0xaa64, 68)
  put('runtime/node.exe', header)
  const check = () => standaloneErrors(root).join('\n')
  assert.match(check(), /PE x64/)
  assert.match(check(), /@hono/)
  header.writeUInt16LE(0x8664, 68)
  put('runtime/node.exe', header)
  put('opendots/' + dep + '/package.json', { name: '@hono/node-server', version: '2.0.0' })
  assert.match(check(), /versión/)
  put('opendots/' + dep + '/package.json', { name: '@hono/node-server', version: '1.0.0' })
  assert.equal(check(), '')
  put('opendots/package.json', { ...pkg, scripts: { start: 'node dev.js' } })
  assert.match(check(), /inicio de producción/)
  put('opendots/package.json', pkg)
  put('opendots/dist/.opendots-desktop-incomplete')
  assert.match(check(), /incompleta/)
  put('opendots/.env')
  assert.match(check(), /datos locales/)
})
