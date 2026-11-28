import { test } from 'node:test'
import assert from 'node:assert/strict'
import { datosDelFallo, MOTIVOS } from '../src/utils/accesosFallidos.js'

const peticion = (extra = {}) => ({
  method: 'POST', baseUrl: '/api/auth', path: '/login', ip: '201.114.0.10',
  body: { correo: '  Maria@Correo.MX ', password: 'secreta123' },
  get: (h) => (h === 'user-agent' ? 'Mozilla/5.0 (prueba)' : undefined),
  ...extra,
})

test('datosDelFallo arma el registro sin guardar la contraseña', () => {
  const d = datosDelFallo(peticion(), 'credenciales')
  assert.deepEqual(d, {
    correo: 'maria@correo.mx', ip: '201.114.0.10', motivo: 'credenciales',
    ruta: 'POST /api/auth/login', agente: 'Mozilla/5.0 (prueba)',
  })
  assert.ok(!JSON.stringify(d).includes('secreta123'))
})

test('datosDelFallo usa el correo indicado o el de la sesión, y recorta textos largos', () => {
  assert.equal(datosDelFallo(peticion(), 'credenciales', 'otra@correo.mx').correo, 'otra@correo.mx')
  const conSesion = peticion({ body: {}, usuario: { correo: 'sesion@correo.mx' } })
  assert.equal(datosDelFallo(conSesion, 'password_actual').correo, 'sesion@correo.mx')
  const largo = peticion({ get: () => 'x'.repeat(500) })
  assert.equal(datosDelFallo(largo, 'credenciales').agente.length, 200)
  assert.equal(datosDelFallo(peticion({ body: {} }), 'enlace_invalido', null).correo, null)
})

test('datosDelFallo rechaza motivos que no existen', () => {
  assert.throws(() => datosDelFallo(peticion(), 'inventado'))
  assert.ok(Object.keys(MOTIVOS).length >= 8)
})
