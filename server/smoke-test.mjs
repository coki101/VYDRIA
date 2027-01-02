import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { generateKeyPairSync, sign } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import bs58 from 'bs58'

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

let mainnet = true
let receipt = null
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
    payload.method === 'getGenesisHash'
      ? mainnet
        ? '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
        : 'other'
      : payload.method === 'getTransaction'
        ? receipt
        : payload.method === 'getAccountInfo'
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

    SOLANA_MAINNET_RPC_URL: `http://127.0.0.1:${rpcPort}`,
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
  assert.equal(saved.token.explorerUrl, `https://solscan.io/token/${MINT}`)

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

  assert.equal(before.cluster, 'mainnet-beta')
  const call = (path, method, token, body, headers = {}) =>
    fetch(`${base}/api/drive/${path}`, {
      method,
      headers: { origin: base, authorization: `Bearer ${token}`, ...headers },
      body: Buffer.isBuffer(body) ? body : JSON.stringify(body),
    })
  const open = async () => {
    const pair = generateKeyPairSync('ed25519')
    const owner = bs58.encode(pair.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32))
    const { nonce, message } = await (await call('challenge', 'POST', '', { owner })).json()
    const signature = sign(null, Buffer.from(message), pair.privateKey).toString('base64')
    const session = await (await call('login', 'POST', '', { nonce, signature })).json()
    assert.equal(session.owner, owner)
    assert.equal((await call('login', 'POST', '', { nonce, signature })).status, 401)
    return session
  }
  assert.equal((await call('files')).status, 401)
  const a = await open(),
    b = await open()
  const wrong = await (await call('challenge', 'POST', '', { owner: a.owner })).json()
  assert.equal((await call('login', 'POST', '', { nonce: wrong.nonce, signature: 'invalid' })).status, 401)
  const upload = await call('files', 'POST', a.token, Buffer.alloc(100), { 'x-vydria-meta': 'A'.repeat(100) })
  assert.equal(upload.status, 200)
  const file = await upload.json()
  const path = `files/${file.id}`
  assert.equal((await call(path, 'GET', b.token)).status, 404)
  assert.equal((await call(path, 'DELETE', b.token)).status, 404)
  assert.equal((await call(path, 'GET', a.token)).status, 200)
  const share = await (await call(`${path}/share`, 'POST', a.token)).json()
  assert.equal((await call(`shared/${share.token}`)).status, 200)
  await call(`${path}/share`, 'DELETE', a.token)
  assert.equal((await call(`shared/${share.token}`)).status, 404)
  const signature = '2'.repeat(87)
  const proof = () => call(`${path}/proof`, 'POST', a.token, { signature })
  mainnet = false
  assert.equal((await proof()).status, 503)
  mainnet = true
  assert.equal((await proof()).status, 409)
  receipt = {
    meta: { err: null },
    transaction: {
      signatures: [signature],
      message: {
        accountKeys: [{ signer: true, pubkey: b.owner }],
        instructions: [
          { programId: 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr', parsed: `VYDRIA:sha256:${file.hash}` },
        ],
      },
    },
  }
  assert.equal((await proof()).status, 400)
  receipt.transaction.message.accountKeys[0].pubkey = a.owner
  assert.equal((await proof()).status, 200)
  assert.equal((await call(path, 'DELETE', a.token)).status, 200)
  assert.equal((await call(path, 'GET', a.token)).status, 404)
  await call('logout', 'POST', a.token)
  assert.equal((await call('files', 'GET', a.token)).status, 401)
  console.log('VYDRIA API smoke tests passed.')
} finally {
  app.kill('SIGTERM')
  await new Promise((resolve) => rpcServer.close(resolve))
  await rm(dataDir, { recursive: true, force: true })
}
