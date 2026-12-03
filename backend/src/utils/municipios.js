import { readFileSync } from 'node:fs'

// Los 570 municipios de Oaxaca agrupados en las 8 regiones (30 distritos), según INEGI.
export const MUNICIPIOS = JSON.parse(readFileSync(new URL('../data/municipios-oaxaca.json', import.meta.url), 'utf8'))

const REGION_DE = new Map(Object.entries(MUNICIPIOS).flatMap(([region, lista]) => lista.map((m) => [m, region])))

/** Región a la que pertenece un municipio (nombre exacto), o null si no existe. */
export const regionDeMunicipio = (municipio) => REGION_DE.get(municipio) ?? null

// Coordenadas de la cabecera de cada municipio (Wikidata), para ubicar el epicentro de una alerta
export const COORDENADAS = JSON.parse(readFileSync(new URL('../data/municipios-coordenadas.json', import.meta.url), 'utf8'))

/** Centro aproximado de cada región (mediana de sus cabeceras), para alertas antiguas sin municipio. */
const mediana = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] }
export const CENTRO_REGION = Object.fromEntries(Object.entries(MUNICIPIOS).map(([region, lista]) => {
  const pts = lista.map((m) => COORDENADAS[m]).filter(Boolean)
  return [region, [mediana(pts.map((p) => p[0])), mediana(pts.map((p) => p[1]))]]
}))

/** Regiones vecinas (comparten límite). La autoridad ve en el mapa las alertas de su región y de estas. */
export const REGIONES_VECINAS = {
  'Cañada': ['Papaloapan', 'Sierra Norte', 'Valles Centrales', 'Mixteca'],
  Costa: ['Sierra Sur', 'Mixteca', 'Istmo'],
  Istmo: ['Costa', 'Sierra Sur', 'Sierra Norte', 'Papaloapan'],
  Mixteca: ['Cañada', 'Valles Centrales', 'Sierra Sur', 'Costa'],
  Papaloapan: ['Cañada', 'Sierra Norte', 'Istmo'],
  'Sierra Norte': ['Cañada', 'Papaloapan', 'Istmo', 'Valles Centrales', 'Sierra Sur'],
  'Sierra Sur': ['Costa', 'Istmo', 'Valles Centrales', 'Mixteca', 'Sierra Norte'],
  'Valles Centrales': ['Cañada', 'Sierra Norte', 'Sierra Sur', 'Mixteca'],
}

/** Municipio de la región cuya cabecera está más cerca de un punto (o null si no hay coordenadas). */
export function municipioMasCercano(region, latitud, longitud) {
  if (latitud == null || longitud == null || !MUNICIPIOS[region]) return null
  let mejor = null
  let menor = Infinity
  for (const m of MUNICIPIOS[region]) {
    const c = COORDENADAS[m]
    if (!c) continue
    const d = (c[0] - latitud) ** 2 + ((c[1] - longitud) * Math.cos((latitud * Math.PI) / 180)) ** 2
    if (d < menor) { menor = d; mejor = m }
  }
  return mejor
}
