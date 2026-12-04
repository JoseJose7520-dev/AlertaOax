import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { useApi } from '../../hooks/useApi.js'
import { api } from '../../services/api.js'
import { ICONO_TIPO, NIVELES, TIPOS_ALERTA, fechaCorta, haceCuanto } from '../../utils/catalogos.js'
import Aviso from '../../components/Aviso.jsx'
import Cargando from '../../components/Cargando.jsx'
import Confirmar from '../../components/Confirmar.jsx'
import Encabezado, { Filtros } from '../../components/Encabezado.jsx'
import Icono from '../../components/Icono.jsx'
import InsigniaNivel from '../../components/InsigniaNivel.jsx'

function Dato({ etiqueta, valor, icono }) {
  return (
    <div className="tarjeta flex items-center gap-3 p-4">
      <span className="icono-caja size-11 bg-acento-claro text-acento dark:text-acento-fuerte"><Icono nombre={icono} tam={24} /></span>
      <span className="flex flex-col">
        <span className="text-pantalla font-bold leading-none">{valor}</span>
        <span className="text-nota text-tenue">{etiqueta}</span>
      </span>
    </div>
  )
}

/** Alerta publicada: franja de nivel, vigencia, personas notificadas, quién la publicó y botón Terminar. */
function TarjetaPublicada({ a, onTerminar, puedeTerminar, onEliminar, puedeEditar, otraRegion }) {
  const n = NIVELES[a.nivel] ?? NIVELES.vigilancia
  return (
    <li className={`tarjeta relative flex flex-col gap-3 overflow-hidden p-4 pl-5 md:flex-row md:items-center md:gap-4 ${a.vigente ? '' : 'opacity-75'}`}>
      <span className={`absolute inset-y-0 left-0 w-1.5 ${a.vigente ? n.clases.solido : 'bg-linea-fuerte'}`} aria-hidden="true" />
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className={`icono-caja size-11 shrink-0 ${n.clases.fondo} ${n.clases.texto}`}><Icono nombre={ICONO_TIPO[a.tipo] ?? 'alerta'} tam={24} /></span>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-2">
            <InsigniaNivel nivel={a.nivel} />
            {a.vigente
              ? <span className="inline-flex items-center gap-1 rounded-full bg-riesgo-bajo-fondo px-2 py-0.5 text-nota font-bold text-ok-texto"><span className="size-1.5 rounded-full bg-riesgo-bajo" aria-hidden="true" /> Vigente</span>
              : <span className="rounded-full bg-hundido px-2 py-0.5 text-nota font-bold text-tinta-suave">Terminada</span>}
            {a.actualizada_en && <span className="rounded-full bg-acento-claro px-2 py-0.5 text-nota font-bold text-acento dark:text-acento-fuerte">Actualizada {haceCuanto(a.actualizada_en)}</span>}
          </span>
          <span className="text-subtitulo font-bold">{a.titulo}</span>
          <span className="text-nota text-tenue">
            {TIPOS_ALERTA[a.tipo]} · {a.municipio ? `${a.municipio}, ` : ''}{a.region} · publicada {haceCuanto(a.emitida_en)} · {a.vigente ? `hasta ${fechaCorta(a.vigente_hasta)}` : `terminó ${fechaCorta(a.vigente_hasta)}`}
          </span>
          <span className="flex items-center gap-1.5 text-nota text-tinta-suave">
            <Icono nombre="escudo" tam={16} className="text-tenue" />
            {a.es_mia ? 'La publicaste tú' : <>Publicó <strong className="font-semibold">{a.autor}</strong> · {a.institucion}</>}
          </span>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 md:shrink-0 md:justify-end">
        <span className="flex items-center gap-1.5 text-nota text-tinta-suave" title="Personas notificadas">
          <Icono nombre="campana" tam={18} className="text-tenue" /> <strong className="text-texto">{a.notificados}</strong> notificadas
        </span>
        {onEliminar && (
          <button type="button" onClick={() => onEliminar(a)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-nota font-bold text-tenue hover:bg-riesgo-critico-fondo hover:text-riesgo-critico-texto" aria-label={`Eliminar la alerta ${a.titulo}`}>
            <Icono nombre="eliminar" tam={18} /> Eliminar
          </button>
        )}
        {otraRegion && <span className="text-nota text-tenue">De tu región anterior: la maneja el administrador.</span>}
        {puedeEditar && (
          <Link to={`/autoridad/alertas/${a.id}/editar`} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border-[1.5px] border-linea-fuerte px-3.5 text-nota font-bold text-tinta no-underline hover:bg-hundido" aria-label={`Editar la alerta ${a.titulo}`}>
            <Icono nombre="editar" tam={16} /> Editar
          </Link>
        )}
        {a.vigente && puedeTerminar && (
          <button type="button" onClick={() => onTerminar(a)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border-[1.5px] border-riesgo-critico/50 px-3.5 text-nota font-bold text-riesgo-critico-texto hover:bg-riesgo-critico-fondo">
            <Icono nombre="cerrar" tam={16} peso="bold" /> Terminar
          </button>
        )}
      </div>
    </li>
  )
}

export default function MisAlertas() {
  const { usuario } = useAuth()
  const esAdmin = usuario?.rol === 'administrador'
  // Se recarga sola cada minuto: así una alerta que ya venció no se queda marcada como «Vigente»
  const { datos, cargando, error, recargar } = useApi('/alerts/panel', { intervalo: 30_000 })
  const [ahora, setAhora] = useState(() => Date.now())
  useEffect(() => {
    const reloj = setInterval(() => setAhora(Date.now()), 30_000)
    return () => clearInterval(reloj)
  }, [])
  // «Mías»: las que publicó esta cuenta. «Todas»: las de todas las autoridades y del administrador en Oaxaca.
  // Desde el resumen del administrador llegan ?ambito=todas&filtro=vigentes&tipo=sismo&region=Costa
  const [params, setParams] = useSearchParams()
  const miRegion = usuario?.region ?? null
  // Administrador con región: por defecto ve las de su región; autoridad: las que publicó
  const [ambito, setAmbito] = useState(() => (params.get('ambito') === 'todas' ? 'todas' : esAdmin && miRegion ? 'region' : 'mias'))
  const [aviso, setAviso] = useState({ tipo: 'info', texto: '' })
  const [filtro, setFiltro] = useState(() => (['vigentes', 'terminadas', 'todas'].includes(params.get('filtro')) ? params.get('filtro') : 'todas'))
  const tipoUrl = params.get('tipo')
  const regionUrl = params.get('region')
  const quitarFiltroUrl = () => setParams({}, { replace: true })
  const [terminando, setTerminando] = useState(null)
  const [eliminando, setEliminando] = useState(null)
  const [enviando, setEnviando] = useState(false)

  async function terminar() {
    setEnviando(true)
    try {
      const r = await api.patch(`/alerts/${terminando.id}/finalizar`)
      setAviso({ tipo: 'exito', texto: r.mensaje })
      recargar()
    } catch (err) {
      setAviso({ tipo: 'error', texto: err.message })
    } finally {
      setEnviando(false); setTerminando(null)
    }
  }

  async function eliminar() {
    setEnviando(true)
    try {
      const r = await api.borrar(`/alerts/${eliminando.id}`)
      setAviso({ tipo: 'exito', texto: r.mensaje })
      recargar()
    } catch (err) {
      setAviso({ tipo: 'error', texto: err.message })
    } finally {
      setEnviando(false); setEliminando(null)
    }
  }

  const todas = (datos?.alertas ?? []).map((a) => ({ ...a, vigente: a.vigente && new Date(a.vigente_hasta).getTime() > ahora }))
  const alertas = (ambito === 'mias' ? todas.filter((a) => a.es_mia) : ambito === 'region' ? todas.filter((a) => a.region === miRegion) : todas)
    .filter((a) => (!tipoUrl || a.tipo === tipoUrl) && (!regionUrl || a.region === regionUrl))
  const vigentes = alertas.filter((a) => a.vigente)
  const lista = filtro === 'vigentes' ? vigentes : filtro === 'terminadas' ? alertas.filter((a) => !a.vigente) : alertas
  const notificados = alertas.reduce((s, a) => s + Number(a.notificados || 0), 0)

  return (
    <section className="flex max-w-5xl flex-col gap-4">
      <Encabezado rotulo={esAdmin ? 'Administración' : 'Panel de autoridad'} titulo={esAdmin ? 'Alertas publicadas' : 'Alertas'} icono="lista"
        acciones={<Link to="/autoridad" className="btn-principal"><Icono nombre="megafono" tam={20} peso="fill" /> Nueva alerta</Link>}>
        {esAdmin
          ? 'Revisa las alertas que publican las autoridades de todo Oaxaca. Puedes editar las vigentes, y terminar o eliminar cualquiera que no corresponda.'
          : 'Las que publicaste y las que publicaron otras autoridades o el administrador en todo Oaxaca. Edita las tuyas si cambia el riesgo (por ejemplo, para bajar el nivel) o termínalas si ya pasó.'}
      </Encabezado>
      <Filtros etiqueta="Qué alertas ver" valor={ambito} onCambio={setAmbito}
        opciones={[['mias', 'Publicadas por mí'], ...(miRegion ? [['region', `Mi región (${miRegion})`]] : []), ['todas', 'Todas las de Oaxaca']]} />
      {datos && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
          <Dato etiqueta="Vigentes ahora" valor={vigentes.length} icono="sirena" />
          <Dato etiqueta="Publicadas en total" valor={alertas.length} icono="megafono" />
          <Dato etiqueta="Personas notificadas" valor={notificados} icono="campana" />
        </div>
      )}
      <Filtros etiqueta="Filtrar alertas" valor={filtro} onCambio={setFiltro}
        opciones={[['vigentes', `Vigentes (${vigentes.length})`], ['terminadas', 'Terminadas'], ['todas', 'Todas']]} />
      {(tipoUrl || regionUrl) && (
        <p className="flex flex-wrap items-center gap-2 text-nota">
          <span className="text-tenue">Mostrando solo:</span>
          <span className="rounded-full bg-acento-claro px-3 py-1 font-bold text-acento dark:text-acento-fuerte">
            {[tipoUrl && (TIPOS_ALERTA[tipoUrl] ?? tipoUrl), regionUrl].filter(Boolean).join(' · ')}
          </span>
          <button type="button" onClick={quitarFiltroUrl} className="inline-flex min-h-10 items-center gap-1 rounded-xl px-2 font-bold text-tenue hover:bg-hundido hover:text-tinta">
            <Icono nombre="cerrar" tam={16} /> Quitar filtro
          </button>
        </p>
      )}
      <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>
      {cargando && <Cargando />}
      <Aviso tipo="error">{error}</Aviso>
      {datos && lista.length === 0 && (
        <p className="tarjeta p-5 text-tenue">{alertas.length === 0 ? (ambito === 'mias' ? 'Aún no has publicado alertas.' : 'Todavía no hay alertas publicadas.') : 'No hay alertas con este filtro.'}</p>
      )}
      {lista.length > 0 && (
        <ul className="flex flex-col gap-2.5">
          {lista.map((a) => {
            // La autoridad solo maneja las alertas de la región donde trabaja ahora; las de una región anterior las ve el administrador
            const deMiRegion = !miRegion || a.region === miRegion
            return (
              <TarjetaPublicada key={a.id} a={a} onTerminar={setTerminando} onEliminar={esAdmin ? setEliminando : null}
                puedeTerminar={esAdmin || (a.es_mia && deMiRegion)}
                puedeEditar={a.vigente && (esAdmin ? deMiRegion : a.es_mia && deMiRegion)}
                otraRegion={!esAdmin && a.es_mia && a.vigente && !deMiRegion} />
            )
          })}
        </ul>
      )}
      <Confirmar
        abierto={terminando !== null}
        icono="cerrar"
        tono="peligro"
        titulo="¿Terminar esta alerta?"
        textoConfirmar="Sí, terminar"
        textoCancelar="Cancelar"
        enviando={enviando}
        onConfirmar={terminar}
        onCancelar={() => setTerminando(null)}
      >
        {terminando && (
          <>
            <p><strong className="text-tinta">{terminando.titulo}</strong> · {terminando.municipio ? `${terminando.municipio}, ` : ''}{terminando.region}</p>
            <p>Dejará de mostrarse a la población de inmediato. Hazlo solo si el riesgo ya pasó.</p>
          </>
        )}
      </Confirmar>
      <Confirmar
        abierto={eliminando !== null}
        icono="eliminar"
        tono="peligro"
        titulo="¿Eliminar esta alerta?"
        textoConfirmar="Sí, eliminar"
        textoCancelar="Cancelar"
        enviando={enviando}
        onConfirmar={eliminar}
        onCancelar={() => setEliminando(null)}
      >
        {eliminando && (
          <>
            <p><strong className="text-tinta">{eliminando.titulo}</strong> · {eliminando.municipio ? `${eliminando.municipio}, ` : ''}{eliminando.region}</p>
            <p>Se borra para siempre junto con sus avisos. Úsalo solo para alertas falsas o publicadas por error; si el riesgo ya pasó, mejor «Terminar».</p>
          </>
        )}
      </Confirmar>
    </section>
  )
}
