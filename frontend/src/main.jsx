import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext.jsx'
import { TemaProvider } from './context/TemaContext.jsx'
import './index.css'
import App from './App.jsx'
import { capturarInstalacion, registrarServiceWorker } from './services/push.js'
import { desbloquearAudio, escucharAvisosDelServiceWorker } from './utils/sonido.js'

// PWA: la app se puede instalar, abre sin internet y recibe notificaciones push
capturarInstalacion()
registrarServiceWorker()
// Timbre de avisos: se habilita con el primer toque y suena cuando llega un push con la app abierta
desbloquearAudio()
escucharAvisosDelServiceWorker()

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
