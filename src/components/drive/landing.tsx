import { useCallback, useEffect, useRef } from 'react'
import { useTheme } from '../../context/theme-provider.tsx'

export function Landing() {
  const frame = useRef<HTMLIFrameElement>(null)
  const { theme, toggleTheme } = useTheme()
  const syncTheme = useCallback(() => {
    frame.current?.contentWindow?.postMessage({ type: 'drive-theme', theme }, location.origin)
  }, [theme])

  useEffect(syncTheme, [syncTheme])

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== location.origin || event.source !== frame.current?.contentWindow) return
      if (event.data === 'toggle-theme') toggleTheme()
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [toggleTheme])

  return (
    <main>
      <iframe
        className="block h-dvh w-full border-0"
        onLoad={syncTheme}
        ref={frame}
        src="/drive-field.html"
        title="VYDRIA — decentralized storage"
      />
    </main>
  )
}
