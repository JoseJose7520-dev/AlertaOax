import { enviarPush } from './webpush.js'
import { borrarSuscripcion, suscripcionesDeRegion } from '../models/push.model.js'

const NIVEL = { critico: 'Riesgo crítico', alto: 'Riesgo alto', medio: 'Riesgo medio', vigilancia: 'Vigilancia' }
const TIPO = { sismo: 'Sismo', huracan: 'Huracán', inundacion: 'Inundación', deslizamiento: 'Deslizamiento', otro: 'Alerta' }

/**
 * Manda la notificación push de una alerta a todos los celulares y navegadores suscritos de su región.
 * Se llama en segundo plano: quien publica no espera. Devuelve cuántos avisos se entregaron.
 */
export async function avisarAlertaPorPush(alerta, regionId) {
  const suscripciones = await suscripcionesDeRegion(regionId)
  const datos = {
    titulo: `${TIPO[alerta.tipo] ?? 'Alerta'} · ${NIVEL[alerta.nivel] ?? ''} · ${alerta.municipio ? `${alerta.municipio}, ` : ''}${alerta.region}`,
    cuerpo: `${alerta.titulo}\n${String(alerta.descripcion ?? '').slice(0, 160)}`,
    url: `/alertas/${alerta.id}`,
    id: alerta.id,
    nivel: alerta.nivel,
  }
  let entregados = 0
  // De 20 en 20 para no saturar la red del servidor
  for (let i = 0; i < suscripciones.length; i += 20) {
    const lote = suscripciones.slice(i, i + 20)
    const resultados = await Promise.allSettled(lote.map((s) => enviarPush(s, datos, { urgencia: alerta.nivel === 'critico' || alerta.nivel === 'alto' ? 'high' : 'normal' })))
    await Promise.all(resultados.map(async (r, j) => {
      if (r.status === 'fulfilled' && r.value >= 200 && r.value < 300) entregados += 1
      // 404/410: la persona quitó el permiso o desinstaló la app; se borra la suscripción
      else if (r.status === 'fulfilled' && (r.value === 404 || r.value === 410)) await borrarSuscripcion(lote[j].endpoint)
    }))
  }
  return { entregados, total: suscripciones.length }
}
