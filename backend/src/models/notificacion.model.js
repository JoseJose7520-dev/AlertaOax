import { consulta } from '../config/db.js'

/** Notificaciones del usuario de su región actual (si cambia de región, se ven las de la nueva), las más recientes primero. */
export async function listarDeUsuario(usuarioId) {
  const { rows } = await consulta(
    `SELECT n.id, n.leida, n.creada_en,
            a.id AS alerta_id, a.titulo, a.nivel, a.tipo, a.municipio, a.vigente_hasta, a.actualizada_en,
            n.tipo_aviso, n.titulo_aviso, n.cuerpo_aviso, n.enlace,
            (a.vigente_hasta > NOW()) AS vigente
     FROM notificaciones n
     LEFT JOIN alertas a ON a.id = n.alerta_id
     JOIN usuarios u     ON u.id = n.usuario_id
     -- alertas de la región actual de la cuenta y avisos generales (su reporte, su solicitud, su región)
     WHERE n.usuario_id = $1 AND NOT n.oculta AND ((a.id IS NOT NULL AND a.region_id = u.region_id) OR n.titulo_aviso IS NOT NULL)
     ORDER BY n.creada_en DESC
     LIMIT 50`,
    [usuarioId],
  )
  return rows
}

export async function contarNoLeidas(usuarioId) {
  const { rows } = await consulta(
    `SELECT COUNT(*)::int AS total
     FROM notificaciones n LEFT JOIN alertas a ON a.id = n.alerta_id JOIN usuarios u ON u.id = n.usuario_id
     WHERE n.usuario_id = $1 AND n.leida = FALSE AND NOT n.oculta AND ((a.id IS NOT NULL AND a.region_id = u.region_id) OR n.titulo_aviso IS NOT NULL)`,
    [usuarioId],
  )
  return rows[0].total
}

/** Marca como leída. Devuelve false si la notificación no es de ese usuario. */
export async function marcarLeida(id, usuarioId) {
  const { rowCount } = await consulta(
    'UPDATE notificaciones SET leida = TRUE WHERE id = $1 AND usuario_id = $2',
    [id, usuarioId],
  )
  return rowCount > 0
}

export async function marcarTodasLeidas(usuarioId) {
  await consulta('UPDATE notificaciones SET leida = TRUE WHERE usuario_id = $1 AND leida = FALSE', [usuarioId])
}

/**
 * Aviso de un reporte nuevo para quien lo atiende: las autoridades aprobadas de esa región y los
 * administradores de esa región (o sin región). Devuelve los ids de las cuentas avisadas.
 */
export async function avisarReporte(reporteId, regionId) {
  const { rows } = await consulta(
    `INSERT INTO notificaciones (usuario_id, reporte_id)
     SELECT u.id, $1 FROM usuarios u LEFT JOIN autoridades au ON au.usuario_id = u.id
     WHERE u.activo AND (
       (u.rol = 'autoridad' AND au.estado_validacion = 'aprobada' AND u.region_id = $2)
       OR (u.rol = 'administrador' AND (u.region_id = $2 OR u.region_id IS NULL)))
     ON CONFLICT DO NOTHING
     RETURNING usuario_id`,
    [reporteId, regionId],
  )
  return rows.map((r) => r.usuario_id)
}

/**
 * Aviso de una alerta para todos los administradores (supervisan lo que publican las autoridades).
 * Devuelve solo los que no lo tenían ya por ser de esa región, para no mandarles el push dos veces.
 */
export async function avisarAlertaAAdmins(alertaId, autorId, actualizada = false) {
  // Si la alerta se editó, el aviso vuelve a quedar sin leer y arriba en la campana
  const conflicto = actualizada ? 'DO UPDATE SET leida = FALSE, oculta = FALSE, creada_en = NOW()' : 'DO NOTHING'
  const { rows } = await consulta(
    `INSERT INTO notificaciones (usuario_id, alerta_id)
     SELECT id, $1 FROM usuarios WHERE rol = 'administrador' AND activo AND id <> $2
     ON CONFLICT (usuario_id, alerta_id) ${conflicto}
     RETURNING usuario_id`,
    [alertaId, autorId],
  )
  return rows.map((r) => r.usuario_id)
}

/** Avisos del panel (autoridad y administrador): alertas de otras cuentas y reportes nuevos. */
export async function listarDePanel(usuarioId) {
  const { rows } = await consulta(
    `SELECT n.id, n.leida, n.creada_en,
            a.id AS alerta_id, a.titulo, a.nivel, a.tipo, a.municipio, a.actualizada_en, ra.nombre AS region_alerta,
            rp.id AS reporte_id, rp.tipo AS tipo_reporte, rp.tipo_otro, rp.descripcion, rp.municipio AS municipio_reporte,
            rr.nombre AS region_reporte, rp.estado,
            n.tipo_aviso, n.titulo_aviso, n.cuerpo_aviso, n.enlace
     FROM notificaciones n
     LEFT JOIN alertas a   ON a.id = n.alerta_id
     LEFT JOIN regiones ra ON ra.id = a.region_id
     LEFT JOIN reportes rp ON rp.id = n.reporte_id
     LEFT JOIN regiones rr ON rr.id = rp.region_id
     WHERE n.usuario_id = $1 AND NOT n.oculta AND (a.id IS NULL OR a.autoridad_id <> $1) AND (a.id IS NOT NULL OR rp.id IS NOT NULL OR n.titulo_aviso IS NOT NULL)
     ORDER BY n.creada_en DESC
     LIMIT 50`,
    [usuarioId],
  )
  return rows
}

export async function contarNoLeidasPanel(usuarioId) {
  const { rows } = await consulta(
    `SELECT COUNT(*)::int AS total FROM notificaciones n LEFT JOIN alertas a ON a.id = n.alerta_id
     WHERE n.usuario_id = $1 AND NOT n.leida AND NOT n.oculta AND (a.id IS NULL OR a.autoridad_id <> $1)`,
    [usuarioId],
  )
  return rows[0].total
}

/**
 * Aviso general para una o varias cuentas (aparece en su campana). Devuelve los ids avisados.
 * tipo: 'reporte_estado' | 'reporte_eliminado' | 'solicitud_nueva' | 'solicitud_resultado' | 'permiso_retirado' | 'region_cambiada'
 */
export async function crearAviso(usuarioIds, { tipo, titulo, cuerpo = null, enlace = null }) {
  const ids = [...new Set(usuarioIds.filter(Boolean))]
  if (!ids.length) return []
  await consulta(
    `INSERT INTO notificaciones (usuario_id, tipo_aviso, titulo_aviso, cuerpo_aviso, enlace)
     SELECT unnest($1::int[]), $2, $3, $4, $5`,
    [ids, tipo, titulo.slice(0, 160), cuerpo ? String(cuerpo).slice(0, 600) : null, enlace],
  )
  return ids
}

/** Ids de los administradores activos (para avisarles de solicitudes nuevas). */
export async function idsAdministradores() {
  const { rows } = await consulta("SELECT id FROM usuarios WHERE rol = 'administrador' AND activo")
  return rows.map((r) => r.id)
}

/** «Limpiar notificaciones»: las oculta de la campana de esta cuenta (siguen contando en las métricas). */
export async function limpiarDeUsuario(usuarioId) {
  const { rowCount } = await consulta('UPDATE notificaciones SET oculta = TRUE, leida = TRUE WHERE usuario_id = $1 AND NOT oculta', [usuarioId])
  return rowCount
}
