import { Link } from 'react-router-dom'
import { useRegionActiva } from '../hooks/useRegionActiva.js'
import { useApi } from '../hooks/useApi.js'
import { AlertaCompacta, AlertaDestacada } from '../components/TarjetaAlerta.jsx'
import Aviso from '../components/Aviso.jsx'
import Cargando from '../components/Cargando.jsx'
import Icono from '../components/Icono.jsx'
import { TarjetaActivarAvisos } from '../components/AvisosPush.jsx'

export default function Inicio() {
  const { region } = useRegionActiva()
  // Solo las alertas de la región de la cuenta. Se vuelve a consultar cada 60 s y al cambiar de región en «Mi perfil».
  const todas = useApi(`/alerts/active?region=${encodeURIComponent(region ?? '')}`, { intervalo: 60000 })

  if (todas.cargando) return <Cargando texto="Buscando alertas…" />
  if (todas.error) return <Aviso tipo="error">{todas.error}</Aviso>

  const alertas = todas.datos.alertas
  const deMiRegion = alertas.filter((a) => a.region === region)
  const [principal, ...restoRegion] = deMiRegion

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="rotulo flex items-center gap-2 text-tenue">
          <span className="size-2 rounded-full bg-riesgo-bajo shadow-[0_0_0_4px_rgb(5_150_105/0.22)]" aria-hidden="true" /> Estado de tu región
        </p>
        <h2 className="mt-1 text-pantalla font-bold">Región {region}</h2>
      </div>

      {principal ? (
        <AlertaDestacada alerta={principal} />
      ) : (
        <section className="topografia relative flex flex-col gap-3 overflow-hidden rounded-3xl border-2 border-riesgo-bajo/60 bg-riesgo-bajo-fondo p-5 sm:p-6">
          <p className="flex items-center gap-2 text-nota font-bold text-ok-texto">
            <Icono nombre="ok" tam={20} peso="fill" /> Sin alertas: vigilancia normal
          </p>
          <h1 className="text-titular font-bold">No hay alertas activas en {region}</h1>
          <p className="text-tinta-suave">Aprovecha para revisar tu mochila de emergencia y tu plan familiar.</p>
          <div className="flex flex-wrap gap-2.5 pt-1">
            <Link to="/preparate" className="btn-secundario"><Icono nombre="mochila" tam={20} /> Revisar mi mochila</Link>
            <Link to="/mapa" className="btn-neutro"><Icono nombre="mapa" tam={20} /> Ver albergues</Link>
          </div>
        </section>
      )}

      <TarjetaActivarAvisos />

      {restoRegion.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <h2 className="text-subtitulo font-bold">Más alertas en {region}</h2>
          {restoRegion.map((a) => <AlertaCompacta key={a.id} alerta={a} />)}
        </section>
      )}

    </div>
  )
}
