import { useState } from 'react'
import { api } from '../services/api.js'
import Aviso from './Aviso.jsx'
import Confirmar from './Confirmar.jsx'
import Icono from './Icono.jsx'

/**
 * Retira el permiso de autoridad a una cuenta (solo administrador).
 * La cuenta sigue activa como ciudadano; deja de publicar alertas y de atender reportes de inmediato.
 */
export default function BotonRetirarAutoridad({ persona, alRetirar, className = '' }) {
  const [abierto, setAbierto] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')

  async function confirmar() {
    setEnviando(true)
    setError('')
    try {
      const r = await api.patch(`/admin/authorities/${persona.id}/retirar`)
      setAbierto(false)
      alRetirar?.(r.mensaje)
    } catch (err) {
      setError(err.message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <>
      <button type="button" onClick={() => { setError(''); setAbierto(true) }}
        className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-riesgo-critico/50 px-3 text-nota font-bold text-riesgo-critico-texto hover:bg-riesgo-critico-fondo ${className}`}>
        <Icono nombre="bloquear" tam={18} /> Retirar autoridad
      </button>
      <Confirmar
        abierto={abierto}
        icono="bloquear"
        tono="peligro"
        titulo={`¿Retirar el permiso de autoridad a ${persona.nombre}?`}
        textoConfirmar="Sí, retirar"
        textoCancelar="Cancelar"
        enviando={enviando}
        onConfirmar={confirmar}
        onCancelar={() => setAbierto(false)}
      >
        <p>Dejará de poder publicar alertas y atender reportes desde este momento. Su cuenta sigue activa como ciudadano.</p>
        <p>Las alertas que ya publicó se conservan. Si fue un error, puedes volver a aprobarla desde «Autoridades → Retiradas».</p>
        <Aviso tipo="error">{error}</Aviso>
      </Confirmar>
    </>
  )
}
