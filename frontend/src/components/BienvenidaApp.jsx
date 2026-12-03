import { useEffect, useState } from 'react'
import { esIos, instalada } from '../services/push.js'
import Icono from './Icono.jsx'

const CERRADO = 'alertaoax_instalar_cerrado'
const UBICACION = 'alertaoax_ubicacion_pedida'

/**
 * Al abrir AlertaOax (cualquier rol):
 *  1) pide permiso de ubicación una vez por sesión, para el mapa y el albergue más cercano;
 *  2) muestra el aviso «Instalar AlertaOax» (PWA) mientras la app no esté instalada.
 */
export default function BienvenidaApp() {
  const [evento, setEvento] = useState(() => (typeof window !== 'undefined' ? window.__alertaoaxInstalar ?? null : null))
  const [cerrado, setCerrado] = useState(() => { try { return sessionStorage.getItem(CERRADO) === '1' } catch { return false } })
  const [yaInstalada, setYaInstalada] = useState(() => instalada())

  // 1) Permiso de ubicación en cuanto se entra
  useEffect(() => {
    if (!('geolocation' in navigator)) return
    try { if (sessionStorage.getItem(UBICACION)) return; sessionStorage.setItem(UBICACION, '1') } catch { /* sin almacenamiento */ }
    const pedir = () => navigator.geolocation.getCurrentPosition(() => {}, () => {}, { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 })
    if (navigator.permissions?.query) {
      navigator.permissions.query({ name: 'geolocation' }).then((p) => { if (p.state === 'prompt') pedir() }).catch(pedir)
    } else pedir()
  }, [])

  // 2) Aviso de instalación
  useEffect(() => {
    const actualizar = () => { setEvento(window.__alertaoaxInstalar ?? null); setYaInstalada(instalada()) }
    window.addEventListener('alertaoax-instalable', actualizar)
    return () => window.removeEventListener('alertaoax-instalable', actualizar)
  }, [])

  const ios = esIos()
  if (yaInstalada || cerrado || (!evento && !ios)) return null

  function cerrar() {
    try { sessionStorage.setItem(CERRADO, '1') } catch { /* sin almacenamiento */ }
    setCerrado(true)
  }

  async function instalar() {
    if (!evento) return
    evento.prompt()
    const { outcome } = await evento.userChoice.catch(() => ({ outcome: 'dismissed' }))
    window.__alertaoaxInstalar = null
    setEvento(null)
    if (outcome !== 'accepted') cerrar()
  }

  return (
    <section role="dialog" aria-labelledby="instalar-titulo"
      className="fixed inset-x-3 top-11 z-50 mx-auto flex max-w-md items-start gap-3 rounded-2xl border border-acento/40 bg-superficie p-4 shadow-2xl sm:right-4 sm:left-auto sm:mx-0 sm:w-96">
      <img src="/icono-192.png" alt="" className="size-12 shrink-0 rounded-xl" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <h2 id="instalar-titulo" className="font-bold">Instala AlertaOax</h2>
        <p className="text-nota text-tinta-suave">
          {ios
            ? <>Toca <strong>Compartir</strong> y luego <strong>«Agregar a pantalla de inicio»</strong>. Así abre como app y te llegan las alertas como notificación.</>
            : 'Ábrela como app desde tu pantalla de inicio, funciona aunque falle el internet y te llegan las alertas como notificación.'}
        </p>
        <div className="flex flex-wrap gap-2">
          {!ios && (
            <button type="button" onClick={instalar} className="btn-principal min-h-11 text-nota">
              <Icono nombre="descargar" tam={18} peso="bold" /> Instalar
            </button>
          )}
          <button type="button" onClick={cerrar} className="btn-neutro min-h-11 text-nota">Ahora no</button>
        </div>
      </div>
      <button type="button" onClick={cerrar} className="rounded-lg p-1.5 text-tenue hover:bg-hundido hover:text-tinta" aria-label="Cerrar aviso de instalación">
        <Icono nombre="cerrar" tam={18} />
      </button>
    </section>
  )
}
