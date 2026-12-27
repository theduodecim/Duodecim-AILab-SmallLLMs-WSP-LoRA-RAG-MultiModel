// Embedded in the Rust executable. This parses a selected dotenv file without loading
// its variables into Node or starting OpenDots.
const { readFileSync, statSync } = require('node:fs')
const { parseEnv } = require('node:util')

const file = process.argv[1]
const stats = statSync(file)
if (!stats.isFile() || stats.size > 1024 * 1024) process.exit(1)

const env = parseEnv(readFileSync(file, 'utf8'))
const has = (...keys) => keys.some((key) => Boolean(env[key]?.trim()))
const port = Number(env.PORT ?? 4310)

process.stdout.write(JSON.stringify({
  loopback: ['127.0.0.1', '::1', 'localhost'].includes(env.HOST ?? '127.0.0.1'),
  port: Number.isInteger(port) && port > 0 && port <= 65535 ? port : null,
  database: env.DATABASE_PATH ?? 'data/opendots.sqlite',
  intelligence: has('INTELLIGENCE_API_KEY', 'CPK_INTELLIGENCE_API_KEY'),
  customIntelligence: has('INTELLIGENCE_API_URL', 'INTELLIGENCE_GATEWAY_WS_URL', 'INTELLIGENCE_WS_URL'),
  model: has('OPENAI_API_KEY') && has('OPENAI_MODEL'),
  browser: has('BROWSER_URL') && has('BROWSER_SECRET'),
  computer: has('COMPUTER_SUPERVISOR_URL') && has('COMPUTER_SUPERVISOR_TOKEN'),
  voice: has('VOICE_API_KEY') && has('VOICE_MODEL'),
  composio: has('COMPOSIO_API_KEY'),
  slack: has('SLACK_CHANNEL_NAME') && has('SLACK_TEAM_ID') && has('SLACK_USER_IDS'),
  web: ['parallel', 'browser', 'disabled'].includes(env.WEB_SEARCH_PROVIDER)
    ? env.WEB_SEARCH_PROVIDER : (env.WEB_SEARCH_PROVIDER ? 'valor inválido' : 'parallel'),
}))
