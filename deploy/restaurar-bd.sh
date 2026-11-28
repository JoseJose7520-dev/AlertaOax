#!/usr/bin/env bash
# AO-421 · Restaura la base de datos desde un respaldo hecho con respaldo-bd.sh.
# Uso: bash ~/AlertaOax/deploy/restaurar-bd.sh ~/respaldos/bd/alertaoax_2026-11-28_0915.dump
# OJO: reemplaza los datos actuales por los del respaldo. Antes hace un respaldo de seguridad del estado actual.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$REPO/backend/.env"
ARCHIVO="${1:-}"
falla() { echo "ERROR: $*" >&2; exit 1; }
[ -n "$ARCHIVO" ] && [ -f "$ARCHIVO" ] || falla "Indica el archivo .dump a restaurar. Disponibles:$(echo; ls -1t "$HOME/respaldos/bd/"*.dump 2>/dev/null | head -10)"
pg_restore --list "$ARCHIVO" >/dev/null || falla "El archivo no es un respaldo válido."

leer() { grep -E "^$1=" "$ENV_FILE" | tail -n1 | cut -d= -f2- | sed -e 's/^["'\'']//' -e 's/["'\'']$//' -e 's/\r$//'; }
DB_HOST="$(leer DB_HOST)"; DB_PORT="$(leer DB_PORT)"; DB_NAME="$(leer DB_NAME)"; DB_USER="$(leer DB_USER)"; DB_PASSWORD="$(leer DB_PASSWORD)"

echo "Vas a reemplazar los datos de la base «$DB_NAME» por los de $(basename "$ARCHIVO")."
read -r -p "Escribe RESTAURAR para continuar: " RESPUESTA
[ "$RESPUESTA" = "RESTAURAR" ] || falla "Cancelado. No se cambió nada."

echo "==> Respaldo de seguridad del estado actual"
bash "$REPO/deploy/respaldo-bd.sh"

umask 077
PGPASS_TMP="$(mktemp)"; trap 'rm -f "$PGPASS_TMP"' EXIT
printf '%s:%s:%s:%s:%s\n' "${DB_HOST:-localhost}" "${DB_PORT:-5432}" "$DB_NAME" "$DB_USER" "$(printf '%s' "$DB_PASSWORD" | sed 's/[\\:]/\\&/g')" > "$PGPASS_TMP"
export PGPASSFILE="$PGPASS_TMP"

echo "==> Restaurando"
pg_restore -h "${DB_HOST:-localhost}" -p "${DB_PORT:-5432}" -U "$DB_USER" -d "$DB_NAME" \
  --clean --if-exists --no-owner --no-privileges --single-transaction "$ARCHIVO"
pm2 restart "${PM2_APP:-alertaoax-api}" --update-env >/dev/null 2>&1 || true
echo "Listo. Base «$DB_NAME» restaurada desde $(basename "$ARCHIVO")."
