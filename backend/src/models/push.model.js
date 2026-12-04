import { consulta } from '../config/db.js'

/** Guarda (o actualiza) la suscripción push de este navegador para la persona. */
export async function guardarSuscripcion(usuarioId, { endpoint, p256dh, auth }) {
  await consulta(
    `INSERT INTO suscripciones_push (usuario_id, endpoint, p256dh, auth)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (endpoint) DO UPDATE SET usuario_id = EXCLUDED.usuario_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
    [usuarioId, endpoint, p256dh, auth],
  )
}

export async function borrarSuscripcion(endpoint, usuarioId = null) {
  const params = [endpoint]
  let extra = ''
  if (usuarioId) { params.push(usuarioId); extra = ' AND usuario_id = $2' }
  await consulta(`DELETE FROM suscripciones_push WHERE endpoint = $1${extra}`, params)
}

/** Suscripciones de las personas activas de una región (a quienes se avisa de una alerta). */
export async function suscripcionesDeRegion(regionId) {
  const { rows } = await consulta(
    `SELECT s.endpoint, s.p256dh, s.auth, u.rol
     FROM suscripciones_push s JOIN usuarios u ON u.id = s.usuario_id
     WHERE u.region_id = $1 AND u.activo = TRUE`,
    [regionId],
  )
  return rows
}

/** Suscripciones push de ciertas cuentas (por id). */
export async function suscripcionesDeUsuarios(ids) {
  if (!ids.length) return []
  const { rows } = await consulta(
    `SELECT s.endpoint, s.p256dh, s.auth FROM suscripciones_push s JOIN usuarios u ON u.id = s.usuario_id
     WHERE s.usuario_id = ANY($1::int[]) AND u.activo`,
    [ids],
  )
  return rows
}
