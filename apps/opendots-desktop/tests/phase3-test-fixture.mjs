import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

if (Number(process.versions.node.split('.')[0]) < 24) {
  throw new Error('This fixture requires the Node 24 runtime used by OpenDots Desktop.')
}

const [name = 'phase3-webview', portArg = '56843', externalPortArg = '56844', ...extra] =
  process.argv.slice(2)
const port = Number(portArg)
const externalPort = Number(externalPortArg)
const portsValid = [port, externalPort].every((value) =>
  Number.isInteger(value) && value >= 1024 && value <= 65535,
)
if (!/^[a-z0-9][a-z0-9 -]*$/i.test(name) || name.trim() !== name ||
    !portsValid || port === externalPort || extra.length) {
  throw new Error('Usage: node tests/phase3-test-fixture.mjs [new sandbox name] [port] [external port]')
}

const local = fileURLToPath(new URL('../.local/', import.meta.url))
await mkdir(local, { recursive: true })
const root = join(await realpath(local), name)
// Refuse to overwrite any existing fixture, including its WebView2 profile.
await mkdir(root)
const installation = join(root, 'OpenDots synthetic installation')
const appData = join(root, 'App Data')
const client = join(installation, 'dist', 'client')
const server = join(installation, 'dist', 'server', 'server')
await mkdir(client, { recursive: true })
await mkdir(server, { recursive: true })
await mkdir(join(appData, 'OpenDots Desktop'), { recursive: true })

const html = await readFile(new URL('./phase3-test-page.html', import.meta.url), 'utf8')
await writeFile(join(client, 'index.html'), html.replace('EXTERNAL_FIXTURE_PORT', String(externalPort)))
await copyFile(new URL('./phase3-test-page.js', import.meta.url), join(client, 'fixture.js'))
await copyFile(new URL('./phase3-test-server.cjs', import.meta.url), join(server, 'index.js'))
await writeFile(join(installation, 'package.json'), JSON.stringify({
  name: 'opendots',
  version: '0.1.0',
  engines: { node: '>=24.0.0' },
  scripts: { start: 'node --env-file-if-exists=.env dist/server/server/index.js' },
}, null, 2))

const dotenv = [
  'HOST=127.0.0.1',
  'PORT=' + port,
  'PHASE3_TEST_EXTERNAL_PORT=' + externalPort,
  'DO_NOT_TRACK=1',
].join('\n') + '\n'
await writeFile(join(installation, '.env'), dotenv)
await writeFile(join(appData, 'OpenDots Desktop', 'settings.json'), JSON.stringify({
  installation,
  node_override: process.execPath,
}, null, 2))

console.log(JSON.stringify({
  installation,
  appData,
  origin: 'http://127.0.0.1:' + port,
  externalUrl: 'http://127.0.0.1:' + externalPort + '/external',
  envSha256: createHash('sha256').update(dotenv).digest('hex'),
}, null, 2))
