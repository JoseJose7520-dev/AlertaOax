import { useState } from 'react'
import { useApi } from '../../hooks/useApi.js'
import { fechaCorta } from '../../utils/catalogos.js'
import Aviso from '../../components/Aviso.jsx'
import Cargando from '../../components/Cargando.jsx'
import Encabezado, { Filtros } from '../../components/Encabezado.jsx'
import Icono from '../../components/Icono.jsx'

/** Navegador y sistema en pocas palabras, a partir del user-agent («Chrome · Android»). */
function dispositivo(agente) {
  if (!agente) return '—'
  const nav = /Edg\//.test(agente) ? 'Edge' : /OPR\//.test(agente) ? 'Opera' : /Firefox\//.test(agente) ? 'Firefox'
    : /Chrome\//.test(agente) ? 'Chrome' : /Safari\//.test(agente) ? 'Safari' : /PostmanRuntime|curl|python|node/i.test(agente) ? 'Script o herramienta' : 'Otro'
  const so = /Android/.test(agente) ? 'Android' : /iPhone|iPad/.test(agente) ? 'iPhone' : /Windows/.test(agente) ? 'Windows'
    : /Mac OS X/.test(agente) ? 'Mac' : /Linux/.test(agente) ? 'Linux' : ''
  return so ? `${nav} · ${so}` : nav
}

function Cifra({ etiqueta, valor, icono, color }) {
  return (
    <div className="tarjeta flex flex-col gap-2.5 p-4.5">
      <span className={`icono-caja size-11 ${color}`}><Icono nombre={icono} tam={24} /></span>
      <span className="text-cifra font-bold">{valor}</span>
      <span className="text-nota font-semibold text-tenue">{etiqueta}</span>
    </div>
  )
}

/** Los correos o IP con más intentos: si uno destaca mucho, puede ser alguien intentando adivinar contraseñas. */
function Top({ titulo, icono, filas, campo }) {
  return (
    <section className="tarjeta flex min-w-0 flex-[1_1_300px] flex-col gap-3 p-5">
      <h2 className="flex items-center gap-2 text-subtitulo font-bold"><Icono nombre={icono} tam={22} className="text-acento dark:text-acento-fuerte" /> {titulo}</h2>
      {filas.length === 0 && <p className="text-tenue">Sin intentos en este periodo.</p>}
      <ul className="flex flex-col gap-2">
        {filas.map((f) => (
          <li key={f[campo]} className="flex items-center justify-between gap-3 border-t border-linea pt-2 first:border-t-0 first:pt-0">
            <span className="min-w-0 break-all">{f[campo]}<span className="block text-nota text-tenue">Último: {fechaCorta(f.ultimo)}</span></span>
            <strong className={`shrink-0 rounded-full px-2.5 py-0.5 text-nota ${f.total >= 10 ? 'bg-riesgo-critico-fondo text-riesgo-critico-texto' : 'bg-hundido'}`}>{f.total}</strong>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function Seguridad() {
  const [dias, setDias] = useState('7')
  const { datos, cargando, error } = useApi(`/admin/accesos-fallidos?dias=${dias}`, { intervalo: 60_000 })
  const motivo = (m) => datos?.motivos?.[m] ?? m

  return (
    <section className="flex max-w-6xl flex-col gap-5">
      <Encabezado rotulo="Administración" titulo="Seguridad" icono="candado">
        Intentos de acceso que fallaron: contraseñas incorrectas, códigos equivocados o bloqueos por demasiados intentos.
        Si un mismo correo o IP acumula muchos, puede ser alguien tratando de adivinar una contraseña.
      </Encabezado>
      <Filtros etiqueta="Periodo" valor={dias} onCambio={setDias}
        opciones={[['1', 'Últimas 24 horas'], ['7', 'Últimos 7 días'], ['30', 'Últimos 30 días']]} />
      {cargando && !datos && <Cargando />}
      <Aviso tipo="error">{error}</Aviso>
      {datos && (
        <>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3.5">
            <Cifra etiqueta="Intentos fallidos en el periodo" valor={datos.total} icono="candado" color="bg-riesgo-alto-fondo text-riesgo-alto-texto" />
            <Cifra etiqueta="En las últimas 24 horas" valor={datos.ultimas_24h} icono="reloj" color="bg-riesgo-medio-fondo text-riesgo-medio-texto" />
            <Cifra etiqueta="Correos distintos" valor={datos.correos_distintos} icono="correo" color="bg-acento-claro text-acento dark:text-acento-fuerte" />
            <Cifra etiqueta="Direcciones IP distintas" valor={datos.ips_distintas} icono="radar" color="bg-cyan-500/15 text-cian" />
          </div>
          <div className="flex flex-wrap gap-5">
            <Top titulo="Correos con más intentos" icono="correo" filas={datos.por_correo} campo="correo" />
            <Top titulo="IP con más intentos" icono="radar" filas={datos.por_ip} campo="ip" />
          </div>
          {datos.por_motivo.length > 0 && (
            <p className="flex flex-wrap gap-2" aria-label="Intentos por motivo">
              {datos.por_motivo.map((m) => (
                <span key={m.motivo} className="chip">{motivo(m.motivo)}: <strong>{m.total}</strong></span>
              ))}
            </p>
          )}
          <h2 className="text-subtitulo font-bold">Últimos intentos</h2>
          {datos.recientes.length === 0 ? (
            <p className="tarjeta flex items-center gap-3 p-4 text-tenue">
              <span className="icono-caja size-10 bg-riesgo-bajo-fondo text-ok-texto"><Icono nombre="ok" tam={22} /></span>
              No hubo accesos fallidos en este periodo.
            </p>
          ) : (
            <div className="tarjeta overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-texto">
                <thead>
                  <tr className="rotulo bg-hundido/70 text-left text-tenue">
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3">Motivo</th>
                    <th className="px-4 py-3">Correo</th>
                    <th className="px-4 py-3">IP</th>
                    <th className="px-4 py-3">Dispositivo</th>
                  </tr>
                </thead>
                <tbody>
                  {datos.recientes.map((r) => (
                    <tr key={r.id} className="border-t border-linea align-middle">
                      <td className="px-4 py-3 text-nota whitespace-nowrap">{fechaCorta(r.creado_en)}</td>
                      <td className="px-4 py-3">{motivo(r.motivo)}</td>
                      <td className="px-4 py-3 break-all">{r.correo ?? '—'}</td>
                      <td className="px-4 py-3 text-nota">{r.ip ?? '—'}</td>
                      <td className="px-4 py-3 text-nota text-tenue" title={r.agente ?? ''}>{dispositivo(r.agente)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="rotulo text-tenue">Se muestran los últimos 100. Los registros se borran solos a los 90 días y nunca guardan la contraseña escrita.</p>
        </>
      )}
    </section>
  )
}
