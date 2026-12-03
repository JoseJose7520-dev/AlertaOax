import { test } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { cifrar, encabezadoVapid, generarClavesVapid } from '../src/utils/webpush.js'

process.env.VAPID_PRIVATE_JWK = JSON.stringify(generarClavesVapid())

const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest()

// Lo que hace el navegador al recibir el aviso (RFC 8291), para comprobar que el cifrado es correcto
function descifrarComoNavegador(cuerpo, uaEcdh, secretoAuth) {
  const sal = cuerpo.subarray(0, 16)
  const idlen = cuerpo[20]
  const asPublica = cuerpo.subarray(21, 21 + idlen)
  const cifrado = cuerpo.subarray(21 + idlen)
  const secreto = uaEcdh.computeSecret(asPublica)
  const prkClave = hmac(secretoAuth, secreto)
  const ikm = hmac(prkClave, Buffer.concat([Buffer.from('WebPush: info\0'), uaEcdh.getPublicKey(), asPublica, Buffer.from([1])]))
  const prk = hmac(sal, ikm)
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16)
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12)
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce)
  d.setAuthTag(cifrado.subarray(cifrado.length - 16))
  const texto = Buffer.concat([d.update(cifrado.subarray(0, cifrado.length - 16)), d.final()])
  assert.equal(texto[texto.length - 1], 2, 'el último byte marca el último registro')
  return texto.subarray(0, -1).toString()
}

test('cifrar produce un aviso que el navegador puede leer', () => {
  const ua = crypto.createECDH('prime256v1')
  ua.generateKeys()
  const auth = crypto.randomBytes(16)
  const llaves = { p256dh: ua.getPublicKey().toString('base64url'), auth: auth.toString('base64url') }
  const mensaje = JSON.stringify({ titulo: 'Sismo · Riesgo alto', cuerpo: 'Aléjate de ventanas' })
  const cuerpo = cifrar(mensaje, llaves)
  assert.equal(cuerpo.readUInt32BE(16), 4096)
  assert.equal(descifrarComoNavegador(cuerpo, ua, auth), mensaje)
})

test('encabezadoVapid firma un JWT ES256 válido para el origen del endpoint', () => {
  const h = encabezadoVapid('https://fcm.googleapis.com/fcm/send/abc123')
  const [, t, k] = h.match(/^vapid t=([^,]+), k=(.+)$/)
  const [cab, cuerpo, firma] = t.split('.')
  const datos = JSON.parse(Buffer.from(cuerpo, 'base64url').toString())
  assert.equal(datos.aud, 'https://fcm.googleapis.com')
  assert.ok(datos.exp > Date.now() / 1000)
  const publica = Buffer.from(k, 'base64url')
  assert.equal(publica.length, 65)
  const llave = crypto.createPublicKey({
    key: { kty: 'EC', crv: 'P-256', x: publica.subarray(1, 33).toString('base64url'), y: publica.subarray(33).toString('base64url') },
    format: 'jwk',
  })
  const ok = crypto.verify('sha256', Buffer.from(`${cab}.${cuerpo}`), { key: llave, dsaEncoding: 'ieee-p1363' }, Buffer.from(firma, 'base64url'))
  assert.ok(ok, 'la firma se verifica con la clave pública')
})

test('cifrar coincide con el ejemplo oficial del RFC 8291 (apéndice A)', () => {
  const d = (s) => Buffer.from(s, 'base64url')
  const efimera = crypto.createECDH('prime256v1')
  efimera.setPrivateKey(d('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'))
  const cuerpo = cifrar('When I grow up, I want to be a watermelon', {
    p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  }, { sal: d('DGv6ra1nlYgDCS1FRnbzlw'), efimera })
  assert.equal(cuerpo.toString('base64url'),
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN')
})
