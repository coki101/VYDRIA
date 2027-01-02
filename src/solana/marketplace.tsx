import {
  ArrowLeftRight,
  ArrowUpRight,
  BookOpen,
  Box,
  ChartCandlestick,
  CodeXml,
  Cpu,
  Database,
  FileText,
  LayoutTemplate,
  Moon,
  Search,
  Store,
  Sun,
  X,
} from 'lucide-react'
import prettyBytes from 'pretty-bytes'
import { useEffect, useState } from 'react'
import { SidePanel } from '../components/drive/side-panel.tsx'
import { useTheme } from '../context/theme-provider.tsx'

type Product = {
  id: string
  title: string
  description: string
  category: string
  bytes: number
  license: string
  cents: number
  seller: string
  ends: number | null
}
type Results = { products: Product[]; total: number; pages: number; categories: string[] }
const icons = [Cpu, CodeXml, Box, FileText, LayoutTemplate, ChartCandlestick, BookOpen, Database]
const field = 'rounded-xl border border-border bg-surface px-4 py-3 text-sm min-w-0'
const primary =
  'inline-flex justify-center items-center gap-2 rounded-xl bg-foreground text-canvas font-semibold px-4 py-3 text-sm'
const price = (product: Product) => (product.cents / 100).toFixed(2) + ' USDC'
const url = (product: Product) => '/buy?product=' + product.id
const brief = (key: string) => key.slice(0, 5) + '…' + key.slice(-5)
function Terms({ product: p }: { product: Product }) {
  return (
    <div className="space-y-4 break-words">
      <div className="font-semibold text-accent text-sm">
        {p.category} · {prettyBytes(p.bytes)}
      </div>
      <p className="whitespace-pre-wrap">{p.description}</p>
      <div className="rounded-xl border border-border bg-canvas p-4">
        <h3 className="mb-2 font-semibold">License terms</h3>
        <p className="whitespace-pre-wrap text-sm">{p.license}</p>
      </div>
      <div className="text-sm">
        <h3 className="font-semibold mb-1">Seller wallet</h3>
        <p className="font-mono break-all">{p.seller}</p>
      </div>
      {p.ends && <p>Sales end {new Date(p.ends).toLocaleString()}</p>}
      <p className="text-muted text-sm">
        Terms and content are supplied by the seller. Review the wallet and license before paying. Network costs in SOL
        are extra.
      </p>
      <a className={primary} href={url(p)}>
        Continue · {price(p)} <ArrowUpRight size={16} />
      </a>
    </div>
  )
}
export default function Marketplace() {
  const { theme, toggleTheme } = useTheme()
  const [data, setData] = useState<Results>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [max, setMax] = useState('')
  const [sort, setSort] = useState('newest')
  const [category, setCategory] = useState('')
  const [page, setPage] = useState(1)
  const [retry, setRetry] = useState(0)
  const [selected, setSelected] = useState<Product[]>([])
  const [detail, setDetail] = useState<Product>()
  const [compare, setCompare] = useState(false)
  const filter = !!(category || q || max)
  const categories = data?.categories ?? []
  const request = new URLSearchParams({
    q,
    category,
    sort,
    page: String(page),
    max: max ? String(Math.round(Number(max) * 100)) : '',
  }).toString()
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    const timer = setTimeout(
      async () => {
        try {
          const result = await fetch('/api/drive/marketplace?' + request, {
            cache: 'no-store',
            signal: controller.signal,
          })
          if (!result.ok) throw new Error('Catalog unavailable')
          const list: Results = await result.json()
          if (controller.signal.aborted) return
          setData(list)
          if (page > Math.max(1, list.pages)) setPage(1)
        } catch {
          if (!controller.signal.aborted) setError('Could not load products. Please try again.')
        } finally {
          if (!controller.signal.aborted) setLoading(false)
        }
      },
      retry ? 120 : 200
    )
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [request, page, retry])
  function reset() {
    setPage(1)
    setMax('')
    setQ('')
    setCategory('')
    setSort('newest')
  }
  const compareList = [...selected].sort((a, b) => a.cents - b.cents)
  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-8 pb-32">
      <header className="flex items-center justify-between border-b border-border py-5 mb-8 gap-2">
        <a className="flex items-center gap-2 font-semibold" href="/">
          <img alt="" src="/vydria-mark.svg" width="32" />
          VYDRIA
        </a>
        <div className="flex items-center gap-3">
          <button aria-label="Toggle theme" onClick={toggleTheme} type="button">
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <a className={primary} href="/app">
            Open Drive <ArrowUpRight size={16} />
          </a>
        </div>
      </header>
      <section className="rounded-3xl bg-[#08281f] text-white px-6 py-9 sm:p-12 flex flex-wrap gap-6 items-end justify-between">
        <div>
          <p className="flex items-center gap-2 text-[#69edba] text-xs font-semibold tracking-widest">
            <Store size={17} /> VYDRIA · SOLANA MAINNET
          </p>
          <h1 className="mt-4 mb-3 text-4xl sm:text-6xl font-semibold tracking-tight">Marketplace</h1>
          <p className="max-w-lg text-[#d3ede4]">
            Discover digital products, compare licenses and pay creators in USDC.
          </p>
        </div>
        <a
          className="inline-flex items-center gap-2 rounded-xl bg-[#69edba] px-5 py-3 text-sm text-[#06261d] font-semibold"
          href="/app"
        >
          Sell from Drive <ArrowUpRight size={16} />
        </a>
      </section>
      <div className="my-6 grid grid-cols-2 gap-3 lg:grid-cols-[1fr_180px_210px]">
        <label className={field + ' col-span-2 lg:col-span-1 flex items-center gap-3'}>
          <Search size={18} />
          <input
            aria-label="Search marketplace"
            className="min-w-0 w-full bg-transparent"
            maxLength={120}
            onChange={(e) => {
              setQ(e.target.value)
              setPage(1)
            }}
            placeholder="Search products, licenses or wallets"
            type="search"
            value={q}
          />
        </label>
        <input
          aria-label="Maximum price in USDC"
          className={field}
          inputMode="decimal"
          onChange={(e) => {
            const value = e.target.value.replace(',', '.')
            if (/^\d{0,7}(\.\d{0,2})?$/.test(value) && Number(value) <= 1000000) {
              setMax(value)
              setPage(1)
            }
          }}
          placeholder="Max USDC"
          value={max}
        />
        <select
          aria-label="Sort products"
          className={field}
          onChange={(e) => {
            setSort(e.target.value)
            setPage(1)
          }}
          value={sort}
        >
          <option value="newest">Newest first</option>
          <option value="asc">Lowest price</option>
          <option value="desc">Highest price</option>
        </select>
      </div>
      <nav aria-label="Categories" className="flex flex-wrap gap-2">
        {['', ...categories].map((c, i) => {
          const Icon = icons[i - 1] ?? Store
          return (
            <button
              aria-pressed={c === category}
              className={
                'flex items-center gap-2 border rounded-full px-3 py-2 text-xs font-medium ' +
                (c === category
                  ? 'bg-foreground text-canvas border-foreground'
                  : 'border-border hover:bg-surface-raised')
              }
              key={c}
              onClick={() => {
                setCategory(c)
                setPage(1)
              }}
              type="button"
            >
              <Icon size={15} />
              {c || 'All products'}
            </button>
          )
        })}
      </nav>
      <div className="flex justify-between gap-3 my-6 items-center">
        <p className="text-sm text-muted" role="status">
          {loading
            ? 'Loading products…'
            : error || (data?.total ?? 0) + ' ' + (data?.total === 1 ? 'product' : 'products')}
        </p>
        {error ? (
          <button onClick={() => setRetry(retry + 1)} type="button">
            Retry
          </button>
        ) : (
          filter && (
            <button className="text-sm font-semibold" onClick={reset} type="button">
              Clear filters
            </button>
          )
        )}
      </div>
      {!error &&
        !loading &&
        data &&
        (data.products.length ? (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {data.products.map((p) => {
              const Icon = icons[categories.indexOf(p.category)] ?? Store
              const checked = selected.some((item) => item.id === p.id)
              return (
                <article
                  className="flex min-w-0 flex-col gap-4 rounded-2xl border border-border bg-surface p-5"
                  key={p.id}
                >
                  <p className="flex items-center gap-3 text-sm font-medium">
                    <span className="rounded-xl p-3 bg-[#093427] text-[#69edba]">
                      <Icon size={23} />
                    </span>
                    {p.category}
                  </p>
                  <h2 className="break-all font-semibold text-xl">{p.title}</h2>
                  <p className="line-clamp-3 break-words text-sm text-muted">{p.description}</p>
                  <p className="text-xs text-muted mt-auto">
                    {prettyBytes(p.bytes)} · Seller {brief(p.seller)}
                  </p>
                  <p className="line-clamp-2 text-sm break-words">
                    <b>License</b> · {p.license}
                  </p>
                  <div className="flex justify-between items-center border-t border-border pt-4 flex-wrap gap-2">
                    <strong>{price(p)}</strong>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        aria-label={'Compare ' + p.title}
                        checked={checked}
                        disabled={!checked && selected.length === 3}
                        onChange={() =>
                          setSelected(checked ? selected.filter((item) => item.id !== p.id) : [...selected, p])
                        }
                        type="checkbox"
                      />
                      Compare
                    </label>
                  </div>
                  <button className={primary} onClick={() => setDetail(p)} type="button">
                    Review license & buy <ArrowUpRight size={16} />
                  </button>
                </article>
              )
            })}
          </div>
        ) : (
          <section className="rounded-2xl border border-dashed border-border py-12 px-6 text-center">
            <Store className="mx-auto text-accent" size={32} />
            <h2 className="text-xl font-semibold my-3">{filter ? 'No matching products' : 'No products listed yet'}</h2>
            {filter ? (
              <button onClick={reset} type="button">
                Show all products
              </button>
            ) : (
              <>
                <p className="text-sm text-muted mb-5">
                  Open Drive, select Sell on a file and create a paid link. Choose List on Marketplace to publish it.
                </p>
                <a className={primary} href="/app">
                  List your first product
                </a>
              </>
            )}
          </section>
        ))}
      {data && data.pages > 1 && (
        <div className="flex justify-center gap-4 mt-6">
          <button disabled={page === 1} onClick={() => setPage(page - 1)} type="button">
            Previous
          </button>
          {page} / {data.pages}
          <button disabled={page >= data.pages} onClick={() => setPage(page + 1)} type="button">
            Next
          </button>
        </div>
      )}
      {selected.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 bg-surface border-t border-border p-3 flex justify-center items-center gap-4">
          <button
            className={primary + ' disabled:opacity-60'}
            disabled={selected.length < 2}
            onClick={() => setCompare(true)}
            type="button"
          >
            <ArrowLeftRight size={16} />
            Compare ({selected.length}/3)
          </button>
          <button className="flex gap-1 items-center text-sm" onClick={() => setSelected([])} type="button">
            <X size={15} />
            Clear
          </button>
        </div>
      )}
      {detail && (
        <SidePanel
          description="Read the full license before connecting your wallet."
          onOpenChange={() => setDetail(undefined)}
          open
          title="Review product"
        >
          <h2 className="font-semibold text-xl break-all">{detail.title}</h2>
          <Terms product={detail} />
        </SidePanel>
      )}
      {compare && (
        <SidePanel
          description="Sorted by price, lowest first. Select a product to review all terms."
          onOpenChange={() => setCompare(false)}
          open
          title="Compare products"
        >
          {compareList.map((p) => (
            <button
              className="block rounded-xl border border-border text-left w-full space-y-2 p-4 hover:bg-surface-raised"
              key={p.id}
              onClick={() => {
                setCompare(false)
                setDetail(p)
              }}
              type="button"
            >
              <strong className="block text-lg text-accent">{price(p)}</strong>
              <span className="block break-all font-semibold">{p.title}</span>
              <span className="block text-xs text-muted">
                {p.category} · {prettyBytes(p.bytes)} · {brief(p.seller)}
              </span>
              <span className="block whitespace-pre-wrap break-words text-sm">License · {p.license}</span>
            </button>
          ))}
        </SidePanel>
      )}
    </main>
  )
}
