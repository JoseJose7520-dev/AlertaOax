// Notificaciones push (Web Push) sin dependencias externas: solo el módulo crypto de Node.
//  - RFC 8292 (VAPID): el servidor se identifica ante Google/Mozilla/Apple con una firma ES256.
//  - RFC 8291 (aes128gcm): el contenido viaja cifrado; solo el navegador de la persona lo puede leer.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const b64url = (buf) => Buffer.from(buf).toString('base64url')
const deB64url = (txt) => Buffer.from(String(txt).replace(/=+$/, ''), 'base64url')
const hmac = (clave, datos) => crypto.createHmac('sha256', clave).update(datos).digest()

const ARCHIVO_CLAVES = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../.vapid.json')

/** Crea un par de claves VAPID (curva P-256) en formato JWK. */
export function generarClavesVapid() {
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  return privateKey.export({ format: 'jwk' })
}

let claves = null
/**
 * Claves VAPID del servidor. Usa VAPID_PRIVATE_JWK del .env si existe; si no, las crea una sola vez
 * y las guarda en backend/.vapid.json (fuera de git) para que no cambien entre despliegues.
 */
export function clavesVapid() {
  if (claves) return claves
  let jwk = null
  if (process.env.VAPID_PRIVATE_JWK) jwk = JSON.parse(process.env.VAPID_PRIVATE_JWK)
  else if (fs.existsSync(ARCHIVO_CLAVES)) jwk = JSON.parse(fs.readFileSync(ARCHIVO_CLAVES, 'utf8'))
  else {
    jwk = generarClavesVapid()
    try { fs.writeFileSync(ARCHIVO_CLAVES, JSON.stringify(jwk), { mode: 0o600 }) } catch { /* sin permiso: duran lo que dure el proceso */ }
  }
  const privada = crypto.createPrivateKey({ key: jwk, format: 'jwk' })
  const publica = Buffer.concat([Buffer.from([4]), deB64url(jwk.x), deB64url(jwk.y)]) // punto sin comprimir (65 bytes)
  claves = { privada, publica, publicaB64: b64url(publica) }
  return claves
}

/** Encabezado Authorization VAPID para el servicio push del endpoint (válido 12 horas). */
export function encabezadoVapid(endpoint, contacto = 'mailto:contacto@alertaoax.online', ahora = Date.now()) {
  const { privada, publicaB64 } = clavesVapid()
  const aud = new URL(endpoint).origin
  const cabecera = b64url(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))
  const cuerpo = b64url(JSON.stringify({ aud, exp: Math.floor(ahora / 1000) + 12 * 3600, sub: contacto }))
  const firma = crypto.sign('sha256', Buffer.from(`${cabecera}.${cuerpo}`), { key: privada, dsaEncoding: 'ieee-p1363' })
  return `vapid t=${cabecera}.${cuerpo}.${b64url(firma)}, k=${publicaB64}`
}

/**
 * Cifra el mensaje para una suscripción (RFC 8291, un solo registro aes128gcm).
 * @param {string|Buffer} mensaje
 * @param {{ p256dh: string, auth: string }} llaves  llaves que entregó el navegador (base64url)
 */
export function cifrar(mensaje, llaves, { sal = crypto.randomBytes(16), efimera = null } = {}) {
  const uaPublica = deB64url(llaves.p256dh)
  const secretoAuth = deB64url(llaves.auth)
  const ecdh = efimera ?? crypto.createECDH('prime256v1')
  if (!efimera) ecdh.generateKeys()
  const asPublica = ecdh.getPublicKey()
  const secretoEcdh = ecdh.computeSecret(uaPublica)

  const prkClave = hmac(secretoAuth, secretoEcdh)
  const infoClave = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublica, asPublica])
  const ikm = hmac(prkClave, Buffer.concat([infoClave, Buffer.from([1])]))
  const prk = hmac(sal, ikm)
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16)
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12)

  const texto = Buffer.concat([Buffer.from(mensaje), Buffer.from([2])]) // 0x02 = último registro
  const cifrador = crypto.createCipheriv('aes-128-gcm', cek, nonce)
  const cifrado = Buffer.concat([cifrador.update(texto), cifrador.final(), cifrador.getAuthTag()])

  const rs = Buffer.alloc(4)
  rs.writeUInt32BE(4096)
  return Buffer.concat([sal, rs, Buffer.from([asPublica.length]), asPublica, cifrado])
}

/**
 * Envía un aviso a una suscripción. Devuelve el código HTTP del servicio push:
 * 201 = entregado; 404 o 410 = la suscripción ya no existe y conviene borrarla.
 */
export async function enviarPush(suscripcion, datos, { ttl = 86400, urgencia = 'high' } = {}) {
  const cuerpo = cifrar(JSON.stringify(datos), suscripcion)
  const respuesta = await fetch(suscripcion.endpoint, {
    method: 'POST',
    headers: {
      Authorization: encabezadoVapid(suscripcion.endpoint),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(ttl),
      Urgency: urgencia,
    },
    body: cuerpo,
  })
  return respuesta.status
}
