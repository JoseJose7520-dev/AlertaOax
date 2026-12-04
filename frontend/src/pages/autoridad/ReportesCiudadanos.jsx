import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useApi } from '../../hooks/useApi.js'
import { useAuth } from '../../context/AuthContext.jsx'
import { api, descargarArchivo } from '../../services/api.js'
import { ESTADOS_REPORTE, ICONO_TIPO, fechaCorta, nombreTipoReporte } from '../../utils/catalogos.js'
import { enlaceRuta } from '../../utils/geo.js'
import Aviso from '../../components/Aviso.jsx'
import Cargando from '../../components/Cargando.jsx'
import Confirmar from '../../components/Confirmar.jsx'
import Encabezado, { Filtros } from '../../components/Encabezado.jsx'
import Icono from '../../components/Icono.jsx'
import SeguimientoReporte from '../../components/SeguimientoReporte.jsx'

const FILTROS = [
  { valor: '', texto: 'Todos' },
  { valor: 'abiertos', texto: 'Abiertos' },
  { valor: 'recibido', texto: 'Recibidos' },
  { valor: 'en_atencion', texto: 'En atención' },
  { valor: 'atendido', texto: 'Atendidos' },
]

function Reporte({ reporte, alActualizar }) {
  const [nota, setNota] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const e = ESTADOS_REPORTE[reporte.estado]
  const siguiente = reporte.estado === 'recibido' ? 'en_atencion' : reporte.estado === 'en_atencion' ? 'atendido' : null
  // Para corregir un error: «Atendido» regresa a «En atención» y «En atención» regresa a «Recibido»
  const anterior = reporte.estado === 'atendido' ? 'en_atencion' : reporte.estado === 'en_atencion' ? 'recibido' : null
  const [regresando, setRegresando] = useState(false)
  const [borrando, setBorrando] = useState(false)

  async function eliminar() {
    setEnviando(true)
    setError('')
    try {
      const r = await api.borrar(`/reports/${reporte.id}`)
      setBorrando(false)
      alActualizar(r.mensaje)
    } catch (err) {
      setError(err.message)
      setEnviando(false)
    }
  }

  async function cambiar(estado) {
    setEnviando(true)
    setError('')
    try {
      await api.patch(`/reports/${reporte.id}/estado`, { estado, nota: nota.trim() || undefined })
      setNota('')
      setRegresando(false)
      alActualizar(estado === anterior
        ? `Reporte #${reporte.id} regresó a «${ESTADOS_REPORTE[estado].nombre}».`
        : `Reporte #${reporte.id} marcado como «${ESTADOS_REPORTE[estado].nombre}».`)
    } catch (err) {
      setError(err.message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <article className="tarjeta flex flex-col gap-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-3">
          <span className="icono-caja size-11 bg-acento-claro text-acento dark:text-acento-fuerte"><Icono nombre={ICONO_TIPO[reporte.tipo]} tam={24} /></span>
          <div className="flex flex-col gap-0.5">
            <h2 className="font-bold">{nombreTipoReporte(reporte.tipo, reporte.tipo_otro)} <span className="rotulo text-tenue">#{reporte.id}</span></h2>
            <span className="text-nota text-tenue">
              {reporte.ciudadano} · {fechaCorta(reporte.creado_en)}
              {reporte.telefono_ciudadano && (
                <> · <a href={`tel:${reporte.telefono_ciudadano}`} className="font-semibold">Llamar al {reporte.telefono_ciudadano}</a></>
              )}
            </span>
          </div>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-nota font-bold ${e.clases}`}>{e.nombre}</span>
      </div>
      <p className="text-tinta-suave">{reporte.descripcion}</p>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-hundido px-3 py-2 text-nota">
        <Icono nombre="ubicacion" tam={18} peso="fill" className="text-acento dark:text-acento-fuerte" />
        <span><strong>Lugar:</strong> {reporte.referencia ?? 'Sin referencia'}{reporte.municipio ? ` · ${reporte.municipio}` : ''}</span>
        {reporte.latitud !== null && (
          <a href={enlaceRuta(reporte)} target="_blank" rel="noreferrer" className="font-bold">Ver en el mapa →</a>
        )}
      </p>
      <SeguimientoReporte estado={reporte.estado} />
      {reporte.nota_autoridad && <p className="rounded-xl border-l-4 border-acento bg-acento-suave px-3 py-2 text-nota"><strong>Última nota:</strong> {reporte.nota_autoridad}</p>}
      {siguiente && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="etiqueta min-w-0 flex-[1_1_260px] text-nota">
            Nota para el ciudadano (opcional)
            <input className="campo min-h-11 font-normal" maxLength={500} placeholder="Ej. Brigada en camino" value={nota} onChange={(ev) => setNota(ev.target.value)} />
          </label>
          <button type="button" disabled={enviando} onClick={() => cambiar(siguiente)} className="btn-principal min-h-11 text-texto">
            <Icono nombre={siguiente === 'en_atencion' ? 'reloj' : 'ok'} tam={20} peso="fill" />
            {siguiente === 'en_atencion' ? 'Marcar en atención' : 'Marcar atendido'}
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {anterior ? (
          <button type="button" disabled={enviando} onClick={() => { setError(''); setRegresando(true) }}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-nota font-bold text-tenue hover:bg-hundido hover:text-tinta">
            <Icono nombre="regresar" tam={18} /> Regresar a «{ESTADOS_REPORTE[anterior].nombre}»
          </button>
        ) : <span />}
        <button type="button" disabled={enviando} onClick={() => { setError(''); setBorrando(true) }}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border-[1.5px] border-riesgo-critico/50 px-3 text-nota font-bold text-riesgo-critico-texto hover:bg-riesgo-critico-fondo">
          <Icono nombre="eliminar" tam={18} /> Eliminar
        </button>
      </div>
      <Aviso tipo="error">{error}</Aviso>
      {anterior && (
        <Confirmar
          abierto={regresando}
          titulo={`¿Regresar el reporte #${reporte.id} a «${ESTADOS_REPORTE[anterior].nombre}»?`}
          icono="regresar"
          textoConfirmar="Sí, regresar"
          textoCancelar="Cancelar"
          enviando={enviando}
          onConfirmar={() => cambiar(anterior)}
          onCancelar={() => setRegresando(false)}
        >
          <p>Úsalo si lo marcaste por error o si el problema volvió. El ciudadano verá el estado <strong>{ESTADOS_REPORTE[anterior].nombre}</strong> en «Mis reportes».</p>
          <label className="etiqueta text-nota">
            Nota para el ciudadano (opcional)
            <input className="campo min-h-11 font-normal" maxLength={500} placeholder="Ej. Lo marcamos por error; seguimos atendiendo"
              value={nota} onChange={(ev) => setNota(ev.target.value)} />
          </label>
          <Aviso tipo="error">{error}</Aviso>
        </Confirmar>
      )}
      <Confirmar
        abierto={borrando}
        icono="eliminar"
        tono="peligro"
        titulo={`¿Eliminar el reporte #${reporte.id}?`}
        textoConfirmar="Sí, eliminar"
        textoCancelar="Cancelar"
        enviando={enviando}
        onConfirmar={eliminar}
        onCancelar={() => setBorrando(false)}
      >
        <p>Úsalo para reportes falsos, de broma o repetidos. Se borra para siempre y el ciudadano ya no lo verá en «Mis reportes».</p>
        <Aviso tipo="error">{error}</Aviso>
      </Confirmar>
    </article>
  )
}

export default function ReportesCiudadanos() {
  const { usuario } = useAuth()
  // ?estado=abiertos (desde el resumen del administrador) abre la lista ya filtrada
  const [params] = useSearchParams()
  const [filtro, setFiltro] = useState(() => (FILTROS.some((f) => f.valor === params.get('estado')) ? params.get('estado') : ''))
  const [exito, setExito] = useState('')
  // Administrador: por defecto los de la región de su cuenta; puede ver los de las 8 regiones (?todas=1 desde el resumen)
  const esAdmin = usuario?.rol === 'administrador'
  const [todas, setTodas] = useState(() => params.get('todas') === '1' || (esAdmin && !usuario?.region))
  const consulta = new URLSearchParams()
  if (filtro) consulta.set('estado', filtro)
  if (esAdmin && todas) consulta.set('todas', '1')
  consulta.set('region', usuario?.region ?? '') // recarga si cambia la región de la cuenta
  const q = consulta.toString()
  const { datos, cargando, error, recargar } = useApi(`/reports?${q}`)
  const [descargando, setDescargando] = useState(false)
  const [errorCsv, setErrorCsv] = useState('')

  // AO-423: Protección Civil descarga los reportes (con el mismo filtro de estado) para darles seguimiento en Excel
  async function descargarCsv() {
    setDescargando(true); setErrorCsv('')
    try {
      const hoy = new Date().toLocaleDateString('en-CA') // AAAA-MM-DD
      await descargarArchivo(`/reports/export?${q}`, `reportes-alertaoax-${hoy}${filtro ? `-${filtro}` : ''}.csv`)
    } catch (err) {
      setErrorCsv(err.message)
    } finally {
      setDescargando(false)
    }
  }

  return (
    <section className="flex max-w-3xl flex-col gap-4">
      <Encabezado rotulo="Panel de autoridad" titulo="Reportes ciudadanos" icono="reporte">
        Incidentes que reportó la población {esAdmin && todas ? 'de las 8 regiones' : `de ${usuario?.region ? `la región ${usuario.region}` : 'tu región'}`}. Deja una nota para que sepan qué se está haciendo.
      </Encabezado>
      {esAdmin && usuario?.region && (
        <Filtros etiqueta="Qué reportes ver" valor={todas ? 'todas' : 'region'} onCambio={(v) => { setTodas(v === 'todas'); setExito('') }}
          opciones={[['region', `Mi región (${usuario.region})`], ['todas', 'Todo Oaxaca']]} />
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Filtros etiqueta="Filtrar por estado" valor={filtro} onCambio={(v) => { setFiltro(v); setExito('') }} opciones={FILTROS.map((f) => [f.valor, f.texto])} />
        <button type="button" onClick={descargarCsv} disabled={descargando || !datos?.reportes.length} className="btn-neutro min-h-11 text-texto"
          title={datos?.reportes.length ? 'Descarga los reportes de este filtro para abrirlos en Excel' : 'No hay reportes para descargar'}>
          <Icono nombre="descargar" tam={20} /> {descargando ? 'Descargando…' : 'Descargar CSV'}
        </button>
      </div>
      <Aviso tipo="error">{errorCsv}</Aviso>
      <Aviso tipo="exito">{exito}</Aviso>
      {cargando && <Cargando />}
      <Aviso tipo="error">{error}</Aviso>
      {datos?.reportes.length === 0 && <p className="text-tenue">No hay reportes con este filtro.</p>}
      {datos?.reportes.map((r) => <Reporte key={r.id} reporte={r} alActualizar={(m) => { setExito(m); recargar() }} />)}
    </section>
  )
}
