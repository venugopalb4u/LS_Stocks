import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import './index.css'
import { useState } from 'react'
import App from './App.tsx'
import ServerSetup from './ServerSetup.tsx'
import AuthGate from './AuthGate.tsx'
import { getServer, isApp } from './server.ts'
import LegalPage from './LegalPages.tsx'
import { startTranslator } from './i18n.ts'

/** The phone app asks for the PC's address before anything else; the website opens straight away. */
function Root() {
  const [ready, setReady] = useState(() => !isApp() || !!getServer())
  const legal = location.pathname.match(/^\/legal\/(\w+)/)
  if (legal) return <LegalPage page={legal[1]} /> // public: no sign-in
  return ready ? <AuthGate><App /></AuthGate> : <ServerSetup onDone={() => setReady(true)} />
}

startTranslator() // Telugu / Hindi: swaps known English phrases on screen as React draws them

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
