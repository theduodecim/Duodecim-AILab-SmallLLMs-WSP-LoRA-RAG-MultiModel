import { knowledge } from '../../RAG/src/knowledge.mjs'
import { requestScope } from './remote-protocol.mjs'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { inspect, cleanExports, exportFolder, exportGp5, validate, openGp5 } from './music.mjs'
import { composeRequest } from './pipeline.mjs'
import { remoteSettings } from './remote.mjs'
import { services, stop } from './services.mjs'
import { status, analyze } from './inference.mjs'

const port = process.argv.includes('--preview') ? 1421 : 1420
const host = '127.0.0.1:' + port
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css' }

async function body(req) {
  let data = ''
  req.setEncoding('utf8')
  for await (const chunk of req) {
    data += chunk
    if (data.length > 262144) throw Error('Solicitud demasiado grande')
  }
  return JSON.parse(data)
}

export function studio() {
  let busy = false
  return createServer(async (req, res) => {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
    )
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (req.headers.host !== host) return res.writeHead(403).end()
    const path = req.url === '/' ? '/index.html' : req.url
    if (req.method === 'GET' && /^\/(index\.html|assets\/[\w-]+\.(css|js))$/.test(path)) {
      try {
        const data = await readFile(new URL('./dist' + path, import.meta.url))
        return res.writeHead(200, { 'Content-Type': types[path.split('.').pop()] }).end(data)
      } catch {
        return res.writeHead(404).end()
      }
    }
    if (
      req.method !== 'POST' ||
      req.headers.origin !== 'http://' + host ||
      req.headers['content-type'] !== 'application/json'
    )
      return res.writeHead(403).end()
    res.setHeader('Content-Type', 'application/json')
    try {
      const data = await body(req)
      // Edits and snapshots must work even during a slow model switch.
      if (path === '/validate') {
        validate(data.fragment)
        return res.end('true')
      }
      if (path === '/services' && data.action === 'status') {
        return res.end(JSON.stringify(await services(data)))
      }
      if (path === '/remote' && (!data.action || data.action === 'status'))
        return res.end(JSON.stringify(await remoteSettings()))
      if (path === '/knowledge' && ['status', 'cancel', 'report'].includes(data.action))
        return res.end(JSON.stringify(await knowledge(data)))
      if (busy) throw Error('Operación en curso')
      busy = true
      try {
        let result
        switch (path) {
          case '/knowledge':
            result = await knowledge(data)
            break
          case '/services':
            result = await services(data)
            break
          case '/remote':
            result = await remoteSettings(data)
            break
          case '/generate': {
            const controller = new AbortController()
            res.once('close', () => {
              if (!res.writableFinished) controller.abort()
            })
            result = await requestScope.run(controller.signal, () => composeRequest(data))
            validate(result.fragment)
            break
          }
          case '/open':
            result = await openGp5(data.file, data.confirmed)
            break
          case '/status':
            result = await status()
            break
          case '/inspect':
            result = await inspect()
            break
          case '/analyze':
            result = await analyze(data.prompt, data.model)
            break
          case '/folder':
            result = await exportFolder(data)
            break
          case '/export':
            result = await exportGp5(data.fragment, data.confirmed, data.overwrite)
            break
          default:
            return res.writeHead(404).end()
        }
        res.end(JSON.stringify(result))
      } finally {
        busy = false
      }
    } catch (error) {
      if (!res.destroyed)
        res
          .writeHead(400)
          .end(JSON.stringify({ error: error.message, diagnostic: error.diagnostic }))
    }
  })
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await cleanExports().catch(() => {})
  const server = studio()
  server.on('error', (error) => {
    console.log(error.code === 'EADDRINUSE' ? 'Puerto ' + port + ' ocupado' : 'Error del backend')
    process.exit(1)
  })
  server.listen(port, '127.0.0.1', () => console.log('Music Lab → http://' + host))
  async function close() {
    server.close()
    await stop()
    process.exit(0)
  }
  if (process.argv.includes('--desktop')) process.stdin.resume().once('end', close)
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
}
