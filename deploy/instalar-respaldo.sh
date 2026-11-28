#!/usr/bin/env bash
# AO-421 · Programa el respaldo diario con cron (una sola vez; correrlo de nuevo no lo duplica).
# Uso: bash ~/AlertaOax/deploy/instalar-respaldo.sh
# Hora por omisión: 09:15 UTC = 3:15 a. m. en Oaxaca, cuando casi nadie usa la página.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HORA="${HORA_RESPALDO:-15 9}"   # «minuto hora» en UTC
LOG="$HOME/respaldos/respaldo.log"
LINEA="$HORA * * * bash $REPO/deploy/respaldo-bd.sh >> $LOG 2>&1 # alertaoax-respaldo"

mkdir -p "$HOME/respaldos"
( crontab -l 2>/dev/null | grep -v '# alertaoax-respaldo' || true; echo "$LINEA" ) | crontab -
echo "Respaldo diario programado:"
crontab -l | grep '# alertaoax-respaldo'

echo; echo "Haciendo un primer respaldo para comprobar que funciona..."
bash "$REPO/deploy/respaldo-bd.sh" | tee -a "$LOG"
