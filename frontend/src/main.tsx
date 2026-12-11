// The fonts are bundled from npm (SIL Open Font License), so the app needs no font requests to other sites.
import '@fontsource/fascinate-inline'
import '@fontsource/poiret-one'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
