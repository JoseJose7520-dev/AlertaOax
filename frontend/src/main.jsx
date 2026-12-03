import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext.jsx'
import { TemaProvider } from './context/TemaContext.jsx'
import './index.css'
import App from './App.jsx'
import { capturarInstalacion, registrarServiceWorker } from './services/push.js'

// PWA: la app se puede instalar, abre sin internet y recibe notificaciones push
capturarInstalacion()
registrarServiceWorker()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <TemaProvider>
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </TemaProvider>
  </StrictMode>,
)
