import { useEffect, useMemo, useState } from 'react'
import { Circle, CircleMarker, MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import { Link, useSearchParams } from 'react-router-dom'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useAuth } from '../context/AuthContext.jsx'
import { useRegionActiva } from '../hooks/useRegionActiva.js'
import { useApi } from '../hooks/useApi.js'
import { NIVELES, ORDEN_NIVELES, TIPOS_ALERTA, fechaCorta } from '../utils/catalogos.js'
import { CENTRO_OAXACA, CENTRO_REGION, distanciaKm, enlaceRuta, obtenerUbicacion, textoDistancia } from '../utils/geo.js'
import Aviso from '../components/Aviso.jsx'
import Cargando from '../components/Cargando.jsx'
import Icono from '../components/Icono.jsx'
import InsigniaNivel from '../components/InsigniaNivel.jsx'

// Ícono de albergue (casita) con el color de la marca; resaltado cuando está seleccionado.
const iconoAlbergue = (activo) =>
  L.divIcon({
    className: '',
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    html: `<span style="display:flex;width:40px;height:40px;align-items:center;justify-content:center;border-radius:12px;border:3px solid #fff;box-shadow:0 4px 12px rgba(11,17,32,.35);background:${activo ? 'linear-gradient(135deg,#2563EB,#0891B2)' : '#fff'};color:${activo ? '#fff' : '#2563EB'}"><svg width="20" height="20" viewBox="0 0 256 256" fill="currentColor"><path d="M216 120v96h-56v-56a8 8 0 0 0-8-8h-48a8 8 0 0 0-8 8v56H40v-96a8 8 0 0 1 2.34-5.66l80-80a8 8 0 0 1 11.32 0l80 80A8 8 0 0 1 216 120Z" opacity=".25"/><path d="M219.31 108.68l-80-80a16 16 0 0 0-22.62 0l-80 80A15.87 15.87 0 0 0 32 120v96a8 8 0 0 0 8 8h64a8 8 0 0 0 8-8v-56h32v56a8 8 0 0 0 8 8h64a8 8 0 0 0 8-8v-96a15.87 15.87 0 0 0-4.69-11.32ZM208 208h-48v-56a8 8 0 0 0-8-8h-48a8 8 0 0 0-8 8v56H48v-88l80-80 80 80Z"/></svg></span>`,
  })

// Teléfono de la Coordinación Estatal de Protección Civil y Gestión de Riesgos (CEPCyGR)
const TEL_PROTECCION_CIVIL = '9516890799'

/** Estado del albergue según lugares libres: siempre con texto, no solo color. */
function estadoAlbergue(a) {
  // Refugio oficial sin cupo en vivo: solo se abre en emergencias, así que no se anuncia como «abierto»
  if (a.capacidad == null) return { texto: 'REFUGIO TEMPORAL', clases: 'bg-acento-claro text-acento dark:text-acento-fuerte', barra: 'bg-acento', borde: 'border-l-acento' }
  if (a.libres <= 0) return { texto: 'ALBERGUE LLENO', clases: 'bg-riesgo-critico text-white', barra: 'bg-riesgo-critico', borde: 'border-l-riesgo-critico' }
  if (a.libres / a.capacidad < 0.2) return { texto: 'CASI LLENO', clases: 'bg-riesgo-alto text-abisal', barra: 'bg-riesgo-alto', borde: 'border-l-riesgo-alto' }
  return { texto: 'ALBERGUE ABIERTO', clases: 'bg-riesgo-bajo text-abisal', barra: 'bg-riesgo-bajo', borde: 'border-l-riesgo-bajo' }
}

/** Tarjeta de albergue: estado, ocupación, distancia y «Cómo llegar». */
function TarjetaAlbergue({ a, activo, masCercano, mostrarRegion, onElegir }) {
  const e = estadoAlbergue(a)
  const sinCupo = a.capacidad == null // Protección Civil no publicó el cupo
  const ocupado = sinCupo ? 0 : Math.round((1 - Math.max(a.libres, 0) / a.capacidad) * 100)
  return (
    <article
      id={`albergue-${a.id}`}
      className={`tarjeta flex scroll-mt-32 flex-col gap-3 border-l-4 p-4 transition ${e.borde} ${activo ? 'ring-2 ring-acento' : ''}`}
      aria-current={activo ? 'true' : undefined}
    >
      <button type="button" onClick={onElegir} className="flex items-start gap-3 text-left" aria-label={`Ver ${a.nombre} en el mapa`}>
        <span className="icono-caja size-11 shrink-0 bg-acento-claro text-acento dark:text-acento-fuerte"><Icono nombre="casa" tam={24} peso={activo ? 'fill' : 'duotone'} /></span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded-md px-2 py-0.5 text-mini font-bold ${e.clases}`}>{e.texto}</span>
            {a.es_ejemplo && <span className="rounded-md bg-riesgo-medio-fondo px-2 py-0.5 text-mini font-bold text-riesgo-medio-texto">Dato de ejemplo</span>}
            {masCercano && <span className="rotulo text-ok-texto">El más cercano</span>}
          </span>
          <span className="text-subtitulo font-bold leading-snug">{a.nombre}</span>
          <span className="text-nota text-tenue">{a.direccion}{mostrarRegion ? ` · ${a.region}` : ''}</span>
        </span>
        {!sinCupo && (
          <span className="flex shrink-0 flex-col items-end">
            <span className={`text-pantalla font-bold ${a.libres > 0 ? 'text-ok-texto' : 'text-riesgo-critico-texto'}`}>{Math.max(a.libres, 0)}</span>
            <span className="rotulo text-tenue">libres</span>
          </span>
        )}
      </button>
      {sinCupo ? (
        <p className="text-nota text-tenue">Cupo no reportado por Protección Civil{a.km !== undefined && ` · a ${textoDistancia(a.km)}`}</p>
      ) : (
      <div className="flex flex-col gap-1.5">
        <div className="flex justify-between gap-2 text-nota">
          <span className="text-tenue">Ocupación {ocupado}%{a.km !== undefined && ` · a ${textoDistancia(a.km)}`}</span>
          <strong>{a.capacidad - Math.max(a.libres, 0)} / {a.capacidad}</strong>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-hundido" role="progressbar" aria-valuenow={ocupado} aria-valuemin={0} aria-valuemax={100} aria-label={`Ocupación de ${a.nombre}`}>
          <div className={`h-full rounded-full ${e.barra}`} style={{ width: `${ocupado}%` }} />
        </div>
      </div>
      )}
      <div className="flex flex-wrap gap-2">
        <a href={enlaceRuta(a)} target="_blank" rel="noreferrer" className={`${sinCupo || a.libres > 0 ? 'btn-principal' : 'btn-neutro'} min-h-11 flex-1 text-texto`}>
          <Icono nombre="navegar" tam={20} peso="fill" /> Cómo llegar
        </a>
        {a.telefono && (
          <a href={`tel:${a.telefono}`} className="btn-neutro min-h-11 text-texto" aria-label={`Llamar a ${a.nombre}`}><Icono nombre="telefono" tam={20} /></a>
        )}
      </div>
      {!a.es_ejemplo && (
        <div className="flex items-start gap-2 rounded-xl bg-riesgo-medio-fondo p-3 text-nota text-riesgo-medio-texto" role="note">
          <Icono nombre="alerta" tam={20} peso="fill" className="mt-0.5" />
          <p>
            <strong>No siempre está abierto.</strong> Protección Civil lo habilita solo durante una emergencia.
            Antes de ir, llama al <a href="tel:911" className="font-bold underline">911</a> o a Protección Civil
            {' '}(<a href={`tel:${TEL_PROTECCION_CIVIL}`} className="font-bold underline">951 689 0799</a>) para confirmar que esté funcionando.
          </p>
        </div>
      )}
      {a.nota && <p className="text-nota text-tinta-suave">{a.nota}</p>}
      {a.fuente && <p className="text-mini text-tenue">Fuente: {a.fuente}</p>}
      {!sinCupo && a.libres <= 0 && <p className="text-nota font-semibold text-riesgo-critico-texto">Sin lugares: busca otro albergue cercano.</p>}
    </article>
  )
}

function MoverMapa({ centro, zoom, limites }) {
  const mapa = useMap()
  useEffect(() => {
    if (limites) mapa.fitBounds(limites, { padding: [48, 48], maxZoom: 15 })
    else mapa.setView(centro, zoom)
  }, [mapa, centro, zoom, limites])
  return null
}

// ---------- Riesgo por distancia ----------
// Cada zona se dibuja en anillos: el centro tiene el nivel de la zona; hasta 2 veces su radio, un nivel menos;
// hasta 3 veces, otro nivel menos; fuera de los anillos, el resto de la región queda en riesgo «muy bajo».
const ANILLOS = [1, 2, 3]
const MUY_BAJO = { nombre: 'Muy bajo', hex: '#64748B' }
const nivelBajado = (nivel, pasos) => ORDEN_NIVELES[Math.max(ORDEN_NIVELES.indexOf(nivel) - pasos, 0)]
const infoNivel = (clave) => (clave === 'muy_bajo' ? MUY_BAJO : NIVELES[clave] ?? NIVELES.vigilancia)

/** Nivel de riesgo en un punto según la distancia a cada zona, y la zona más cercana con sus kilómetros. */
function riesgoEnPunto(punto, zonas) {
  let nivel = 'muy_bajo'
  let cercana = null
  for (const z of zonas) {
    const km = distanciaKm(punto, z)
    if (!cercana || km < cercana.km) cercana = { zona: z, km }
    const anillo = ANILLOS.findIndex((m) => km <= (z.radio_m / 1000) * m)
    if (anillo === -1) continue
    const aqui = nivelBajado(z.nivel, anillo)
    if (nivel === 'muy_bajo' || ORDEN_NIVELES.indexOf(aqui) > ORDEN_NIVELES.indexOf(nivel)) nivel = aqui
  }
  return { nivel, cercana }
}

/** Al tocar un punto del mapa se mide su distancia a la zona de riesgo más cercana. */
function MedirAlTocar({ onPunto }) {
  useMapEvents({ click: (e) => onPunto({ latitud: e.latlng.lat, longitud: e.latlng.lng }) })
  return null
}

/** Texto: «Riesgo alto aquí · a 1.8 km del centro de Río Atoyac (riesgo crítico)». */
function ResumenRiesgo({ titulo, r }) {
  const n = infoNivel(r.nivel)
  return (
    <span className="flex flex-col gap-0.5">
      <strong>{titulo}: riesgo {n.nombre.toLowerCase()}</strong>
      {r.cercana && (
        <span>A {textoDistancia(r.cercana.km)} del centro de «{r.cercana.zona.nombre}» (riesgo {infoNivel(r.cercana.zona.nivel).nombre.toLowerCase()}, radio {textoDistancia(r.cercana.zona.radio_m / 1000)})</span>
      )}
    </span>
  )
}

// ---------- Zona de afectación de las alertas activas ----------
// Anillos alrededor del epicentro (cabecera del municipio): rojo = peligro mayor, naranja = moderado,
// verde = menor; el borde blanco marca toda la zona afectada. Los radios (km) los calcula el servidor.
const ANILLOS_ALERTA = [
  { clave: 'zonaAfectada', nombre: 'verde (peligro menor)', color: '#16A34A', borde: '#FFFFFF', relleno: 0.14, grosor: 3 },
  { clave: 'naranja', nombre: 'naranja (peligro moderado)', color: '#EA580C', borde: '#EA580C', relleno: 0.22, grosor: 2 },
  { clave: 'rojo', nombre: 'roja (peligro mayor)', color: '#DC2626', borde: '#DC2626', relleno: 0.32, grosor: 2 },
]

const iconoEpicentro = (activo) =>
  L.divIcon({
    className: '',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    html: `<span style="display:flex;width:34px;height:34px;align-items:center;justify-content:center;border-radius:999px;border:3px solid #fff;background:#DC2626;color:#fff;box-shadow:0 0 0 ${activo ? 8 : 4}px rgba(220,38,38,.35),0 4px 12px rgba(0,0,0,.4);font:700 18px/1 system-ui">!</span>`,
  })

/** En qué anillo de alguna alerta cae un punto (el más peligroso), con la distancia al epicentro. */
function zonaDeAlertaEn(punto, alertas) {
  let mejor = null
  for (const a of alertas) {
    const km = distanciaKm(punto, a.epicentro)
    const anillo = km <= a.radios.rojo ? 0 : km <= a.radios.naranja ? 1 : km <= a.radios.zonaAfectada ? 2 : -1
    if (anillo === -1) continue
    if (!mejor || anillo < mejor.anillo) mejor = { alerta: a, km, anillo }
  }
  return mejor
}
const NOMBRE_ANILLO = ['roja (peligro mayor)', 'naranja (peligro moderado)', 'verde (peligro menor)']

/** Encuadre del mapa para ver toda la zona afectada de una alerta. */
function limitesDeAlerta(a) {
  const r = a.radios.zonaAfectada
  const dLat = r / 111
  const dLon = r / (111 * Math.cos((a.epicentro.latitud * Math.PI) / 180))
  return [[a.epicentro.latitud - dLat, a.epicentro.longitud - dLon], [a.epicentro.latitud + dLat, a.epicentro.longitud + dLon]]
}

/** Tarjeta de una alerta activa en el mapa: nivel, lugar, vigencia y radios de su zona. */
const ZONA_TEXTO = {
  fuera: { texto: 'Fuera de la zona afectada', clase: 'text-ok-texto' },
  verde: { texto: 'En zona verde (peligro menor)', clase: 'text-ok-texto' },
  naranja: { texto: 'En zona naranja (peligro moderado)', clase: 'text-riesgo-alto-texto' },
  roja: { texto: 'En zona roja (peligro mayor)', clase: 'text-riesgo-critico-texto' },
}

function TarjetaAlertaMapa({ a, activa, onVer, enlace, refugios, onRefugios, onVerRefugio }) {
  return (
    <article id={`alerta-mapa-${a.id}`} className={`tarjeta flex scroll-mt-32 flex-col gap-2 border-l-4 border-l-riesgo-critico p-4 ${activa ? 'ring-2 ring-riesgo-critico' : ''}`}>
      <span className="flex flex-wrap items-center gap-2"><InsigniaNivel nivel={a.nivel} /><span className="text-nota text-tenue">{TIPOS_ALERTA[a.tipo] ?? a.tipo}</span></span>
      <h3 className="text-subtitulo font-bold leading-snug">{a.titulo}</h3>
      <p className="text-nota text-tinta-suave">
        <Icono nombre="ubicacion" tam={15} className="inline align-[-2px]" /> {a.municipio ? `${a.municipio}, ` : ''}{a.region} · vigente hasta {fechaCorta(a.vigente_hasta)}
      </p>
      <ul className="flex flex-wrap gap-1.5 text-mini font-bold">
        <li className="rounded-full px-2 py-0.5 text-white" style={{ background: '#DC2626' }}>Roja: hasta {a.radios.rojo} km</li>
        <li className="rounded-full px-2 py-0.5 text-white" style={{ background: '#EA580C' }}>Naranja: hasta {a.radios.naranja} km</li>
        <li className="rounded-full px-2 py-0.5 text-white" style={{ background: '#16A34A' }}>Zona afectada: {a.radios.zonaAfectada} km</li>
      </ul>
      {a.epicentro?.aproximado && <p className="text-mini text-tenue">Alerta sin municipio: se ubica en el centro de la región.</p>}
      <button type="button" onClick={onRefugios} disabled={refugios?.cargando} className="btn-principal min-h-12 text-texto">
        <Icono nombre="navegar" tam={20} peso="fill" /> {refugios?.cargando ? 'Buscando refugios…' : 'Cómo llegar al refugio más cercano'}
      </button>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onVer} className="btn-neutro min-h-10 text-nota"><Icono nombre="mira" tam={18} /> Ver zona en el mapa</button>
        {enlace && <Link to={enlace} className="btn-neutro min-h-10 text-nota">Ver indicaciones</Link>}
      </div>
      {refugios?.error && <p className="text-nota font-semibold text-riesgo-critico-texto">{refugios.error}</p>}
      {refugios?.opciones && (
        <div className="flex flex-col gap-2 rounded-2xl bg-hundido p-3">
          <p className="text-nota font-bold">
            {refugios.opciones.length
              ? `${refugios.opciones.length === 1 ? 'Refugio más cercano' : `Los ${refugios.opciones.length} refugios más cercanos`} ${refugios.desdeTi ? 'a ti' : 'a la zona'}, fuera de la zona roja:`
              : 'No hay refugios registrados fuera de la zona roja en esta región. Llama al 911.'}
          </p>
          {!refugios.desdeTi && <p className="text-mini text-tenue">No pudimos usar tu ubicación; se ordenaron desde el epicentro. Activa la ubicación para ver tu distancia.</p>}
          <ol className="flex flex-col gap-2">
            {refugios.opciones.map((r, i) => (
              <li key={r.id} className="flex flex-col gap-1.5 rounded-xl border border-linea bg-superficie p-3">
                <span className="flex items-baseline justify-between gap-2">
                  <strong className="leading-snug">{i + 1}. {r.nombre}</strong>
                  {refugios.desdeTi && <span className="shrink-0 text-nota font-bold">{textoDistancia(r.km)}</span>}
                </span>
                <span className="text-nota text-tenue">{r.direccion}</span>
                <span className={`text-nota font-semibold ${ZONA_TEXTO[r.zona].clase}`}>{ZONA_TEXTO[r.zona].texto} · a {textoDistancia(r.kmEpicentro)} del epicentro</span>
                <span className="flex flex-wrap gap-2">
                  <a href={enlaceRuta(r)} target="_blank" rel="noreferrer" className="btn-principal min-h-10 flex-1 text-nota"><Icono nombre="navegar" tam={18} peso="fill" /> Cómo llegar</a>
                  <button type="button" onClick={() => onVerRefugio(r.id)} className="btn-neutro min-h-10 text-nota">Ver en el mapa</button>
                </span>
              </li>
            ))}
          </ol>
          <p className="text-mini text-tenue">Los refugios solo abren en una emergencia: antes de ir, llama al <a href="tel:911" className="font-bold">911</a> para confirmar cuál está funcionando.</p>
        </div>
      )}
    </article>
  )
}

/** Leyenda fija: el nivel de cada zona se explica con texto, no solo con color. */
function Leyenda() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-nota" aria-label="Leyenda del mapa">
      {[...ORDEN_NIVELES].reverse().map((clave) => (
        <li key={clave} className="flex items-center gap-1.5">
          <span className="size-3.5 rounded-full border-2 border-dashed" style={{ borderColor: NIVELES[clave].hex, background: `${NIVELES[clave].hex}33` }} aria-hidden="true" />
          Riesgo {NIVELES[clave].nombre.toLowerCase()}
        </li>
      ))}
      <li className="flex items-center gap-1.5">
        <span className="size-3.5 rounded-full border-2 border-dashed" style={{ borderColor: MUY_BAJO.hex }} aria-hidden="true" />
        Fuera de los anillos: muy bajo
      </li>
      <li className="flex items-center gap-1.5">
        <span className="flex size-4.5 items-center justify-center rounded bg-acento text-white" aria-hidden="true"><Icono nombre="casa" tam={12} peso="fill" /></span>
        Albergue
      </li>
      <li className="flex items-center gap-1.5">
        <span className="flex size-4 items-center justify-center rounded-full border-2 border-white bg-riesgo-critico text-[9px] font-bold text-white" aria-hidden="true">!</span>
        Epicentro de alerta: zona roja, naranja y verde; el borde blanco es toda la zona afectada
      </li>
      <li className="basis-full text-tenue">
        Cada zona baja un nivel de riesgo cada vez que te alejas un radio más (hasta 3 radios). Toca cualquier punto del mapa para medir los kilómetros a la zona más cercana.
      </li>
    </ul>
  )
}

function Chip({ activo, onClick, icono, children }) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      className={`chip min-h-11 shrink-0 text-texto ${activo ? 'chip-activo' : ''}`}
    >
      <Icono nombre={icono} tam={20} peso={activo ? 'fill' : 'duotone'} /> {children}
    </button>
  )
}

export default function Mapa() {
  const { region } = useRegionActiva()
  const { usuario } = useAuth()
  const rol = usuario?.rol ?? 'ciudadano'
  // /mapa?cerca=1 (desde "Ir al albergue más cercano"): pide la ubicación de inmediato
  const [params] = useSearchParams()
  const cerca = params.get('cerca') === '1'
  // Ciudadano: solo su región. Autoridad: su región y las vecinas (alertas). Administrador: todo Oaxaca.
  const todoOaxaca = rol === 'administrador'
  const [verAlertas, setVerAlertas] = useState(true)
  const [alertaSel, setAlertaSel] = useState(null)
  const [verZonas, setVerZonas] = useState(true)
  const [verAlbergues, setVerAlbergues] = useState(true)
  const [ubicacion, setUbicacion] = useState(null)
  const [errorUbicacion, setErrorUbicacion] = useState('')
  const [seleccion, setSeleccion] = useState(null)
  const [punto, setPunto] = useState(null) // lugar que se tocó en el mapa para medir

  const filtro = todoOaxaca ? 'todas' : encodeURIComponent(region ?? 'todas')
  const albergues = useApi(`/shelters?region=${filtro}`)
  const zonas = useApi(`/risk-zones?region=${filtro}`)
  // Alertas vigentes con su epicentro y radios; se actualiza cada minuto
  const alertasApi = useApi(`/alerts/mapa?region=${encodeURIComponent(region ?? '')}`, { intervalo: 30000 })
  const listaAlertas = (alertasApi.datos?.alertas ?? []).filter((a) => a.epicentro)
  const alertaElegida = listaAlertas.find((a) => a.id === alertaSel) ?? null
  const ambitoAlertas = rol === 'administrador' ? 'todo Oaxaca' : rol === 'autoridad' ? `${region} y regiones vecinas` : region

  // Albergues ordenados por cercanía si conocemos la ubicación
  const lista = useMemo(() => {
    const base = albergues.datos?.albergues ?? []
    if (!ubicacion) return base
    return base
      .map((a) => ({ ...a, km: distanciaKm(ubicacion, a) }))
      .sort((x, y) => x.km - y.km)
  }, [albergues.datos, ubicacion])

  const elegido = lista.find((a) => a.id === seleccion) ?? lista[0] ?? null

  const vista = useMemo(() => {
    // Con ubicación: encuadra a la persona y al albergue elegido (o el más cercano)
    if (ubicacion && elegido && !alertaElegida) {
      return { limites: [[ubicacion.latitud, ubicacion.longitud], [elegido.latitud, elegido.longitud]] }
    }
    if (alertaElegida) return { limites: limitesDeAlerta(alertaElegida) }
    if (ubicacion) return { centro: [ubicacion.latitud, ubicacion.longitud], zoom: 13 }
    if (seleccion && elegido) return { centro: [elegido.latitud, elegido.longitud], zoom: 14 }
    if (todoOaxaca) return { centro: CENTRO_OAXACA, zoom: 7 }
    return { centro: CENTRO_REGION[region] ?? CENTRO_OAXACA, zoom: rol === 'autoridad' ? 8 : 9 }
  }, [ubicacion, lista, todoOaxaca, region, seleccion, elegido, alertaElegida, rol])

  const listaZonas = zonas.datos?.zonas ?? []
  const medido = punto ? riesgoEnPunto(punto, listaZonas) : null
  const riesgoTuyo = ubicacion && listaZonas.length ? riesgoEnPunto(ubicacion, listaZonas) : null
  const alertaEnPunto = punto ? zonaDeAlertaEn(punto, listaAlertas) : null
  const alertaTuya = ubicacion ? zonaDeAlertaEn(ubicacion, listaAlertas) : null

  // «Ver zona en el mapa»: encuadra la zona y lleva la pantalla al mapa (en celular el mapa queda arriba de la lista)
  function verAlerta(id) {
    setAlertaSel(id)
    setSeleccion(null)
    requestAnimationFrame(() => document.getElementById('mapa-alertaoax')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  // «Cómo llegar al refugio más cercano»: los 3 refugios más cercanos a la persona que estén fuera de la zona roja
  const [refugios, setRefugios] = useState({})
  async function buscarRefugios(a) {
    setRefugios((r) => ({ ...r, [a.id]: { cargando: true } }))
    let desde = ubicacion
    if (!desde) {
      try { desde = await obtenerUbicacion(); setUbicacion(desde) } catch { desde = null }
    }
    const base = albergues.datos?.albergues ?? []
    const opciones = base
      .map((r) => {
        const kmEpicentro = distanciaKm(r, a.epicentro)
        const zona = kmEpicentro <= a.radios.rojo ? 'roja' : kmEpicentro <= a.radios.naranja ? 'naranja' : kmEpicentro <= a.radios.zonaAfectada ? 'verde' : 'fuera'
        return { ...r, kmEpicentro, zona, km: desde ? distanciaKm(desde, r) : kmEpicentro }
      })
      .filter((r) => r.zona !== 'roja')
      .sort((x, y) => x.km - y.km)
      .slice(0, 3)
    setRefugios((r) => ({ ...r, [a.id]: { opciones, desdeTi: Boolean(desde) } }))
  }

  async function usarMiUbicacion() {
    setErrorUbicacion('')
    try {
      setUbicacion(await obtenerUbicacion())
      setSeleccion(null)
      setAlertaSel(null)
    } catch (err) {
      setErrorUbicacion(err.message)
    }
  }

  // Al tocar una casita en el mapa: la selecciona y lleva su tarjeta a la vista en la lista
  function elegirEnMapa(id) {
    setSeleccion(id)
    setAlertaSel(null)
    requestAnimationFrame(() => {
      document.getElementById(`albergue-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  // Al cambiar de región en el encabezado, se quita la selección anterior
  useEffect(() => { setSeleccion(null); setPunto(null); setAlertaSel(null) }, [region])

  useEffect(() => {
    if (cerca) usarMiUbicacion()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cerca])

  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="rotulo text-tenue">Mapa de {todoOaxaca ? 'Oaxaca' : region}</p>
        <h1 className="text-titular font-bold">Mapa de alertas, riesgos y albergues</h1>
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        <Chip activo={verAlertas} onClick={() => setVerAlertas((v) => !v)} icono="sirena">Alertas activas ({listaAlertas.length})</Chip>
        <Chip activo={verZonas} onClick={() => setVerZonas((v) => !v)} icono="alerta">Zonas de riesgo</Chip>
        <Chip activo={verAlbergues} onClick={() => setVerAlbergues((v) => !v)} icono="casa">Albergues</Chip>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="flex flex-col gap-3 lg:sticky lg:top-28">
        <div id="mapa-alertaoax" className="relative -mx-4 scroll-mt-28 h-[52dvh] min-h-80 overflow-hidden border-y border-linea shadow-tarjeta sm:mx-0 sm:rounded-3xl sm:border lg:h-[calc(100dvh-14rem)] lg:min-h-[28rem]">
          <MapContainer center={vista.centro ?? CENTRO_OAXACA} zoom={vista.zoom ?? 9} className="h-full w-full" scrollWheelZoom>
            <MoverMapa centro={vista.centro} zoom={vista.zoom} limites={vista.limites} />
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {verAlertas && listaAlertas.flatMap((a) => ANILLOS_ALERTA.map((an) => (
              <Circle key={`al-${a.id}-${an.clave}`} center={[a.epicentro.latitud, a.epicentro.longitud]} radius={a.radios[an.clave] * 1000} interactive={false}
                pathOptions={{ color: an.borde, fillColor: an.color, fillOpacity: an.relleno, weight: an.grosor, opacity: 0.95 }} />
            )))}
            {verAlertas && listaAlertas.map((a) => (
              <Marker key={`ep-${a.id}`} position={[a.epicentro.latitud, a.epicentro.longitud]} icon={iconoEpicentro(alertaSel === a.id)}
                eventHandlers={{ click: () => verAlerta(a.id) }} title={a.titulo} alt={`Alerta ${a.titulo}`}>
                <Tooltip direction="top" offset={[0, -16]}>{a.titulo} · {a.municipio ?? a.region}</Tooltip>
              </Marker>
            ))}
            {verZonas && listaZonas.flatMap((z) => (
              // Del anillo más grande al más chico, para que el del centro quede encima
              [...ANILLOS].reverse().map((m) => {
                const n = NIVELES[nivelBajado(z.nivel, m - 1)]
                return (
                  <Circle key={`${z.id}-${m}`} center={[z.latitud, z.longitud]} radius={z.radio_m * m} interactive={false}
                    pathOptions={{ color: n.hex, fillColor: n.hex, fillOpacity: m === 1 ? 0.28 : 0.1, weight: m === 1 ? 2.5 : 1.5, dashArray: m === 1 ? undefined : '6 4' }} />
                )
              })
            ))}
            <MedirAlTocar onPunto={setPunto} />
            {medido && (
              <>
                {alertaEnPunto && (
                  <Polyline positions={[[punto.latitud, punto.longitud], [alertaEnPunto.alerta.epicentro.latitud, alertaEnPunto.alerta.epicentro.longitud]]}
                    pathOptions={{ color: '#DC2626', weight: 2, dashArray: '4 6' }} interactive={false} />
                )}
                {!alertaEnPunto && medido.cercana && (
                  <Polyline positions={[[punto.latitud, punto.longitud], [medido.cercana.zona.latitud, medido.cercana.zona.longitud]]}
                    pathOptions={{ color: '#0F172A', weight: 2, dashArray: '4 6' }} interactive={false} />
                )}
                <CircleMarker center={[punto.latitud, punto.longitud]} radius={7}
                  pathOptions={{ color: '#fff', weight: 3, fillColor: infoNivel(medido.nivel).hex, fillOpacity: 1 }}>
                  <Tooltip permanent direction="top" offset={[0, -6]}>
                    {alertaEnPunto ? `Zona ${NOMBRE_ANILLO[alertaEnPunto.anillo].split(' ')[0]} · ${textoDistancia(alertaEnPunto.km)} del epicentro` : `${infoNivel(medido.nivel).nombre}${medido.cercana ? ` · ${textoDistancia(medido.cercana.km)}` : ''}`}
                  </Tooltip>
                </CircleMarker>
              </>
            )}
            {verAlbergues && lista.map((a) => (
              <Marker key={a.id} position={[a.latitud, a.longitud]} icon={iconoAlbergue(elegido?.id === a.id)}
                eventHandlers={{ click: () => elegirEnMapa(a.id) }} title={a.nombre} alt={`Albergue ${a.nombre}`} />
            ))}
            {ubicacion && (
              <CircleMarker center={[ubicacion.latitud, ubicacion.longitud]} radius={9}
                pathOptions={{ color: '#fff', weight: 4, fillColor: '#2563EB', fillOpacity: 1 }}>
                <Tooltip permanent direction="top">Tú</Tooltip>
              </CircleMarker>
            )}
          </MapContainer>
          <button type="button" onClick={usarMiUbicacion} className="btn-principal absolute bottom-3 left-3 z-[500] min-h-12 text-texto sm:right-3 sm:left-auto">
            <Icono nombre="navegar" tam={20} peso="fill" /> Mi ubicación
          </button>
        </div>
          {(riesgoTuyo || medido || alertaTuya) && (
            <div className="tarjeta flex flex-col gap-2 p-4 text-nota" role="status">
              {alertaTuya && (
                <p className="font-bold text-riesgo-critico-texto">
                  Tu ubicación está en la zona {NOMBRE_ANILLO[alertaTuya.anillo]} de «{alertaTuya.alerta.titulo}», a {textoDistancia(alertaTuya.km)} del epicentro.
                </p>
              )}
              {riesgoTuyo && <ResumenRiesgo titulo="En tu ubicación" r={riesgoTuyo} />}
              {medido && alertaEnPunto && (
                <p className="font-bold text-riesgo-critico-texto">
                  El punto que tocaste está en la zona {NOMBRE_ANILLO[alertaEnPunto.anillo]} de «{alertaEnPunto.alerta.titulo}», a {textoDistancia(alertaEnPunto.km)} del epicentro.
                </p>
              )}
              {medido && listaZonas.length > 0 && <ResumenRiesgo titulo="En el punto que tocaste" r={medido} />}
              {medido && !alertaEnPunto && !listaZonas.length && <p>El punto que tocaste está fuera de las zonas de alerta.</p>}
              {medido && <button type="button" onClick={() => setPunto(null)} className="self-start font-bold text-acento dark:text-acento-fuerte">Quitar medición</button>}
            </div>
          )}
          {(verZonas || verAlertas) && <Leyenda />}
          <Aviso tipo="error">{errorUbicacion}</Aviso>
        </div>

        <div className="flex flex-col gap-4">
        {verAlertas && (
          <section className="flex flex-col gap-2.5" aria-label="Alertas activas">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-subtitulo font-bold">Alertas activas</h2>
              <span className="rotulo text-right text-tenue">{ambitoAlertas}</span>
            </div>
            <Aviso tipo="error">{alertasApi.error}</Aviso>
            {alertasApi.datos && listaAlertas.length === 0 && <p className="tarjeta p-4 text-tenue">No hay alertas activas en {ambitoAlertas}.</p>}
            {listaAlertas.map((a) => (
              <TarjetaAlertaMapa key={a.id} a={a} activa={alertaSel === a.id} onVer={() => verAlerta(a.id)}
                enlace={rol === 'ciudadano' ? `/alertas/${a.id}` : null}
                refugios={refugios[a.id]} onRefugios={() => buscarRefugios(a)}
                onVerRefugio={(id) => { setAlertaSel(null); setSeleccion(id); requestAnimationFrame(() => document.getElementById('mapa-alertaoax')?.scrollIntoView({ behavior: 'smooth', block: 'start' })) }} />
            ))}
          </section>
        )}
        <section className="flex flex-col gap-2.5" aria-label="Albergues">
          <div className="flex items-baseline justify-between">
            <h2 className="text-subtitulo font-bold">{ubicacion ? 'Albergues por cercanía' : 'Albergues'}</h2>
            <span className="rotulo text-tenue">{lista.length} {lista.length === 1 ? 'registrado' : 'registrados'}</span>
          </div>
          {(albergues.cargando || zonas.cargando) && <Cargando texto="Cargando el mapa…" />}
          <Aviso tipo="error">{albergues.error || zonas.error}</Aviso>
          {verAlbergues && lista.map((a) => (
            <TarjetaAlbergue key={a.id} a={a} activo={elegido?.id === a.id} masCercano={a.km !== undefined && lista[0]?.id === a.id}
              mostrarRegion={todoOaxaca} onElegir={() => setSeleccion(a.id)} />
          ))}
          {verAlbergues && (todoOaxaca || region === 'Valles Centrales') && (
            <div className="tarjeta flex items-start gap-3 p-4">
              <span className="icono-caja size-10 shrink-0 bg-acento-claro text-acento dark:text-acento-fuerte"><Icono nombre="luna" tam={20} /></span>
              <div className="flex flex-col gap-1 text-nota">
                <p className="font-bold">Albergue nocturno «Abrigo Vecinal» (Oaxaca de Juárez)</p>
                <p className="text-tinta-suave">Para personas en situación de calle en temporada de frío, de 19:00 a 08:00. Lo opera el DIF Municipal; su dirección no es pública, llama para que te canalicen.</p>
                <a href="tel:9514001149" className="self-start font-bold text-acento underline dark:text-acento-fuerte">951 400 1149</a>
                <p className="text-mini text-tenue">Fuente: Ayuntamiento de Oaxaca de Juárez, feb-2026</p>
              </div>
            </div>
          )}
          {!verAlbergues && <p className="tarjeta p-4 text-tenue">Activa la capa «Albergues» para ver la lista.</p>}
          {!albergues.cargando && lista.length === 0 && (
            <p className="tarjeta p-4 text-tenue">No hay albergues registrados {todoOaxaca ? 'en Oaxaca' : `en ${region}`} todavía.</p>
          )}
        </section>
        </div>
      </div>
    </div>
  )
}
