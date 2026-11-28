#!/usr/bin/env bash
# AO-421 · Respaldo de la base de datos de AlertaOax.
# Uso manual:   bash ~/AlertaOax/deploy/respaldo-bd.sh
# Automático:   bash ~/AlertaOax/deploy/instalar-respaldo.sh  (lo programa todos los días con cron)
#
# Lee la conexión de backend/.env, guarda un respaldo comprimido (formato personalizado de pg_dump)
# en ~/respaldos/bd/, comprueba que se pueda leer y borra los que tengan más de DIAS_RESPALDO días (14 por omisión).
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$REPO/backend/.env"
DESTINO="${DESTINO_RESPALDO:-$HOME/respaldos/bd}"
DIAS="${DIAS_RESPALDO:-14}"

falla() { echo "$(date '+%F %T') ERROR: $*" >&2; exit 1; }
[ -f "$ENV_FILE" ] || falla "No existe $ENV_FILE."
command -v pg_dump >/dev/null || falla "Falta pg_dump (sudo apt install postgresql-client)."

# Toma una variable del .env sin ejecutar el archivo (acepta valores con o sin comillas)
leer() { grep -E "^$1=" "$ENV_FILE" | tail -n1 | cut -d= -f2- | sed -e 's/^["'\'']//' -e 's/["'\'']$//' -e 's/\r$//'; }
DB_HOST="$(leer DB_HOST)"; DB_PORT="$(leer DB_PORT)"; DB_NAME="$(leer DB_NAME)"; DB_USER="$(leer DB_USER)"; DB_PASSWORD="$(leer DB_PASSWORD)"
[ -n "$DB_NAME" ] && [ -n "$DB_USER" ] || falla "Faltan DB_NAME o DB_USER en backend/.env."

umask 077
mkdir -p "$DESTINO"

# La contraseña va en un archivo temporal (.pgpass) y no en la línea de comandos, para que no aparezca en `ps`
PGPASS_TMP="$(mktemp)"
trap 'rm -f "$PGPASS_TMP"' EXIT
printf '%s:%s:%s:%s:%s\n' "${DB_HOST:-localhost}" "${DB_PORT:-5432}" "$DB_NAME" "$DB_USER" "$(printf '%s' "$DB_PASSWORD" | sed 's/[\\:]/\\&/g')" > "$PGPASS_TMP"
export PGPASSFILE="$PGPASS_TMP"

ARCHIVO="$DESTINO/alertaoax_$(date +%Y-%m-%d_%H%M).dump"
pg_dump -h "${DB_HOST:-localhost}" -p "${DB_PORT:-5432}" -U "$DB_USER" -d "$DB_NAME" \
  --format=custom --no-owner --no-privileges --file="$ARCHIVO.tmp" || { rm -f "$ARCHIVO.tmp"; falla "pg_dump no pudo respaldar $DB_NAME."; }

# Un respaldo que no se puede leer no sirve: se revisa antes de darlo por bueno
pg_restore --list "$ARCHIVO.tmp" >/dev/null || { rm -f "$ARCHIVO.tmp"; falla "El respaldo salió dañado y se descartó."; }
mv "$ARCHIVO.tmp" "$ARCHIVO"

BORRADOS="$(find "$DESTINO" -maxdepth 1 -name 'alertaoax_*.dump' -mtime "+$DIAS" -print -delete | wc -l)"
echo "$(date '+%F %T') OK: $(basename "$ARCHIVO") ($(du -h "$ARCHIVO" | cut -f1)). Respaldos guardados: $(find "$DESTINO" -maxdepth 1 -name 'alertaoax_*.dump' | wc -l). Borrados por antigüedad: $BORRADOS."
