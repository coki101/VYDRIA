import {
  constants,
  createCipheriv,
  createDecipheriv,
  createHash,
  createPublicKey,
  publicEncrypt,
  randomBytes,
  verify,
} from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { bs58, payment, treasury } from './transaction.mjs'

const hex = /^[0-9a-f]{64}$/
const hash = (b) => createHash('sha256').update(b).digest('hex')
function requireThat(ok, status, message) {
  if (!ok) throw Object.assign(new Error(message), { status })
}
const valid = (s, n) =>
  typeof s === 'string' && Buffer.from(s, 'base64').length === n && Buffer.from(s, 'base64').toString('base64') === s
// The server guards an already encrypted envelope. A database export and a public
// listing URL alone must not be sufficient to decrypt a purchase.
function protect(dataDir, db) {
  const path = join(dataDir, 'delivery-v1.key')
  if (!existsSync(path)) {
    requireThat(
      !db.prepare('SELECT 1 FROM offers LIMIT 1').get(),
      503,
      'Delivery key missing. Restore the original key.'
    )
    try {
      writeFileSync(path, randomBytes(32), { flag: 'wx', mode: 0o600 })
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
    }
  }
  const key = readFileSync(path)
  requireThat(key.length === 32, 503, 'Invalid delivery key.')
  return {
    seal(link, wrapped) {
      const iv = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', key, iv)
      cipher.setAAD(Buffer.from(link))
      return Buffer.concat([
        iv,
        cipher.update(Buffer.from(wrapped, 'base64')),
        cipher.final(),
        cipher.getAuthTag(),
      ]).toString('base64')
    },
    open(s) {
      const data = Buffer.from(s.wrapped, 'base64')
      const cipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12))
      cipher.setAAD(Buffer.from(s.id))
      cipher.setAuthTag(data.subarray(-16))
      return Buffer.concat([cipher.update(data.subarray(12, -16)), cipher.final()])
    },
  }
}
export function sales({ dataDir, db, run, get, rpc, publicKey, mainnet }) {
  db.exec(`
CREATE TABLE IF NOT EXISTS offers(
 id TEXT PRIMARY KEY,file TEXT NOT NULL,seller TEXT NOT NULL,cents INTEGER NOT NULL,title TEXT,license TEXT,
 cap INTEGER,ends INTEGER,allowed TEXT,wrapped TEXT,vault TEXT,closed INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS offers_file ON offers(file);
CREATE TABLE IF NOT EXISTS orders(
 id TEXT PRIMARY KEY,offer TEXT NOT NULL,buyer TEXT NOT NULL,blockhash TEXT,height INTEGER,created INTEGER,
 signature TEXT UNIQUE,paid INTEGER,UNIQUE(offer,buyer));
CREATE INDEX IF NOT EXISTS orders_offer ON orders(offer);
CREATE TABLE IF NOT EXISTS devices(session TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE, fingerprint TEXT NOT NULL);
PRAGMA foreign_keys=ON;
`)
  const delivery = () => protect(dataDir, db)
  const sale = (id) => get('SELECT * FROM offers WHERE id=?', id)
  const orderFor = (id, buyer) => get('SELECT * FROM orders WHERE offer=? AND buyer=?', id, buyer)
  const counts = (id) =>
    get('SELECT count(*) AS reserved,count(paid) AS sold FROM orders WHERE offer=? AND signature IS NOT NULL', id)
  const available = (s) => !s.closed && (!s.ends || s.ends > Date.now()) && (!s.cap || counts(s.id).reserved < s.cap)
  function details(s) {
    const { id, title, license, cents, seller, cap, ends, closed } = s
    return {
      id,
      title,
      license,
      cents,
      seller,
      cap,
      ends,
      closed,
      treasury,
      available: available(s),
      sold: counts(id).sold,
    }
  }
  function checkOpen(s, buyer) {
    requireThat(s && available(s), 409, 'This sale is closed, expired or fully reserved.')
    requireThat(
      buyer !== s.seller && buyer !== treasury && (!s.allowed || s.allowed === buyer),
      403,
      'This wallet cannot buy this file.'
    )
  }
  function unsigned(s, o) {
    return payment({ seller: s.seller, buyer: o.buyer, cents: s.cents, order: o.id, blockhash: o.blockhash })
  }
  // A signature is accepted only for our exact immutable message. A successful finalized
  // transaction under that signature therefore proves both transfers and the unique order.
  async function reconcile(o) {
    if (!o?.signature || o.paid) return
    await mainnet(rpc)
    const height = await rpc('getBlockHeight', [{ commitment: 'finalized' }])
    const response = await rpc('getSignatureStatuses', [[o.signature], { searchTransactionHistory: true }])
    const status = response.value[0]
    if (status?.confirmationStatus === 'finalized' && status.err === null) {
      run('UPDATE orders SET paid=? WHERE signature=? AND paid IS NULL', Date.now(), o.signature)
    } else if (
      (status?.confirmationStatus === 'finalized' && status.err) ||
      (status === null &&
        Number.isSafeInteger(height) &&
        height > o.height + 150 &&
        response.context?.slot >= (await rpc('getSlot', [{ commitment: 'finalized' }])))
    ) {
      run('DELETE FROM orders WHERE signature=? AND paid IS NULL', o.signature)
    }
  }
  async function cleanup(id) {
    const pending = db
      .prepare('SELECT * FROM orders WHERE offer=? AND signature IS NOT NULL AND paid IS NULL ORDER BY created LIMIT 4')
      .all(id)
    await Promise.all(pending.map(reconcile))
  }
  return async ({ path, method, owner, session, body, json, binary }) => {
    const parts = path.split('/')
    const [, id, action] = parts
    requireThat(parts.length <= 3 && hex.test(id), 404, 'Link not found.')
    if (parts[0] === 'sell') {
      const file = get('SELECT id,until FROM files WHERE id=? AND owner=?', id, owner)
      requireThat(file, 404, 'File not found.')
      if (method === 'GET') {
        const list = db.prepare('SELECT * FROM offers WHERE file=? ORDER BY rowid DESC').all(id)
        return json(list.map((s) => ({ ...details(s), vault: s.vault, allowed: s.allowed })))
      }
      if (method === 'POST') {
        const { link, title, cents, license, cap, ends, allowed, wrapped, vault } = await body()
        requireThat(
          typeof link === 'string' && hex.test(link) && valid(wrapped, 60) && valid(vault, 60),
          400,
          'Invalid key envelope.'
        )
        requireThat(
          typeof title === 'string' &&
            title.trim() &&
            title.length <= 120 &&
            typeof license === 'string' &&
            license.trim() &&
            license.length <= 500,
          400,
          'Enter a title and license.'
        )
        requireThat(
          Number.isSafeInteger(cents) && cents > 0 && cents <= 100000000,
          400,
          'Price must be 0.01 to 1,000,000 USDC.'
        )
        requireThat(
          (cap === null || (Number.isSafeInteger(cap) && cap >= 1 && cap <= 100000)) &&
            (ends === null || (Number.isSafeInteger(ends) && ends > Date.now() && ends < 8640000000000000)),
          400,
          'Invalid sales limit or expiry.'
        )
        requireThat(
          allowed === null || (publicKey(allowed) && allowed !== owner && allowed !== treasury),
          400,
          'Check the buyer address.'
        )
        requireThat(
          get('SELECT id FROM files WHERE id=? AND owner=? AND coalesce(until,0)<=?', id, owner, Date.now()),
          409,
          'Revoke the free share link before selling.'
        )
        requireThat(
          !sale(link) && get('SELECT count(*) AS n FROM offers WHERE file=?', id).n < 20,
          409,
          'Duplicate link or file link limit reached.'
        )
        run(
          'INSERT INTO offers(id,file,seller,cents,title,license,cap,ends,allowed,wrapped,vault) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
          link,
          id,
          owner,
          cents,
          title.trim(),
          license.trim(),
          cap,
          ends,
          allowed,
          delivery().seal(link, wrapped),
          vault
        )
        return json({ id: link })
      }
    }
    const s = sale(id)
    requireThat(parts[0] === 'buy' && s, 404, 'Link not found.')
    if (method === 'DELETE' && !action && owner === s.seller) {
      run('UPDATE offers SET closed=1 WHERE id=?', id)
      return json({ ok: true })
    }
    requireThat(
      !s.allowed || owner === s.allowed || owner === s.seller,
      403,
      'This link is restricted to another wallet.'
    )
    const o = orderFor(id, owner)
    if (!action && method === 'GET') {
      return json({
        ...details(s),
        paid: !!o?.paid,
        signature: o?.signature,
        eligible: owner !== s.seller && owner !== treasury,
      })
    }
    if (action === 'verify' && method === 'POST') {
      if (o?.signature) await reconcile(o)
      else await cleanup(id)
      const current = orderFor(id, owner)
      return json({ paid: !!current?.paid, signature: current?.signature })
    }
    if (action === 'order' && method === 'POST') {
      requireThat(!o?.signature, 409, 'A payment already exists. Check its status.')
      checkOpen(s, owner)
      requireThat(
        get('SELECT 1 FROM devices WHERE session=?', session),
        403,
        'Sign in through the paid link before checkout.'
      )
      delivery().open(s) // Check the stored envelope before requesting any funds.
      await mainnet(rpc)
      const { blockhash, lastValidBlockHeight } = (await rpc('getLatestBlockhash', [{ commitment: 'confirmed' }])).value
      requireThat(publicKey(blockhash) && Number.isSafeInteger(lastValidBlockHeight), 503, 'Invalid RPC blockhash.')
      checkOpen(sale(id), owner)
      const now = Date.now()
      run('DELETE FROM orders WHERE signature IS NULL AND created<?', now - 180000)
      requireThat(
        get('SELECT count(*) AS n FROM orders WHERE signature IS NULL').n < 3000,
        429,
        'Please retry shortly.'
      )
      const order = randomBytes(24).toString('hex')
      const preview = unsigned(s, { buyer: owner, id: order, blockhash }).serialize({
        requireAllSignatures: false,
        verifySignatures: false,
      })
      const simulation = await rpc('simulateTransaction', [
        preview.toString('base64'),
        { encoding: 'base64', commitment: 'confirmed', sigVerify: false },
      ])
      requireThat(
        simulation?.value?.err === null,
        409,
        'Payment preflight failed. Check available USDC and SOL for fees and account creation.'
      )
      checkOpen(sale(id), owner)
      const added = run(
        'INSERT INTO orders(id,offer,buyer,blockhash,height,created) VALUES(?,?,?,?,?,?) ON CONFLICT(offer,buyer) DO UPDATE SET id=excluded.id,blockhash=excluded.blockhash,height=excluded.height,created=excluded.created WHERE orders.signature IS NULL',
        order,
        id,
        owner,
        blockhash,
        lastValidBlockHeight,
        now
      )
      requireThat(added.changes, 409, 'Payment pending.')
      return json({ order, blockhash })
    }
    if (action === 'pay' && method === 'POST') {
      const { order, signed } = await body()
      requireThat(o && o.id === order && !o.signature && valid(signed, 64), 409, 'Refresh checkout before signing.')
      const tx = unsigned(s, o)
      const signature = Buffer.from(signed, 'base64')
      const key = {
        key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), publicKey(owner)]),
        type: 'spki',
        format: 'der',
      }
      requireThat(
        verify(null, tx.serializeMessage(), key, signature),
        400,
        'Signature does not match the quoted purchase.'
      )
      tx.addSignature(tx.feePayer, signature)
      const raw = tx.serialize().toString('base64')
      const sig = bs58.encode(signature)
      await mainnet(rpc)
      const height = await rpc('getBlockHeight', [{ commitment: 'confirmed' }])
      requireThat(Number.isSafeInteger(height) && height < o.height - 5, 409, 'Quote expired. Refresh checkout.')
      // Serialize the last-slot check with the durable payment record, before broadcasting.
      db.exec('BEGIN IMMEDIATE')
      try {
        checkOpen(sale(id), owner)
        requireThat(
          run('UPDATE orders SET signature=? WHERE id=? AND signature IS NULL', sig, o.id).changes,
          409,
          'Order changed. Check payment status.'
        )
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
      try {
        await rpc('sendTransaction', [raw, { encoding: 'base64', preflightCommitment: 'confirmed', maxRetries: 4 }])
      } catch {
        // An RPC timeout does not prove that the payment failed.
        return json({ signature: sig, uncertain: true })
      }
      return json({ signature: sig })
    }
    requireThat(o?.paid, 403, 'Finalized payment required.')
    if (action === 'file' && method === 'GET') return binary(get('SELECT body FROM files WHERE id=?', s.file))
    if (action === 'key' && method === 'POST') {
      const { device } = await body()
      requireThat(
        valid(device, 294) &&
          get('SELECT fingerprint FROM devices WHERE session=?', session)?.fingerprint ===
            hash(Buffer.from(device, 'base64')),
        403,
        'Sign in with this browser to unlock.'
      )
      const key = createPublicKey({ key: Buffer.from(device, 'base64'), type: 'spki', format: 'der' })
      requireThat(
        key.asymmetricKeyType === 'rsa' && key.asymmetricKeyDetails.modulusLength === 2048,
        400,
        'Unsupported device key.'
      )
      const envelope = publicEncrypt(
        { key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256', oaepLabel: Buffer.from(id) },
        delivery().open(s)
      )
      return json({
        envelope: envelope.toString('base64'),
        hash: get('SELECT hash FROM files WHERE id=?', s.file).hash,
      })
    }
    requireThat(false, 404, 'Unknown purchase route.')
  }
}
