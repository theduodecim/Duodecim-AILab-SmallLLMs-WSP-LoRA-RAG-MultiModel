import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { inspect, exportGp5, validate } from './music.mjs'
import { status, analyze } from './inference.mjs'

const host = '127.0.0.1:1420'
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css' }

async function body(req) {
  let data = ''
  req.setEncoding('utf8')
  for await (const chunk of req) {
    data += chunk
    if (data.length > 8192) throw Error('Solicitud demasiado grande')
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
      if (busy) throw Error('Operación en curso')
      busy = true
      try {
        let result
        switch (path) {
          case '/status':
            result = await status()
            break
          case '/inspect':
            result = await inspect()
            break
          case '/analyze':
            result = await analyze(data.prompt, data.model)
            break
          case '/validate':
            validate(data.fragment)
            result = true
            break
          case '/export':
            result = await exportGp5(data.fragment, data.confirmed)
            break
          default:
            return res.writeHead(404).end()
        }
        res.end(JSON.stringify(result))
      } finally {
        busy = false
      }
    } catch (error) {
      res.writeHead(400).end(JSON.stringify({ error: error.message }))
    }
  })
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  studio().listen(1420, '127.0.0.1', () => console.log('Music Lab → http://' + host))
}
