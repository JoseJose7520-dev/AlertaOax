import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { asyncHandler } from '../utils/asyncHandler.js'
import { verificarToken } from '../middlewares/verificarToken.js'
import { bloquearBots } from '../middlewares/antiSpam.js'
import { registrarAccesoFallido } from '../utils/accesosFallidos.js'
import {
  accesoGoogle, cambiarAvisos, cambiarMiPassword, editarPerfil, cambiarMiRegion, eliminarMiCuenta, iniciarSesion, olvidePassword, perfilActual, reenviarCodigo,
  registrar, restablecerPassword, solicitarAutoridad, verificarCorreo,
} from '../controllers/auth.controller.js'

const router = Router()

// Cuando alguien rebasa el límite se registra como acceso fallido (AO-422) antes de responder 429.
// Se anota el primer bloqueo y luego 1 de cada 10, para que un ataque no llene la base de registros repetidos.
const alRebasar = (req, res, _next, opciones) => {
  const exceso = (req.rateLimit?.used ?? req.rateLimit?.current ?? 0) - (req.rateLimit?.limit ?? 0)
  if (exceso <= 1 || exceso % 10 === 1) registrarAccesoFallido(req, 'demasiados_intentos')
  res.status(opciones.statusCode).json(opciones.message)
}

// Frena intentos masivos de adivinar contraseñas
const limitarIntentos = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  handler: alRebasar,
  message: { mensaje: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.' },
})

// Evita usar "olvidé mi contraseña" para mandar correos masivos
const limitarCorreos = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: alRebasar,
  message: { mensaje: 'Ya pediste varios enlaces. Espera 15 minutos e inténtalo de nuevo.' },
})

router.post('/register', limitarIntentos, bloquearBots, asyncHandler(registrar))
router.post('/google', limitarIntentos, asyncHandler(accesoGoogle))
router.post('/olvide', limitarCorreos, bloquearBots, asyncHandler(olvidePassword))
router.post('/restablecer', limitarIntentos, asyncHandler(restablecerPassword))
router.post('/login', limitarIntentos, asyncHandler(iniciarSesion))
router.post('/verificar', limitarIntentos, asyncHandler(verificarCorreo))
router.post('/reenviar-codigo', limitarCorreos, bloquearBots, asyncHandler(reenviarCodigo))
router.get('/me', verificarToken, asyncHandler(perfilActual))
router.patch('/perfil', verificarToken, asyncHandler(editarPerfil))
router.post('/region', limitarIntentos, verificarToken, asyncHandler(cambiarMiRegion))
router.patch('/avisos', verificarToken, asyncHandler(cambiarAvisos))
router.post('/password', limitarIntentos, verificarToken, asyncHandler(cambiarMiPassword))
router.post('/solicitud-autoridad', limitarIntentos, verificarToken, asyncHandler(solicitarAutoridad))
router.delete('/cuenta', limitarIntentos, verificarToken, asyncHandler(eliminarMiCuenta))

export default router
