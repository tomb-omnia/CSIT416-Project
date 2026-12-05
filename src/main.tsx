import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import './index.css'
import App from './App'
import { DemoStoreProvider } from './store/DemoStore'
import { ErrorBoundary } from './components/ui/ErrorBoundary'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <HashRouter>
        <DemoStoreProvider>
          <App />
        </DemoStoreProvider>
      </HashRouter>
    </ErrorBoundary>
  </StrictMode>,
)
