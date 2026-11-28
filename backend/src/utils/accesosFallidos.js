import { guardarAccesoFallido } from '../models/seguridad.model.js'

/** Motivos que se registran y cómo se muestran en el panel del administrador. */
export const MOTIVOS = {
  credenciales: 'Correo o contraseña incorrectos',
  cuenta_desactivada: 'Cuenta desactivada',
  autoridad_no_aprobada: 'Autoridad sin aprobar',
  codigo_incorrecto: 'Código de verificación incorrecto',
  google_invalido: 'Acceso con Google rechazado',
  enlace_invalido: 'Enlace de recuperación inválido',
  password_actual: 'Contraseña actual incorrecta',
  password_eliminar: 'Contraseña incorrecta al eliminar cuenta',
  demasiados_intentos: 'Bloqueado por demasiados intentos',
}

const recortar = (valor, max) => (typeof valor === 'string' && valor.trim() ? valor.trim().slice(0, max) : null)

/**
 * Arma el registro a partir de la petición. Nunca incluye la contraseña ni el código escrito.
 * El correo se toma del cuerpo (lo que la persona escribió) o de la sesión.
 */
export function datosDelFallo(req, motivo, correo) {
  if (!Object.hasOwn(MOTIVOS, motivo)) throw new Error(`Motivo de acceso fallido desconocido: ${motivo}`)
  const escrito = correo ?? req.usuario?.correo ?? req.body?.correo
  return {
    correo: recortar(typeof escrito === 'string' ? escrito.toLowerCase() : escrito, 160),
    ip: recortar(req.ip, 64),
    motivo,
    ruta: recortar(`${req.method} ${req.baseUrl ?? ''}${req.path ?? ''}`, 80),
    agente: recortar(req.get?.('user-agent'), 200),
  }
}

/**
 * Registra un acceso fallido en la base y en el log de PM2.
 * No espera ni lanza errores: si la base falla, la respuesta a la persona no cambia.
 */
export function registrarAccesoFallido(req, motivo, correo) {
  let datos
  try {
    datos = datosDelFallo(req, motivo, correo)
  } catch (err) {
    console.error('[seguridad]', err.message)
    return
  }
  console.warn(`[seguridad] acceso fallido: ${datos.motivo} · ${datos.correo ?? 'sin correo'} · IP ${datos.ip ?? '?'} · ${datos.ruta}`)
  guardarAccesoFallido(datos).catch((err) => console.error('[seguridad] no se pudo guardar el acceso fallido:', err.message))
}
