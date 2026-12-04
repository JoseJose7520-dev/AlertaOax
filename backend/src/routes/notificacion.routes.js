import { Router } from 'express'
import ErrorHttp from '../utils/ErrorHttp.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { verificarToken } from '../middlewares/verificarToken.js'
import { contarNoLeidas, contarNoLeidasPanel, limpiarDeUsuario, listarDePanel, listarDeUsuario, marcarLeida, marcarTodasLeidas } from '../models/notificacion.model.js'
import { enviarATodas } from '../utils/avisosPush.js'
import { suscripcionesDeUsuarios } from '../models/push.model.js'
import { verificarRol } from '../middlewares/verificarRol.js'
import { borrarSuscripcion, guardarSuscripcion } from '../models/push.model.js'
import { clavesVapid } from '../utils/webpush.js'

const router = Router()
router.use(verificarToken)

// GET /api/notifications  →  { noLeidas, notificaciones: [...] }
router.get('/', asyncHandler(async (req, res) => {
  const [notificaciones, noLeidas] = await Promise.all([
    listarDeUsuario(req.usuario.id),
    contarNoLeidas(req.usuario.id),
  ])
  res.json({ noLeidas, notificaciones })
}))

// GET /api/notifications/panel  (autoridad y administrador) →  { noLeidas, notificaciones: [...] }
// Reportes nuevos de su región y, para el administrador, las alertas que publican las autoridades.
router.get('/panel', verificarRol('autoridad', 'administrador'), asyncHandler(async (req, res) => {
  const [notificaciones, noLeidas] = await Promise.all([listarDePanel(req.usuario.id), contarNoLeidasPanel(req.usuario.id)])
  res.json({ noLeidas, notificaciones })
}))

// GET /api/notifications/push/clave  →  { clave }  (clave pública VAPID para suscribir el navegador)
router.get('/push/clave', (req, res) => {
  res.json({ clave: clavesVapid().publicaB64 })
})

// POST /api/notifications/push   Body: la suscripción del navegador { endpoint, keys: { p256dh, auth } }
router.post('/push', asyncHandler(async (req, res) => {
  const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : ''
  const p256dh = req.body?.keys?.p256dh
  const auth = req.body?.keys?.auth
  let valido = false
  try { valido = new URL(endpoint).protocol === 'https:' } catch { /* URL inválida */ }
  if (!valido || endpoint.length > 1000 || typeof p256dh !== 'string' || typeof auth !== 'string' || p256dh.length > 200 || auth.length > 100) {
    throw new ErrorHttp(400, 'La suscripción de notificaciones no es válida.')
  }
  await guardarSuscripcion(req.usuario.id, { endpoint, p256dh, auth })
  res.status(201).json({ mensaje: 'Listo: te avisaremos en este dispositivo cuando haya una alerta en tu región.' })
}))

// DELETE /api/notifications/push   Body: { endpoint }
router.delete('/push', asyncHandler(async (req, res) => {
  if (typeof req.body?.endpoint === 'string') await borrarSuscripcion(req.body.endpoint, req.usuario.id)
  res.json({ mensaje: 'Ya no recibirás avisos en este dispositivo.' })
}))

// POST /api/notifications/push/prueba  →  manda una notificación de prueba a los dispositivos de la cuenta
router.post('/push/prueba', asyncHandler(async (req, res) => {
  const suscripciones = await suscripcionesDeUsuarios([req.usuario.id])
  if (!suscripciones.length) {
    throw new ErrorHttp(409, 'Este dispositivo todavía no tiene las notificaciones activadas. Toca la campana tachada para activarlas.')
  }
  // Se puede probar cómo vibra y suena cada nivel de riesgo (crítico, alto, medio, vigilancia) o un aviso general
  const NIVELES_PRUEBA = { critico: 'Riesgo crítico', alto: 'Riesgo alto', medio: 'Riesgo medio', vigilancia: 'Vigilancia' }
  const nivel = NIVELES_PRUEBA[req.body?.nivel] ? req.body.nivel : null
  const r = await enviarATodas(suscripciones, {
    titulo: `AlertaOax · Notificación de prueba${nivel ? ` · ${NIVELES_PRUEBA[nivel]}` : ''}`,
    cuerpo: 'Si ves esto, las alertas te llegarán a este dispositivo aunque la app esté cerrada.',
    url: '/',
    id: `prueba-${Date.now()}`,
    ...(nivel ? { nivel } : { urgente: false }),
  }, 'high')
  res.json({
    ...r,
    mensaje: r.entregados
      ? `Enviada a ${r.entregados} de ${r.total} dispositivo(s). Debe llegarte en unos segundos.`
      : `No se pudo entregar (${r.codigos.join(', ')}). Desactiva y vuelve a activar las notificaciones en este dispositivo.`,
  })
}))

// DELETE /api/notifications   «Limpiar notificaciones»: vacía la campana de esta cuenta
router.delete('/', asyncHandler(async (req, res) => {
  const total = await limpiarDeUsuario(req.usuario.id)
  res.json({ mensaje: total ? `Se limpiaron ${total} aviso(s).` : 'No había avisos por limpiar.' })
}))

// PATCH /api/notifications/leer-todas
router.patch('/leer-todas', asyncHandler(async (req, res) => {
  await marcarTodasLeidas(req.usuario.id)
  res.json({ mensaje: 'Notificaciones marcadas como leídas.' })
}))

// PATCH /api/notifications/:id/leida
router.patch('/:id/leida', asyncHandler(async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id <= 0) throw new ErrorHttp(400, 'Identificador inválido.')
  if (!(await marcarLeida(id, req.usuario.id))) throw new ErrorHttp(404, 'La notificación no existe.')
  res.json({ mensaje: 'Notificación marcada como leída.' })
}))

export default router
