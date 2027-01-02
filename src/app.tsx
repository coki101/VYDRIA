import { lazy, Suspense } from 'react'
import { Landing } from './components/drive/landing.tsx'

const Workspace = lazy(() => import('./solana/workspace.tsx'))
function App() {
  return (
    <div className="min-h-screen bg-canvas text-foreground">
      {['/app', '/app/', '/share', '/buy'].includes(location.pathname) ? (
        <Suspense fallback={<p role="status">Loading VYDRIA…</p>}>
          <Workspace />
        </Suspense>
      ) : (
        <Landing />
      )}
    </div>
  )
}

export default App
