import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { keepStorage, startOffline } from './offline'
import { App } from './ui/App'
import { markStandalone } from './viewport'
// Archivo, bundled with the app (W18): no font requests leave the phone.
import '@fontsource-variable/archivo/wght.css'
import './ui/styles.css'

markStandalone()
startOffline()
keepStorage()

const root = document.getElementById('root')
if (!root) throw new Error('No #root element')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
)
