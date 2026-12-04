import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import { activarAvisos, desactivarAvisos, esIos, instalada, pushDisponible, suscripcionActual } from '../services/push.js'
import Icono from './Icono.jsx'
import { tocarTimbre } from '../utils/sonido.js'

/** Estado de las notificaciones push en este dispositivo: 'cargando' | 'activas' | 'apagadas' | 'bloqueadas' | 'no-disponible'. */
export function useAvisosPush() {
  const [estado, setEstado] = useState('cargando')
  const [mensaje, setMensaje] = useState({ tipo: 'info', texto: '' })
  const [ocupado, setOcupado] = useState(false)

  const revisar = useCallback(async () => {
    if (!pushDisponible()) return setEstado('no-disponible')
    if (Notification.permission === 'denied') return setEstado('bloqueadas')
    setEstado((await suscripcionActual().catch(() => null)) && Notification.permission === 'granted' ? 'activas' : 'apagadas')
  }, [])

  useEffect(() => {
    revisar()
    // El botón del encabezado y la tarjeta de Inicio se mantienen sincronizados
    window.addEventListener('avisos-push', revisar)
    return () => window.removeEventListener('avisos-push', revisar)
  }, [revisar])

  async function cambiar() {
    setOcupado(true)
    try {
      const activando = estado !== 'activas'
      const texto = activando ? await activarAvisos() : await desactivarAvisos()
      setMensaje({ tipo: 'exito', texto: activando ? `${texto} Así suena un aviso.` : texto })
      if (activando) tocarTimbre() // muestra el timbre de AlertaOax
    } catch (err) {
      setMensaje({ tipo: 'error', texto: err.message })
    } finally {
      setOcupado(false)
      window.dispatchEvent(new Event('avisos-push'))
    }
  }

  return { estado, mensaje, ocupado, cambiar, limpiar: () => setMensaje({ tipo: 'info', texto: '' }) }
}

const TEXTO = {
  activas: 'Notificaciones activadas en este dispositivo. Toca para apagarlas.',
  apagadas: 'Activar notificaciones de alertas en este dispositivo',
  bloqueadas: 'Bloqueaste las notificaciones. Permítelas desde el candado junto a la dirección del sitio.',
  'no-disponible': 'Este navegador no permite notificaciones.',
}

/** Botón solo de ícono en el encabezado: activa o apaga las notificaciones push de este dispositivo. */
export function BotonAvisosPush() {
  const { estado, mensaje, ocupado, cambiar, limpiar } = useAvisosPush()
  useEffect(() => {
    if (!mensaje.texto) return undefined
    const t = setTimeout(limpiar, 6000)
    return () => clearTimeout(t)
  }, [mensaje.texto, limpiar])

  if (estado === 'cargando' || estado === 'no-disponible') return null
  const activas = estado === 'activas'
  return (
    <div className="relative">
      <button
        type="button"
        onClick={estado === 'bloqueadas' ? undefined : cambiar}
        disabled={ocupado}
        aria-pressed={activas}
        aria-label={TEXTO[estado]}
        title={TEXTO[estado]}
        className={`relative inline-flex size-11 items-center justify-center rounded-xl border ${activas ? 'border-acento/40 bg-acento-claro text-acento dark:text-acento-fuerte' : 'border-linea bg-superficie text-tenue hover:border-borde hover:text-tinta'}`}
      >
        <Icono nombre={activas ? 'campanaSonando' : 'campanaApagada'} tam={22} peso={activas ? 'fill' : 'duotone'} />
        {!activas && estado === 'apagadas' && <span className="absolute -top-1 -right-1 size-3 rounded-full bg-riesgo-alto ring-2 ring-fondo" aria-hidden="true" />}
      </button>
      {mensaje.texto && (
        <p role="status" className={`fixed inset-x-4 top-24 z-40 mx-auto max-w-sm rounded-xl border px-4 py-3 text-nota font-semibold shadow-2xl sm:absolute sm:inset-x-auto sm:top-13 sm:right-0 sm:w-80 ${mensaje.tipo === 'error' ? 'border-riesgo-critico/40 bg-riesgo-critico-fondo text-riesgo-critico-texto' : 'border-linea bg-superficie text-tinta'}`}>
          {mensaje.texto}
        </p>
      )}
    </div>
  )
}

/** Tarjeta en Inicio para que la persona active las notificaciones (solo si todavía no lo hizo). */
export function TarjetaActivarAvisos() {
  const { estado, mensaje, ocupado, cambiar } = useAvisosPush()
  const rol = useAuth().usuario?.rol
  if (estado === 'cargando' || estado === 'activas' || estado === 'no-disponible') {
    return mensaje.texto && estado === 'activas' ? <p role="status" className="tarjeta p-4 text-nota font-semibold text-ok-texto">{mensaje.texto}</p> : null
  }
  const iosSinInstalar = esIos() && !instalada()
  return (
    <section className="tarjeta flex flex-col gap-3 border-l-4 border-l-acento p-4 sm:flex-row sm:items-center">
      <span className="icono-caja size-12 shrink-0 bg-acento-claro text-acento dark:text-acento-fuerte"><Icono nombre="campanaSonando" tam={26} peso="fill" /></span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h2 className="font-bold">{rol === 'ciudadano' || !rol ? 'Recibe las alertas como notificación' : 'Activa las notificaciones en este dispositivo'}</h2>
        <p className="text-nota text-tinta-suave">
          {estado === 'bloqueadas'
            ? 'Bloqueaste las notificaciones de AlertaOax. Permítelas desde el candado junto a la dirección del sitio y recarga la página.'
            : iosSinInstalar
              ? 'En iPhone, primero instala la app: toca Compartir y luego «Agregar a pantalla de inicio». Después actívalas desde ahí.'
              : rol === 'administrador'
                ? 'Recibe en este celular o computadora las alertas que publiquen las autoridades, los reportes ciudadanos y las solicitudes de cuenta de autoridad, aunque tengas la app cerrada.'
                : rol === 'autoridad'
                  ? 'Recibe en este celular o computadora las alertas de tu región (también las de otras autoridades) y los reportes ciudadanos nuevos, aunque tengas la app cerrada.'
                  : 'Te avisamos en este celular o computadora en cuanto Protección Civil publique una alerta en tu región, aunque tengas la app cerrada.'}
        </p>
        {mensaje.tipo === 'error' && mensaje.texto && <p className="text-nota font-semibold text-riesgo-critico-texto">{mensaje.texto}</p>}
      </div>
      {estado === 'apagadas' && !iosSinInstalar && (
        <button type="button" onClick={cambiar} disabled={ocupado} className="btn-principal min-h-11 shrink-0 text-texto">
          <Icono nombre="campanaSonando" tam={20} peso="fill" /> {ocupado ? 'Activando…' : 'Activar notificaciones'}
        </button>
      )}
    </section>
  )
}

/**
 * Mi perfil → «Notificaciones en este celular o computadora»: estado, activar/apagar, probar y ayuda.
 * Sirve para confirmar en el teléfono que las notificaciones sí llegan (con la app cerrada).
 */
const PRUEBAS = [['critico', 'Crítico'], ['alto', 'Alto'], ['medio', 'Medio'], ['vigilancia', 'Vigilancia'], ['aviso', 'Aviso general']]

export function PanelAvisosDispositivo() {
  const { estado, mensaje, ocupado, cambiar } = useAvisosPush()
  const [prueba, setPrueba] = useState({ tipo: 'info', texto: '' })
  const [probando, setProbando] = useState(false)

  const [nivelPrueba, setNivelPrueba] = useState('alto')
  async function probar() {
    setProbando(true)
    setPrueba({ tipo: 'info', texto: '' })
    try {
      const { api } = await import('../services/api.js')
      const r = await api.post('/notifications/push/prueba', { nivel: nivelPrueba })
      setPrueba({ tipo: r.entregados ? 'exito' : 'error', texto: r.mensaje })
    } catch (err) {
      setPrueba({ tipo: 'error', texto: err.message })
    } finally {
      setProbando(false)
    }
  }

  const ios = esIos()
  const ESTADO = {
    cargando: 'Revisando…',
    activas: 'Activadas en este dispositivo',
    apagadas: 'Apagadas en este dispositivo',
    bloqueadas: 'Bloqueadas por el navegador',
    'no-disponible': 'Este navegador no permite notificaciones',
  }
  return (
    <section className="tarjeta flex flex-col gap-3 p-5" aria-labelledby="push-titulo">
      <div className="flex items-start gap-3">
        <span className="icono-caja size-11 shrink-0 bg-acento-claro text-acento dark:text-acento-fuerte"><Icono nombre="campanaSonando" tam={22} peso="fill" /></span>
        <div>
          <h2 id="push-titulo" className="text-subtitulo font-bold">Notificaciones en este dispositivo</h2>
          <p className="text-nota text-tenue">Alertas, avisos de reportes y de tu cuenta, con sonido y vibración, aunque la app esté cerrada.</p>
          <p className={`mt-1 text-nota font-bold ${estado === 'activas' ? 'text-ok-texto' : estado === 'bloqueadas' ? 'text-riesgo-critico-texto' : 'text-tinta-suave'}`}>{ESTADO[estado]}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {(estado === 'apagadas' || estado === 'activas') && (
          <button type="button" onClick={cambiar} disabled={ocupado} className={estado === 'activas' ? 'btn-neutro min-h-11 text-nota' : 'btn-principal min-h-11 text-nota'}>
            <Icono nombre={estado === 'activas' ? 'campanaApagada' : 'campanaSonando'} tam={18} /> {estado === 'activas' ? 'Apagar' : 'Activar notificaciones'}
          </button>
        )}
        {estado === 'activas' && (
          <span className="flex flex-wrap items-center gap-2">
            <select aria-label="Nivel de la notificación de prueba" className="campo min-h-11 w-auto py-0 text-nota" value={nivelPrueba} onChange={(e) => setNivelPrueba(e.target.value)}>
              {PRUEBAS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
            <button type="button" onClick={probar} disabled={probando} className="btn-principal min-h-11 text-nota">
              <Icono nombre="enviar" tam={18} /> {probando ? 'Enviando…' : 'Enviar notificación de prueba'}
            </button>
          </span>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-nota font-bold">Escucha cómo suena cada nivel con la app abierta:</p>
        <div className="flex flex-wrap gap-2">
          {PRUEBAS.map(([v, t]) => (
            <button key={v} type="button" onClick={() => tocarTimbre(v)} className="btn-neutro min-h-10 text-nota">
              <Icono nombre={v === 'critico' || v === 'alto' ? 'sirena' : 'campana'} tam={18} /> {t}
            </button>
          ))}
        </div>
        <p className="text-mini text-tenue">Crítico: sirena rápida e insistente · Alto: pitidos seguidos · Medio: «din-don» dos veces · Vigilancia: un tono suave, una sola vez. Con la app cerrada, la notificación usa el sonido de notificaciones de tu celular y vibra con el mismo ritmo de cada nivel.</p>
      </div>
      {mensaje.texto && <p className={`text-nota font-semibold ${mensaje.tipo === 'error' ? 'text-riesgo-critico-texto' : 'text-ok-texto'}`}>{mensaje.texto}</p>}
      {prueba.texto && <p className={`text-nota font-semibold ${prueba.tipo === 'error' ? 'text-riesgo-critico-texto' : 'text-ok-texto'}`}>{prueba.texto}</p>}
      <details className="text-nota text-tinta-suave">
        <summary className="cursor-pointer font-bold text-tinta">¿No te llegan o no suenan en el celular?</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
          {ios
            ? <li>En iPhone primero instala la app: Compartir → «Agregar a pantalla de inicio». Ábrela desde ese ícono y activa las notificaciones ahí.</li>
            : <li>En Android, mantén presionada una notificación de AlertaOax (o ve a Ajustes → Apps → Chrome → Notificaciones → Sitios) y elige <strong>«Alertas / con sonido»</strong>, no «Silenciosas».</li>}
          <li>Revisa que el celular no esté en modo «No molestar» ni en silencio, y que el ahorro de batería no bloquee a Chrome.</li>
          <li>Si las bloqueaste, toca el candado junto a la dirección del sitio → Permisos → Notificaciones → Permitir, y recarga.</li>
          <li>Usa «Enviar notificación de prueba» con la app cerrada o en segundo plano para comprobarlo.</li>
        </ul>
      </details>
    </section>
  )
}
