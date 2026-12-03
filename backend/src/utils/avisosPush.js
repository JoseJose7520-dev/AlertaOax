import { enviarPush } from './webpush.js'
import { borrarSuscripcion, suscripcionesDeRegion, suscripcionesDeUsuarios } from '../models/push.model.js'

const NIVEL = { critico: 'Riesgo crítico', alto: 'Riesgo alto', medio: 'Riesgo medio', vigilancia: 'Vigilancia' }
const TIPO = { sismo: 'Sismo', huracan: 'Huracán', inundacion: 'Inundación', deslizamiento: 'Deslizamiento', otro: 'Alerta' }
const TIPO_REPORTE = { inundacion: 'Inundación', deslave: 'Deslave', arbol: 'Árbol caído', cable: 'Cable caído', vivienda: 'Vivienda dañada', otro: 'Otro incidente' }

/** Manda el mismo aviso a varias suscripciones, de 20 en 20, y borra las que ya no existen. */
async function enviarATodas(suscripciones, datos, urgencia = 'normal') {
  let entregados = 0
  for (let i = 0; i < suscripciones.length; i += 20) {
    const lote = suscripciones.slice(i, i + 20)
    const resultados = await Promise.allSettled(lote.map((s) => enviarPush(s, datos, { urgencia })))
    await Promise.all(resultados.map(async (r, j) => {
      if (r.status === 'fulfilled' && r.value >= 200 && r.value < 300) entregados += 1
      // 404/410: la persona quitó el permiso o desinstaló la app; se borra la suscripción
      else if (r.status === 'fulfilled' && (r.value === 404 || r.value === 410)) await borrarSuscripcion(lote[j].endpoint)
    }))
  }
  return { entregados, total: suscripciones.length }
}

const datosAlerta = (alerta, url) => ({
  titulo: `${TIPO[alerta.tipo] ?? 'Alerta'} · ${NIVEL[alerta.nivel] ?? ''} · ${alerta.municipio ? `${alerta.municipio}, ` : ''}${alerta.region}`,
  cuerpo: `${alerta.titulo}\n${String(alerta.descripcion ?? '').slice(0, 160)}`,
  url,
  id: alerta.id,
  nivel: alerta.nivel,
})
const urgenciaDe = (nivel) => (nivel === 'critico' || nivel === 'alto' ? 'high' : 'normal')

/**
 * Notificación push de una alerta a todos los celulares y navegadores suscritos de su región.
 * Se llama en segundo plano: quien publica no espera.
 */
export async function avisarAlertaPorPush(alerta, regionId) {
  return enviarATodas(await suscripcionesDeRegion(regionId), datosAlerta(alerta, `/alertas/${alerta.id}`), urgenciaDe(alerta.nivel))
}

/** Push de una alerta a administradores de otras regiones (supervisión de lo que publican las autoridades). */
export async function avisarAlertaAAdminsPorPush(alerta, adminIds) {
  const datos = datosAlerta(alerta, '/autoridad/mapa')
  datos.titulo = `Nueva alerta publicada · ${datos.titulo}`
  return enviarATodas(await suscripcionesDeUsuarios(adminIds), datos, urgenciaDe(alerta.nivel))
}

/** Push de un reporte ciudadano nuevo a las autoridades y administradores que lo atienden. */
export async function avisarReportePorPush(reporte, usuarioIds) {
  const datos = {
    titulo: `Nuevo reporte · ${TIPO_REPORTE[reporte.tipo] ?? 'Incidente'} · ${reporte.municipio ? `${reporte.municipio}, ` : ''}${reporte.region}`,
    cuerpo: `${String(reporte.descripcion ?? '').slice(0, 160)}${reporte.referencia ? `\nLugar: ${reporte.referencia}` : ''}`,
    url: '/autoridad/reportes',
    id: `r${reporte.id}`,
  }
  return enviarATodas(await suscripcionesDeUsuarios(usuarioIds), datos, 'high')
}
