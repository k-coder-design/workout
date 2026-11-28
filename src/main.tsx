import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { keepStorage, startOffline } from './offline'
import { App } from './ui/App'
import { applyDesign, readDesign } from './ui/lib/design'
import { markStandalone } from './viewport'
// Onest, bundled with the app (W28): Latin and Cyrillic alike, and no font requests leave the phone.
import '@fontsource-variable/onest/wght.css'
import './ui/styles.css'

markStandalone()
// Before the first paint, so the chosen look never flashes the other one (W27).
applyDesign(readDesign())
startOffline()
keepStorage()

const root = document.getElementById('root')
if (!root) throw new Error('No #root element')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
)
