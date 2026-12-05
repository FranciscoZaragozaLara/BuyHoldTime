#!/bin/bash
# Conecta el GuruFocus Scrapper (que corre en esta Mac) a la base de producción del VPS por un túnel SSH.
# Arquitectura A (HANDOFF, P3): el scraping sale de la IP de la Mac; los datos se escriben en el VPS con el rol limitado
# gurufocus_scraper (solo tickers en lectura y stocks/snapshots; prisma/sql/gurufocus-scraper-role.sql).
#
# Uso, en la Mac (Terminal), una vez y después de `git pull` + `dc up -d database` en el VPS:
#   bash deploy/gurufocus-tunnel/setup.sh <IP del VPS>
# Pide la contraseña del administrador del VPS (root) una vez. Se puede repetir: es idempotente.
#
# Qué hace:
#  1. Llave SSH dedicada (~/.ssh/bht_db_tunnel) y contraseña del rol (~/.config/buyholdtime/, 600). Nada se imprime.
#  2. En el VPS: autoriza la llave para el usuario del túnel SOLO para reenviar 127.0.0.1:<DB_LOOPBACK_PORT> (sin consola,
#     restrict + permitopen + command="/bin/false": `restrict` no impide ejecutar comandos sueltos, el comando forzado
#     sí; el túnel (-N) no abre sesión y no le afecta) y crea el rol gurufocus_scraper (o le cambia la contraseña).
#  3. En la Mac: servicio de launchd que mantiene el túnel 127.0.0.1:<LOCAL_PORT> → base del VPS (se reconecta solo).
#  4. El scraper apunta al túnel: backend/.env (nativo, localhost) y .env raíz (Docker, host.docker.internal), con
#     respaldo de los archivos anteriores.
#  5. Prueba: conexión con el rol limitado y lectura de tickers/stocks/snapshots.
set -euo pipefail

VPS_HOST="${1:-${VPS_HOST:-}}"
[ -n "$VPS_HOST" ] || { echo "Uso: bash deploy/gurufocus-tunnel/setup.sh <IP del VPS>"; exit 1; }
VPS_ADMIN="${VPS_ADMIN:-root}"
TUNNEL_USER="${TUNNEL_USER:-deploy}"
VPS_APP_DIR="${VPS_APP_DIR:-/home/$TUNNEL_USER/apps/BestTimeToInvest}"
DB_LOOPBACK_PORT="${DB_LOOPBACK_PORT:-5433}"
LOCAL_PORT="${LOCAL_PORT:-15432}"
GF_DIR="${GF_DIR:-$HOME/Documents/AgyApps/GuruFocus Scrapper}"
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
SQL="$REPO/apps/backend/prisma/sql/gurufocus-scraper-role.sql"
KEY="$HOME/.ssh/bht_db_tunnel"
CONF="$HOME/.config/buyholdtime"
PWFILE="$CONF/gurufocus-vps-db-password"
LABEL="com.buyholdtime.db-tunnel"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/bht-db-tunnel.log"

[ -f "$SQL" ] || { echo "No encuentro $SQL"; exit 1; }
[ -d "$GF_DIR" ] || { echo "No encuentro el GuruFocus Scrapper en: $GF_DIR (usa GF_DIR=...)"; exit 1; }

echo "1/5 Llave del túnel y contraseña del rol"
mkdir -p "$HOME/.ssh" "$CONF"; chmod 700 "$HOME/.ssh" "$CONF"
[ -f "$KEY" ] || ssh-keygen -q -t ed25519 -N "" -C "bht-db-tunnel" -f "$KEY"
if [ ! -s "$PWFILE" ]; then (umask 077; openssl rand -hex 24 > "$PWFILE"); fi
PW="$(cat "$PWFILE")"
PUB="$(cat "$KEY.pub")"

echo "2/5 VPS: autorizar la llave (solo reenvío al puerto $DB_LOOPBACK_PORT) y crear el rol (pide la contraseña de $VPS_ADMIN)"
SQL_B64="$(base64 < "$SQL" | tr -d '\n')"
ssh -o StrictHostKeyChecking=accept-new "$VPS_ADMIN@$VPS_HOST" bash -s <<REMOTE
set -euo pipefail
H=\$(getent passwd "$TUNNEL_USER" | cut -d: -f6)
install -d -m 700 -o "$TUNNEL_USER" -g "$TUNNEL_USER" "\$H/.ssh"
AK="\$H/.ssh/authorized_keys"; touch "\$AK"
LINE='restrict,port-forwarding,permitopen="127.0.0.1:$DB_LOOPBACK_PORT",command="/bin/false" $PUB'
grep -qF "$PUB" "\$AK" && sed -i "\\|$PUB|d" "\$AK"
echo "\$LINE" >> "\$AK"
chown "$TUNNEL_USER:$TUNNEL_USER" "\$AK"; chmod 600 "\$AK"
cd "$VPS_APP_DIR"
dcx() { docker compose --env-file .env.production -f docker-compose.prod.yml -f docker-compose.shared-traefik.yml "\$@"; }
ss -ltn | grep -q "127.0.0.1:$DB_LOOPBACK_PORT " || { echo "La base no escucha en 127.0.0.1:$DB_LOOPBACK_PORT: corre antes git pull y dc up -d database en el VPS"; exit 1; }
EXISTS=\$(dcx exec -T database psql -U postgres -d buyholdtime -tAc "SELECT 1 FROM pg_roles WHERE rolname='gurufocus_scraper'" < /dev/null)  # < /dev/null: no leer el resto de este script
{
  echo "\\\\set ON_ERROR_STOP on"
  echo "\\\\set gf_password '$PW'"
  if [ "\$EXISTS" = "1" ]; then
    echo "ALTER ROLE gurufocus_scraper WITH LOGIN PASSWORD :'gf_password';"
    echo "$SQL_B64" | base64 -d | sed '/^CREATE ROLE/d'
  else
    echo "$SQL_B64" | base64 -d
  fi
} | dcx exec -T database psql -q -U postgres -d buyholdtime -f - > /dev/null
echo "  rol gurufocus_scraper listo (\$([ "\$EXISTS" = "1" ] && echo 'contraseña actualizada' || echo 'creado'))"
REMOTE

echo "3/5 Mac: servicio del túnel (launchd: $LABEL)"
mkdir -p "$(dirname "$PLIST")" "$(dirname "$LOG")"
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/bin/ssh</string><string>-N</string><string>-T</string>
    <string>-i</string><string>$KEY</string>
    <string>-o</string><string>BatchMode=yes</string>
    <string>-o</string><string>ExitOnForwardFailure=yes</string>
    <string>-o</string><string>ServerAliveInterval=30</string>
    <string>-o</string><string>ServerAliveCountMax=3</string>
    <string>-o</string><string>StrictHostKeyChecking=accept-new</string>
    <string>-L</string><string>127.0.0.1:$LOCAL_PORT:127.0.0.1:$DB_LOOPBACK_PORT</string>
    <string>$TUNNEL_USER@$VPS_HOST</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>20</integer>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
PLIST
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"

echo "4/5 Scraper: conexión por el túnel (respaldo .bak-$(date +%Y%m%d))"
URL_NATIVE="postgresql://gurufocus_scraper:$PW@localhost:$LOCAL_PORT/buyholdtime?schema=public"
URL_DOCKER="postgresql://gurufocus_scraper:$PW@host.docker.internal:$LOCAL_PORT/buyholdtime?schema=public"
set_var() { # archivo, variable, valor: comenta la línea anterior (# antes del túnel) y escribe la nueva
  local f="$1" k="$2" v="$3"
  [ -f "$f" ] || { echo "  (sin $f, se omite)"; return; }
  if grep -qxF "$k=\"$v\"" "$f"; then echo "  $f ya apunta al túnel"; return; fi
  cp -p "$f" "$f.bak-$(date +%Y%m%d)"
  if grep -q "^$k=" "$f"; then
    awk -v k="$k" -v v="$v" 'BEGIN{done=0} $0 ~ "^"k"=" && !done {print "# antes del túnel al VPS: " $0; print k"=\""v"\""; done=1; next} {print}' "$f" > "$f.tmp" && mv "$f.tmp" "$f"
  else
    printf '%s="%s"\n' "$k" "$v" >> "$f"
  fi
  chmod 600 "$f"
  echo "  $f → $k por el túnel"
}
set_var "$GF_DIR/backend/.env" DATABASE_URL "$URL_NATIVE"
set_var "$GF_DIR/.env" DOCKER_DATABASE_URL "$URL_DOCKER"

echo "5/5 Prueba con el rol limitado"
for i in $(seq 1 15); do nc -z 127.0.0.1 "$LOCAL_PORT" 2>/dev/null && break; sleep 1; done
nc -z 127.0.0.1 "$LOCAL_PORT" || { echo "  El túnel no abrió: revisa $LOG"; exit 1; }
if docker ps --format '{{.Names}}' | grep -qx buyholdtime-db; then
  docker exec -e PGPASSWORD="$PW" buyholdtime-db psql -h host.docker.internal -p "$LOCAL_PORT" -U gurufocus_scraper -d buyholdtime -tAc \
    "SELECT 'tickers=' || (SELECT count(*) FROM tickers) || ' stocks=' || (SELECT count(*) FROM stocks) || ' snapshots=' || (SELECT count(*) FROM snapshots) || ' último snapshot=' || coalesce((SELECT max(\"scrapeDate\")::date::text FROM snapshots), '—')" \
    | sed 's/^/  VPS: /' || echo "  (túnel abierto; no pude probar el rol desde Docker: revisa host.docker.internal)"
else
  echo "  Túnel abierto en 127.0.0.1:$LOCAL_PORT (sin contenedor local con psql para probar el rol)"
fi
# La llave del túnel no debe poder ejecutar nada en el VPS (solo reenviar el puerto de la base).
OUT="$(ssh -i "$KEY" -o BatchMode=yes -o IdentitiesOnly=yes -o ConnectTimeout=10 "$TUNNEL_USER@$VPS_HOST" 'echo BHT_CMD_OK' 2>/dev/null || true)"
if [[ "$OUT" == *BHT_CMD_OK* ]]; then
  echo "  ATENCIÓN: la llave del túnel todavía puede ejecutar comandos en el VPS"; exit 1
fi
echo "  La llave del túnel no puede ejecutar comandos en el VPS (solo el túnel)"
echo "Listo. Arranca el scraper como siempre: escribirá en la base del VPS."
