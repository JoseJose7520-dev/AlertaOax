import { Router } from 'express'
import { asyncHandler } from '../utils/asyncHandler.js'
import { listarRegiones } from '../models/region.model.js'
import { MUNICIPIOS } from '../utils/municipios.js'

const router = Router()

// GET /api/regions  →  { regiones: [{ id, nombre }] }  (público: lo usa el formulario de registro)
router.get('/', asyncHandler(async (req, res) => {
  res.json({ regiones: await listarRegiones() })
}))

// GET /api/regions/municipios  →  { municipios: { 'Cañada': ['Huautla de Jiménez', ...], ... } }
router.get('/municipios', (req, res) => {
  res.json({ municipios: MUNICIPIOS })
})

export default router
