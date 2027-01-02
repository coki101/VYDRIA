import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, generateKeyPairSync, privateDecrypt, sign } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PublicKey, Transaction } from '@solana/web3.js'
import bs58 from 'bs58'
import { payment, treasury } from './transaction.mjs'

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
let paymentStatus = null
let broadcasts = 0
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
  if (payload.method === 'sendTransaction') {
    const tx = Transaction.from(Buffer.from(payload.params[0], 'base64'))
    assert.ok(tx.verifySignatures())
    assert.equal(tx.instructions.length, 5)
    assert.equal(tx.instructions[2].keys[2].pubkey.toBase58(), treasury)
    assert.equal(tx.instructions[1].data.readBigUInt64LE(1), 19000000n)
    assert.equal(tx.instructions[3].data.readBigUInt64LE(1), 1000000n)
    assert.equal(tx.instructions[1].keys[1].pubkey.toBase58(), 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')
    broadcasts++
  }
  const result =
    payload.method === 'simulateTransaction'
      ? { value: { err: null } }
      : payload.method === 'getLatestBlockhash'
        ? { value: { blockhash: PublicKey.default.toString(), lastValidBlockHeight: 200 } }
        : payload.method === 'getBlockHeight'
          ? 100
          : payload.method === 'getSignatureStatuses'
            ? { value: [paymentStatus] }
            : payload.method === 'getGenesisHash'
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
  const browser = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const device = browser.publicKey.export({ type: 'spki', format: 'der' })
  const open = async () => {
    const pair = generateKeyPairSync('ed25519')
    const owner = bs58.encode(pair.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32))
    const { nonce, message } = await (
      await call('challenge', 'POST', '', { owner, device: createHash('sha256').update(device).digest('hex') })
    ).json()
    const signature = sign(null, Buffer.from(message), pair.privateKey).toString('base64')
    const session = await (await call('login', 'POST', '', { nonce, signature })).json()
    assert.equal(session.owner, owner)
    assert.equal((await call('login', 'POST', '', { nonce, signature })).status, 401)
    return { ...session, key: pair.privateKey }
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
  const c = await open()
  const saleFile = await (
    await call('files', 'POST', a.token, Buffer.alloc(100), { 'x-vydria-meta': 'A'.repeat(100) })
  ).json()
  const sell = 'sell/' + saleFile.id
  const publicSecret = Buffer.alloc(32, 27)
  const restrictedSecret = Buffer.alloc(32, 28)
  const hashSecret = (secret) => createHash('sha256').update(secret).digest('hex')
  const listing = {
    title: 'file.txt',
    license: 'Single use',
    ends: null,
    cap: 1,
    allowed: null,
    link: hashSecret(publicSecret),
    cents: 2000,
    wrapped: Buffer.alloc(60, 4).toString('base64'),
    vault: Buffer.alloc(60, 1).toString('base64'),
  }
  const buy = 'buy/' + listing.link
  assert.equal((await call(sell, 'POST', b.token, listing)).status, 404)
  for (const bad of [{ cents: 0 }, { cap: -1 }, { ends: 1 }, { cents: 1.2 }, { wrapped: 'x' }])
    assert.equal((await call(sell, 'POST', a.token, { ...listing, ...bad })).status, 400)
  assert.equal(
    (await call(sell, 'POST', a.token, { ...listing, link: hashSecret(restrictedSecret), allowed: b.owner })).status,
    200
  )
  assert.equal((await call('buy/' + hashSecret(restrictedSecret), 'GET', c.token)).status, 403)
  assert.equal((await call(sell, 'POST', a.token, listing)).status, 200)
  assert.equal((await call('files/' + saleFile.id + '/share', 'POST', a.token)).status, 409)
  assert.equal((await call(buy + '/order', 'POST', a.token)).status, 403)
  assert.equal((await call(buy + '/file', 'GET', b.token)).status, 403)
  assert.equal((await call(buy + '/key', 'POST', b.token)).status, 403)
  const detail = await (await call(buy, 'GET', b.token)).json()
  assert.equal(detail.wrapped, undefined)
  assert.equal(detail.vault, undefined)
  const catalog = async (query = '') => (await call('marketplace' + query, 'GET', '')).json()
  const publish = { category: 'AI agents', description: 'Agent source code', secret: publicSecret.toString('hex') }
  const postListing = (token, change = {}) => call(buy + '/listing', 'POST', token, { ...publish, ...change })
  assert.equal((await catalog()).total, 0)
  assert.equal((await postListing(b.token)).status, 403)
  assert.equal((await postListing(a.token, { category: 'bad' })).status, 400)
  assert.equal((await postListing(a.token, { secret: restrictedSecret.toString('hex') })).status, 400)
  assert.equal(
    (
      await call('buy/' + hashSecret(restrictedSecret) + '/listing', 'POST', a.token, {
        ...publish,
        secret: restrictedSecret.toString('hex'),
      })
    ).status,
    409
  )
  assert.equal((await postListing(a.token)).status, 200)
  const catalogPage = await catalog('?category=AI%20agents&q=source&max=2000&sort=asc')
  assert.equal(catalogPage.total, 1)
  assert.deepEqual(Object.keys(catalogPage.products[0]).sort(), [
    'bytes',
    'category',
    'cents',
    'description',
    'ends',
    'id',
    'license',
    'seller',
    'title',
  ])
  assert.equal(catalogPage.products[0].license, listing.license)
  assert.equal((await catalog('?max=1999')).total, 0)
  assert.equal((await catalog('?category=Research%20reports')).total, 0)
  assert.equal((await call('marketplace?sort=bad', 'GET', '')).status, 400)
  assert.equal((await call(buy + '/listing', 'DELETE', b.token)).status, 403)
  assert.equal((await call(buy + '/listing', 'DELETE', a.token)).status, 200)
  assert.equal((await catalog()).total, 0)
  assert.equal((await postListing(a.token)).status, 200)
  const quote = await (await call(buy + '/order', 'POST', b.token)).json()
  const other = await (await call(buy + '/order', 'POST', c.token)).json()
  const pay = (user, q, cents) =>
    call(buy + '/pay', 'POST', user.token, {
      order: q.order,
      signed: sign(
        null,
        payment({ ...q, cents, buyer: user.owner, seller: a.owner }).serializeMessage(),
        user.key
      ).toString('base64'),
    })
  assert.equal((await pay(b, quote, 100)).status, 400)
  assert.equal(broadcasts, 0)
  assert.equal((await pay(b, quote, 2000)).status, 200)
  assert.equal((await pay(b, quote, 2000)).status, 409)
  assert.equal((await pay(c, other, 2000)).status, 409)
  assert.equal(broadcasts, 1)
  assert.equal((await catalog()).total, 0)
  assert.equal(
    (await call(buy + '/key', 'POST', b.token, { device: device.toString('base64'), marketplace: true })).status,
    403
  )
  assert.equal((await call(buy + '/key', 'POST', b.token)).status, 403)
  const settle = () => call(buy + '/verify', 'POST', b.token)
  paymentStatus = { confirmationStatus: 'confirmed', err: null }
  assert.equal((await (await settle()).json()).paid, false)
  paymentStatus.confirmationStatus = 'finalized'
  mainnet = false
  assert.equal((await settle()).status, 503)
  mainnet = true
  assert.equal((await (await settle()).json()).paid, true)
  assert.equal((await (await settle()).json()).paid, true)
  assert.equal((await call(buy, 'DELETE', a.token)).status, 200)
  assert.equal((await call('buy/' + hashSecret(restrictedSecret), 'DELETE', a.token)).status, 200)
  assert.equal((await call('files/' + saleFile.id, 'DELETE', a.token)).status, 409)
  assert.equal((await call(buy + '/file', 'GET', b.token)).status, 200)
  assert.equal((await call(buy + '/file', 'GET', c.token)).status, 403)
  const getKey = (u, d) => call(buy + '/key', 'POST', u.token, { device: d.toString('base64') })
  assert.equal((await getKey(c, device)).status, 403)
  assert.equal((await getKey(b, Buffer.alloc(294))).status, 403)
  const delivered = await (
    await call(buy + '/key', 'POST', b.token, { device: device.toString('base64'), marketplace: true })
  ).json()
  const bundle = privateDecrypt(
    { key: browser.privateKey, oaepHash: 'sha256', oaepLabel: Buffer.from(listing.link) },
    Buffer.from(delivered.envelope, 'base64')
  )
  assert.deepEqual(bundle, Buffer.concat([Buffer.from(listing.wrapped, 'base64'), publicSecret]))
  const res = await (await getKey(b, device)).json()
  assert.equal(
    privateDecrypt(
      { key: browser.privateKey, oaepHash: 'sha256', oaepLabel: Buffer.from(listing.link) },
      Buffer.from(res.envelope, 'base64')
    ).toString('base64'),
    listing.wrapped
  )
  assert.equal((await (await call(sell, 'GET', a.token)).json()).find((s) => s.id === listing.link).sold, 1)
  await call('logout', 'POST', a.token)
  assert.equal((await call('files', 'GET', a.token)).status, 401)
  console.log('VYDRIA API smoke tests passed.')
} finally {
  app.kill('SIGTERM')
  await new Promise((resolve) => rpcServer.close(resolve))
  await rm(dataDir, { recursive: true, force: true })
}
