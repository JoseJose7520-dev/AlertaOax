import { useId, useMemo, useState } from 'react'
import Icono from './Icono.jsx'

// Sin acentos ni mayúsculas: «tehuantepec» encuentra «Santo Domingo Tehuantepec»
const normalizar = (s) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const MAX_OPCIONES = 80

/**
 * Campo para elegir un municipio: al abrirlo muestra la lista y filtra mientras se escribe.
 * `municipios`: { 'Cañada': ['Huautla de Jiménez', ...], ... }  (solo las regiones permitidas)
 */
export default function SelectorMunicipio({ municipios, valor, onCambio, etiqueta = 'Municipio afectado', error }) {
  const id = useId()
  const [texto, setTexto] = useState('')
  const [abierto, setAbierto] = useState(false)
  const [activo, setActivo] = useState(0)
  const variasRegiones = Object.keys(municipios).length > 1

  const todos = useMemo(
    () => Object.entries(municipios).flatMap(([region, lista]) => lista.map((nombre) => ({ nombre, region }))),
    [municipios],
  )
  const opciones = useMemo(() => {
    const palabras = normalizar(texto).split(/\s+/).filter(Boolean)
    return todos.filter((m) => palabras.every((p) => normalizar(`${m.nombre} ${m.region}`).includes(p)))
  }, [todos, texto])
  const visibles = opciones.slice(0, MAX_OPCIONES)

  function elegir(m) {
    onCambio(m.nombre)
    setTexto('')
    setAbierto(false)
  }

  function teclas(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAbierto(true); setActivo((i) => Math.min(i + 1, visibles.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActivo((i) => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter' && abierto) { e.preventDefault(); if (visibles[activo]) elegir(visibles[activo]) }
    else if (e.key === 'Escape') { setAbierto(false); setTexto('') }
  }

  const elegido = todos.find((m) => m.nombre === valor)
  return (
    <div className="etiqueta relative">
      <label htmlFor={id}>{etiqueta}</label>
      <div className="relative">
        <Icono nombre="ubicacion" tam={20} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-tenue" />
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={abierto}
          aria-controls={`${id}-lista`}
          aria-autocomplete="list"
          autoComplete="off"
          className={`campo w-full pl-11 font-normal ${error ? 'border-riesgo-critico' : ''}`}
          placeholder={todos.length ? 'Escribe el municipio o elígelo de la lista' : 'Cargando municipios…'}
          value={abierto ? texto : (elegido?.nombre ?? '')}
          onFocus={() => { setAbierto(true); setActivo(0) }}
          onClick={() => setAbierto(true)}
          onChange={(e) => { setTexto(e.target.value); setAbierto(true); setActivo(0) }}
          onKeyDown={teclas}
          onBlur={() => setTimeout(() => { setAbierto(false); setTexto('') }, 150)}
        />
      </div>
      {elegido && !abierto && <span className="text-nota font-normal text-tenue">Región {elegido.region}</span>}
      {error && <span className="text-nota font-semibold text-riesgo-critico-texto">{error}</span>}
      {abierto && (
        <ul id={`${id}-lista`} role="listbox" className="absolute top-full right-0 left-0 z-30 mt-1 max-h-72 overflow-y-auto rounded-xl border border-linea bg-superficie p-1 font-normal shadow-tarjeta">
          {visibles.map((m, i) => (
            <li key={`${m.region}-${m.nombre}`} role="option" aria-selected={valor === m.nombre}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => elegir(m)}
                onMouseEnter={() => setActivo(i)}
                className={`flex w-full items-baseline justify-between gap-3 rounded-lg px-3 py-2 text-left ${i === activo ? 'bg-acento-claro' : 'hover:bg-hundido'}`}
              >
                <span className="font-semibold">{m.nombre}</span>
                {variasRegiones && <span className="shrink-0 text-nota text-tenue">{m.region}</span>}
              </button>
            </li>
          ))}
          {opciones.length === 0 && <li className="px-3 py-2 text-nota text-tenue">No hay municipios con «{texto}».</li>}
          {opciones.length > MAX_OPCIONES && <li className="px-3 py-2 text-nota text-tenue">Hay {opciones.length - MAX_OPCIONES} más: escribe parte del nombre para encontrarlo.</li>}
        </ul>
      )}
    </div>
  )
}
