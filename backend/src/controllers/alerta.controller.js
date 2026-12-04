import { enviarAvisoAlerta } from '../utils/correo.js'
import { avisarAlertaAAdminsPorPush, avisarAlertaPorPush } from '../utils/avisosPush.js'
import { avisarAlertaAAdmins } from '../models/notificacion.model.js'
import { env } from '../config/env.js'
import ErrorHttp from '../utils/ErrorHttp.js'
import { buscarPorId } from '../models/usuario.model.js'
import { buscarRegionPorNombre } from '../models/region.model.js'
import { CENTRO_REGION, COORDENADAS, REGIONES_VECINAS, regionDeMunicipio } from '../utils/municipios.js'
import { radiosAlerta } from '../utils/zonasAlerta.js'
import {
  autorDeAlerta, buscarAlerta, correosParaAviso, eliminarAlerta, finalizarAlerta, listarActivas, listarActivasDeRegiones, listarParaPanel, listarPorAutor, publicarAlerta,
} from '../models/alerta.model.js'

export const TIPOS = ['sismo', 'huracan', 'inundacion', 'deslizamiento', 'otro']
export const NIVELES = ['critico', 'alto', 'medio', 'vigilancia']
const MAX_DIAS_VIGENCIA = 15
export const MIN_MINUTOS_VIGENCIA = 30

const texto = (v) => (typeof v === 'string' ? v.trim() : '')

/**
 * POST /api/alerts/publish   (autoridad aprobada o administrador)
 * Body: { tipo, nivel, municipio, titulo, descripcion, vigenteHasta (ISO 8601) }
 * La región sale del municipio. Autoridad y administrador publican solo para municipios de la región de su cuenta.
 */
export async function publicar(req, res) {
  const tipo = texto(req.body?.tipo)
  const nivel = texto(req.body?.nivel)
  const titulo = texto(req.body?.titulo)
  const descripcion = texto(req.body?.descripcion)
  const vigente = new Date(req.body?.vigenteHasta)

  if (!TIPOS.includes(tipo)) throw new ErrorHttp(400, 'Elige un tipo de fenómeno válido.')
  if (!NIVELES.includes(nivel)) throw new ErrorHttp(400, 'Elige un nivel de riesgo válido.')
  if (titulo.length < 5 || titulo.length > 200) throw new ErrorHttp(400, 'El título debe tener entre 5 y 200 caracteres.')
  if (descripcion.length < 10 || descripcion.length > 2000) throw new ErrorHttp(400, 'Las indicaciones deben tener entre 10 y 2000 caracteres.')
  if (Number.isNaN(vigente.getTime())) throw new ErrorHttp(400, 'Indica hasta cuándo es vigente la alerta.')
  const ahora = Date.now()
  if (vigente.getTime() <= ahora) throw new ErrorHttp(400, 'La vigencia debe ser una fecha futura.')
  // Una alerta que vence a los pocos minutos desaparece antes de que la población alcance a verla
  if (vigente.getTime() < ahora + MIN_MINUTOS_VIGENCIA * 60e3) {
    throw new ErrorHttp(400, `La alerta debe estar vigente al menos ${MIN_MINUTOS_VIGENCIA} minutos.`)
  }
  if (vigente.getTime() > ahora + MAX_DIAS_VIGENCIA * 864e5) throw new ErrorHttp(400, `La vigencia no puede pasar de ${MAX_DIAS_VIGENCIA} días.`)

  const municipio = texto(req.body?.municipio)
  const nombreRegion = regionDeMunicipio(municipio)
  if (!nombreRegion) throw new ErrorHttp(400, 'Elige un municipio de Oaxaca de la lista.')
  const region = await buscarRegionPorNombre(nombreRegion)
  if (!region) throw new ErrorHttp(400, 'La región de ese municipio no existe.')

  // Una autoridad solo publica si el administrador ya la aprobó (se revisa en BD, no solo en el token).
  // Autoridad y administrador publican solo para municipios de la región de su cuenta; si el administrador
  // cambia esa región (en «Usuarios» o en su perfil), desde ese momento publica en los municipios de la nueva.
  // Un administrador sin región asignada puede publicar en todo Oaxaca.
  const autor = await buscarPorId(req.usuario.id)
  if (req.usuario.rol === 'autoridad' && (!autor || autor.estado_validacion !== 'aprobada')) {
    throw new ErrorHttp(403, 'Tu cuenta de autoridad no está aprobada para publicar alertas.')
  }
  const exigeRegion = req.usuario.rol === 'autoridad' || Boolean(autor?.region)
  if (exigeRegion && autor?.region !== region.nombre) {
    throw new ErrorHttp(403, `Solo puedes publicar alertas para municipios de tu región (${autor?.region ?? 'sin región'}).`)
  }

  const { alertaId, notificados } = await publicarAlerta({
    autoridadId: req.usuario.id, regionId: region.id, municipio, tipo, nivel, titulo, descripcion, vigenteHasta: vigente.toISOString(),
  })
  const alerta = await buscarAlerta(alertaId)

  // LO PRIMERO: notificación push a los celulares y navegadores de la región, al instante y con prioridad
  // alta (sale antes que los correos y los avisos al administrador; quien publica no espera)
  avisarAlertaPorPush(alerta, region.id)
    .then(({ entregados, total }) => console.log(`[push] Alerta ${alertaId}: ${entregados} de ${total} aviso(s) entregados.`))
    .catch((err) => console.error(`[push] No se pudo avisar la alerta ${alertaId}:`, err.message))

  // El administrador recibe aviso de toda alerta que publiquen las autoridades (supervisión)
  const admins = await avisarAlertaAAdmins(alertaId, req.usuario.id).catch((err) => {
    console.error(`[aviso] No se pudo avisar al administrador de la alerta ${alertaId}:`, err.message)
    return []
  })
  avisarAlertaAAdminsPorPush(alerta, admins)
    .catch((err) => console.error(`[push] No se pudo avisar al administrador de la alerta ${alertaId}:`, err.message))

  // Alertas críticas y altas: además se avisa por correo (en segundo plano, sin hacer esperar a quien publica)
  let avisosCorreo = 0
  if (nivel === 'critico' || nivel === 'alto') {
    const destinatarios = await correosParaAviso(region.id, req.usuario.id)
    avisosCorreo = destinatarios.length
    enviarAvisoAlerta({ destinatarios, alerta, enlace: `${env.appUrl}/alertas/${alertaId}` })
      .then((n) => console.log(`[correo] Aviso de alerta ${alertaId}: ${n} correo(s) enviados.`))
      .catch((err) => console.error(`[correo] No se pudo enviar el aviso de la alerta ${alertaId}:`, err.message))
  }
  const extra = avisosCorreo ? ` y se envía aviso por correo a ${avisosCorreo}` : ''
  res.status(201).json({ alerta, notificados, avisosCorreo, mensaje: `Alerta publicada. Se notificó a ${notificados} persona(s)${extra}.` })
}

/**
 * GET /api/alerts/active            → alertas vigentes de la región del usuario
 * GET /api/alerts/active?todas=1    → alertas vigentes de todo Oaxaca
 */
export async function activas(req, res) {
  if (req.query.todas === '1') {
    return res.json({ alertas: await listarActivas() })
  }
  const usuario = await buscarPorId(req.usuario.id)
  const region = usuario?.region ? await buscarRegionPorNombre(usuario.region) : null
  res.json({ region: region?.nombre ?? null, alertas: region ? await listarActivas(region.id) : [] })
}

/** GET /api/alerts/:id */
export async function detalle(req, res) {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id <= 0) throw new ErrorHttp(400, 'Identificador inválido.')
  const alerta = await buscarAlerta(id)
  if (!alerta) throw new ErrorHttp(404, 'La alerta no existe.')
  res.json({ alerta })
}

/** GET /api/alerts/mine   (autoridad o administrador) */
export async function mias(req, res) {
  res.json({ alertas: await listarPorAutor(req.usuario.id) })
}

/**
 * GET /api/alerts/panel   (autoridad o administrador)
 * Todas las alertas de Oaxaca: las que publicó esta cuenta y las de otras autoridades y del administrador.
 * (Una autoridad puede publicar para cualquier región, así que filtrar por su región ocultaba sus propias alertas.)
 */
export async function panel(req, res) {
  let region = null
  if (req.usuario.rol === 'autoridad') region = (await buscarPorId(req.usuario.id))?.region ?? null
  const alertas = await listarParaPanel(null)
  res.json({
    region,
    alertas: alertas.map((a) => ({ ...a, es_mia: a.autoridad_id === req.usuario.id })),
  })
}

/** PATCH /api/alerts/:id/finalizar   (su autor o un administrador) */
export async function finalizar(req, res) {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id <= 0) throw new ErrorHttp(400, 'Identificador inválido.')
  const autor = await autorDeAlerta(id)
  if (!autor) throw new ErrorHttp(404, 'La alerta no existe.')
  if (req.usuario.rol !== 'administrador' && autor !== req.usuario.id) {
    throw new ErrorHttp(403, 'Solo quien publicó la alerta puede finalizarla.')
  }
  if (!(await finalizarAlerta(id))) throw new ErrorHttp(409, 'La alerta ya no estaba vigente.')
  res.json({ mensaje: 'Alerta finalizada.' })
}

/**
 * DELETE /api/alerts/:id   (solo administrador)
 * Para una alerta publicada por error o falsa: se borra del historial junto con sus notificaciones.
 * Si solo pasó el riesgo, lo correcto es «Terminar», que la conserva en el historial.
 */
export async function eliminar(req, res) {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id <= 0) throw new ErrorHttp(400, 'Identificador inválido.')
  if (!(await eliminarAlerta(id))) throw new ErrorHttp(404, 'La alerta no existe.')
  res.json({ mensaje: `Alerta #${id} eliminada.` })
}

/**
 * GET /api/alerts/mapa   Alertas vigentes con su zona de afectación para dibujarlas en el mapa.
 * - Ciudadano: las de la región de su cuenta.
 * - Autoridad: las de su región y de las regiones vecinas.
 * - Administrador: las de todo Oaxaca.
 * Cada alerta trae el epicentro (cabecera del municipio) y los radios rojo / naranja / zona afectada en km.
 */
export async function mapa(req, res) {
  const usuario = await buscarPorId(req.usuario.id)
  let regiones = null
  if (req.usuario.rol === 'ciudadano') regiones = usuario?.region ? [usuario.region] : []
  else if (req.usuario.rol === 'autoridad') regiones = usuario?.region ? [usuario.region, ...(REGIONES_VECINAS[usuario.region] ?? [])] : []
  const alertas = await listarActivasDeRegiones(regiones)
  res.json({
    regiones: regiones ?? 'todas',
    alertas: alertas.map((a) => {
      const exacto = a.municipio && COORDENADAS[a.municipio]
      const punto = exacto || CENTRO_REGION[a.region] || null
      return {
        ...a,
        epicentro: punto ? { latitud: punto[0], longitud: punto[1], aproximado: !exacto } : null,
        radios: radiosAlerta(a.tipo, a.nivel),
      }
    }),
  })
}
