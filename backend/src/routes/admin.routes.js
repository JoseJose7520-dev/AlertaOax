import { Router } from 'express'
import ErrorHttp from '../utils/ErrorHttp.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { verificarToken } from '../middlewares/verificarToken.js'
import { verificarRol } from '../middlewares/verificarRol.js'
import { env } from '../config/env.js'
import { enviarResultadoAutoridad } from '../utils/correo.js'
import { resumenAccesosFallidos } from '../models/seguridad.model.js'
import { MOTIVOS } from '../utils/accesosFallidos.js'
import { avisar } from '../utils/avisosPush.js'
import { buscarRegionPorNombre } from '../models/region.model.js'
import { cambiarActivo, cambiarRegion, listarAutoridades, listarUsuarios, obtenerMetricas, retirarAutoridad, validarAutoridad } from '../models/admin.model.js'

const router = Router()
router.use(verificarToken, verificarRol('administrador'))

const ESTADOS = ['pendiente', 'aprobada', 'rechazada', 'retirada']
const ROLES = ['ciudadano', 'autoridad', 'administrador']

// GET /api/admin/users?rol=ciudadano&buscar=maria&pagina=1
router.get('/users', asyncHandler(async (req, res) => {
  const rol = typeof req.query.rol === 'string' ? req.query.rol : ''
  if (rol && !ROLES.includes(rol)) throw new ErrorHttp(400, 'Rol inválido.')
  const buscar = typeof req.query.buscar === 'string' ? req.query.buscar.trim().slice(0, 80) : ''
  const pagina = Math.max(1, Number.parseInt(req.query.pagina, 10) || 1)
  res.json(await listarUsuarios({ rol: rol || null, buscar, pagina }))
}))

// PATCH /api/admin/users/:id/activo   Body: { activo: true | false }
// Una cuenta desactivada no puede entrar y sus sesiones abiertas dejan de servir. Se puede volver a activar.
router.patch('/users/:id/activo', asyncHandler(async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id <= 0) throw new ErrorHttp(400, 'Identificador inválido.')
  if (typeof req.body?.activo !== 'boolean') throw new ErrorHttp(400, 'Indica si la cuenta queda activa (true) o desactivada (false).')
  if (id === req.usuario.id) throw new ErrorHttp(400, 'No puedes desactivar tu propia cuenta.')
  const usuario = await cambiarActivo(id, req.body.activo)
  if (!usuario) throw new ErrorHttp(404, 'La cuenta no existe.')
  res.json({
    usuario,
    mensaje: usuario.activo
      ? `La cuenta de ${usuario.nombre} está activa de nuevo.`
      : `La cuenta de ${usuario.nombre} quedó desactivada y se cerraron sus sesiones.`,
  })
}))

// PATCH /api/admin/users/:id/region   Body: { region: 'Costa' }
// El administrador cambia la región de cualquier cuenta (también la suya). En una autoridad define
// los municipios donde puede publicar y los reportes que atiende.
router.patch('/users/:id/region', asyncHandler(async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id <= 0) throw new ErrorHttp(400, 'Identificador inválido.')
  const region = await buscarRegionPorNombre(typeof req.body?.region === 'string' ? req.body.region.trim() : '')
  if (!region) throw new ErrorHttp(400, 'Elige una región válida.')
  const usuario = await cambiarRegion(id, region.id)
  if (!usuario) throw new ErrorHttp(404, 'La cuenta no existe.')
  if (id !== req.usuario.id) {
    await avisar([id], {
      tipo: 'region_cambiada',
      titulo: `Tu región ahora es ${usuario.region}`,
      cuerpo: usuario.rol === 'autoridad'
        ? `El administrador cambió tu región. Desde ahora publicas alertas en los municipios de ${usuario.region} y atiendes sus reportes.`
        : `El administrador cambió tu región. Desde ahora ves las alertas, el mapa y los albergues de ${usuario.region}.`,
      enlace: '/',
      urgente: true,
    })
  }
  res.json({ usuario, mensaje: `${usuario.nombre} ahora pertenece a la región ${usuario.region}.` })
}))

// GET /api/admin/metrics
router.get('/metrics', asyncHandler(async (req, res) => {
  res.json({ metricas: await obtenerMetricas() })
}))

// GET /api/admin/authorities?estado=pendiente
router.get('/authorities', asyncHandler(async (req, res) => {
  const estado = typeof req.query.estado === 'string' ? req.query.estado : ''
  if (estado && !ESTADOS.includes(estado)) throw new ErrorHttp(400, 'Estado inválido.')
  res.json({ autoridades: await listarAutoridades(estado || null) })
}))

// PUT /api/admin/authorities/:id/validate   Body: { decision: 'aprobada' | 'rechazada' }
router.put('/authorities/:id/validate', asyncHandler(async (req, res) => {
  const id = Number(req.params.id)
  const decision = req.body?.decision
  if (!Number.isInteger(id) || id <= 0) throw new ErrorHttp(400, 'Identificador inválido.')
  if (decision !== 'aprobada' && decision !== 'rechazada') throw new ErrorHttp(400, 'La decisión debe ser aprobada o rechazada.')
  const persona = await validarAutoridad(id, decision, req.usuario.id)
  if (!persona) throw new ErrorHttp(404, 'La solicitud de autoridad no existe.')
  // Se le avisa por correo en segundo plano: así sabe la respuesta sin tener que intentar entrar
  if (persona.correo) {
    enviarResultadoAutoridad({ para: persona.correo, nombre: persona.nombre, region: persona.region, aprobada: decision === 'aprobada', enlace: env.appUrl })
      .catch((err) => console.error('[correo] No se pudo avisar el resultado de la solicitud:', err.message))
  }
  await avisar([id], decision === 'aprobada'
    ? { tipo: 'solicitud_resultado', titulo: '¡Tu cuenta de autoridad fue aprobada!', cuerpo: `Ya puedes publicar alertas para los municipios de ${persona.region ?? 'tu región'} y atender sus reportes. Cierra sesión y vuelve a entrar si no ves el panel.`, enlace: '/', urgente: true }
    : { tipo: 'solicitud_resultado', titulo: 'Tu solicitud de autoridad no fue aprobada', cuerpo: 'Tu cuenta sigue activa como ciudadano. Puedes enviar otra solicitud desde Mi perfil.', enlace: '/perfil' })
  res.json({
    mensaje: decision === 'aprobada'
      ? 'Autoridad aprobada. Le avisamos por correo y ya puede publicar alertas.'
      : 'Solicitud rechazada. Le avisamos por correo; su cuenta sigue activa como ciudadano.',
  })
}))

// PATCH /api/admin/authorities/:id/retirar
// Quita la acreditación a una autoridad aprobada: ya no publica alertas ni atiende reportes; sigue como ciudadano.
router.patch('/authorities/:id/retirar', asyncHandler(async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id <= 0) throw new ErrorHttp(400, 'Identificador inválido.')
  const persona = await retirarAutoridad(id, req.usuario.id)
  if (!persona) throw new ErrorHttp(404, 'Esa cuenta no es una autoridad aprobada.')
  await avisar([id], {
    tipo: 'permiso_retirado',
    titulo: 'Se retiró tu permiso de autoridad',
    cuerpo: 'Ya no puedes publicar alertas ni atender reportes. Tu cuenta sigue activa como ciudadano. Si crees que es un error, contacta al administrador.',
    enlace: '/',
    urgente: true,
  })
  res.json({ mensaje: `Se retiró el permiso de autoridad a ${persona.nombre}. Su cuenta sigue activa como ciudadano.` })
}))

// GET /api/admin/accesos-fallidos?dias=7   (AO-422)
// Intentos de acceso fallidos de los últimos 1, 7 o 30 días: totales, correos e IP con más intentos y los últimos 100.
router.get('/accesos-fallidos', asyncHandler(async (req, res) => {
  const dias = Number.parseInt(req.query.dias, 10) || 7
  if (![1, 7, 30].includes(dias)) throw new ErrorHttp(400, 'Elige 1, 7 o 30 días.')
  res.json({ ...(await resumenAccesosFallidos(dias)), motivos: MOTIVOS })
}))

export default router
