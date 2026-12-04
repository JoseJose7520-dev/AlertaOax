import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { useApi } from '../../hooks/useApi.js'
import { api } from '../../services/api.js'
import { ICONO_TIPO, NIVELES, ORDEN_NIVELES, TIPOS_ALERTA, fechaCorta } from '../../utils/catalogos.js'
import { EscalaNivel } from '../../components/TarjetaAlerta.jsx'
import Aviso from '../../components/Aviso.jsx'
import Cargando from '../../components/Cargando.jsx'
import { TarjetaActivarAvisos } from '../../components/AvisosPush.jsx'
import Confirmar from '../../components/Confirmar.jsx'
import Icono from '../../components/Icono.jsx'
import SelectorMunicipio from '../../components/SelectorMunicipio.jsx'

/** La alerta debe durar al menos esto (el servidor aplica la misma regla). */
const MIN_MINUTOS = 30

/** Valor para <input type="datetime-local"> en hora local, N horas desde ahora. */
function enHoras(horas) {
  const d = new Date(Date.now() + horas * 3600e3)
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

/** Fecha ISO del servidor → valor para <input type="datetime-local"> en hora local. */
function aLocal(iso) {
  const d = new Date(iso)
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

const CAMBIO_NIVEL = { critico: 4, alto: 3, medio: 2, vigilancia: 1 }

/**
 * Formulario de alerta. En /autoridad/alertas/:id/editar sirve para EDITAR una alerta vigente
 * (bajar o subir el nivel, corregir indicaciones, cambiar el municipio de la misma región o la vigencia).
 */
export default function PublicarAlerta() {
  const { id } = useParams()
  const editando = Boolean(id)
  const navegar = useNavigate()
  const original = useApi(editando ? `/alerts/${id}` : null)
  const { usuario: sesion } = useAuth()
  // La región se toma fresca del servidor: si el administrador la acaba de cambiar, se ve al instante
  const yo = useApi('/auth/me')
  const usuario = yo.datos?.usuario ?? sesion
  const esAdmin = usuario.rol === 'administrador'
  const inicial = { tipo: 'huracan', nivel: 'alto', municipio: '', titulo: '', descripcion: '', vigenteHasta: enHoras(12) }
  // Municipios que puede elegir: la autoridad, solo los de su región; el administrador, los de todo Oaxaca
  const catalogo = useApi('/regions/municipios')
  const municipios = useMemo(() => {
    const todos = catalogo.datos?.municipios ?? {}
    // Solo los municipios de la región de la cuenta (autoridad y administrador); un administrador sin región, todos
    if (esAdmin && !usuario.region) return todos
    return usuario.region && todos[usuario.region] ? { [usuario.region]: todos[usuario.region] } : {}
  }, [catalogo.datos, esAdmin, usuario.region])
  const regionDe = (m) => Object.keys(municipios).find((r) => municipios[r].includes(m)) ?? null
  const [form, setForm] = useState(inicial)
  // Al editar: el formulario arranca con los datos actuales de la alerta
  const previa = original.datos?.alerta
  useEffect(() => {
    if (previa) {
      setForm({ tipo: previa.tipo, nivel: previa.nivel, municipio: previa.municipio ?? '', titulo: previa.titulo, descripcion: previa.descripcion, vigenteHasta: aLocal(previa.vigente_hasta) })
    }
  }, [previa])
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [resultado, setResultado] = useState(null)
  const [confirmando, setConfirmando] = useState(false)

  const cambiar = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }))
  const n = NIVELES[form.nivel]

  // Paso 1: revisar el formulario y pedir confirmación (la alerta llega a toda la región y no se puede deshacer)
  function revisar(e) {
    e.preventDefault()
    setError('')
    if (!regionDe(form.municipio)) return setError(usuario.region ? `Elige el municipio afectado (de la región ${usuario.region}).` : 'Elige el municipio afectado.')
    if (form.titulo.trim().length < 5) return setError('Escribe un título de al menos 5 caracteres.')
    if (form.descripcion.trim().length < 10) return setError('Escribe las indicaciones para la población (al menos 10 caracteres).')
    if (!form.vigenteHasta || new Date(form.vigenteHasta) <= new Date()) return setError('La vigencia debe ser una fecha futura.')
    // Una alerta que vence a los pocos minutos desaparece antes de que la población la vea (revisión Equipo 1, punto 9)
    if (new Date(form.vigenteHasta).getTime() < Date.now() + MIN_MINUTOS * 60e3) {
      return setError(`La alerta debe estar vigente al menos ${MIN_MINUTOS} minutos. Revisa la fecha y la hora (a. m. / p. m.).`)
    }
    setConfirmando(true)
  }

  // Paso 2: publicar (o guardar los cambios) de verdad
  async function publicar() {
    setEnviando(true)
    try {
      const cuerpo = { ...form, vigenteHasta: new Date(form.vigenteHasta).toISOString() }
      const r = editando ? await api.patch(`/alerts/${id}`, cuerpo) : await api.post('/alerts/publish', cuerpo)
      setResultado(r)
      if (!editando) setForm(inicial)
    } catch (err) {
      setError(err.message)
    } finally {
      setEnviando(false)
      setConfirmando(false)
    }
  }

  if (resultado) {
    return (
      <section className="flex max-w-xl flex-col items-start gap-4">
        <span className="flex size-18 items-center justify-center rounded-full bg-riesgo-bajo-fondo text-ok-texto ring-8 ring-riesgo-bajo-fondo/50">
          <Icono nombre="ok" tam={40} peso="fill" />
        </span>
        <h1 className="text-titular font-bold">{editando ? 'Alerta actualizada' : 'Alerta publicada'}</h1>
        <p className="text-tinta-suave">{resultado.mensaje}</p>
        <div className="flex flex-wrap gap-2">
          {editando
            ? <button type="button" onClick={() => navegar('/autoridad')} className="btn-principal">Publicar una nueva</button>
            : <button type="button" onClick={() => setResultado(null)} className="btn-principal">Publicar otra</button>}
          <Link to="/autoridad/alertas" className="btn-neutro min-h-13">Ver mis alertas</Link>
        </div>
      </section>
    )
  }

  if (editando && original.cargando) return <Cargando />
  if (editando && (original.error || (previa && !previa.vigente))) {
    return (
      <section className="flex max-w-xl flex-col items-start gap-4">
        <Aviso tipo="error">{original.error || 'Esta alerta ya terminó y no se puede editar. Si el riesgo volvió, publica una nueva.'}</Aviso>
        <Link to="/autoridad/alertas" className="btn-neutro min-h-13">Volver a alertas</Link>
      </section>
    )
  }
  const bajaNivel = editando && previa && CAMBIO_NIVEL[form.nivel] < CAMBIO_NIVEL[previa.nivel]
  const subeNivel = editando && previa && CAMBIO_NIVEL[form.nivel] > CAMBIO_NIVEL[previa.nivel]

  return (
    <div className="flex flex-wrap items-start gap-7">
      {!editando && <div className="w-full"><TarjetaActivarAvisos /></div>}
      <form onSubmit={revisar} className="tarjeta flex min-w-0 flex-[2_1_420px] flex-col gap-4.5 p-6" noValidate>
        <div className="flex items-start gap-3.5">
          <span className="icono-caja size-12 bg-acento-claro text-acento dark:text-acento-fuerte"><Icono nombre="megafono" tam={28} /></span>
          <div>
            <p className="rotulo text-tenue">{editando ? `Alerta #${id} · vigente` : 'Emisión oficial'}</p>
            <h1 className="text-titular font-bold">{editando ? 'Editar alerta' : 'Nueva alerta'}</h1>
          </div>
        </div>
        {editando && (
          <p className="rounded-xl bg-hundido p-3 text-nota text-tinta-suave">
            Cambia lo que haga falta: si el riesgo bajó, baja el nivel; si ya pasó del todo, mejor usa «Terminar» en la lista de alertas.
            Al guardar, la alerta se vuelve a enviar a toda la región con sus datos nuevos, igual que una alerta recién publicada.
          </p>
        )}

        <div className="flex flex-wrap gap-4">
          <label className="etiqueta flex-[1_1_200px]">
            Tipo de fenómeno
            <select className="campo font-normal" value={form.tipo} onChange={cambiar('tipo')}>
              {Object.entries(TIPOS_ALERTA).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </label>
          <div className="flex-[1_1_260px]">
            <SelectorMunicipio municipios={municipios} valor={form.municipio}
              onCambio={(m) => { setForm((f) => ({ ...f, municipio: m })); setError('') }} />
            {usuario.region
              ? <p className="mt-1 text-nota text-tenue">Solo puedes publicar para municipios de la región de tu cuenta: <strong>{usuario.region}</strong>.{esAdmin && ' Cámbiala en Mi perfil o en Usuarios.'}</p>
              : esAdmin && <p className="mt-1 text-nota text-tenue">Tu cuenta no tiene región: puedes publicar en todo Oaxaca.</p>}
            {catalogo.error && <p className="mt-1 text-nota font-semibold text-riesgo-critico-texto">{catalogo.error}</p>}
          </div>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-texto font-bold">Nivel de riesgo</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[...ORDEN_NIVELES].map((clave) => {
              const nv = NIVELES[clave]
              const activo = form.nivel === clave
              return (
                <button
                  key={clave}
                  type="button"
                  aria-pressed={activo}
                  onClick={() => setForm((f) => ({ ...f, nivel: clave }))}
                  className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl border-2 font-bold transition ${activo ? `${nv.clases.solido} ${nv.clases.sobre} border-transparent shadow-md` : `${nv.clases.fondo} ${nv.clases.texto} border-transparent hover:border-current`}`}
                >
                  <span className="flex items-center gap-1.5"><span className={`size-2.5 rounded-full ${activo ? 'bg-current' : nv.clases.solido}`} aria-hidden="true" />{nv.nombre}</span>
                  <span className="text-mini font-semibold opacity-80">Alerta {nv.color}</span>
                </button>
              )
            })}
          </div>
        </fieldset>

        <label className="etiqueta">
          Título corto
          <input className="campo font-normal" maxLength={200} placeholder="Ej. Huracán en la Costa: lluvias intensas y viento fuerte" value={form.titulo} onChange={cambiar('titulo')} />
        </label>
        <label className="etiqueta">
          Indicaciones para la población
          <textarea className="campo min-h-28 py-3 font-normal" maxLength={2000} placeholder="Qué debe hacer la gente, en frases cortas." value={form.descripcion} onChange={cambiar('descripcion')} />
        </label>
        <label className="etiqueta max-w-80">
          Vigente hasta
          <input className="campo font-normal" type="datetime-local" min={enHoras(MIN_MINUTOS / 60)} max={enHoras(15 * 24)} value={form.vigenteHasta} onChange={cambiar('vigenteHasta')} />
          <span className="text-nota font-normal text-tenue">Mínimo {MIN_MINUTOS} minutos y máximo 15 días. Revisa que la hora sea a. m. o p. m.</span>
        </label>

        <Aviso tipo="error">{error}</Aviso>

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="btn-principal">{editando ? 'Revisar y guardar cambios' : 'Revisar y publicar'}</button>
          {editando && <Link to="/autoridad/alertas" className="btn-neutro min-h-13">Cancelar</Link>}
          <span className="text-nota text-tenue">{editando ? 'Se volverá a notificar' : 'Se notificará'} a todas las personas registradas en <strong>{regionDe(form.municipio) ?? usuario.region ?? 'la región del municipio'}</strong>{(form.nivel === 'critico' || form.nivel === 'alto') && <>, y por ser riesgo {form.nivel === 'critico' ? 'crítico' : 'alto'} también les llegará un aviso por correo</>}.</span>
        </div>
      </form>

      <aside className="flex min-w-0 flex-[1_1_300px] flex-col gap-2.5 lg:sticky lg:top-32" aria-label="Vista previa">
        <h2 className="rotulo flex items-center gap-2 text-tenue"><Icono nombre="ojo" tam={18} /> Así la verá la población</h2>
        <div className={`topografia relative flex flex-col gap-3 overflow-hidden rounded-3xl border-2 bg-superficie p-5 shadow-tarjeta ${n.clases.borde} ${form.nivel === 'critico' ? 'halo-critico' : ''}`}>
          <span className={`absolute inset-x-0 top-0 h-2 ${n.clases.solido}`} aria-hidden="true" />
          <span className={`mt-1 self-start rounded-full px-3 py-1 text-nota font-bold ${n.clases.fondo} ${n.clases.texto}`}>{n.texto}</span>
          <span className="flex items-start gap-3">
            <span className={`icono-caja size-12 ${n.clases.fondo} ${n.clases.texto}`}><Icono nombre={ICONO_TIPO[form.tipo]} tam={28} /></span>
            <span className="text-pantalla font-bold">{form.titulo || 'Título de la alerta'}</span>
          </span>
          <span className="text-texto leading-snug whitespace-pre-line text-tinta-suave">{form.descripcion || 'Indicaciones para la población.'}</span>
          <EscalaNivel nivel={form.nivel} />
          <span className="text-nota text-tenue">{TIPOS_ALERTA[form.tipo]} · {form.municipio ? `${form.municipio}, ` : ''}Región {regionDe(form.municipio) ?? usuario.region ?? 'la región del municipio'} · Vigente hasta {fechaCorta(form.vigenteHasta)}</span>
        </div>
      </aside>

      <Confirmar
        abierto={confirmando}
        titulo={editando
          ? (bajaNivel || subeNivel ? `¿${bajaNivel ? 'Bajar' : 'Subir'} la alerta a ${n.color} (riesgo ${n.nombre.toLowerCase()})?` : '¿Guardar los cambios de la alerta?')
          : `¿Publicar alerta ${n.color} (riesgo ${n.nombre.toLowerCase()})?`}
        textoConfirmar={editando ? 'Sí, guardar' : 'Sí, publicar'}
        claseConfirmar={`inline-flex min-h-13 items-center justify-center rounded-2xl px-5 text-subtitulo font-bold ${n.clases.sobre} ${n.clases.solido} disabled:opacity-60`}
        enviando={enviando}
        onConfirmar={publicar}
        onCancelar={() => setConfirmando(false)}
      >
        <p>
          {editando
            ? <>La alerta se volverá a enviar, con estos datos, a <strong className="text-tinta">todas las personas registradas en {regionDe(form.municipio) ?? previa?.region}</strong>, con notificación en su celular.</>
            : <>Se enviará a <strong className="text-tinta">todas las personas registradas en {regionDe(form.municipio) ?? usuario.region ?? 'la región del municipio'}</strong> y no se puede deshacer.</>}
        </p>
        {editando && previa && previa.nivel !== form.nivel && <p>Nivel: {NIVELES[previa.nivel]?.nombre} → <strong className="text-tinta">{n.nombre}</strong></p>}
        <p><strong className="text-tinta">{form.titulo}</strong></p>
        <p>{TIPOS_ALERTA[form.tipo]} · {form.municipio} · Vigente hasta {fechaCorta(form.vigenteHasta)}</p>
      </Confirmar>
    </div>
  )
}
