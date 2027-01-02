import { Buffer } from 'buffer'
import { useCallback, useEffect, useState } from 'react'
import { ButtonBase as Button } from '../components/ui/button/button-base.tsx'
import {
  api,
  chain,
  download,
  features,
  fileKey,
  hashOf,
  type Item,
  open,
  retrieve,
  type Session,
  seal,
} from './drive.ts'

type Offer = {
  categories: string[]
  listing?: { category: string; description: string; published: number | null }
  marketplace?: boolean
  id: string
  title: string
  cents: number
  license: string
  ends: number | null
  cap: number | null
  sold: number
  available: boolean
  closed: number
  allowed: string | null
  vault: string
  seller: string
  treasury: string
  signature?: string
  paid: boolean
  eligible: boolean
}
const field = 'w-full rounded-xl border border-border bg-canvas p-3 text-sm'
const panel = 'space-y-4 rounded-2xl border border-border bg-surface p-5 text-sm'
const minor = 'text-sm text-muted leading-6'
const bytes = (text: string, encoding: 'base64' | 'hex' = 'base64') => new Uint8Array(Buffer.from(text, encoding))
const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64')
const message = (e: unknown) => (e instanceof Error ? e.message : 'Please retry.')
const money = (micros: number) => (micros / 1000000).toFixed(6).replace(/(\.\d\d\d*?)0+$/, '$1')
function split(cents: number) {
  return (
    <div className="space-y-2 bg-canvas rounded-xl p-4">
      <div className="flex justify-between">
        <span>Creator · 95%</span>
        <strong className="text-accent">{money(cents * 9500)} USDC</strong>
      </div>
      <div className="flex justify-between">
        <span>VYDRIA · 5%</span>
        <span>{money(cents * 500)} USDC</span>
      </div>
    </div>
  )
}
function Note({ text }: { text: string }) {
  return text ? (
    <p className="text-sm break-words" role="status">
      {text}
    </p>
  ) : null
}
export function Sell({ item, master, token }: { item: Item; master: CryptoKey; token: string }) {
  const path = 'sell/' + item.id
  const [offers, setOffers] = useState<(Offer & { url: string })[]>([])
  const [price, setPrice] = useState('20')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const cents = /^\d{1,7}(\.\d{1,2})?$/.test(price) ? Math.round(Number(price) * 100) : 0
  const refresh = useCallback(async () => {
    const list: Offer[] = await (await api(path, token)).json()
    setOffers(
      await Promise.all(
        list.map(async (s) => {
          const secret = new Uint8Array(await open(master, bytes(s.vault)))
          if ((await hashOf(secret)) !== s.id) throw new Error('Invalid link in vault.')
          return { ...s, url: location.origin + '/buy#' + Buffer.from(secret).toString('hex') }
        })
      )
    )
  }, [path, token, master])
  useEffect(() => {
    void refresh().catch((e) => setNote(message(e)))
  }, [refresh])
  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setNote('')
    try {
      await fn()
      await refresh()
    } catch (e) {
      setNote(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <p className={minor}>
        The title, license and seller wallet are visible to signed-in visitors with this link. Keep a copy of the file.
        Sold files must stay in your drive.
      </p>
      <Note text={note} />
      {offers.map((s) => (
        <div className={panel} key={s.id}>
          <strong className="block break-all">
            {s.title} · {money(s.cents * 10000)} USDC
          </strong>
          <p>
            {s.closed ? 'Closed' : s.available ? 'Open' : 'Unavailable'} · {s.sold}
            {s.cap ? ' / ' + s.cap : ''} sold · {money(s.sold * s.cents * 9500)} USDC earned
          </p>
          {s.allowed && <p className="break-all">Only {s.allowed}</p>}
          {s.ends && <p>Expires {new Date(s.ends).toLocaleString()}</p>}
          {!s.allowed && !s.closed && (
            <details className="rounded-xl border border-border p-3">
              <summary className="cursor-pointer font-semibold text-accent">
                {s.listing?.published ? 'Listed on Marketplace' : 'List on Marketplace'}
              </summary>
              <form
                className="mt-4 space-y-3"
                onSubmit={(event) => {
                  event.preventDefault()
                  const form = new FormData(event.currentTarget)
                  void run(async () => {
                    await api('buy/' + s.id + '/listing', token, 'POST', {
                      category: form.get('category'),
                      description: form.get('description'),
                      secret: s.url.split('#')[1],
                    })
                    setNote('Published on Marketplace.')
                  })
                }}
              >
                <p className={minor}>
                  Your title, description, wallet, price and license will be public. VYDRIA will store the link secret
                  encrypted for delivery to paying buyers. Only list work you can sell.
                </p>
                <label className="block">
                  Category
                  <select className={field} defaultValue={s.listing?.category || ''} name="category" required>
                    <option value="">Select category</option>
                    {s.categories?.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  Product description
                  <textarea
                    className={field}
                    defaultValue={s.listing?.description}
                    maxLength={600}
                    minLength={10}
                    name="description"
                    placeholder="What is included in this download?"
                    required
                    rows={3}
                  />
                </label>
                <Button disabled={!s.available || busy} type="submit">
                  {s.listing?.published ? 'Save listing' : 'Publish to Marketplace'}
                </Button>
              </form>
              {!!s.listing?.published && (
                <div className="mt-4 flex gap-4">
                  <a className="underline" href="/marketplace" rel="noopener noreferrer" target="_blank">
                    Browse Marketplace
                  </a>
                  <button
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await api('buy/' + s.id + '/listing', token, 'DELETE')
                        setNote('Removed from search. Existing links still work. Close sales to stop purchases.')
                      })
                    }
                    type="button"
                  >
                    Unlist
                  </button>
                </div>
              )}
            </details>
          )}
          <input aria-label="Paid link" className={field} onFocus={(e) => e.target.select()} readOnly value={s.url} />
          <div className="flex gap-4 flex-wrap">
            <button
              className="font-semibold text-accent"
              onClick={() =>
                navigator.clipboard.writeText(s.url).then(
                  () => setNote('Link copied.'),
                  () => setNote('Select and copy the link above.')
                )
              }
              type="button"
            >
              Copy paid link
            </button>
            {!s.closed && (
              <button
                disabled={busy}
                onClick={() => {
                  if (confirm('Stop new sales? Existing buyers keep access.'))
                    void run(async () => {
                      await api('buy/' + s.id, token, 'DELETE')
                    })
                }}
                type="button"
              >
                Close sales
              </button>
            )}
            <button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api('buy/' + s.id + '/verify', token, 'POST')
                })
              }
              type="button"
            >
              Refresh sales
            </button>
          </div>
        </div>
      ))}
      <form
        className="space-y-4 text-sm"
        onSubmit={(e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          void run(async () => {
            if (cents < 1 || cents > 100000000) throw new Error('Use 0.01 to 1,000,000 USDC, up to 2 decimal places.')
            // Verify the listing really points to a file this key can decrypt.
            await retrieve('files/' + item.id, token, item.key, item.hash)
            const secret = crypto.getRandomValues(new Uint8Array(32))
            const key = await fileKey(Buffer.from(secret).toString('hex'))
            const wrapped = b64(await seal(key, bytes(item.key, 'hex')))
            const vault = b64(await seal(master, secret))
            await api(path, token, 'POST', {
              link: await hashOf(secret),
              wrapped,
              vault,
              title: form.get('title'),
              license: form.get('license'),
              allowed: String(form.get('allowed')).trim() || null,
              cap: Number(form.get('cap')) || null,
              ends: form.get('ends') ? new Date(String(form.get('ends'))).getTime() : null,
              cents,
            })
            setNote('Paid link created. Share the complete link, including the part after #.')
          })
        }}
      >
        <label className="block">
          Download name
          <input
            className={field}
            defaultValue={item.name.split('/').pop()?.slice(0, 120)}
            maxLength={120}
            name="title"
            required
          />
        </label>
        <label className="block">
          Price in USDC
          <input
            className={field}
            inputMode="decimal"
            onChange={(e) => setPrice(e.target.value.replace(',', '.'))}
            required
            value={price}
          />
        </label>
        {split(cents)}
        <label className="block">
          License
          <textarea
            className={field}
            defaultValue="Personal use only. No redistribution."
            maxLength={500}
            name="license"
            required
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            Sales limit
            <input className={field} max={100000} min={1} name="cap" placeholder="Unlimited" type="number" />
          </label>
          <label>
            Expires (local time)
            <input className={field} name="ends" type="datetime-local" />
          </label>
        </div>
        <label className="block">
          Buyer wallet (optional)
          <input className={field} name="allowed" placeholder="Anyone with the link can buy" />
        </label>
        <Button loading={busy} type="submit">
          Create paid link
        </Button>
      </form>
    </>
  )
}

export function Checkout({ session }: { session: Session }) {
  const [offer, setOffer] = useState<Offer>()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const product = new URLSearchParams(location.search).get('product')
  const secret = location.hash.slice(1)
  const { token, device, account, wallet } = session
  useEffect(() => {
    let active = true
    async function load() {
      if (!/^[a-f0-9]{64}$/.test(product ?? secret)) throw new Error('Open the complete paid link from the seller.')
      const id = product ?? (await hashOf(bytes(secret, 'hex')))
      const data = await (await api('buy/' + id, token)).json()
      if (data.id !== id || (product && !data.marketplace)) throw new Error('Offer mismatch.')
      if (active) setOffer(data)
    }
    void load().catch((e) => setNote(message(e)))
    return () => {
      active = false
    }
  }, [secret, token, product])
  const box = 'mx-auto mt-10 max-w-xl ' + panel
  if (!offer)
    return (
      <section className={box}>
        <Note text={note || 'Opening paid link…'} />
      </section>
    )
  const s = offer,
    path = 'buy/' + s.id
  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setNote('')
    try {
      await fn()
    } catch (e) {
      setNote(message(e))
    } finally {
      setBusy(false)
    }
  }
  async function refresh() {
    const updated = await (await api(path, token)).json()
    setOffer(updated)
    return updated as Offer
  }
  async function verify() {
    await api(path + '/verify', token, 'POST')
    const current = await refresh()
    setNote(
      current.paid
        ? 'Payment finalized.'
        : current.signature
          ? 'Awaiting finalization. Check again shortly. Do not pay again.'
          : 'No pending payment. Check your wallet before retrying.'
    )
    return current
  }
  async function pay() {
    const signer = features(wallet)['solana:signTransaction']
    if (!signer || !device) throw new Error('Use a wallet that supports signing Solana transactions.')
    globalThis.Buffer ??= Buffer
    // biome-ignore lint/correctness/useImportExtensions: declaration companion is transaction.d.mts
    const { payment, treasury } = await import('./transaction.mjs')
    if (s.treasury !== treasury || !Number.isSafeInteger(s.cents) || s.cents <= 0) throw new Error('Invalid offer.')
    const quote = await (await api(path + '/order', token, 'POST')).json()
    const tx = payment({
      order: quote.order,
      blockhash: quote.blockhash,
      seller: s.seller,
      buyer: account.address,
      cents: s.cents,
    })
    const [result] = await signer.signTransaction({
      account,
      chain,
      transaction: tx.serialize({ requireAllSignatures: false, verifySignatures: false }),
    })
    const { Transaction } = await import('@solana/web3.js')
    const signed = Transaction.from(result.signedTransaction)
    if (!signed.signature || !signed.serializeMessage().equals(tx.serializeMessage()))
      throw new Error('Wallet changed the transaction. Payment stopped.')
    setNote('Submitting your payment…')
    try {
      const receipt = await (
        await api(path + '/pay', token, 'POST', { order: quote.order, signed: b64(signed.signature) })
      ).json()
      setOffer({ ...s, signature: receipt.signature })
    } catch (e) {
      await refresh()
      throw e
    }
    setNote('Waiting for Mainnet finalization. Keep this link to recover your purchase.')
    for (let i = 0; i < 8; i++) {
      await new Promise((resolve) => setTimeout(resolve, 4000))
      const current = await verify()
      if (current.paid || !current.signature) return
    }
  }
  async function unlock() {
    if (!device || (product ?? (await hashOf(bytes(secret, 'hex')))) !== s.id)
      throw new Error('Reopen the original purchase link.')
    const { envelope, hash } = await (
      await api(path + '/key', token, 'POST', { device: device.spki, marketplace: !!product })
    ).json()
    const wrapped = await crypto.subtle.decrypt(
      { name: 'RSA-OAEP', label: new TextEncoder().encode(s.id) },
      device.privateKey,
      bytes(envelope)
    )
    const key = product ? Buffer.from(wrapped.slice(60)).toString('hex') : secret
    if ((await hashOf(bytes(key, 'hex'))) !== s.id) throw new Error('Invalid delivery key.')
    const file = await open(await fileKey(key), new Uint8Array(wrapped.slice(0, 60)))
    download(await retrieve(path + '/file', token, Buffer.from(file).toString('hex'), hash), s.title)
    setNote('File verified and decrypted on this device.')
  }
  return (
    <section className={box}>
      <p className="font-semibold text-accent">PAY TO UNLOCK · SOLANA MAINNET</p>
      <h1 className="break-all text-2xl font-semibold">{s.title}</h1>
      <p className="text-3xl font-semibold">{money(s.cents * 10000)} USDC</p>
      {split(s.cents)}
      <p className="break-all">Creator · {s.seller}</p>
      <p className="break-all">VYDRIA · {s.treasury}</p>
      <p className="break-words whitespace-pre-wrap">License · {s.license}</p>
      {s.ends && <p>Sales end {new Date(s.ends).toLocaleString()}</p>}
      {s.cap && (
        <p>
          {s.sold} of {s.cap} sold
        </p>
      )}
      {s.signature && (
        <a
          className="text-accent underline"
          href={'https://solscan.io/tx/' + s.signature}
          rel="noopener noreferrer"
          target="_blank"
        >
          View transaction on Solscan
        </a>
      )}
      <Note text={note} />
      {s.paid ? (
        <Button loading={busy} onClick={() => run(unlock)}>
          Decrypt and download
        </Button>
      ) : s.signature || !s.available ? (
        <>
          <p>{s.signature ? 'Payment pending. Do not pay twice.' : 'Sale closed, expired or reserved.'}</p>
          <Button
            loading={busy}
            onClick={() =>
              run(async () => {
                await verify()
              })
            }
          >
            Check payment status
          </Button>
        </>
      ) : s.eligible ? (
        <>
          <p className={minor}>
            Only buy from a seller you trust. VYDRIA cannot inspect encrypted content. Payments are irreversible. Your
            wallet may also pay SOL for network fees and new USDC accounts. Save this link and use the same wallet to
            download again.
          </p>
          <Button loading={busy} onClick={() => run(pay)}>
            Pay {money(s.cents * 10000)} USDC
          </Button>
        </>
      ) : (
        <p>This wallet cannot buy its own listing or receive a share of its payment.</p>
      )}
    </section>
  )
}
