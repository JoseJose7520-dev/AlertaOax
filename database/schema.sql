-- ============================================================
-- AlertaOax — Esquema de base de datos (PostgreSQL)
-- AO-101: tablas base y datos semilla de regiones.
-- Es idempotente: se puede ejecutar varias veces sin duplicar datos.
-- (Albergues, zonas de riesgo y reportes se agregan en AO-301.)
-- ============================================================

-- Las 8 regiones de Oaxaca
CREATE TABLE IF NOT EXISTS regiones (
  id      SERIAL PRIMARY KEY,
  nombre  VARCHAR(50) NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS usuarios (
  id             SERIAL PRIMARY KEY,
  nombre         VARCHAR(120) NOT NULL,
  correo         VARCHAR(160) NOT NULL UNIQUE,
  password_hash  VARCHAR(100) NOT NULL,
  rol            VARCHAR(20)  NOT NULL
                 CHECK (rol IN ('ciudadano', 'autoridad', 'administrador')),
  region_id      INTEGER REFERENCES regiones (id),
  activo         BOOLEAN      NOT NULL DEFAULT TRUE,
  creado_en      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Datos extra de las cuentas con rol "autoridad".
-- Mientras el administrador no aprueba la solicitud, la cuenta conserva el rol de ciudadano.
CREATE TABLE IF NOT EXISTS autoridades (
  usuario_id         INTEGER PRIMARY KEY REFERENCES usuarios (id) ON DELETE CASCADE,
  institucion        VARCHAR(160) NOT NULL,
  estado_validacion  VARCHAR(20)  NOT NULL DEFAULT 'pendiente'
                     CHECK (estado_validacion IN ('pendiente', 'aprobada', 'rechazada')),
  validada_por       INTEGER REFERENCES usuarios (id),
  validada_en        TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS alertas (
  id             SERIAL PRIMARY KEY,
  autoridad_id   INTEGER      NOT NULL REFERENCES usuarios (id),
  region_id      INTEGER      NOT NULL REFERENCES regiones (id),
  tipo           VARCHAR(20)  NOT NULL
                 CHECK (tipo IN ('sismo', 'huracan', 'inundacion', 'deslizamiento', 'otro')),
  nivel          VARCHAR(12)  NOT NULL
                 CHECK (nivel IN ('critico', 'alto', 'medio', 'vigilancia')),
  titulo         VARCHAR(200) NOT NULL,
  descripcion    TEXT         NOT NULL,
  emitida_en     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  vigente_hasta  TIMESTAMPTZ  NOT NULL,
  CHECK (vigente_hasta > emitida_en)
);

CREATE TABLE IF NOT EXISTS notificaciones (
  id          SERIAL PRIMARY KEY,
  usuario_id  INTEGER     NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  alerta_id   INTEGER     NOT NULL REFERENCES alertas (id)  ON DELETE CASCADE,
  leida       BOOLEAN     NOT NULL DEFAULT FALSE,
  creada_en   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (usuario_id, alerta_id)
);

-- Índices para las consultas más frecuentes
CREATE INDEX IF NOT EXISTS idx_usuarios_region      ON usuarios (region_id);
CREATE INDEX IF NOT EXISTS idx_alertas_region_vigencia ON alertas (region_id, vigente_hasta);
CREATE INDEX IF NOT EXISTS idx_notificaciones_usuario  ON notificaciones (usuario_id, leida);

-- Datos semilla: regiones
INSERT INTO regiones (nombre) VALUES
  ('Cañada'),
  ('Costa'),
  ('Istmo'),
  ('Mixteca'),
  ('Papaloapan'),
  ('Sierra Norte'),
  ('Sierra Sur'),
  ('Valles Centrales')
ON CONFLICT (nombre) DO NOTHING;

-- ============================================================
-- AO-301 / AO-305 / AO-304: albergues, zonas de riesgo, reportes ciudadanos y plan familiar
-- ============================================================

CREATE TABLE IF NOT EXISTS albergues (
  id          SERIAL PRIMARY KEY,
  region_id   INTEGER       NOT NULL REFERENCES regiones (id),
  nombre      VARCHAR(160)  NOT NULL,
  direccion   VARCHAR(250)  NOT NULL,
  latitud     NUMERIC(9, 6) NOT NULL CHECK (latitud BETWEEN -90 AND 90),
  longitud    NUMERIC(9, 6) NOT NULL CHECK (longitud BETWEEN -180 AND 180),
  capacidad   INTEGER       NOT NULL CHECK (capacidad > 0),
  ocupacion   INTEGER       NOT NULL DEFAULT 0,
  abierto     BOOLEAN       NOT NULL DEFAULT TRUE,
  telefono    VARCHAR(20),
  CHECK (ocupacion BETWEEN 0 AND capacidad),
  UNIQUE (region_id, nombre)
);

-- Zona de riesgo como círculo (centro + radio en metros): suficiente para el mapa con Leaflet
CREATE TABLE IF NOT EXISTS zonas_riesgo (
  id          SERIAL PRIMARY KEY,
  region_id   INTEGER       NOT NULL REFERENCES regiones (id),
  nombre      VARCHAR(160)  NOT NULL,
  tipo        VARCHAR(20)   NOT NULL
              CHECK (tipo IN ('sismo', 'huracan', 'inundacion', 'deslizamiento', 'otro')),
  nivel       VARCHAR(12)   NOT NULL
              CHECK (nivel IN ('critico', 'alto', 'medio', 'vigilancia')),
  latitud     NUMERIC(9, 6) NOT NULL,
  longitud    NUMERIC(9, 6) NOT NULL,
  radio_m     INTEGER       NOT NULL CHECK (radio_m BETWEEN 50 AND 50000),
  UNIQUE (region_id, nombre)
);

CREATE TABLE IF NOT EXISTS reportes (
  id              SERIAL PRIMARY KEY,
  usuario_id      INTEGER      NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  region_id       INTEGER      NOT NULL REFERENCES regiones (id),
  tipo            VARCHAR(20)  NOT NULL
                  CHECK (tipo IN ('inundacion', 'deslave', 'arbol', 'cable', 'vivienda', 'otro')),
  descripcion     TEXT         NOT NULL,
  latitud         NUMERIC(9, 6),
  longitud        NUMERIC(9, 6),
  referencia      VARCHAR(250),
  estado          VARCHAR(12)  NOT NULL DEFAULT 'recibido'
                  CHECK (estado IN ('recibido', 'en_atencion', 'atendido')),
  nota_autoridad  VARCHAR(500),
  atendido_por    INTEGER      REFERENCES usuarios (id),
  creado_en       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  actualizado_en  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS planes_familiares (
  usuario_id           INTEGER PRIMARY KEY REFERENCES usuarios (id) ON DELETE CASCADE,
  punto_reunion        VARCHAR(250),
  albergue_id          INTEGER REFERENCES albergues (id) ON DELETE SET NULL,
  contacto_externo     VARCHAR(160),
  necesidades          VARCHAR(500),
  mochila              JSONB       NOT NULL DEFAULT '[]'::jsonb,
  actualizado_en       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_albergues_region ON albergues (region_id);
CREATE INDEX IF NOT EXISTS idx_zonas_region     ON zonas_riesgo (region_id);
CREATE INDEX IF NOT EXISTS idx_reportes_region  ON reportes (region_id, estado);
CREATE INDEX IF NOT EXISTS idx_reportes_usuario ON reportes (usuario_id);

-- ============================================================
-- AO-406: acceso con Google, términos y recuperación de contraseña
-- ============================================================

-- Identificador de la cuenta de Google (solo si la persona entra con Google)
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS google_sub VARCHAR(64) UNIQUE;
-- Momento en que la persona aceptó los Términos y el Aviso de Privacidad
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS terminos_aceptados_en TIMESTAMPTZ;

-- Enlaces para crear una nueva contraseña. Se guarda el hash SHA-256 del token, nunca el token.
CREATE TABLE IF NOT EXISTS recuperaciones (
  id          SERIAL PRIMARY KEY,
  usuario_id  INTEGER     NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  token_hash  CHAR(64)    NOT NULL UNIQUE,
  expira_en   TIMESTAMPTZ NOT NULL,
  usada_en    TIMESTAMPTZ,
  creada_en   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_recuperaciones_usuario ON recuperaciones (usuario_id);

-- ============================================================
-- AO-411 a AO-415: correcciones de la revisión (verificación de correo y perfil)
-- ============================================================

-- Las cuentas que ya existían (y el administrador creado por script) quedan verificadas.
-- Las que se registran con formulario nacen sin verificar (lo indica crearUsuario).
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS correo_verificado BOOLEAN NOT NULL DEFAULT TRUE;
-- FALSE cuando la cuenta se creó con Google y la persona nunca eligió una contraseña propia.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS password_definida BOOLEAN NOT NULL DEFAULT TRUE;

-- Código de 6 dígitos para confirmar el correo. Se guarda su hash SHA-256, nunca el código.
CREATE TABLE IF NOT EXISTS verificaciones_correo (
  usuario_id   INTEGER PRIMARY KEY REFERENCES usuarios (id) ON DELETE CASCADE,
  codigo_hash  CHAR(64)    NOT NULL,
  expira_en    TIMESTAMPTZ NOT NULL,
  intentos     INTEGER     NOT NULL DEFAULT 0,
  enviado_en   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Teléfono opcional (10 dígitos) que la persona agrega desde «Mi perfil»
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS telefono VARCHAR(10);
-- Al cambiar o restablecer la contraseña se cierran todas las sesiones abiertas:
-- los tokens emitidos antes de esta fecha dejan de servir.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS sesiones_desde TIMESTAMPTZ;

-- ============================================================
-- AO-428: aviso por correo de alertas críticas y altas
-- ============================================================
-- Cada persona decide en «Mi perfil» si recibe por correo las alertas críticas y altas de su región.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS avisos_correo BOOLEAN NOT NULL DEFAULT TRUE;

-- ============================================================
-- AO-429: albergues con datos oficiales
-- ============================================================
-- Protección Civil publica nombre y localidad de los refugios, pero no siempre su cupo:
-- la capacidad puede quedar vacía («cupo no reportado»).
ALTER TABLE albergues ALTER COLUMN capacidad DROP NOT NULL;
-- De dónde sale el dato (p. ej. «CEPCyGR Oaxaca, junio 2026»)
ALTER TABLE albergues ADD COLUMN IF NOT EXISTS fuente VARCHAR(200);
-- TRUE en los datos de demostración (database/seed-ejemplo.sql); la app los marca como «Dato de ejemplo»
ALTER TABLE albergues ADD COLUMN IF NOT EXISTS es_ejemplo BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE zonas_riesgo ADD COLUMN IF NOT EXISTS es_ejemplo BOOLEAN NOT NULL DEFAULT FALSE;

-- ============================================================
-- AO-430: correcciones de la revisión del Equipo 1
-- ============================================================
-- Una solicitud de autoridad que aún no se aprueba (o que se rechazó) es una cuenta de ciudadano:
-- así la persona puede usar la app mientras espera y no se queda sin acceso si la rechazan.
-- Al aprobarla, la cuenta pasa a rol «autoridad».
UPDATE usuarios u SET rol = 'ciudadano'
FROM autoridades a
WHERE a.usuario_id = u.id AND u.rol = 'autoridad' AND a.estado_validacion <> 'aprobada';

-- ============================================================
-- AO-425: eliminar mi cuenta (derechos ARCO)
-- ============================================================
-- Al borrar una cuenta, sus reportes se conservan sin dueño para no perder el historial de Protección Civil.
ALTER TABLE reportes ALTER COLUMN usuario_id DROP NOT NULL;
ALTER TABLE reportes DROP CONSTRAINT IF EXISTS reportes_usuario_id_fkey;
ALTER TABLE reportes ADD CONSTRAINT reportes_usuario_id_fkey
  FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE SET NULL;
-- Quién atendió un reporte o validó una autoridad: si esa cuenta se borra, el dato queda vacío
ALTER TABLE reportes DROP CONSTRAINT IF EXISTS reportes_atendido_por_fkey;
ALTER TABLE reportes ADD CONSTRAINT reportes_atendido_por_fkey
  FOREIGN KEY (atendido_por) REFERENCES usuarios (id) ON DELETE SET NULL;
ALTER TABLE autoridades DROP CONSTRAINT IF EXISTS autoridades_validada_por_fkey;
ALTER TABLE autoridades ADD CONSTRAINT autoridades_validada_por_fkey
  FOREIGN KEY (validada_por) REFERENCES usuarios (id) ON DELETE SET NULL;

-- ============================================================
-- AO-431: varios planes familiares por cuenta (ver, editar y eliminar)
-- ============================================================
-- Cada persona puede tener varios planes (p. ej. «Casa», «Trabajo de mamá», «Casa de los abuelos»).
-- La mochila sigue en planes_familiares (una por cuenta).
CREATE TABLE IF NOT EXISTS planes (
  id                SERIAL PRIMARY KEY,
  usuario_id        INTEGER      NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  nombre            VARCHAR(60)  NOT NULL,
  punto_reunion     VARCHAR(250) NOT NULL,
  albergue_id       INTEGER      REFERENCES albergues (id) ON DELETE SET NULL,
  contacto_externo  VARCHAR(160) NOT NULL,
  necesidades       VARCHAR(500),
  creado_en         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  actualizado_en    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_planes_usuario ON planes (usuario_id);

-- El plan único que ya existía pasa a la tabla nueva como «Mi familia» (una sola vez por cuenta)
ALTER TABLE planes_familiares ADD COLUMN IF NOT EXISTS migrado BOOLEAN NOT NULL DEFAULT FALSE;
INSERT INTO planes (usuario_id, nombre, punto_reunion, albergue_id, contacto_externo, necesidades, creado_en, actualizado_en)
SELECT p.usuario_id, 'Mi familia', p.punto_reunion, p.albergue_id, p.contacto_externo, p.necesidades, p.actualizado_en, p.actualizado_en
FROM planes_familiares p
WHERE NOT p.migrado AND p.punto_reunion IS NOT NULL AND p.contacto_externo IS NOT NULL;
UPDATE planes_familiares SET migrado = TRUE WHERE NOT migrado;

-- ============================================================
-- AO-432: refugios reales de Valles Centrales
-- ============================================================
-- Historial del refugio: cuándo y por qué se habilitó (p. ej. «Se habilitó en abril de 2025 por un incendio»).
ALTER TABLE albergues ADD COLUMN IF NOT EXISTS nota VARCHAR(300);

-- AO-422: registro de accesos fallidos (contraseña incorrecta, código equivocado, demasiados intentos, etc.).
-- Lo consulta el administrador en «Seguridad». Se guardan 90 días; nunca se guarda la contraseña escrita.
CREATE TABLE IF NOT EXISTS accesos_fallidos (
    id         SERIAL PRIMARY KEY,
    correo     VARCHAR(160),
    ip         VARCHAR(64),
    motivo     VARCHAR(40)  NOT NULL,
    ruta       VARCHAR(80),
    agente     VARCHAR(200),
    creado_en  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_accesos_fallidos_fecha ON accesos_fallidos (creado_en DESC);

-- Notificaciones push (PWA): cada navegador o celular donde la persona activó los avisos.
-- El servidor manda el aviso al «endpoint» del navegador, cifrado con las llaves p256dh y auth.
CREATE TABLE IF NOT EXISTS suscripciones_push (
    id          SERIAL PRIMARY KEY,
    usuario_id  INTEGER      NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    endpoint    TEXT         NOT NULL UNIQUE,
    p256dh      VARCHAR(200) NOT NULL,
    auth        VARCHAR(100) NOT NULL,
    creado_en   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_suscripciones_push_usuario ON suscripciones_push (usuario_id);

-- Observaciones de la revisión final:
-- 1) La alerta se publica para un municipio (la región sale de ese municipio).
ALTER TABLE alertas ADD COLUMN IF NOT EXISTS municipio VARCHAR(120);
-- 2) El administrador puede retirar la acreditación de autoridad a una cuenta aprobada.
ALTER TABLE autoridades DROP CONSTRAINT IF EXISTS autoridades_estado_validacion_check;
ALTER TABLE autoridades ADD CONSTRAINT autoridades_estado_validacion_check
  CHECK (estado_validacion IN ('pendiente', 'aprobada', 'rechazada', 'retirada'));

-- 3) Un correo cuya cuenta se eliminó puede registrarse de nuevo solo 3 veces (evita abusar de altas y bajas).
--    Se guarda el hash SHA-256 del correo, no el correo: tras borrar la cuenta no queda el dato personal.
CREATE TABLE IF NOT EXISTS correos_eliminados (
    correo_hash  CHAR(64)    PRIMARY KEY,
    veces        INTEGER     NOT NULL DEFAULT 0,
    ultima_baja  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Avisos del panel: la autoridad recibe un aviso por cada reporte ciudadano de su región, y el
-- administrador por cada alerta que publican las autoridades y por los reportes de su región.
-- La tabla de notificaciones ahora guarda avisos de alerta o de reporte.
ALTER TABLE notificaciones ALTER COLUMN alerta_id DROP NOT NULL;
ALTER TABLE notificaciones ADD COLUMN IF NOT EXISTS reporte_id INTEGER REFERENCES reportes (id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS uq_notificaciones_usuario_reporte ON notificaciones (usuario_id, reporte_id) WHERE reporte_id IS NOT NULL;
-- Municipio del reporte: el más cercano a la ubicación que mandó el ciudadano (dentro de su región)
ALTER TABLE reportes ADD COLUMN IF NOT EXISTS municipio VARCHAR(120);

-- Avisos generales (no ligados a una alerta ni a un reporte nuevo): cambios en tu reporte, resultado de
-- tu solicitud de autoridad, permiso retirado, cambio de región, solicitud nueva para el administrador.
ALTER TABLE notificaciones ADD COLUMN IF NOT EXISTS tipo_aviso VARCHAR(30);
ALTER TABLE notificaciones ADD COLUMN IF NOT EXISTS titulo_aviso VARCHAR(160);
ALTER TABLE notificaciones ADD COLUMN IF NOT EXISTS cuerpo_aviso VARCHAR(600);
ALTER TABLE notificaciones ADD COLUMN IF NOT EXISTS enlace VARCHAR(200);

-- Reporte «Otro»: el ciudadano describe en pocas palabras qué tipo de incidente es (p. ej. «Fuga de gas»)
ALTER TABLE reportes ADD COLUMN IF NOT EXISTS tipo_otro VARCHAR(80);
-- «Limpiar notificaciones»: se ocultan de la campana sin borrarlas (siguen contando en las métricas)
ALTER TABLE notificaciones ADD COLUMN IF NOT EXISTS oculta BOOLEAN NOT NULL DEFAULT FALSE;

-- Edición de alertas: cuándo se actualizó por última vez (nivel, indicaciones, vigencia...)
ALTER TABLE alertas ADD COLUMN IF NOT EXISTS actualizada_en TIMESTAMPTZ;

-- Cambios de región que hace una autoridad desde «Mi perfil»: quién, de dónde a dónde, por qué y cuándo.
-- Quedan como registro para el administrador (las alertas de una autoridad dependen de su región).
CREATE TABLE IF NOT EXISTS cambios_region (
  id                  SERIAL PRIMARY KEY,
  usuario_id          INTEGER NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  region_anterior_id  INTEGER REFERENCES regiones (id),
  region_nueva_id     INTEGER NOT NULL REFERENCES regiones (id),
  motivo              VARCHAR(300) NOT NULL,
  creado_en           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cambios_region_usuario ON cambios_region (usuario_id, creado_en);
