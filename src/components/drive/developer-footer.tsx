import { ArrowUpRight } from 'lucide-react'

const linkClass = 'text-foreground underline decoration-border underline-offset-4 hover:text-accent'

export function DeveloperFooter() {
  return (
    <footer className="flex flex-col gap-3 border-t border-border py-6 text-xs leading-6 text-muted sm:flex-row sm:items-start sm:justify-between sm:gap-6">
      <div className="space-y-2">
        <p>
          VYDRIA is being migrated to Solana-native storage. The inherited Filecoin storage adapter is not yet enabled
          for production use.
        </p>
        <p>
          The target architecture uses Solana for wallet identity and storage coordination, with decentralized storage
          nodes handling encrypted objects.
        </p>
      </div>
      <a
        className={`${linkClass} inline-flex shrink-0 items-center gap-1 self-start`}
        href="https://github.com/coki101/VYDRIA"
        rel="noopener noreferrer"
        target="_blank"
      >
        Source code <ArrowUpRight aria-hidden="true" size={13} />
      </a>
    </footer>
  )
}
