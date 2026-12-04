// Timbre de AlertaOax: se genera con el sintetizador del navegador (Web Audio), sin archivos de audio.
// Suena distinto según el nivel de riesgo, para reconocerlo sin ver la pantalla:
//  - Crítico:    sirena rápida e insistente (12 pitidos que suben y bajan, ~2.5 s).
//  - Alto:       pitidos seguidos (2 tandas de 3).
//  - Medio:      «din-don» dos veces, a ritmo normal.
//  - Vigilancia: un solo tono suave y lento.
//  - Aviso (reportes, cuenta): «din-don» una vez.
// Los navegadores solo dejan sonar audio después de que la persona tocó la página una vez;
// por eso el contexto de audio se «desbloquea» con el primer toque o tecla.
let ctx = null
function contexto() {
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return null
  if (!ctx) ctx = new AC()
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  return ctx
}

export function desbloquearAudio() {
  const activar = () => { contexto() }
  window.addEventListener('pointerdown', activar, { once: true, passive: true })
  window.addEventListener('keydown', activar, { once: true })
}

function tono(c, frecuencia, inicio, duracion, volumen = 0.25, forma = 'sine') {
  const osc = c.createOscillator()
  const gan = c.createGain()
  osc.type = forma
  osc.frequency.setValueAtTime(frecuencia, c.currentTime + inicio)
  gan.gain.setValueAtTime(0.0001, c.currentTime + inicio)
  gan.gain.exponentialRampToValueAtTime(volumen, c.currentTime + inicio + 0.02)
  gan.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + inicio + duracion)
  osc.connect(gan).connect(c.destination)
  osc.start(c.currentTime + inicio)
  osc.stop(c.currentTime + inicio + duracion + 0.05)
}

/** Clases de sonido, de la más grave a la más leve. */
export const SONIDOS = ['critico', 'alto', 'medio', 'vigilancia', 'aviso']

/** Vibración de cada clase (la misma que usa la notificación del celular, en public/sw.js). */
export const VIBRACION = {
  critico: [500, 100, 500, 100, 500, 100, 500, 100, 500, 100, 500],
  alto: [400, 150, 400, 150, 400, 150, 400],
  medio: [300, 250, 300],
  vigilancia: [700],
  aviso: [200, 100, 200],
}

/** Acepta el nivel o, por compatibilidad, true (urgente → alto) / false (aviso). */
export const claseSonido = (v) => (SONIDOS.includes(v) ? v : v === true ? 'alto' : 'aviso')

let ultimo = 0
/** Hace sonar el timbre del nivel indicado (y vibra en celulares compatibles). No suena dos veces en menos de 3 s. */
export function tocarTimbre(nivel = 'aviso') {
  const clase = claseSonido(nivel)
  const ahora = Date.now()
  if (ahora - ultimo < 3000) return
  ultimo = ahora
  try {
    const c = contexto()
    if (c && c.state === 'running') {
      if (clase === 'critico') {
        // Sirena: 3 tandas de 4 pitidos agudos, alternando tono, muy seguidos
        for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) tono(c, i % 2 ? 988 : 1319, r * 0.8 + i * 0.16, 0.12, 0.32, 'square')
      } else if (clase === 'alto') {
        for (let r = 0; r < 2; r++) for (let i = 0; i < 3; i++) tono(c, 1046, r * 0.9 + i * 0.24, 0.15, 0.28, 'square')
      } else if (clase === 'medio') {
        for (let r = 0; r < 2; r++) { tono(c, 880, r * 1.1, 0.45, 0.22); tono(c, 659, r * 1.1 + 0.35, 0.6, 0.22) }
      } else if (clase === 'vigilancia') {
        tono(c, 523, 0, 1.4, 0.14) // una sola vez, despacio y suave
      } else {
        tono(c, 880, 0, 0.45) // din
        tono(c, 659, 0.32, 0.7) // don
      }
    }
    navigator.vibrate?.(VIBRACION[clase])
  } catch { /* sin audio: no pasa nada */ }
}

/** Escucha los avisos push que llegan con la app abierta (el service worker los reenvía) y suena. */
export function escucharAvisosDelServiceWorker() {
  if (!('serviceWorker' in navigator)) return
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.tipo === 'alertaoax-push') {
      tocarTimbre(e.data.clase ?? Boolean(e.data.urgente))
      window.dispatchEvent(new Event('alertaoax-aviso')) // las campanas recargan su lista
    }
  })
}
