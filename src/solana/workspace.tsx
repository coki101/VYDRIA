import { Root } from '@radix-ui/react-form'
import { getWallets } from '@wallet-standard/app'
import {
  ArrowLeft,
  Check,
  CloudUpload,
  Download,
  Eye,
  FileKey,
  Folder,
  Link2,
  LockKeyhole,
  Moon,
  RefreshCw,
  Search,
  ShieldCheck,
  Sun,
  Tag,
  Trash2,
  Unlink,
  Wallet,
} from 'lucide-react'
import prettyBytes from 'pretty-bytes'
import { QRCodeSVG } from 'qrcode.react'
import { useEffect, useState } from 'react'
import { FileTypeIcon } from '../components/drive/file-type-icon.tsx'
import { SidePanel } from '../components/drive/side-panel.tsx'
import { compareValues, SortHeading, useFileSort } from '../components/drive/sort-heading.tsx'
import { FilePicker } from '../components/file-picker/index.tsx'
import { ButtonBase as Button } from '../components/ui/button/button-base.tsx'
import { useTheme } from '../context/theme-provider.tsx'
import { normalizeFolder } from '../lib/local-storage/drive-directory.ts'
import {
  api,
  chain,
  download,
  type Entry,
  features,
  type Item,
  publish,
  retrieve,
  type Session,
  signIn,
  storeFile,
  unlock,
  vaultKey,
} from './drive.ts'

import { Checkout, Sell } from './sales.tsx'

const registry = getWallets()
const maxSize = 10 * 1024 ** 2
const input = 'w-full rounded-xl border border-border bg-canvas p-3 text-sm'
const card =
  'mx-auto mt-12 max-w-lg rounded-2xl border border-border bg-surface p-6 space-y-5 shadow-sm sm:mt-24 sm:p-9'
const muted = 'text-sm leading-6 text-muted'
const title = 'text-3xl font-semibold tracking-tight'
const action = 'rounded-lg p-2 text-muted hover:bg-surface-raised hover:text-foreground disabled:opacity-40'
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Operation failed.')
const short = (s: string) => `${s.slice(0, 5)}…${s.slice(-5)}`
function ErrorNote({ text }: { text: string }) {
  return text ? (
    <p className="text-sm text-danger" role="alert">
      {text}
    </p>
  ) : null
}
function Shared() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [token, key, hash, filename] = location.hash.slice(1).split('.')
  async function save() {
    setBusy(true)
    try {
      if (!/^[a-f0-9]{64}$/.test(token) || !key || !hash) throw new Error('Invalid share link.')
      download(await retrieve(`shared/${token}`, '', key, hash), decodeURIComponent(filename || 'download'))
    } catch {
      setError('This link is invalid, expired or revoked.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className={card}>
      <FileKey size={34} />
      <h1 className={title}>Shared file</h1>
      <p className={muted}>This link grants access to one file. Only download files from people you trust.</p>
      <Button loading={busy} onClick={save}>
        Decrypt and download
      </Button>
      <ErrorNote text={error} />
    </section>
  )
}
export default function Workspace() {
  const [wallets, setWallets] = useState(registry.get())
  const [session, setSession] = useState<Session>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { theme, toggleTheme } = useTheme()
  useEffect(() => {
    const refresh = () => setWallets([...registry.get()])
    const off = [registry.on('register', refresh), registry.on('unregister', refresh)]
    refresh()
    return () => {
      for (const remove of off) remove()
    }
  }, [])
  useEffect(() => {
    if (!session) return
    function close() {
      if (session) void api('logout', session.token, 'POST').catch(() => undefined)
      setSession(undefined)
    }
    const off = features(session.wallet)['standard:events'].on('change', ({ accounts }) => {
      if (accounts && accounts[0]?.address !== session.account.address) close()
    })
    const timer = setTimeout(close, Math.max(0, session.expires - Date.now()))
    window.addEventListener('pagehide', close)
    return () => {
      off()
      clearTimeout(timer)
      window.removeEventListener('pagehide', close)
    }
  }, [session])
  const options = wallets.filter(
    (w) =>
      w.chains.includes(chain) &&
      w.features['solana:signMessage'] &&
      w.features['standard:connect'] &&
      w.features['standard:events']
  )
  return (
    <main className="mx-auto min-h-screen max-w-7xl px-4 pb-14 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-5">
        <a className="flex items-center gap-2 font-semibold text-lg" href="/">
          <ArrowLeft size={17} />
          <img alt="" src="/vydria-mark.svg" width="32" /> VYDRIA
        </a>
        <a className="text-sm font-semibold text-accent" href="/marketplace">
          Marketplace
        </a>
        <div className="flex items-center gap-3 text-sm">
          <button aria-label="Toggle theme" className={action} onClick={toggleTheme} type="button">
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          {session && (
            <>
              <span title={session.account.address}>{short(session.account.address)}</span>
              <Button
                className="w-auto"
                onClick={() => {
                  void api('logout', session.token, 'POST').catch(() => undefined)
                  setSession(undefined)
                }}
                size="sm"
                variant="secondary"
              >
                Sign out
              </Button>
            </>
          )}
        </div>
      </header>
      {location.pathname === '/share' ? (
        <Shared />
      ) : session ? (
        location.pathname === '/buy' ? (
          <Checkout key={session.account.address} session={session} />
        ) : (
          <Drive session={session} />
        )
      ) : (
        <section className={card}>
          <Wallet className="text-accent" size={34} />
          <p className="text-xs font-semibold tracking-widest text-accent">SOLANA MAINNET</p>
          <h1 className={title}>{location.pathname === '/buy' ? 'Sign in to view this offer' : 'Open your drive'}</h1>
          <p className={muted}>
            Sign a message to verify your wallet. Signing in costs no SOL and grants no spending permission. Your vault
            passphrase stays on this device.
          </p>
          {options.map((wallet) => (
            <Button
              key={wallet.name}
              loading={busy}
              onClick={async () => {
                setBusy(true)
                setError('')
                try {
                  setSession(await signIn(wallet))
                } catch (e) {
                  setError(errorText(e))
                } finally {
                  setBusy(false)
                }
              }}
            >
              Connect {wallet.name}
            </Button>
          ))}
          {!options.length && (
            <p className="rounded-xl border border-border p-4 text-sm">
              Open this page in the Phantom browser or install a{' '}
              <a className="underline" href="https://phantom.com/download" rel="noopener noreferrer" target="_blank">
                Solana wallet
              </a>{' '}
              that supports Wallet Standard.
            </p>
          )}
          <ErrorNote text={error} />
        </section>
      )}
    </main>
  )
}
function Drive({ session }: { session: Session }) {
  const [selling, setSelling] = useState<Item>()
  const [preview, setPreview] = useState<{ name: string; image?: string; text?: string }>()
  useEffect(
    () => () => {
      if (preview?.image) URL.revokeObjectURL(preview.image)
    },
    [preview]
  )
  const [master, setMaster] = useState<CryptoKey>()
  const [entries, setEntries] = useState<Entry[]>()
  const [items, setItems] = useState<Item[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [folder, setFolder] = useState('')
  const [search, setSearch] = useState('')
  const [upload, setUpload] = useState(false)
  const [files, setFiles] = useState<File[]>([])
  const [target, setTarget] = useState('')
  const [link, setLink] = useState('')
  const [pending, setPending] = useState<Record<string, string>>({})
  const { sort, toggleSort } = useFileSort()
  const token = session.token
  const owner = session.account.address
  async function run(fn: () => Promise<void>) {
    setError('')
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    let cancelled = false
    api('files', token)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setEntries(data.files)
      })
      .catch((e) => {
        if (!cancelled) setError(errorText(e))
      })
    return () => {
      cancelled = true
    }
  }, [token])
  async function refresh(key = master) {
    if (!key) return
    const list: Entry[] = (await (await api('files', token)).json()).files
    const decoded = await Promise.all(list.map((entry) => unlock(entry, key)))
    setItems(decoded)
    setEntries(list)
  }
  if (!master)
    return (
      <form
        className={card}
        onSubmit={(event) => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          void run(async () => {
            const pass = String(form.get('pass'))
            if (!entries?.length && pass !== form.get('confirm')) throw new Error('Passphrases do not match.')
            const key = await vaultKey(pass, owner)
            try {
              await refresh(key)
            } catch (e) {
              if (e instanceof DOMException) throw new Error('Incorrect passphrase or damaged metadata.')
              throw e
            }
            setMaster(key)
          })
        }}
      >
        <LockKeyhole className="text-accent" size={32} />
        <h1 className={title}>
          {entries ? (entries.length ? 'Unlock your files' : 'Create a vault passphrase') : 'Reading your vault…'}
        </h1>
        <p className={muted}>
          Use a unique passphrase of at least 16 characters. Save it in your password manager. You need it and this
          wallet to recover files. Never enter your wallet seed phrase.
        </p>
        {entries && (
          <>
            <input
              aria-label="Vault passphrase"
              autoComplete={entries.length ? 'current-password' : 'new-password'}
              className={input}
              minLength={16}
              name="pass"
              placeholder="Vault passphrase"
              required
              type="password"
            />
            {!entries.length && (
              <input
                aria-label="Confirm passphrase"
                autoComplete="new-password"
                className={input}
                name="confirm"
                placeholder="Confirm passphrase"
                required
                type="password"
              />
            )}
            <Button loading={busy} type="submit">
              Open drive
            </Button>
          </>
        )}
        <ErrorNote text={error} />
      </form>
    )
  const prefix = folder ? `${folder}/` : ''
  const local = items.filter((i) => i.name.startsWith(prefix))
  const folders = [
    ...new Set(
      local
        .map((i) => i.name.slice(prefix.length).split('/'))
        .filter((parts) => parts.length > 1)
        .map((parts) => parts[0])
    ),
  ]
  const visible = search
    ? items.filter((i) => i.name.toLowerCase().includes(search.toLowerCase()))
    : local.filter((i) => !i.name.slice(prefix.length).includes('/'))
  const field = sort.key === 'uploaded' ? 'created' : sort.key
  visible.sort((a, b) => compareValues(a[field], b[field], sort))
  async function saveZip() {
    const { zipSync } = await import('fflate')
    const content: Record<string, Uint8Array> = Object.create(null)
    for (const item of local) {
      const path = normalizeFolder(item.name.slice(prefix.length))
      if (!path || /[:\\]/.test(path)) throw new Error('Unsupported ZIP path. Download the file separately.')
      let name = path
      let i = 1
      while (Object.hasOwn(content, name)) name = `${path} (${i++})`
      content[name] = new Uint8Array(await retrieve(`files/${item.id}`, token, item.key, item.hash))
    }
    download(new Uint8Array(zipSync(content, { level: 0 })), `${folder}.zip`)
  }
  async function saveFiles() {
    const base = normalizeFolder(target)
    if (files.some((file) => file.size > maxSize)) throw new Error('Maximum 10 MiB per file.')
    try {
      for (const file of files) {
        const name = normalizeFolder([base, file.webkitRelativePath || file.name].filter(Boolean).join('/'))
        await storeFile(token, master as CryptoKey, file, name)
        setFiles((current) => current.slice(1))
      }
      setUpload(false)
      setSearch('')
      setFolder(base)
    } finally {
      await refresh()
    }
  }
  async function proof(item: Item) {
    const ref = `vydria:proof:${owner}:${item.id}`
    let signature = pending[item.id] || sessionStorage.getItem(ref)
    if (!signature) {
      if (
        !confirm(
          'Publish the encrypted file hash in a permanent Solana Mainnet memo? Your wallet address will be public. The network charges a fee in SOL. Review the fee in your wallet.'
        )
      )
        return
      signature = await publish(session, item)
      setPending((current) => ({ ...current, [item.id]: signature as string }))
      sessionStorage.setItem(ref, signature)
    }
    for (let n = 0; n < 10; n++) {
      try {
        await api(`files/${item.id}/proof`, token, 'POST', { signature })
        sessionStorage.removeItem(ref)
        await refresh()
        return
      } catch (e) {
        if ((e as { status: number }).status !== 409) throw e
        await new Promise((r) => setTimeout(r, 3000))
      }
    }
    throw new Error('Proof pending. Use Check proof to retry without signing again.')
  }
  return (
    <section className="space-y-6 pt-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-semibold tracking-widest text-accent">SOLANA MAINNET</p>
          <h1 className={title}>Your files</h1>
        </div>
        <div className="flex gap-2">
          <button
            aria-label="Refresh"
            className={action}
            disabled={busy}
            onClick={() => run(() => refresh())}
            type="button"
          >
            <RefreshCw size={18} />
          </button>
          <Button
            className="w-auto"
            disabled={busy}
            onClick={() => {
              setFiles([])
              setTarget(folder)
              setError('')
              setUpload(true)
            }}
          >
            <CloudUpload size={19} />
            Upload
          </Button>
        </div>
      </div>
      <p className={muted}>
        Encrypted on your device · Private server storage ·{' '}
        {prettyBytes(
          items.reduce((sum, f) => sum + f.size, 0),
          { binary: true }
        )}{' '}
        of 100 MiB
        <br />
        Only optional proofs are recorded on Solana. Each proof requires approval and a network fee.
      </p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button
            className="font-semibold"
            onClick={() => {
              setFolder('')
              setSearch('')
            }}
            type="button"
          >
            My Drive
          </button>
          {folder?.split('/').map((part, i, arr) => (
            <button
              key={arr.slice(0, i + 1).join('/')}
              onClick={() => {
                setFolder(arr.slice(0, i + 1).join('/'))
                setSearch('')
              }}
              type="button"
            >
              / {part}
            </button>
          ))}
        </div>
        {folder && local.length > 0 && !search && (
          <Button className="w-auto" disabled={busy} onClick={() => run(saveZip)} size="sm" variant="secondary">
            <Download size={16} />
            Folder ZIP
          </Button>
        )}
        <label className="flex items-center gap-2 rounded-xl border border-border bg-surface p-3">
          <Search size={17} />
          <input
            className="min-w-0 text-sm"
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search all files"
            type="search"
            value={search}
          />
        </label>
      </div>
      {busy && <p role="status">Working…</p>}
      <ErrorNote text={error} />
      {!search &&
        folders.map((dir) => (
          <button
            className="flex items-center gap-2 text-sm"
            key={dir}
            onClick={() => setFolder(prefix + dir)}
            type="button"
          >
            <Folder size={17} />
            {dir}
          </button>
        ))}
      <div className="overflow-auto rounded-2xl border border-border bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-raised text-muted">
            <tr>
              <SortHeading column="name" label="Name" onSort={toggleSort} sort={sort} />
              <SortHeading column="size" label="Size" onSort={toggleSort} sort={sort} />
              <SortHeading column="uploaded" label="Uploaded" onSort={toggleSort} sort={sort} />
              <th className="px-4">Proof</th>
              <th className="px-4">Actions</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((item) => {
              const path = `files/${item.id}`
              const hasLink = Number(item.until) > Date.now()
              const waiting = pending[item.id] || sessionStorage.getItem(`vydria:proof:${owner}:${item.id}`)
              return (
                <tr className="border-t border-border" key={item.id}>
                  <td className="p-4">
                    <div className="flex min-w-36 items-center gap-3 break-all">
                      <FileTypeIcon fileName={item.name} />
                      {search ? item.name : item.name.slice(prefix.length)}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4">{prettyBytes(item.size - 28)}</td>
                  <td className="px-4">{new Date(item.created).toLocaleDateString()}</td>
                  <td className="px-4">
                    {item.proof ? (
                      <a
                        className="flex items-center gap-1 text-accent"
                        href={`https://solscan.io/tx/${item.proof}`}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        <Check size={16} />
                        Solscan
                      </a>
                    ) : (
                      <button
                        className="flex items-center gap-1 whitespace-nowrap"
                        disabled={busy}
                        onClick={() => run(() => proof(item))}
                        type="button"
                      >
                        <ShieldCheck size={16} />
                        {waiting ? 'Check proof' : 'Add proof'}
                      </button>
                    )}
                  </td>
                  <td className="px-3">
                    <div className="flex">
                      {/\.(png|jpe?g|gif|webp|txt|md|json|csv|log)$/i.test(item.name) && (
                        <button
                          aria-label="Preview"
                          className={action}
                          disabled={busy}
                          onClick={() =>
                            run(async () => {
                              const data = await retrieve(path, token, item.key, item.hash)
                              const ext = item.name.split('.').pop()?.toLowerCase()
                              if (ext && ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext))
                                setPreview({
                                  name: item.name,
                                  image: URL.createObjectURL(
                                    new Blob([data], { type: `image/${ext === 'jpg' ? 'jpeg' : ext}` })
                                  ),
                                })
                              else
                                setPreview({
                                  name: item.name,
                                  text:
                                    new TextDecoder().decode(data.slice(0, 128000)) +
                                    (data.byteLength > 128000 ? '…' : ''),
                                })
                            })
                          }
                          title="Preview"
                          type="button"
                        >
                          <Eye size={18} />
                        </button>
                      )}
                      <button
                        aria-label="Download"
                        className={action}
                        disabled={busy}
                        onClick={() =>
                          run(async () => download(await retrieve(path, token, item.key, item.hash), item.name))
                        }
                        title="Download"
                        type="button"
                      >
                        <Download size={18} />
                      </button>
                      <button
                        aria-label="Pay to Unlock"
                        className={action}
                        disabled={busy}
                        onClick={() => setSelling(item)}
                        title="Pay to Unlock"
                        type="button"
                      >
                        <Tag size={18} />
                        <span className="ml-1 text-xs">Sell</span>
                      </button>
                      <button
                        aria-label="Share"
                        className={action}
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            if (
                              !confirm(
                                'Anyone with this link can decrypt this file for 24 hours. Creating a link replaces any previous link. Continue?'
                              )
                            )
                              return
                            const share = await (await api(`${path}/share`, token, 'POST')).json()
                            setLink(
                              location.origin +
                                '/share#' +
                                [
                                  share.token,
                                  item.key,
                                  item.hash,
                                  encodeURIComponent(item.name.split('/').pop() || 'file').replaceAll('.', '%2E'),
                                ].join('.')
                            )
                            await refresh()
                          })
                        }
                        title="Share"
                        type="button"
                      >
                        <Link2 size={18} />
                      </button>
                      {hasLink && (
                        <button
                          aria-label="Revoke link"
                          className={action}
                          disabled={busy}
                          onClick={() =>
                            run(async () => {
                              await api(`${path}/share`, token, 'DELETE')
                              await refresh()
                            })
                          }
                          title="Revoke link"
                          type="button"
                        >
                          <Unlink size={18} />
                        </button>
                      )}
                      <button
                        aria-label="Delete"
                        className={action}
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            if (
                              confirm(
                                'Delete ' +
                                  item.name +
                                  ' and revoke its link? Existing downloads and on-chain proofs will remain.'
                              )
                            ) {
                              await api(path, token, 'DELETE')
                              await refresh()
                            }
                          })
                        }
                        title="Delete"
                        type="button"
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!visible.length && (
          <p className="p-10 text-center text-muted">{search ? 'No matching files.' : 'No files in this folder.'}</p>
        )}
      </div>
      <SidePanel
        description="Encrypted before leaving your browser. Up to 10 MiB per file."
        onOpenChange={(v) => {
          if (!busy) setUpload(v)
        }}
        open={upload}
        title="Upload files"
      >
        <Root
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault()
            void run(saveFiles)
          }}
        >
          <input
            aria-label="Folder path"
            className={input}
            disabled={busy}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="Folder path (optional)"
            value={target}
          />
          <FilePicker disabled={busy} files={files} maxSize={maxSize} onChange={setFiles} />
          <label className="block text-sm">
            Or choose a folder
            <input
              className="mt-2 block w-full"
              multiple
              type="file"
              {...{ webkitdirectory: '' }}
              disabled={busy}
              onChange={(e) => setFiles(Array.from(e.target.files || []))}
            />
          </label>
          <ErrorNote text={error} />
          <Button disabled={!files.length} loading={busy} type="submit">
            Encrypt and upload
          </Button>
        </Root>
      </SidePanel>
      {selling && (
        <SidePanel
          description="Sell access to this file on Solana Mainnet."
          onOpenChange={() => setSelling(undefined)}
          open
          title="Pay to Unlock"
        >
          <Sell item={selling} master={master} token={token} />
        </SidePanel>
      )}
      <SidePanel
        description={preview?.name || ''}
        onOpenChange={() => setPreview(undefined)}
        open={!!preview}
        title="File preview"
      >
        {preview?.image ? (
          <img alt={preview.name} className="max-w-full" src={preview.image} />
        ) : (
          <pre className="whitespace-pre-wrap break-all text-sm">{preview?.text}</pre>
        )}
      </SidePanel>
      <SidePanel
        description="This link contains a decryption key. Share it privately. It expires in 24 hours."
        onOpenChange={() => setLink('')}
        open={!!link}
        title="Share file"
      >
        {link && link.length < 1800 && <QRCodeSVG className="mx-auto" marginSize={4} size={230} value={link} />}
        <input aria-label="Share link" className={input} onFocus={(e) => e.target.select()} readOnly value={link} />
        <Button
          onClick={() =>
            run(async () => {
              await navigator.clipboard.writeText(link)
              setLink('')
            })
          }
        >
          Copy link
        </Button>
        <ErrorNote text={error} />
      </SidePanel>
    </section>
  )
}
