import { createHash, randomBytes, verify } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { sales } from './sales.mjs'

const genesis = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
const memoProgram = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'
const random = () => randomBytes(32).toString('hex')
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const maxFile = 10 * 1024 ** 2 + 28
const quota = 100 * 1024 ** 2
const totalLimit = 500 * 1024 ** 2
function check(condition, status, message) {
  if (!condition) throw Object.assign(new Error(message), { status })
}
export async function assertMainnet(rpc) {
  check((await rpc('getGenesisHash', [])) === genesis, 503, 'Solana Mainnet RPC required.')
}
export function createDrive({ dataDir, rpc, publicKey, sendJson, readBody }) {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(dataDir, 'mainnet.sqlite'))
  db.exec(`PRAGMA busy_timeout=4000;
    CREATE TABLE IF NOT EXISTS challenges(nonce TEXT PRIMARY KEY,owner TEXT,message TEXT,expires INTEGER);
    CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,owner TEXT,expires INTEGER);
    CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY,owner TEXT,meta TEXT,body BLOB,hash TEXT,size INTEGER,created INTEGER,proof TEXT,share TEXT UNIQUE,until INTEGER);
    CREATE INDEX IF NOT EXISTS files_by_owner ON files(owner);`)
  const run = (sql, ...args) => db.prepare(sql).run(...args)
  const get = (sql, ...args) => db.prepare(sql).get(...args)
  const handleSale = sales({ dataDir, db, get, run, rpc, publicKey, mainnet: assertMainnet })
  const limits = new Map()
  let active = 0
  return async (req, res, url) => {
    const path = url.pathname.slice('/api/drive/'.length)
    const method = req.method
    const now = Date.now()
    const json = (data) => sendJson(res, 200, data)
    const body = async () => (await readBody(req, 8192)) ?? {}
    const binary = (row) => {
      check(row, 404, 'File unavailable.')
      res.writeHead(200, {
        'content-type': 'application/octet-stream',
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
      })
      res.end(row.body)
    }
    if (method !== 'GET') {
      const origin = req.headers.origin
      check(
        origin &&
          new URL(origin).host === req.headers.host &&
          (origin.startsWith('https://') || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)),
        403,
        'Same-origin HTTPS required.'
      )
    }
    if (path === 'challenge' && method === 'POST') {
      const { owner, device } = await body()
      check(
        device === undefined || (typeof device === 'string' && /^[0-9a-f]{64}$/.test(device)),
        400,
        'Invalid device fingerprint.'
      )
      check(publicKey(owner), 400, 'Invalid Solana address.')
      const ip = req.socket.remoteAddress
      for (const [key, v] of limits) if (v.until < now) limits.delete(key)
      const rate = limits.get(ip) ?? { count: 0, until: now + 60000 }
      limits.set(ip, rate)
      check(++rate.count <= 60, 429, 'Try again in one minute.')
      run('DELETE FROM challenges WHERE expires<=?', now)
      run('DELETE FROM sessions WHERE expires<=?', now)
      check(get('SELECT count(*) AS n FROM challenges').n < 3000, 429, 'Try again later.')
      const nonce = random()
      const message = [
        `${req.headers.host} wants you to sign in with your Solana account:`,
        owner,
        '',
        'Sign in to VYDRIA. No transaction or spending permission.',
        ...(device ? ['Purchase device: ' + device] : []),
        '',
        `URI: ${req.headers.origin}/app`,
        'Version: 1',
        'Chain ID: mainnet',
        `Nonce: ${nonce}`,
        `Issued At: ${new Date(now).toISOString()}`,
        `Expiration Time: ${new Date(now + 120000).toISOString()}`,
      ].join('\n')
      run('INSERT INTO challenges VALUES(?,?,?,?)', nonce, owner, message, now + 120000)
      return json({ message, nonce })
    }
    if (path === 'login' && method === 'POST') {
      const { nonce, signature } = await body()
      check(typeof nonce === 'string' && typeof signature === 'string', 400, 'Signature required.')
      const row = get('DELETE FROM challenges WHERE nonce=? RETURNING *', nonce)
      check(
        row && row.expires > now && row.message.includes(`URI: ${req.headers.origin}/app\n`),
        401,
        'Sign-in expired. Please reconnect.'
      )
      const key = {
        key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), publicKey(row.owner)]),
        format: 'der',
        type: 'spki',
      }
      check(verify(null, Buffer.from(row.message), key, Buffer.from(signature, 'base64')), 401, 'Signature rejected.')
      const token = random()
      run('INSERT INTO sessions VALUES(?,?,?)', digest(token), row.owner, now + 3600000)
      const device = row.message.match(/^Purchase device: ([0-9a-f]{64})$/m)?.[1]
      if (device) run('INSERT INTO devices VALUES(?,?)', digest(token), device)
      return json({ token, owner: row.owner, expires: now + 3600000 })
    }
    if (method === 'GET' && /^shared\/[a-f0-9]{64}$/.test(path)) {
      return binary(get('SELECT body FROM files WHERE share=? AND until>?', digest(path.slice(7)), now))
    }
    if (method === 'GET' && path === 'marketplace') return handleSale({ path, method, json, query: url.searchParams })
    const session = digest((req.headers.authorization || '').replace(/^Bearer /, ''))
    const auth = get('SELECT owner FROM sessions WHERE id=? AND expires>?', session, now)
    check(auth, 401, 'Session expired. Sign in again.')
    const { owner } = auth
    if (path.startsWith('sell/') || path.startsWith('buy/'))
      return handleSale({ path, method, owner, session, body, json, binary })
    if (path === 'logout' && method === 'POST') {
      run('DELETE FROM sessions WHERE id=?', session)
      return json({ ok: true })
    }
    if (path === 'files' && method === 'GET') {
      const files = db
        .prepare('SELECT id,meta,hash,size,created,proof,until FROM files WHERE owner=? ORDER BY created DESC')
        .all(owner)
      return json({ files, quota })
    }
    if (path === 'files' && method === 'POST') {
      const meta = req.headers['x-vydria-meta']
      const size = Number(req.headers['content-length'])
      check(typeof meta === 'string' && /^[A-Za-z0-9+/=]{70,3072}$/.test(meta), 400, 'Invalid encrypted metadata.')
      check(Number.isSafeInteger(size) && size >= 28 && size <= maxFile, 413, 'Maximum 10 MiB per file.')
      check(active < 4, 503, 'Upload capacity busy. Try again.')
      active++
      try {
        const chunks = []
        let received = 0
        for await (const chunk of req) {
          received += chunk.length
          check(received <= size, 413, 'Upload too large.')
          chunks.push(chunk)
        }
        check(received === size, 400, 'Incomplete upload.')
        const data = Buffer.concat(chunks)
        const id = random()
        const hash = digest(data)
        db.exec('BEGIN IMMEDIATE')
        try {
          const usage = get('SELECT sum(size) AS bytes,count(*) AS n FROM files WHERE owner=?', owner)
          const global = get('SELECT sum(size) AS bytes,count(*) AS n FROM files')
          check(
            usage.bytes + size <= quota && usage.n < 500 && global.bytes + size <= totalLimit && global.n < 5000,
            507,
            'Storage quota reached.'
          )
          run(
            'INSERT INTO files(id,owner,meta,body,hash,size,created) VALUES(?,?,?,?,?,?,?)',
            id,
            owner,
            meta,
            data,
            hash,
            size,
            now
          )
          db.exec('COMMIT')
        } catch (error) {
          db.exec('ROLLBACK')
          throw error
        }
        return json({ id, hash })
      } finally {
        active--
      }
    }
    const match = /^files\/([a-f0-9]{64})(?:\/(share|proof|blockhash))?$/.exec(path)
    check(match, 404, 'Unknown drive route.')
    const [, id, action] = match
    const file = get('SELECT hash,proof FROM files WHERE id=? AND owner=?', id, owner)
    check(file, 404, 'File unavailable.')
    if (!action && method === 'GET') return binary(get('SELECT body FROM files WHERE id=? AND owner=?', id, owner))
    if (!action && method === 'DELETE') {
      check(
        !get(
          'SELECT 1 FROM offers WHERE file=? AND (closed=0 OR EXISTS(SELECT 1 FROM orders WHERE offer=offers.id AND signature IS NOT NULL))',
          id
        ),
        409,
        'Close paid links first. Files with purchases or pending payments must remain available.'
      )
      run('DELETE FROM orders WHERE offer IN (SELECT id FROM offers WHERE file=?)', id)
      run('DELETE FROM offers WHERE file=?', id)
      run('DELETE FROM files WHERE id=? AND owner=?', id, owner)
      return json({ ok: true })
    }
    if (action === 'share' && ['POST', 'DELETE'].includes(method)) {
      check(
        method !== 'POST' || !get('SELECT 1 FROM offers WHERE file=? AND closed=0', id),
        409,
        'Close paid links before creating a free share.'
      )
      const token = method === 'POST' ? random() : null
      run(
        'UPDATE files SET share=?,until=? WHERE owner=? AND id=?',
        token ? digest(token) : null,
        token ? now + 86400000 : null,
        owner,
        id
      )
      return json({ token })
    }
    if (action === 'blockhash' && method === 'GET') {
      await assertMainnet(rpc)
      return json((await rpc('getLatestBlockhash', [{ commitment: 'confirmed' }])).value)
    }
    if (action === 'proof' && method === 'POST') {
      const { signature } = await body()
      check(
        typeof signature === 'string' && /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature),
        400,
        'Invalid transaction signature.'
      )
      await assertMainnet(rpc)
      const tx = await rpc('getTransaction', [
        signature,
        { encoding: 'jsonParsed', commitment: 'finalized', maxSupportedTransactionVersion: 0 },
      ])
      check(tx, 409, 'Awaiting finalization.')
      const message = tx.transaction.message
      check(
        tx.meta?.err === null &&
          tx.transaction.signatures[0] === signature &&
          message.accountKeys[0]?.pubkey === owner &&
          message.accountKeys[0].signer &&
          message.instructions.some((ix) => ix.programId === memoProgram && ix.parsed === `VYDRIA:sha256:${file.hash}`),
        400,
        'Mainnet proof does not match this file.'
      )
      run('UPDATE files SET proof=? WHERE owner=? AND id=?', signature, owner, id)
      return json({ signature })
    }
    check(false, 405, 'Method not allowed.')
  }
}
