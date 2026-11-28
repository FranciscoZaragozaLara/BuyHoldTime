#!/bin/sh
# Respaldos de Postgres en la VPS (servicio db-backup de docker-compose.prod.yml; imagen postgres:15-alpine).
#
#   db-backup.sh loop          (lo que corre el servicio) respaldo diario a BACKUP_TIME (UTC) y prueba de
#                              restauración los domingos después del respaldo
#   db-backup.sh once          un respaldo ahora
#   db-backup.sh restore-test  restaura el respaldo más reciente en una base temporal, compara tablas y la borra
#
# Respaldo: pg_dump en formato custom (comprimido), verificado con pg_restore --list antes de darlo por bueno.
# Rotación: BACKUP_KEEP_DAILY diarios, BACKUP_KEEP_WEEKLY de domingo y BACKUP_KEEP_MONTHLY del día 1.
# Estado para el monitoreo: $BACKUP_DIR/last_ok, last_error y last_restore_test (una línea con fecha y detalle).
# Conexión por las variables estándar de libpq (PGHOST, PGUSER, PGPASSWORD, PGDATABASE); la contraseña nunca se
# escribe en los archivos ni en el log.
set -u

DIR=${BACKUP_DIR:-/backups}
TIME=${BACKUP_TIME:-03:30}
KEEP_DAILY=${BACKUP_KEEP_DAILY:-7}
KEEP_WEEKLY=${BACKUP_KEEP_WEEKLY:-5}
KEEP_MONTHLY=${BACKUP_KEEP_MONTHLY:-12}
DB=${PGDATABASE:-buyholdtime}
# Tablas que la prueba de restauración compara con la base en vivo.
CHECK_TABLES=${BACKUP_CHECK_TABLES:-"tickers historical_prices bt_market_data bt_thermo_history users"}

now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
log() { echo "$(now) $*"; }
fail() { log "ERROR: $*"; echo "$(now) $*" > "$DIR/last_error"; return 1; }

prune() { # prune <carpeta> <cuántos conservar>
  ls -1t "$DIR/$1"/*.dump 2>/dev/null | tail -n +$(($2 + 1)) | while read -r f; do rm -f "$f"; done
}

backup() {
  mkdir -p "$DIR/daily" "$DIR/weekly" "$DIR/monthly" || return 1
  ts=$(date -u +%Y%m%d-%H%M)
  tmp="$DIR/.partial-$ts.dump"
  out="$DIR/daily/$DB-$ts.dump"
  log "respaldo de $DB → $out"
  pg_dump -Fc -Z 6 -d "$DB" -f "$tmp" || { rm -f "$tmp"; fail "pg_dump falló"; return 1; }
  pg_restore --list "$tmp" > /dev/null || { rm -f "$tmp"; fail "el respaldo no se puede leer (pg_restore --list)"; return 1; }
  mv "$tmp" "$out" || { fail "no se pudo mover el respaldo"; return 1; }
  [ "$(date -u +%u)" = 7 ] && cp "$out" "$DIR/weekly/"
  [ "$(date -u +%d)" = 01 ] && cp "$out" "$DIR/monthly/"
  prune daily "$KEEP_DAILY"; prune weekly "$KEEP_WEEKLY"; prune monthly "$KEEP_MONTHLY"
  size=$(du -h "$out" | cut -f1)
  echo "$(now) $out $size" > "$DIR/last_ok"
  rm -f "$DIR/last_error"
  log "respaldo listo ($size)"
}

count() { psql -d "$1" -Atc "SELECT count(*) FROM $2" 2>/dev/null; }

restore_test() {
  f=$(ls -1t "$DIR"/daily/*.dump 2>/dev/null | head -1)
  [ -n "$f" ] || { fail "no hay respaldos para probar"; return 1; }
  t="${DB}_restore_test"
  log "prueba de restauración de $f en $t"
  dropdb --if-exists "$t" && createdb "$t" || { fail "no se pudo crear la base temporal $t"; return 1; }
  if ! pg_restore --no-owner --no-privileges -d "$t" "$f" > /dev/null 2> "$DIR/.restore.err"; then
    # pg_restore sale con error también por avisos menores: se acepta solo si las tablas quedaron con datos.
    log "pg_restore terminó con avisos: $(tail -n 3 "$DIR/.restore.err" | tr '\n' ' ')"
  fi
  detail=""
  ok=1
  for tb in $CHECK_TABLES; do
    live=$(count "$DB" "$tb"); rest=$(count "$t" "$tb")
    detail="$detail $tb=${rest:-?}/${live:-?}"
    # Vacía o ausente en el respaldo cuando en vivo tiene datos: la restauración no sirve.
    if [ -n "$live" ] && [ "$live" -gt 0 ] && { [ -z "$rest" ] || [ "$rest" -eq 0 ]; }; then ok=0; fi
  done
  dropdb --if-exists "$t"
  rm -f "$DIR/.restore.err"
  if [ "$ok" = 1 ]; then
    echo "$(now) ok $f$detail" > "$DIR/last_restore_test"
    log "restauración correcta (respaldo/vivo):$detail"
  else
    echo "$(now) FALLO $f$detail" > "$DIR/last_restore_test"
    fail "la restauración dejó tablas vacías:$detail"
    return 1
  fi
}

loop() {
  log "servicio de respaldos: diario a las $TIME UTC en $DIR (diarios $KEEP_DAILY, semanales $KEEP_WEEKLY, mensuales $KEEP_MONTHLY)"
  last=""
  while true; do
    today=$(date -u +%F)
    if [ "$(date -u +%H:%M)" = "$TIME" ] && [ "$last" != "$today" ]; then
      last=$today
      if backup && [ "$(date -u +%u)" = 7 ]; then restore_test || true; fi
    fi
    sleep 30
  done
}

case "${1:-loop}" in
  loop) loop ;;
  once) backup ;;
  restore-test) restore_test ;;
  *) echo "uso: $0 [loop|once|restore-test]" >&2; exit 2 ;;
esac
