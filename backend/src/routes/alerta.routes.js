import { Router } from 'express'
import { asyncHandler } from '../utils/asyncHandler.js'
import { verificarToken } from '../middlewares/verificarToken.js'
import { verificarRol } from '../middlewares/verificarRol.js'
import { activas, detalle, editar, eliminar, finalizar, mapa, mias, panel, publicar } from '../controllers/alerta.controller.js'

const router = Router()

router.post('/publish', verificarToken, verificarRol('autoridad', 'administrador'), asyncHandler(publicar))
router.get('/active', verificarToken, asyncHandler(activas))
router.get('/mapa', verificarToken, asyncHandler(mapa))
router.get('/mine', verificarToken, verificarRol('autoridad', 'administrador'), asyncHandler(mias))
router.get('/panel', verificarToken, verificarRol('autoridad', 'administrador'), asyncHandler(panel))
router.get('/:id', verificarToken, asyncHandler(detalle))
router.patch('/:id', verificarToken, verificarRol('autoridad', 'administrador'), asyncHandler(editar))
router.patch('/:id/finalizar', verificarToken, verificarRol('autoridad', 'administrador'), asyncHandler(finalizar))

router.delete('/:id', verificarToken, verificarRol('administrador'), asyncHandler(eliminar))

export default router
