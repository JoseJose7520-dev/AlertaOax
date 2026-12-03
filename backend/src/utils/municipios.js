import { readFileSync } from 'node:fs'

// Los 570 municipios de Oaxaca agrupados en las 8 regiones (30 distritos), según INEGI.
export const MUNICIPIOS = JSON.parse(readFileSync(new URL('../data/municipios-oaxaca.json', import.meta.url), 'utf8'))

const REGION_DE = new Map(Object.entries(MUNICIPIOS).flatMap(([region, lista]) => lista.map((m) => [m, region])))

/** Región a la que pertenece un municipio (nombre exacto), o null si no existe. */
export const regionDeMunicipio = (municipio) => REGION_DE.get(municipio) ?? null
