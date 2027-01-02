import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
const ADMIN_KEY = 'vydria-test-admin-key'
const MINT = 'So11111111111111111111111111111111111111112'

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  return server.address().port
}

async function freePort() {
  const server = createServer()
  const port = await listen(server)
  await new Promise((resolve) => server.close(resolve))
  return port
}

const rpcServer = createServer(async (req, res) => {
  let payload = {}
  try {
    payload = await new Promise((resolve, reject) => {
      let body = ''
      req.on('data', (chunk) => {
        body += chunk
      })
      req.on('end', () => resolve(JSON.parse(body || '{}')))
      req.on('error', reject)
    })
  } catch {
    res.writeHead(400).end()
    return
  }
  const result =
    payload.method === 'getAccountInfo'
      ? { value: { owner: TOKEN_PROGRAM, executable: false, data: ['', 'base64'] } }
      : payload.method === 'getTokenSupply'
        ? { value: { amount: '1000000000', decimals: 9, uiAmountString: '1' } }
        : null
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ jsonrpc: '2.0', id: payload.id, result }))
})

const rpcPort = await listen(rpcServer)
const appPort = await freePort()
const dataDir = await mkdtemp(join(tmpdir(), 'vydria-api-test-'))
const app = spawn(process.execPath, [new URL('./index.mjs', import.meta.url).pathname], {
  env: {
    ...process.env,
    PORT: String(appPort),
    DATA_DIR: dataDir,
    ADMIN_API_KEY: ADMIN_KEY,
    SOLANA_CLUSTER: 'devnet',
    SOLANA_RPC_URL: `http://127.0.0.1:${rpcPort}`,
  },
  stdio: 'ignore',
})

const base = `http://127.0.0.1:${appPort}`
const adminHeaders = {
  authorization: `Bearer ${ADMIN_KEY}`,
  'content-type': 'application/json',
}

try {
  let ready = false
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      const response = await fetch(`${base}/api/health`)
      ready = response.ok
      if (ready) break
    } catch {
      // The API process may not be ready yet; retry until the timeout.
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  assert.equal(ready, true, 'API server did not start')

  const health = await fetch(`${base}/api/health`).then((r) => r.json())
  assert.equal(health.ok, true)

  const before = await fetch(`${base}/api/public-config`).then((r) => r.json())
  assert.equal(before.token.configured, false)

  const denied = await fetch(`${base}/api/admin/token-ca`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ mintAddress: MINT }),
  })
  assert.equal(denied.status, 401)

  const savedResponse = await fetch(`${base}/api/admin/token-ca`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ mintAddress: MINT }),
  })
  assert.equal(savedResponse.status, 200)
  const saved = await savedResponse.json()
  assert.equal(saved.token.mintAddress, MINT)
  assert.equal(saved.token.decimals, 9)
  assert.match(saved.token.explorerUrl, /cluster=devnet/)

  const publicConfig = await fetch(`${base}/api/public-config`).then((r) => r.json())
  assert.equal(publicConfig.token.mintAddress, MINT)

  const adminConfig = await fetch(`${base}/api/admin/config`, {
    headers: { authorization: `Bearer ${ADMIN_KEY}` },
  }).then((r) => r.json())
  assert.equal(adminConfig.token.supply, '1000000000')

  const removedResponse = await fetch(`${base}/api/admin/token-ca`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${ADMIN_KEY}` },
  })
  assert.equal(removedResponse.status, 200)
  const after = await fetch(`${base}/api/public-config`).then((r) => r.json())
  assert.equal(after.token.configured, false)

  console.log('VYDRIA API smoke tests passed.')
} finally {
  app.kill('SIGTERM')
  await new Promise((resolve) => rpcServer.close(resolve))
  await rm(dataDir, { recursive: true, force: true })
}
