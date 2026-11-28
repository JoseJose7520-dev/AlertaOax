// Aplica el tema (claro u oscuro) antes de pintar para evitar un destello de color.
// Está en un archivo aparte, y no dentro de index.html, para que la política de seguridad (CSP) no permita scripts en línea.
try {
  var t = localStorage.getItem('alertaoax-tema')
  if (t !== 'claro' && t !== 'oscuro') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro'
  document.documentElement.dataset.tema = t
} catch (e) { document.documentElement.dataset.tema = 'claro' }
