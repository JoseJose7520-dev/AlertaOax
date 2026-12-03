// Zona de afectación de una alerta, en anillos alrededor del epicentro (la cabecera del municipio):
//   rojo    = peligro mayor, lo más cercano al epicentro
//   naranja = peligro moderado
//   verde   = peligro menor; su borde (blanco en el mapa) marca toda la zona afectada («zona 0»)
// Radios de referencia en kilómetros para una alerta de nivel crítico, según el fenómeno: un huracán
// afecta decenas de kilómetros y un deslave unos pocos. Protección Civil puede ajustarlos aquí.
export const RADIOS_KM = {
  sismo: [10, 30, 60],
  huracan: [20, 50, 100],
  inundacion: [2, 5, 10],
  deslizamiento: [1, 3, 6],
  otro: [3, 8, 15],
}

// Un nivel menor reduce la zona (una alerta de vigilancia afecta un área más chica que una crítica)
export const FACTOR_NIVEL = { critico: 1, alto: 0.8, medio: 0.6, vigilancia: 0.4 }

/** Radios { rojo, naranja, zonaAfectada } en km para el tipo y nivel de una alerta. */
export function radiosAlerta(tipo, nivel) {
  const [r1, r2, r3] = RADIOS_KM[tipo] ?? RADIOS_KM.otro
  const f = FACTOR_NIVEL[nivel] ?? 1
  const redondo = (x) => Math.round(x * f * 10) / 10
  return { rojo: redondo(r1), naranja: redondo(r2), zonaAfectada: redondo(r3) }
}
