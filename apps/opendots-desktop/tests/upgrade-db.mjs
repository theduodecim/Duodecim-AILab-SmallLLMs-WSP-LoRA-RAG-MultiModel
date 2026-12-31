import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const entry = join(process.execPath, '../../opendots/dist/server/server/local-database.js')
const { openPilotDatabase } = await import(pathToFileURL(entry))
const pilot = openPilotDatabase(process.env.OD_TEST_DB, 'test-owner')
const db = new DatabaseSync(pilot.path)
try {
  if (process.argv[2] === 'seed') {
    db.exec("CREATE TABLE test_records (day INTEGER PRIMARY KEY, views INTEGER); INSERT INTO test_records VALUES (1,0),(2,NULL)")
  }
  assert.deepEqual(db.prepare('SELECT views FROM test_records ORDER BY day').all().map(r => r.views), [0, null])
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
  console.log('SQLite upgrade check passed', process.argv[2])
} finally {
  db.close()
  pilot.close()
}
