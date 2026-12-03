// Notificaciones push de la PWA: registra el service worker y suscribe este navegador o celular.
import { api } from './api.js'

export const pushDisponible = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

// iPhone/iPad: Apple solo permite notificaciones si la app se instaló en la pantalla de inicio
export const esIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
export const instalada = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true

/**
 * Guarda el aviso «Instalar app» del navegador (Chrome, Edge, Android). Llega una sola vez y muy pronto,
 * a veces antes de que cargue React; por eso se escucha aquí y se avisa con el evento «alertaoax-instalable».
 */
export function capturarInstalacion() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    window.__alertaoaxInstalar = e
    window.dispatchEvent(new Event('alertaoax-instalable'))
  })
  window.addEventListener('appinstalled', () => {
    window.__alertaoaxInstalar = null
    window.dispatchEvent(new Event('alertaoax-instalable'))
  })
}

/** Registra /sw.js (solo en producción: en desarrollo la caché estorbaría al programar). */
export function registrarServiceWorker() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('No se pudo registrar el service worker:', err))
  })
}

async function registro() {
  return (await navigator.serviceWorker.getRegistration()) ?? navigator.serviceWorker.register('/sw.js')
}

/** Suscripción push actual de este dispositivo (o null). */
export async function suscripcionActual() {
  if (!pushDisponible()) return null
  const reg = await navigator.serviceWorker.getRegistration()
  return reg ? reg.pushManager.getSubscription() : null
}

const aBytes = (b64) => {
  const base = (b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(base), (c) => c.charCodeAt(0))
}

/** Pide permiso, suscribe el dispositivo y lo guarda en el servidor. Devuelve el mensaje para la persona. */
export async function activarAvisos() {
  if (!pushDisponible()) throw new Error('Este navegador no permite notificaciones. Prueba con Chrome, Edge o Firefox.')
  if (esIos() && !instalada()) throw new Error('En iPhone primero instala AlertaOax: toca Compartir y luego «Agregar a pantalla de inicio».')
  const permiso = await Notification.requestPermission()
  if (permiso !== 'granted') throw new Error('No diste permiso. Actívalo en la configuración del navegador (ícono del candado junto a la dirección).')
  const reg = await registro()
  await navigator.serviceWorker.ready
  const { clave } = await api.get('/notifications/push/clave')
  let sus = await reg.pushManager.getSubscription()
  if (!sus) sus = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: aBytes(clave) })
  const r = await api.post('/notifications/push', sus.toJSON())
  return r.mensaje
}

/** Deja de recibir avisos en este dispositivo. */
export async function desactivarAvisos() {
  const sus = await suscripcionActual()
  if (!sus) return 'Las notificaciones ya estaban apagadas en este dispositivo.'
  await api.borrar('/notifications/push', { endpoint: sus.endpoint }).catch(() => {})
  await sus.unsubscribe()
  return 'Ya no recibirás notificaciones en este dispositivo.'
}
