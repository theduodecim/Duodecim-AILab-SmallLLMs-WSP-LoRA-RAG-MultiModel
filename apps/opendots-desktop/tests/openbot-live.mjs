// Run from the patched OpenDots checkout in an ephemeral Linux Docker runner.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const load = name => import(pathToFileURL(resolve('dist/server/server/' + name + '.js')))
const { WorkspaceStore } = await load('workspace')
const { ComputerService } = await load('computer-service')
const workspace = new WorkspaceStore(':memory:', 'owner')
const key = () => randomBytes(32).toString('hex')
const ns = 'od-' + key().slice(0,16)
const config = { computerSupervisorUrl: 'http://127.0.0.1:4312', computerNamespace: ns,
  computerSupervisorToken: key(), computerToken: key() }
const lifecycle = verb => execFileSync(process.execPath, ['openbot.mjs', verb], { stdio: 'inherit',
  env: { ...process.env, COMPUTER_NAMESPACE: ns, COMPUTER_TOKEN: config.computerToken,
    COMPUTER_SUPERVISOR_TOKEN: config.computerSupervisorToken } })
let paused = false
const service = new ComputerService(workspace, config, () => paused)
const a = workspace.dots()[0].id
const b = workspace.createDot(workspace.spaces()[0].id, 'Second', 'Test', true, false).id
const act = (action, input = {}, id = a, actor = 'agent') => service.action(id, action, input, actor)
async function page(route) {
  execFileSync('docker', ['exec', '-d', ns + '-computer-' + a, 'node', '-e',
    `require('http').createServer((req,res)=>{
      if(req.url==='/login') res.setHeader('Set-Cookie','demo=retained; Max-Age=600; Path=/')
      res.setHeader('Content-Type','text/html')
      res.end('<button onclick="this.innerText=123">Press</button><p>'+ (req.headers.cookie||'guest')+'</p>')
    }).listen(8199,'127.0.0.1')`])
  await delay(1000)
  await act('snapshot')
  await act('navigate', { url: 'http://127.0.0.1:8199/' + route })
}
try {
  lifecycle('up')
  await assert.rejects(service.start(a), /permission/)
  for (const id of [a,b]) {
    await service.permissions(id, { enabled:true, browser:true, files:true, shell:true })
    assert.equal((await service.start(id)).state, 'running')
  }
  await act('files_write', {path:'proof.txt', contents:'durable'})
  assert.doesNotMatch(JSON.stringify(await act('files_list', {}, b)), /proof.txt/)
  assert.match(JSON.stringify(await act('exec',{command:"node -p '6*7'"})), /42/)
  await page('login')
  const snap = await act('snapshot')
  assert.match(JSON.stringify(snap), /Press/)
  assert.ok(JSON.stringify(await act('screenshot')).length > 500)
  assert.equal((await service.control(a,'take')).control.holder,'human')
  await assert.rejects(act('navigate', {url:'http://127.0.0.1:8199/'}))
  await act('human_click',{x:20,y:15},a,'owner')
  await service.control(a,'release')
  assert.match(JSON.stringify(await act('snapshot')), /123/)
  await delay(2000)
  await service.stop(a)
  await service.start(a)
  assert.match(JSON.stringify(await act('files_read',{path:'proof.txt'})), /durable/)
  await page('check')
  assert.match(JSON.stringify(await act('read')), /demo=retained/)
  const fresh = await act('snapshot')
  assert.ok(fresh.elements[0]?.ref)
  await act('click', {ref:fresh.elements[0].ref, snapshotId:fresh.snapshotId})
  assert.match(JSON.stringify(await act('read')), /123/)
  console.log('Real Chromium navigation, owner handoff, cookie restart and agent click verified')
  paused = true
  await assert.rejects(act('exec',{command:'true'}), /paused/)
  paused = false
  await service.permissions(a,{shell:false})
  await assert.rejects(act('exec',{command:'true'}), /permission/)
  execFileSync(process.execPath, ['--test', new URL('./local-threads.test.mjs', import.meta.url).pathname], {
    stdio:'inherit', env:{...process.env, OPENDOTS_ISOLATED_ROOT:process.cwd(), OPENDOTS_TEST_COMPUTER:'live',
      COMPUTER_NAMESPACE:ns, COMPUTER_TOKEN:config.computerToken, COMPUTER_SUPERVISOR_TOKEN:config.computerSupervisorToken},
  })
  console.log('OpenBot live Docker isolation, terminal, files, browser, control and persistent cookie passed')
} finally {
  lifecycle('stop')
  workspace.close()
}
