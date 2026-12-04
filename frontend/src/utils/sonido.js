// Timbre de AlertaOax: se genera con el sintetizador del navegador (Web Audio), sin archivos de audio.
//  - Aviso normal: «din-don» de dos tonos.
//  - Alerta urgente (crítica o alta): tres pitidos agudos repetidos, como sirena corta.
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

let ultimo = 0
/** Hace sonar el timbre (y vibra en celulares compatibles). No suena dos veces en menos de 3 s. */
export function tocarTimbre(urgente = false) {
  const ahora = Date.now()
  if (ahora - ultimo < 3000) return
  ultimo = ahora
  try {
    const c = contexto()
    if (c && c.state === 'running') {
      if (urgente) {
        for (let r = 0; r < 2; r++) for (let i = 0; i < 3; i++) tono(c, 1046, r * 0.9 + i * 0.22, 0.16, 0.3, 'square')
      } else {
        tono(c, 880, 0, 0.45) // din
        tono(c, 659, 0.32, 0.7) // don
      }
    }
    navigator.vibrate?.(urgente ? [400, 150, 400, 150, 400] : [200, 100, 200])
  } catch { /* sin audio: no pasa nada */ }
}

/** Escucha los avisos push que llegan con la app abierta (el service worker los reenvía) y suena. */
export function escucharAvisosDelServiceWorker() {
  if (!('serviceWorker' in navigator)) return
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.tipo === 'alertaoax-push') {
      tocarTimbre(Boolean(e.data.urgente))
      window.dispatchEvent(new Event('alertaoax-aviso')) // las campanas recargan su lista
    }
  })
}
