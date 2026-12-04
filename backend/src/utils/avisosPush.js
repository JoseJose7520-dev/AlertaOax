import { enviarPush } from './webpush.js'
import { borrarSuscripcion, suscripcionesDeRegion, suscripcionesDeUsuarios } from '../models/push.model.js'
import { crearAviso } from '../models/notificacion.model.js'

const NIVEL = { critico: 'Riesgo crítico', alto: 'Riesgo alto', medio: 'Riesgo medio', vigilancia: 'Vigilancia' }
const TIPO = { sismo: 'Sismo', huracan: 'Huracán', inundacion: 'Inundación', deslizamiento: 'Deslizamiento', otro: 'Alerta' }
const TIPO_REPORTE = { inundacion: 'Inundación', deslave: 'Deslave', arbol: 'Árbol caído', cable: 'Cable caído', vivienda: 'Vivienda dañada', otro: 'Otro incidente' }

/** Manda el mismo aviso a varias suscripciones, de 20 en 20, y borra las que ya no existen. */
export async function enviarATodas(suscripciones, datos, urgencia = 'normal', ttl = 86400) {
  let entregados = 0
  const codigos = []
  // De 50 en 50 en paralelo: con cientos de celulares el aviso sale en pocos segundos sin saturar el servidor
  for (let i = 0; i < suscripciones.length; i += 50) {
    const lote = suscripciones.slice(i, i + 50)
    const resultados = await Promise.allSettled(lote.map((s) => enviarPush(s, datos, { urgencia, ttl })))
    await Promise.all(resultados.map(async (r, j) => {
      codigos.push(r.status === 'fulfilled' ? r.value : `error: ${r.reason?.message ?? r.reason}`)
      // Se registra todo lo que no se entregó, para revisarlo con «pm2 logs alertaoax-api»
      if (r.status === 'rejected' || r.value < 200 || r.value >= 300) {
        console.warn(`[push] No entregado a ${new URL(lote[j].endpoint).host}: ${r.status === 'fulfilled' ? `HTTP ${r.value}` : r.reason?.message}`)
      }
      if (r.status === 'fulfilled' && r.value >= 200 && r.value < 300) entregados += 1
      // 404/410: la persona quitó el permiso o desinstaló la app; se borra la suscripción
      else if (r.status === 'fulfilled' && (r.value === 404 || r.value === 410)) await borrarSuscripcion(lote[j].endpoint)
    }))
  }
  return { entregados, total: suscripciones.length, codigos }
}

const datosAlerta = (alerta, url, { actualizada = false, cambios = '' } = {}) => ({
  titulo: `${actualizada ? 'Alerta actualizada · ' : ''}${TIPO[alerta.tipo] ?? 'Alerta'} · ${NIVEL[alerta.nivel] ?? ''} · ${alerta.municipio ? `${alerta.municipio}, ` : ''}${alerta.region}`,
  cuerpo: `${actualizada && cambios ? `${cambios}\n` : ''}${alerta.titulo}\n${String(alerta.descripcion ?? '').slice(0, 160)}`,
  url,
  // La etiqueta cambia al editarla: así el celular la vuelve a mostrar y a sonar aunque siga la anterior en pantalla
  id: actualizada ? `${alerta.id}-${Date.now()}` : alerta.id,
  nivel: alerta.nivel,
  esAlerta: true,
})
// Toda alerta va con prioridad alta: el servicio push (Google/Apple/Mozilla) la entrega al momento y despierta
// al celular aunque esté en ahorro de energía. Su vida (TTL) es lo que le queda de vigencia: si el celular estuvo
// apagado, al prenderlo recibe la alerta solo si sigue vigente.
const urgenciaDe = () => 'high'
const ttlDe = (alerta) => Math.max(60, Math.min(86400, Math.floor((new Date(alerta.vigente_hasta) - Date.now()) / 1000)))

/**
 * Notificación push de una alerta a todos los celulares y navegadores suscritos de su región: ciudadanía,
 * autoridades y administradores (cada rol abre la pantalla que le corresponde al tocarla).
 * Se llama en segundo plano: quien publica no espera.
 */
export async function avisarAlertaPorPush(alerta, regionId, opciones = {}) {
  const suscripciones = await suscripcionesDeRegion(regionId)
  const ciudadania = suscripciones.filter((s) => s.rol === 'ciudadano')
  const panel = suscripciones.filter((s) => s.rol !== 'ciudadano')
  const [a, b] = await Promise.all([
    enviarATodas(ciudadania, datosAlerta(alerta, `/alertas/${alerta.id}`, opciones), urgenciaDe(alerta.nivel), ttlDe(alerta)),
    enviarATodas(panel, datosAlerta(alerta, '/autoridad/alertas', opciones), urgenciaDe(alerta.nivel), ttlDe(alerta)),
  ])
  return { entregados: a.entregados + b.entregados, total: a.total + b.total }
}

/** Push de una alerta a administradores de otras regiones (supervisión de lo que publican las autoridades). */
export async function avisarAlertaAAdminsPorPush(alerta, adminIds, opciones = {}) {
  const datos = datosAlerta(alerta, '/autoridad/alertas', opciones)
  if (!opciones.actualizada) datos.titulo = `Nueva alerta publicada · ${datos.titulo}`
  return enviarATodas(await suscripcionesDeUsuarios(adminIds), datos, urgenciaDe(alerta.nivel), ttlDe(alerta))
}

/** Push de un reporte ciudadano nuevo a las autoridades y administradores que lo atienden. */
export async function avisarReportePorPush(reporte, usuarioIds) {
  const datos = {
    titulo: `Nuevo reporte · ${reporte.tipo === 'otro' && reporte.tipo_otro ? reporte.tipo_otro : (TIPO_REPORTE[reporte.tipo] ?? 'Incidente')} · ${reporte.municipio ? `${reporte.municipio}, ` : ''}${reporte.region}`,
    cuerpo: `${String(reporte.descripcion ?? '').slice(0, 160)}${reporte.referencia ? `\nLugar: ${reporte.referencia}` : ''}`,
    url: '/autoridad/reportes',
    id: `r${reporte.id}`,
    urgente: true,
  }
  return enviarATodas(await suscripcionesDeUsuarios(usuarioIds), datos, 'high')
}

/**
 * Aviso general: queda en la campana de cada cuenta y llega como notificación push a sus celulares
 * y navegadores. Nunca hace fallar la acción que lo provocó (si falla, solo se registra en el log).
 */
export async function avisar(usuarioIds, { tipo, titulo, cuerpo = null, enlace = '/', urgente = false }) {
  try {
    const ids = await crearAviso(usuarioIds, { tipo, titulo, cuerpo, enlace })
    if (!ids.length) return
    enviarATodas(await suscripcionesDeUsuarios(ids), { titulo, cuerpo: cuerpo ?? '', url: enlace, id: `${tipo}-${Date.now()}`, tipo, urgente }, urgente ? 'high' : 'normal')
      .catch((err) => console.error(`[push] Aviso «${tipo}»:`, err.message))
  } catch (err) {
    console.error(`[aviso] No se pudo crear el aviso «${tipo}»:`, err.message)
  }
}
