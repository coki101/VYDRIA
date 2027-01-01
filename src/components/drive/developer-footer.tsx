import { ArrowUpRight } from 'lucide-react'

const linkClass = 'text-foreground underline decoration-border underline-offset-4 hover:text-accent'

const feedbackUrl = `https://github.com/coki101/VYDRIA/issues/new?${new URLSearchParams({
  title: '[VYDRIA feedback] ',
  body: '### What were you trying to do?\n\n\n### What happened?\n\n\n### Screenshot (optional)\n\n',
})}`

export function DeveloperFooter() {
  return (
    <footer className="flex flex-col gap-3 border-t border-border py-6 text-xs leading-6 text-muted sm:flex-row sm:items-start sm:justify-between sm:gap-6">
      <div className="space-y-2">
        <p>
          VYDRIA’s uploads, session keys and payments are powered by{' '}
          <a
            className={linkClass}
            href="https://docs.filecoin.cloud/developer-guides/synapse/"
            rel="noopener noreferrer"
            target="_blank"
          >
            Synapse SDK
          </a>{' '}
          and{' '}
          <a
            className={linkClass}
            href="https://github.com/filecoin-project/filecoin-pin"
            rel="noopener noreferrer"
            target="_blank"
          >
            Filecoin Pin
          </a>
          .
        </p>
        <p>
          <a
            className={linkClass}
            href="https://github.com/coki101/VYDRIA"
            rel="noopener noreferrer"
            target="_blank"
          >
            View VYDRIA source code
          </a>
          , or{' '}
          <a
            className={linkClass}
            href="https://docs.filecoin.cloud/developer-guides/synapse/"
            rel="noopener noreferrer"
            target="_blank"
          >
            start with the SDK
          </a>{' '}
          and the original Filecoin reference app.
        </p>
      </div>
      <a
        className={`${linkClass} inline-flex shrink-0 items-center gap-1 self-start`}
        href={feedbackUrl}
        rel="noopener noreferrer"
        target="_blank"
      >
        Send feedback <ArrowUpRight aria-hidden="true" size={13} />
      </a>
    </footer>
  )
}
