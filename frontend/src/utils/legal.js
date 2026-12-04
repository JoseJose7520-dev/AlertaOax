/** Los tres documentos legales de AlertaOax. Cada uno se lee en su propia pestaña del diálogo. */
export const DOCUMENTOS = [
  {
    id: 'aviso', icono: 'sirena', corto: 'Aviso legal', titulo: 'Aviso Legal',
    bloques: [
      ['Canal complementario al 911', 'AlertaOax es un canal informativo complementario. No sustituye al 911, a la alerta sísmica oficial (SASMEX) ni a las indicaciones de Protección Civil. Si tu vida o la de otra persona corre peligro, llama primero al 911.'],
      ['Origen de las alertas', 'Las alertas solo las publican autoridades validadas por el administrador, y cada una únicamente para los municipios de la región de su cuenta. La institución que emite cada alerta es responsable de su contenido, nivel de riesgo y vigencia. Si el riesgo cambia, la autoridad puede editar la alerta y la app la vuelve a enviar con sus datos nuevos.'],
      ['Mapa, zonas y refugios', 'La zona que se dibuja alrededor de cada alerta (roja, naranja y verde) es una estimación por distancia según el tipo de fenómeno y el nivel de riesgo; no sustituye los mapas oficiales. Los refugios vienen de catálogos oficiales, con su fuente, y solo abren durante una emergencia: antes de ir, confirma con el 911 o con Protección Civil cuál está funcionando. Los datos marcados como «Dato de ejemplo» no son oficiales.'],
      ['Disponibilidad', 'Hacemos lo posible por mantener el servicio en línea, pero una falla de internet, de energía, del servidor o del servicio de notificaciones del celular puede retrasar o impedir que una alerta llegue. No dependas de un solo medio para informarte.'],
      ['Responsables', 'Proyecto académico del Instituto Tecnológico de Oaxaca (TecNM), materia Gestión de Proyectos de Software. Para dudas, usa el botón de contacto de la plataforma.'],
    ],
  },
  {
    id: 'privacidad', icono: 'candado', corto: 'Privacidad', titulo: 'Política de Privacidad',
    bloques: [
      ['Datos que guardamos', 'Nombre, correo, región, teléfono (solo si lo agregas), contraseña cifrada (bcrypt), tus planes familiares y tu mochila, tus notificaciones y los reportes que envías (con su descripción, la ubicación o referencia que agregues y el municipio). Si eres autoridad, también tu institución y cargo, y los cambios de región que hagas con su motivo. Si entras con Google, solo recibimos tu nombre y tu correo verificado.'],
      ['Ubicación GPS', 'La primera vez que entras, la app te pide permiso para usar tu ubicación; puedes negarlo y todo sigue funcionando, solo sin distancias. La ubicación se usa en tu propio dispositivo para calcular qué tan cerca estás de los refugios y de la zona de una alerta, y solo se envía al servidor cuando la agregas a un reporte. No rastreamos tu ubicación en segundo plano ni guardamos tu historial de movimientos. Al tocar «Cómo llegar» se abre Google Maps con el refugio como destino; ahí aplica la política de Google.'],
      ['Región y notificaciones', 'Tu región sirve para enviarte únicamente las alertas que te corresponden. Si activas las notificaciones en un celular o computadora, guardamos la dirección de suscripción que entrega tu navegador; cada aviso viaja cifrado por el servicio de notificaciones del navegador (de Google, Apple o Mozilla) y no lleva tu nombre ni tu correo. Puedes apagarlas en «Mi perfil» o en tu navegador. Por correo te enviamos el código de verificación, el enlace para recuperar tu contraseña, la respuesta a tu solicitud de autoridad y, solo si lo activas, las alertas críticas y altas.'],
      ['Seguridad y respaldos', 'Para proteger las cuentas registramos los intentos de acceso fallidos (el correo escrito, la dirección IP y el navegador) y los borramos a los 90 días; la contraseña nunca se guarda. La base de datos se respalda cada día y cada respaldo se borra a los 14 días.'],
      ['Almacenamiento en tu navegador', 'Usamos almacenamiento local solo para lo esencial: mantener tu sesión, recordar el tema claro u oscuro y tu elección sobre cookies; durante la sesión también recordamos si ya viste el aviso para instalar la app. La app guarda sus propios archivos en tu dispositivo para abrir más rápido. No usamos cookies de publicidad ni de rastreo de terceros.'],
      ['Tus derechos (ARCO)', 'Puedes pedir acceso, corrección, cancelación u oposición al uso de tus datos escribiendo al correo del botón de contacto. Tus datos los corriges en «Mi perfil», y desde ahí mismo puedes eliminar tu cuenta: se borran tus datos, planes, notificaciones y suscripciones del celular, y los reportes que enviaste se conservan sin tu nombre para el historial de Protección Civil. Para evitar abusos guardamos solo una huella cifrada (hash) del correo de una cuenta eliminada, que permite volver a registrarse con él hasta 3 veces. No vendemos ni compartimos tu información con terceros.'],
    ],
  },
  {
    id: 'terminos', icono: 'documento', corto: 'Términos', titulo: 'Términos y Condiciones',
    bloques: [
      ['Aceptación', 'Al crear una cuenta aceptas estos términos, el Aviso Legal y la Política de Privacidad.'],
      ['Cuentas de autoridad', 'Quien se registra como autoridad declara ocupar el cargo que indica. La cuenta queda pendiente hasta que el administrador la valide, y el administrador puede retirar el permiso si el cargo no se confirma o se usa mal. Una autoridad solo publica, edita y termina alertas de la región de su cuenta; si cambia de región debe confirmar y escribir el motivo, que queda registrado y le llega al administrador.'],
      ['Alertas responsables', 'La autoridad es responsable de que el nivel, el municipio y las indicaciones de cada alerta sean correctos, y de editarla o terminarla cuando cambie el riesgo. El administrador puede eliminar una alerta publicada por error.'],
      ['Reportes verídicos', 'Está prohibido enviar reportes falsos o bromas: desvían a las brigadas y pueden poner vidas en riesgo. Describe lo que ves sin datos personales de otras personas. Protección Civil puede eliminar reportes falsos o duplicados, y te avisamos cuando lo hace.'],
      ['Cuenta y seguridad', 'Mantén tu contraseña en secreto. Podemos desactivar cuentas que hagan mal uso de la plataforma o intenten vulnerarla.'],
    ],
  },
]

// Evento para volver a mostrar el aviso de cookies desde el pie de página
export const EVENTO_COOKIES = 'alertaoax:cookies'
