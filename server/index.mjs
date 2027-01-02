import { randomUUID, timingSafeEqual } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertMainnet, createDrive } from './drive.mjs'

const APP_ROOT = resolve(fileURLToPath(new URL('../', import.meta.url)))
const ROOT = join(APP_ROOT, 'dist')
const DATA_DIR = resolve(process.env.DATA_DIR || join(APP_ROOT, '.data'))
const CONFIG_FILE = join(DATA_DIR, 'public-config.json')
const PORT = Number(process.env.PORT || 10000)
const CLUSTER = 'mainnet-beta'
// Never accept a leftover Devnet endpoint from an older cPanel deployment.
const RPC_URL = process.env.SOLANA_MAINNET_RPC_URL || 'https://api.mainnet-beta.solana.com'
const ADMIN_API_KEY = process.env.ADMIN_API_KEY || ''
const TOKEN_PROGRAMS = new Set([
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
])
const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const attempts = new Map()
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

function sendJson(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'same-origin',
  })
  res.end(body)
}

function publicConfig(config) {
  if (config?.cluster !== CLUSTER) config = null
  const mintAddress = config?.mintAddress ?? null
  const explorerUrl = mintAddress ? `https://solscan.io/token/${mintAddress}` : null
  return {
    project: 'VYDRIA',
    cluster: CLUSTER,
    token: {
      mintAddress,
      configured: Boolean(mintAddress),
      explorerUrl,
      decimals: config?.decimals ?? null,
      supply: config?.supply ?? null,
      verifiedAt: config?.verifiedAt ?? null,
    },
  }
}

async function readConfig() {
  try {
    return JSON.parse(await readFile(CONFIG_FILE, 'utf8'))
  } catch (error) {
    if (error?.code === 'ENOENT') return { mintAddress: null }
    throw error
  }
}

async function writeConfig(config) {
  await mkdir(DATA_DIR, { recursive: true, mode: 0o700 })
  const tempFile = `${CONFIG_FILE}.${randomUUID()}.tmp`
  await writeFile(tempFile, JSON.stringify(config, null, 2), { mode: 0o600 })
  await rename(tempFile, CONFIG_FILE)
}

function decodeSolanaKey(value) {
  if (typeof value !== 'string' || value.length < 32 || value.length > 44) return false
  let number = 0n
  for (const char of value) {
    const digit = BASE58.indexOf(char)
    if (digit < 0) return false
    number = number * 58n + BigInt(digit)
  }
  const bytes = []
  while (number > 0n) {
    bytes.unshift(Number(number & 255n))
    number >>= 8n
  }
  const leadingOnes = value.match(/^1*/)?.[0].length || 0
  return bytes.length + leadingOnes === 32 ? Buffer.from([...Array(leadingOnes).fill(0), ...bytes]) : null
}

async function rpc(method, params) {
  const response = await fetch(RPC_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 'vydria-admin', method, params }),
    signal: AbortSignal.timeout(12000),
  })
  if (!response.ok) throw new Error(`Solana RPC returned HTTP ${response.status}`)
  const payload = await response.json()
  if (payload.error) throw new Error(payload.error.message || 'Solana RPC request failed')
  return payload.result
}

async function verifyMint(mintAddress) {
  if (!decodeSolanaKey(mintAddress)) {
    const error = new Error('Enter a valid 32-byte Solana address.')
    error.status = 400
    throw error
  }

  await assertMainnet(rpc)
  const accountResult = await rpc('getAccountInfo', [mintAddress, { commitment: 'finalized', encoding: 'base64' }])
  const account = accountResult?.value
  if (!account) {
    const error = new Error('This address does not exist on the selected Solana cluster.')
    error.status = 404
    throw error
  }
  if (!TOKEN_PROGRAMS.has(account.owner) || account.executable) {
    const error = new Error('This address is not an SPL Token or Token-2022 mint.')
    error.status = 400
    throw error
  }

  // getTokenSupply is the authoritative mint check; it rejects token accounts and non-mints.
  const supplyResult = await rpc('getTokenSupply', [mintAddress, { commitment: 'finalized' }])
  const value = supplyResult?.value
  if (!value || !Number.isInteger(value.decimals) || value.decimals < 0 || value.decimals > 255) {
    const error = new Error('Solana did not return valid SPL mint metadata.')
    error.status = 400
    throw error
  }
  return {
    mintAddress,
    decimals: value.decimals,
    supply: value.amount,
    tokenProgram: account.owner,
    verifiedAt: new Date().toISOString(),
  }
}

function constantTimeEqual(a, b) {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

function sameOrigin(req) {
  const origin = req.headers.origin
  if (!origin) return true
  try {
    return new URL(origin).host === req.headers.host
  } catch {
    return false
  }
}

function isAdmin(req, res) {
  const ip = req.socket.remoteAddress || 'unknown'
  const now = Date.now()
  const record = attempts.get(ip) || { count: 0, resetAt: now + 15 * 60_000 }
  if (record.resetAt <= now) {
    record.count = 0
    record.resetAt = now + 15 * 60_000
  }
  if (record.count >= 10) {
    sendJson(res, 429, { error: 'Too many authentication attempts. Try again later.' })
    return false
  }

  const supplied = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  if (!ADMIN_API_KEY || !constantTimeEqual(supplied, ADMIN_API_KEY)) {
    record.count += 1
    attempts.set(ip, record)
    sendJson(res, ADMIN_API_KEY ? 401 : 503, {
      error: ADMIN_API_KEY ? 'Invalid admin key.' : 'Admin API is not configured on the server.',
    })
    return false
  }
  attempts.delete(ip)
  return true
}

async function readBody(req, maxBytes = 2048) {
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > maxBytes) {
      const error = new Error('Request body is too large.')
      error.status = 413
      throw error
    }
    chunks.push(chunk)
  }
  if (size === 0) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    const error = new Error('Request body must be valid JSON.')
    error.status = 400
    throw error
  }
}

const drive = createDrive({ dataDir: DATA_DIR, rpc, publicKey: decodeSolanaKey, sendJson, readBody })
async function handleApi(req, res, url) {
  if (url.pathname.startsWith('/api/drive/')) return drive(req, res, url)
  if (req.method === 'GET' && url.pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, service: 'vydria-api' })
  }

  if (req.method === 'GET' && url.pathname === '/api/public-config') {
    const config = await readConfig()
    return sendJson(res, 200, publicConfig(config))
  }

  if (url.pathname === '/api/admin/config' && req.method === 'GET') {
    if (!isAdmin(req, res)) return
    const config = await readConfig()
    return sendJson(res, 200, publicConfig(config))
  }

  if (url.pathname === '/api/admin/token-ca' && ['PUT', 'DELETE'].includes(req.method)) {
    if (!sameOrigin(req)) return sendJson(res, 403, { error: 'Cross-origin requests are not allowed.' })
    if (!isAdmin(req, res)) return

    if (req.method === 'DELETE') {
      await writeConfig({ mintAddress: null, updatedAt: new Date().toISOString() })
      return sendJson(res, 200, publicConfig({ mintAddress: null }))
    }

    const body = await readBody(req)
    const mintAddress = typeof body.mintAddress === 'string' ? body.mintAddress.trim() : ''
    if (!mintAddress) return sendJson(res, 400, { error: 'mintAddress is required. Use DELETE to clear it.' })

    const verified = await verifyMint(mintAddress)
    verified.cluster = CLUSTER
    await writeConfig(verified)
    return sendJson(res, 200, publicConfig(verified))
  }

  return sendJson(res, 404, { error: 'API route not found.' })
}

async function serveStatic(_req, res, url) {
  let pathname = decodeURIComponent(url.pathname)
  if (pathname === '/admin') pathname = '/admin.html'
  if (pathname === '/') pathname = '/index.html'

  const safePath = normalize(pathname).replace(/^([/\\])+/, '')
  const filePath = resolve(ROOT, safePath)
  if (!filePath.startsWith(ROOT + sep) && filePath !== ROOT) {
    res.writeHead(403)
    return res.end('Forbidden')
  }

  try {
    const stream = createReadStream(filePath)
    stream.on('open', () => {
      res.writeHead(200, {
        'content-type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'strict-origin-when-cross-origin',
      })
      stream.pipe(res)
    })
    stream.on('error', async (error) => {
      if (error.code === 'ENOENT' && !extname(pathname)) {
        const fallback = createReadStream(join(ROOT, 'index.html'))
        fallback.on('open', () => {
          res.writeHead(200, { 'content-type': MIME['.html'], 'x-content-type-options': 'nosniff' })
          fallback.pipe(res)
        })
        fallback.on('error', () => {
          if (!res.headersSent) res.writeHead(404)
          res.end('Not found')
        })
      } else {
        if (!res.headersSent) res.writeHead(404)
        res.end('Not found')
      }
    })
  } catch {
    res.writeHead(404)
    res.end('Not found')
  }
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url)
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { allow: 'GET, HEAD' })
      return res.end('Method not allowed')
    }
    return await serveStatic(req, res, url)
  } catch (error) {
    if (!error.status) console.error('[vydria-api]', error.name)
    if (res.headersSent) {
      res.end()
    } else {
      sendJson(res, error.status || 500, {
        error: error.status ? error.message : 'Internal server error.',
      })
    }
  }
})

server.listen(PORT, '0.0.0.0', () => {
  console.log(`VYDRIA web/API listening on :${PORT} (${CLUSTER})`)
})
