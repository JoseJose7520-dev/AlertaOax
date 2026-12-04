import { useEffect, useRef } from 'react'
import { tocarTimbre } from '../utils/sonido.js'

/**
 * Suena el timbre cuando sube el número de avisos sin leer (aviso nuevo con la app abierta).
 * No suena en la primera carga, solo cuando llega algo nuevo después.
 * `clase`: nivel de la alerta ('critico', 'alto', 'medio', 'vigilancia') o 'aviso'.
 */
export function useTimbre(noLeidas, urgente = 'aviso') {
  const anterior = useRef(null)
  useEffect(() => {
    if (noLeidas == null) return
    if (anterior.current !== null && noLeidas > anterior.current) tocarTimbre(urgente)
    anterior.current = noLeidas
  }, [noLeidas, urgente])
}
