// Use the tar module shipped inside the verified Windows Node/npm distribution.
// The Windows Server 2022 tar writer crashed on the production dependency tree.
const { join } = require('node:path')
const { create } = require('node:module').createRequire(join(process.argv[2], 'runtime/node_modules/npm/package.json'))('tar')

create({
  cwd: process.argv[2],
  file: process.argv[3],
  gzip: { level: 6 },
  portable: true,
  strict: true,
}, ['runtime', 'opendots', 'LICENSE-Duodecim']).catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
