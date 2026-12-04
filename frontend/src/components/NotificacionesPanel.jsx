import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { useApi } from '../hooks/useApi.js'
import { useTimbre } from '../hooks/useTimbre.js'
import { api } from '../services/api.js'
import { TIPOS_ALERTA, haceCuanto, nombreTipoReporte } from '../utils/catalogos.js'
import Icono from './Icono.jsx'
import InsigniaNivel from './InsigniaNivel.jsx'

/**
 * Campana del panel (autoridad y administrador):
 *  - reportes ciudadanos nuevos de su región, para atenderlos;
 *  - al administrador, además, cada alerta que publican las autoridades.
 * Se actualiza sola cada 30 segundos.
 */
export default function NotificacionesPanel() {
  const { usuario } = useAuth()
  const { datos, recargar } = useApi(`/notifications/panel?region=${encodeURIComponent(usuario?.region ?? '')}`, { intervalo: 15000 })
  // Timbre cuando llega un aviso nuevo con la app abierta; y recarga al instante si llega un push
  // El timbre suena según lo más reciente sin leer: el nivel de la alerta, o «alto» si es un reporte ciudadano
  const nuevo = (datos?.notificaciones ?? []).find((n) => !n.leida)
  const urgenteNuevo = nuevo?.nivel ?? (nuevo?.reporte_id ? 'alto' : 'aviso')
  useTimbre(datos?.noLeidas, urgenteNuevo)
  useEffect(() => {
    window.addEventListener('alertaoax-aviso', recargar)
    return () => window.removeEventListener('alertaoax-aviso', recargar)
  }, [recargar])
  const [abierto, setAbierto] = useState(false)
  const caja = useRef(null)

  useEffect(() => {
    if (!abierto) return undefined
    const fuera = (e) => { if (caja.current && !caja.current.contains(e.target)) setAbierto(false) }
    const escape = (e) => { if (e.key === 'Escape') setAbierto(false) }
    document.addEventListener('pointerdown', fuera)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', fuera)
      document.removeEventListener('keydown', escape)
    }
  }, [abierto])

  const noLeidas = datos?.noLeidas ?? 0
  const lista = datos?.notificaciones ?? []

  // «Limpiar»: vacía la campana (los avisos se ocultan, no se borran del historial del sistema)
  async function limpiar() {
    await api.borrar('/notifications').catch(() => {})
    recargar()
  }

  async function leerTodas() {
    await api.patch('/notifications/leer-todas').catch(() => {})
    recargar()
  }
  function abrirAviso(n) {
    setAbierto(false)
    if (!n.leida) api.patch(`/notifications/${n.id}/leida`).then(recargar).catch(() => {})
  }

  return (
    <div ref={caja} className="relative">
      <button
        type="button"
        onClick={() => setAbierto((a) => !a)}
        aria-expanded={abierto}
        aria-haspopup="true"
        aria-label={noLeidas > 0 ? `Avisos, ${noLeidas} sin leer` : 'Avisos'}
        className="relative inline-flex size-11 items-center justify-center rounded-xl border border-linea bg-superficie text-tinta hover:border-borde"
      >
        <Icono nombre="campana" tam={22} peso={noLeidas > 0 ? 'fill' : 'duotone'} className={noLeidas > 0 ? 'text-acento dark:text-acento-fuerte' : ''} />
        {noLeidas > 0 && (
          <span className="absolute -top-1.5 -right-1.5 flex min-w-5.5 items-center justify-center rounded-full bg-riesgo-critico px-1 text-mini leading-5.5 font-bold text-white ring-2 ring-fondo" aria-hidden="true">
            {noLeidas > 9 ? '9+' : noLeidas}
          </span>
        )}
      </button>

      {abierto && (
        <div className="fixed inset-x-4 top-24 z-30 mx-auto max-w-sm overflow-hidden rounded-2xl border border-linea bg-superficie shadow-2xl sm:absolute sm:inset-x-auto sm:top-13 sm:right-0 sm:w-96">
          <div className="flex items-center justify-between border-b border-linea px-4 py-3">
            <h2 className="flex items-center gap-2 text-subtitulo font-bold"><Icono nombre="campana" tam={20} className="text-acento dark:text-acento-fuerte" /> Avisos</h2>
            <span className="flex items-center gap-1">
              {noLeidas > 0 && (
                <button type="button" onClick={leerTodas} className="min-h-11 px-1 text-nota font-bold text-acento dark:text-acento-fuerte">Marcar leído</button>
              )}
              {lista.length > 0 && (
                <button type="button" onClick={limpiar} className="inline-flex min-h-11 items-center gap-1 px-1 text-nota font-bold text-tenue hover:text-tinta" aria-label="Limpiar todas las notificaciones">
                  <Icono nombre="limpiar" tam={16} /> Limpiar
                </button>
              )}
            </span>
          </div>
          {lista.length === 0 ? (
            <p className="px-4 py-5 text-tenue">
              {usuario?.rol === 'administrador'
                ? 'Aquí te avisamos de cada alerta que publiquen las autoridades, de los reportes ciudadanos de tu región y de cada solicitud de autoridad nueva.'
                : `Aquí te avisamos de cada reporte ciudadano nuevo en ${usuario?.region ?? 'tu región'}.`}
            </p>
          ) : (
            <ul className="max-h-[60dvh] overflow-y-auto">
              {lista.slice(0, 30).map((n) => {
                const esReporte = n.reporte_id !== null
                const esGeneral = Boolean(n.titulo_aviso)
                return (
                  <li key={n.id} className="border-b border-linea last:border-0">
                    <Link
                      to={esGeneral ? (n.enlace || '/') : esReporte ? '/autoridad/reportes' : '/autoridad/alertas'}
                      onClick={() => abrirAviso(n)}
                      className={`flex flex-col gap-1 px-4 py-3 text-tinta no-underline hover:bg-acento-suave ${n.leida ? '' : 'bg-acento-suave'}`}
                    >
                      <span className="flex items-center gap-2">
                        {esGeneral
                          ? <span className="inline-flex items-center gap-1 rounded-full bg-acento-claro px-2 py-0.5 text-mini font-bold text-acento dark:text-acento-fuerte"><Icono nombre={n.tipo_aviso === 'solicitud_nueva' ? 'escudo' : 'info'} tam={13} /> {n.tipo_aviso === 'solicitud_nueva' ? 'Solicitud de autoridad' : 'Tu cuenta'}</span>
                          : esReporte
                          ? <span className="inline-flex items-center gap-1 rounded-full bg-riesgo-alto-fondo px-2 py-0.5 text-mini font-bold text-riesgo-alto-texto"><Icono nombre="reporte" tam={13} /> Reporte ciudadano</span>
                          : <><span className="rounded-full bg-acento-claro px-2 py-0.5 text-mini font-bold text-acento dark:text-acento-fuerte">{n.actualizada_en ? 'Alerta actualizada' : 'Alerta publicada'}</span><InsigniaNivel nivel={n.nivel} /></>}
                        {!n.leida && <span className="ml-auto size-2.5 rounded-full bg-acento" aria-label="Sin leer" />}
                      </span>
                      <span className={n.leida ? '' : 'font-bold'}>
                        {esGeneral ? n.titulo_aviso : esReporte ? `${nombreTipoReporte(n.tipo_reporte, n.tipo_otro)}: ${n.descripcion}` : n.titulo}
                      </span>
                      {esGeneral && n.cuerpo_aviso && <span className="text-nota text-tinta-suave">{n.cuerpo_aviso}</span>}
                      <span className="text-nota text-tenue">
                        {esGeneral ? 'AlertaOax' : esReporte
                          ? `${n.municipio_reporte ? `${n.municipio_reporte}, ` : ''}${n.region_reporte}`
                          : `${TIPOS_ALERTA[n.tipo] ?? ''} · ${n.municipio ? `${n.municipio}, ` : ''}${n.region_alerta}`} · {haceCuanto(n.creada_en)}
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
