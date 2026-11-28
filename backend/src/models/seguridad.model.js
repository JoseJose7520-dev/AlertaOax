import { consulta } from '../config/db.js'

/** Días que se conservan los registros de accesos fallidos. */
export const DIAS_CONSERVAR = 90

/** Guarda un intento fallido y borra los registros más viejos que DIAS_CONSERVAR. */
export async function guardarAccesoFallido({ correo, ip, motivo, ruta, agente }) {
  await consulta(
    `INSERT INTO accesos_fallidos (correo, ip, motivo, ruta, agente) VALUES ($1, $2, $3, $4, $5)`,
    [correo, ip, motivo, ruta, agente],
  )
  await consulta(`DELETE FROM accesos_fallidos WHERE creado_en < NOW() - make_interval(days => $1)`, [DIAS_CONSERVAR])
}

/** Resumen y últimos registros de los últimos `dias` días, para el panel del administrador. */
export async function resumenAccesosFallidos(dias) {
  const desde = 'creado_en > NOW() - make_interval(days => $1)'
  const totales = await consulta(`
    SELECT COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE creado_en > NOW() - INTERVAL '24 hours')::int AS ultimas_24h,
           COUNT(DISTINCT ip)::int AS ips_distintas,
           COUNT(DISTINCT correo)::int AS correos_distintos
    FROM accesos_fallidos WHERE ${desde}`, [dias])
  const porMotivo = await consulta(`
    SELECT motivo, COUNT(*)::int AS total FROM accesos_fallidos WHERE ${desde}
    GROUP BY motivo ORDER BY total DESC`, [dias])
  const porCorreo = await consulta(`
    SELECT correo, COUNT(*)::int AS total, MAX(creado_en) AS ultimo FROM accesos_fallidos
    WHERE ${desde} AND correo IS NOT NULL GROUP BY correo ORDER BY total DESC, ultimo DESC LIMIT 5`, [dias])
  const porIp = await consulta(`
    SELECT ip, COUNT(*)::int AS total, MAX(creado_en) AS ultimo FROM accesos_fallidos
    WHERE ${desde} AND ip IS NOT NULL GROUP BY ip ORDER BY total DESC, ultimo DESC LIMIT 5`, [dias])
  const recientes = await consulta(`
    SELECT id, correo, ip, motivo, ruta, agente, creado_en FROM accesos_fallidos
    WHERE ${desde} ORDER BY creado_en DESC LIMIT 100`, [dias])
  return {
    dias,
    ...totales.rows[0],
    por_motivo: porMotivo.rows,
    por_correo: porCorreo.rows,
    por_ip: porIp.rows,
    recientes: recientes.rows,
  }
}
