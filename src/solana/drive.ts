import type {
  SolanaSignAndSendTransactionFeature,
  SolanaSignMessageFeature,
  SolanaSignTransactionFeature,
} from '@solana/wallet-standard-features'
import type { Wallet, WalletAccount } from '@wallet-standard/base'
import type { StandardConnectFeature, StandardEventsFeature } from '@wallet-standard/features'
import bs58 from 'bs58'
import { Buffer } from 'buffer'

const utf8 = new TextEncoder()
export const chain = 'solana:mainnet'
type Features = StandardConnectFeature &
  StandardEventsFeature &
  SolanaSignMessageFeature &
  Partial<SolanaSignAndSendTransactionFeature & SolanaSignTransactionFeature>
export type Session = {
  wallet: Wallet
  account: WalletAccount
  token: string
  expires: number
  device?: { privateKey: CryptoKey; spki: string }
}
export type Entry = {
  id: string
  meta: string
  hash: string
  size: number
  created: number
  proof: string | null
  until: number | null
}
export type Item = Entry & { name: string; key: string }
export const features = (wallet: Wallet) => wallet.features as unknown as Features
export async function api(path: string, token = '', method = 'GET', data?: unknown, meta?: string) {
  const res = await fetch(`/api/drive/${path}`, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(meta ? { 'x-vydria-meta': meta } : { 'content-type': 'application/json' }),
    },
    body: data instanceof Uint8Array ? new Blob([new Uint8Array(data)]) : JSON.stringify(data),
    cache: 'no-store',
    redirect: 'error',
  })
  if (!res.ok)
    throw Object.assign(
      new Error((await res.json().catch(() => ({}))).error || 'Drive unavailable. Please try again.'),
      { status: res.status }
    )
  return res
}
export async function signIn(wallet: Wallet): Promise<Session> {
  const f = features(wallet)
  const { accounts } = await f['standard:connect'].connect()
  const account = accounts.find((a) => a.chains.includes(chain) && a.features.includes('solana:signMessage'))
  if (!account) throw new Error('Select a Solana Mainnet account that supports signing messages.')
  const owner = account.address
  const pair =
    location.pathname === '/buy'
      ? await crypto.subtle.generateKey(
          { name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
          false,
          ['encrypt', 'decrypt']
        )
      : undefined
  const spki = pair ? await crypto.subtle.exportKey('spki', pair.publicKey) : undefined
  const device = spki ? await hashOf(new Uint8Array(spki)) : undefined
  const { message, nonce } = await (await api('challenge', '', 'POST', { owner, device })).json()
  if (
    !message.startsWith(`${location.host} wants you to sign in with your Solana account:\n${owner}\n`) ||
    (device && !message.includes('Purchase device: ' + device + '\n')) ||
    !message.includes(`Nonce: ${nonce}`)
  )
    throw new Error('Invalid sign-in challenge.')
  const [signed] = await f['solana:signMessage'].signMessage({ account, message: utf8.encode(message) })
  const { token, expires } = await (
    await api('login', '', 'POST', { nonce, signature: Buffer.from(signed.signature).toString('base64') })
  ).json()
  if (!wallet.accounts.some((a) => a.address === owner)) throw new Error('Wallet changed. Reconnect.')
  return {
    token,
    expires,
    account,
    wallet,
    device: pair && spki ? { privateKey: pair.privateKey, spki: Buffer.from(spki).toString('base64') } : undefined,
  }
}
export async function publish(session: Session, item: Item) {
  const sender = features(session.wallet)['solana:signAndSendTransaction']
  if (!sender) throw new Error('This wallet cannot send Solana transactions.')
  // The legacy transaction serializer in web3.js uses the Node Buffer global.
  globalThis.Buffer ??= Buffer
  const { PublicKey, Transaction, TransactionInstruction } = await import('@solana/web3.js')
  const { blockhash } = await (await api(`files/${item.id}/blockhash`, session.token)).json()
  const tx = new Transaction({ feePayer: new PublicKey(session.account.address), recentBlockhash: blockhash })
  tx.add(
    new TransactionInstruction({
      programId: new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'),
      keys: [],
      data: Buffer.from(`VYDRIA:sha256:${item.hash}`),
    })
  )
  const [result] = await sender.signAndSendTransaction({
    account: session.account,
    chain,
    transaction: tx.serialize({ requireAllSignatures: false, verifySignatures: false }),
  })
  return bs58.encode(result.signature)
}
export async function vaultKey(passphrase: string, owner: string) {
  const material = await crypto.subtle.importKey('raw', utf8.encode(passphrase), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: utf8.encode(`VYDRIA/v1/${owner}`), iterations: 600000 },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}
export async function seal(key: CryptoKey, bytes: Uint8Array<ArrayBuffer>) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes)
  return new Uint8Array(await new Blob([iv, encrypted]).arrayBuffer())
}
export async function open(key: CryptoKey, bytes: Uint8Array<ArrayBuffer>) {
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12))
}
export const fileKey = (encoded: string) =>
  crypto.subtle.importKey('raw', new Uint8Array(Buffer.from(encoded, 'hex')), 'AES-GCM', false, ['encrypt', 'decrypt'])
export const hashOf = async (bytes: Uint8Array<ArrayBuffer>) =>
  Buffer.from(await crypto.subtle.digest('SHA-256', bytes)).toString('hex')
export async function storeFile(token: string, master: CryptoKey, file: File, name: string) {
  if (utf8.encode(name).length > 1024) throw new Error('File path is too long.')
  const key = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex')
  const bytes = await seal(await fileKey(key), new Uint8Array(await file.arrayBuffer()))
  const hash = await hashOf(bytes)
  const meta = Buffer.from(await seal(master, utf8.encode(JSON.stringify({ name, key, hash })))).toString('base64')
  const saved = await (await api('files', token, 'POST', bytes, meta)).json()
  if (saved.hash !== hash) throw new Error('Upload integrity check failed.')
}
export async function unlock(entry: Entry, master: CryptoKey): Promise<Item> {
  const metadata = await open(master, new Uint8Array(Buffer.from(entry.meta, 'base64')))
  const { name, key, hash } = JSON.parse(new TextDecoder().decode(metadata))
  if (hash !== entry.hash) throw new Error('File metadata mismatch.')
  return { ...entry, name, key }
}
export async function retrieve(path: string, token: string, key: string, hash: string) {
  const encrypted = new Uint8Array(await (await api(path, token)).arrayBuffer())
  if ((await hashOf(encrypted)) !== hash) throw new Error('File integrity check failed.')
  return open(await fileKey(key), encrypted)
}
export function download(data: ArrayBuffer | Uint8Array<ArrayBuffer>, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }))
  a.download = name.split('/').pop() || 'download'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
