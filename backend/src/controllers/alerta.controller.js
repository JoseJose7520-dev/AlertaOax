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
  buscarAlerta, buscarAlertaCompleta, correosParaAviso, editarAlerta, eliminarAlerta, finalizarAlerta, listarActivas, listarActivasDeRegiones, listarParaPanel, listarPorAutor, publicarAlerta,
} from '../models/alerta.model.js'

export const TIPOS = ['sismo', 'huracan', 'inundacion', 'deslizamiento', 'otro']
export const NIVELES = ['critico', 'alto', 'medio', 'vigilancia']
const MAX_DIAS_VIGENCIA = 15
export const MIN_MINUTOS_VIGENCIA = 30

const texto = (v) => (typeof v === 'string' ? v.trim() : '')

/** Valida los datos de una alerta (al publicarla y al editarla). Devuelve los campos limpios y su región. */
async function validarDatos(body) {
  const tipo = texto(body?.tipo)
  const nivel = texto(body?.nivel)
  const titulo = texto(body?.titulo)
  const descripcion = texto(body?.descripcion)
  const vigente = new Date(body?.vigenteHasta)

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

  const municipio = texto(body?.municipio)
  const nombreRegion = regionDeMunicipio(municipio)
  if (!nombreRegion) throw new ErrorHttp(400, 'Elige un municipio de Oaxaca de la lista.')
  const region = await buscarRegionPorNombre(nombreRegion)
  if (!region) throw new ErrorHttp(400, 'La región de ese municipio no existe.')
  return { tipo, nivel, titulo, descripcion, vigente, municipio, region }
}

/**
 * POST /api/alerts/publish   (autoridad aprobada o administrador)
 * Body: { tipo, nivel, municipio, titulo, descripcion, vigenteHasta (ISO 8601) }
 * La región sale del municipio. Autoridad y administrador publican solo para municipios de la región de su cuenta.
 */
export async function publicar(req, res) {
  const { tipo, nivel, titulo, descripcion, vigente, municipio, region } = await validarDatos(req.body)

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
  const alerta = await buscarAlertaCompleta(id)
  if (!alerta) throw new ErrorHttp(404, 'La alerta no existe.')
  if (req.usuario.rol !== 'administrador') {
    if (alerta.autoridad_id !== req.usuario.id) throw new ErrorHttp(403, 'Solo quien publicó la alerta puede finalizarla.')
    // Si la autoridad se cambió de región, las alertas de la región anterior quedan a cargo del administrador
    const cuenta = await buscarPorId(req.usuario.id)
    if (cuenta?.region !== alerta.region) {
      throw new ErrorHttp(403, `Esta alerta es de ${alerta.region} y ahora trabajas en ${cuenta?.region ?? 'otra región'}. Pídele al administrador que la termine.`)
    }
  }
  if (!(await finalizarAlerta(id))) throw new ErrorHttp(409, 'La alerta ya no estaba vigente.')
  res.json({ mensaje: 'Alerta finalizada.' })
}

const NOMBRE_NIVEL = { critico: 'Crítico', alto: 'Alto', medio: 'Medio', vigilancia: 'Vigilancia' }
const NOMBRE_TIPO = { sismo: 'Sismo', huracan: 'Huracán', inundacion: 'Inundación', deslizamiento: 'Deslizamiento', otro: 'Otro' }

/**
 * PATCH /api/alerts/:id   (su autor, o un administrador)
 * Body: { tipo, nivel, municipio, titulo, descripcion, vigenteHasta } — los mismos campos que al publicar.
 * Sirve para bajar (o subir) el nivel cuando cambia el riesgo, corregir indicaciones o ajustar la vigencia.
 * Solo alertas vigentes; el municipio debe seguir en la misma región. La alerta se vuelve a enviar a la región
 * como cualquier alerta (con sus datos nuevos), no como «alerta editada».
 */
export async function editar(req, res) {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id <= 0) throw new ErrorHttp(400, 'Identificador inválido.')
  const antes = await buscarAlertaCompleta(id)
  if (!antes) throw new ErrorHttp(404, 'La alerta no existe.')
  const esAdmin = req.usuario.rol === 'administrador'
  if (!esAdmin && antes.autoridad_id !== req.usuario.id) throw new ErrorHttp(403, 'Solo quien publicó la alerta (o el administrador) puede editarla.')
  if (!antes.vigente) throw new ErrorHttp(409, 'La alerta ya terminó; publica una nueva si el riesgo volvió.')

  const autor = await buscarPorId(req.usuario.id)
  if (!esAdmin && autor?.estado_validacion !== 'aprobada') throw new ErrorHttp(403, 'Tu cuenta de autoridad no está aprobada para editar alertas.')
  // Una autoridad solo maneja alertas de la región donde trabaja ahora (si se cambió, las anteriores las ve el administrador)
  if (!esAdmin && autor?.region !== antes.region) {
    throw new ErrorHttp(403, `Esta alerta es de ${antes.region} y ahora trabajas en ${autor?.region ?? 'otra región'}. Solo puedes editar alertas de tu región.`)
  }
  // Un administrador con región solo edita alertas de su región (igual que al publicar)
  if (esAdmin && autor?.region && autor.region !== antes.region) {
    throw new ErrorHttp(403, `Solo puedes editar alertas de tu región (${autor.region}).`)
  }

  const nuevo = await validarDatos(req.body)
  if (nuevo.region.id !== antes.region_id) {
    throw new ErrorHttp(400, `El municipio debe ser de la misma región de la alerta (${antes.region}).`)
  }

  // Qué cambió, en palabras, para el aviso a la población
  const cambios = []
  if (nuevo.nivel !== antes.nivel) cambios.push(`Nivel: ${NOMBRE_NIVEL[antes.nivel]} → ${NOMBRE_NIVEL[nuevo.nivel]}`)
  if (nuevo.tipo !== antes.tipo) cambios.push(`Fenómeno: ${NOMBRE_TIPO[antes.tipo]} → ${NOMBRE_TIPO[nuevo.tipo]}`)
  if (nuevo.municipio !== (antes.municipio ?? '')) cambios.push(`Municipio: ${nuevo.municipio}`)
  if (nuevo.titulo !== antes.titulo) cambios.push('Título actualizado')
  if (nuevo.descripcion !== antes.descripcion) cambios.push('Indicaciones actualizadas')
  if (Math.abs(nuevo.vigente.getTime() - new Date(antes.vigente_hasta).getTime()) >= 60e3) cambios.push('Vigencia actualizada')
  if (!cambios.length) throw new ErrorHttp(400, 'No cambiaste ningún dato de la alerta.')

  const { notificados } = await editarAlerta(id, {
    regionId: antes.region_id, municipio: nuevo.municipio, tipo: nuevo.tipo, nivel: nuevo.nivel,
    titulo: nuevo.titulo, descripcion: nuevo.descripcion, vigenteHasta: nuevo.vigente.toISOString(),
  })
  const alerta = await buscarAlerta(id)
  const resumen = cambios.join(' · ')

  // Primero el push a la región (al instante); luego el aviso al administrador
  avisarAlertaPorPush(alerta, antes.region_id, { reenviar: true })
    .then(({ entregados, total }) => console.log(`[push] Alerta ${id} actualizada: ${entregados} de ${total} aviso(s) entregados.`))
    .catch((err) => console.error(`[push] No se pudo avisar la actualización de la alerta ${id}:`, err.message))
  const admins = await avisarAlertaAAdmins(id, req.usuario.id, true).catch(() => [])
  avisarAlertaAAdminsPorPush(alerta, admins, { reenviar: true }).catch(() => {})

  // Si sube a riesgo alto o crítico, también por correo (como al publicar)
  let avisosCorreo = 0
  const grave = (n) => n === 'critico' || n === 'alto'
  if (grave(nuevo.nivel) && !grave(antes.nivel)) {
    const destinatarios = await correosParaAviso(antes.region_id, req.usuario.id)
    avisosCorreo = destinatarios.length
    enviarAvisoAlerta({ destinatarios, alerta, enlace: `${env.appUrl}/alertas/${id}` })
      .catch((err) => console.error(`[correo] No se pudo avisar la actualización de la alerta ${id}:`, err.message))
  }
  const extra = avisosCorreo ? ` y por correo a ${avisosCorreo}` : ''
  res.json({ alerta, notificados, cambios, avisosCorreo, mensaje: `Alerta guardada (${resumen}). Se volvió a enviar con sus datos nuevos a ${notificados} persona(s)${extra}.` })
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
