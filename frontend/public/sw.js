// Service worker de AlertaOax (PWA).
//  1) Guarda la «cáscara» de la app para que abra aunque falle el internet.
//  2) Recibe las notificaciones push de alertas y las muestra como una app del celular.
const VERSION = 'alertaoax-v4'
const CASCARA = ['/', '/index.html', '/manifest.webmanifest', '/favicon.svg', '/icono-192.png', '/icono-512.png', '/insignia-96.png']

self.addEventListener('install', (evento) => {
  evento.waitUntil(caches.open(VERSION).then((c) => c.addAll(CASCARA)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((nombres) => Promise.all(nombres.filter((n) => n !== VERSION).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (evento) => {
  const { request } = evento
  const url = new URL(request.url)
  // Solo lo de este sitio y solo GET; la API (/api) siempre va a la red para no mostrar alertas viejas
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api')) return

  // Páginas: primero la red; sin internet, la app guardada
  if (request.mode === 'navigate') {
    evento.respondWith(
      fetch(request)
        .then((r) => { const copia = r.clone(); caches.open(VERSION).then((c) => c.put('/index.html', copia)); return r })
        .catch(() => caches.match('/index.html')),
    )
    return
  }

  // JS, CSS e imágenes compiladas (/assets/ tienen nombre único): primero la copia guardada
  if (url.pathname.startsWith('/assets/') || CASCARA.includes(url.pathname)) {
    evento.respondWith(
      caches.match(request).then((guardada) => guardada || fetch(request).then((r) => {
        if (r.ok) { const copia = r.clone(); caches.open(VERSION).then((c) => c.put(request, copia)) }
        return r
      })),
    )
  }
})

// Aviso push: llega aunque la app esté cerrada (el servidor lo manda al publicar una alerta)
self.addEventListener('push', (evento) => {
  let datos = {}
  try { datos = evento.data ? evento.data.json() : {} } catch { datos = { cuerpo: evento.data?.text() } }
  // Clase de sonido y vibración según el nivel de riesgo (la misma que usa la página, en utils/sonido.js)
  const NIVELES = ['critico', 'alto', 'medio', 'vigilancia']
  const clase = NIVELES.includes(datos.nivel) ? datos.nivel : datos.urgente === true ? 'alto' : 'aviso'
  const VIBRACION = {
    critico: [500, 100, 500, 100, 500, 100, 500, 100, 500, 100, 500], // rápida e insistente
    alto: [400, 150, 400, 150, 400, 150, 400],                         // seguida
    medio: [300, 250, 300],                                            // dos veces
    vigilancia: [700],                                                 // una sola vez, larga y suave
    aviso: [200, 100, 200],
  }
  const urgente = clase === 'critico' || clase === 'alto'
  // Con la app abierta, se avisa a la página para que suene el timbre de su nivel y recargue la campana
  const avisarPaginas = self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then((ventanas) => ventanas.forEach((v) => v.postMessage({ tipo: 'alertaoax-push', urgente, clase })))
  evento.waitUntil(Promise.all([avisarPaginas,
    self.registration.showNotification(datos.titulo || 'AlertaOax: nueva alerta', {
      body: datos.cuerpo || 'Hay una alerta nueva para tu región.',
      icon: '/icono-192.png',
      badge: '/insignia-96.png',
      tag: datos.id ? `alerta-${datos.id}` : 'alertaoax',
      renotify: true,
      // Crítica y alta se quedan en pantalla hasta que la persona las vea; vigilancia y avisos se pueden ir solos
      requireInteraction: urgente || (datos.esAlerta === true && clase === 'medio'),
      vibrate: VIBRACION[clase],
      data: { url: datos.url || '/' },
      silent: false, // usa el sonido de notificación del celular
      timestamp: Date.now(),
      actions: [{ action: 'ver', title: datos.nivel ? 'Ver indicaciones' : 'Abrir' }],
    }),
  ]))
})

// Al tocar la notificación: abre la alerta (reutiliza la ventana de la app si ya está abierta)
self.addEventListener('notificationclick', (evento) => {
  evento.notification.close()
  const destino = new URL(evento.notification.data?.url || '/', self.location.origin).href
  evento.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
      const abierta = ventanas.find((v) => new URL(v.url).origin === self.location.origin)
      if (abierta) return abierta.navigate(destino).then((v) => (v || abierta).focus())
      return self.clients.openWindow(destino)
    }),
  )
})
