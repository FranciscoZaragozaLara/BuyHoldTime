# Despliegue en VPS de Hostinger (Docker Compose)

Arquitectura: Traefik (80/443, HTTPS automático) → frontend Next.js → `/backend/*` → API NestJS → Postgres.
Solo Traefik publica puertos. La API y la base quedan en la red interna.

## 0. Probar antes en tu Mac (Docker Desktop)
```bash
cp -n .env.production.example .env.production   # -n: no sobrescribe uno existente. Valores de prueba; DOMAIN=localhost no emite HTTPS
docker compose --env-file .env.production -f docker-compose.prod.yml config > /dev/null && echo "compose OK"
docker build -f apps/backend/Dockerfile -t bht-backend .
docker build -f apps/frontend/Dockerfile -t bht-frontend .
```

## 1. Preparar el VPS
1. Crea un VPS con la plantilla **Ubuntu + Docker** de Hostinger.
2. En el DNS de tu dominio, registro **A** `@` → IP del VPS y **CNAME** `www` → `@` (el compose redirige www al dominio).
3. Abre 80 y 443 en el firewall del VPS.

### Traefik existente (VPS con otros sitios)
Si el VPS ya tiene un Traefik que publica 80/443 para otros sitios, este proyecto no levanta el suyo: se agrega
`docker-compose.shared-traefik.yml`, que conecta solo el frontend a la red de ese Traefik (Postgres y la API siguen en
la red interna). Los routers se llaman `buyholdtime` y `buyholdtime-www` para no chocar con los de otros sitios, y el
servicio del frontend es `bht-frontend` (su nombre queda como alias en la red compartida) y llama a la API por
`bht-backend`: así no se cruza con otros contenedores `frontend`/`backend` de la misma red.

Averigua en el VPS la red, el entrypoint HTTPS y el resolver de certificados del Traefik existente:
```bash
docker ps --format '{{.Names}}\t{{.Image}}' | grep -i traefik                      # nombre del contenedor
docker inspect <traefik> --format '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}'   # → TRAEFIK_NETWORK
docker inspect <traefik> --format '{{json .Config.Cmd}}' | tr ',' '\n' | grep -E 'entrypoints\.|certificatesresolvers\.'
# Si no hay flags, la configuración está en un archivo (traefik.yml/.toml): busca entryPoints y certificatesResolvers
docker inspect <traefik> --format '{{range .Mounts}}{{.Source}} -> {{.Destination}}{{"\n"}}{{end}}'
```
Ponlos en `.env.production` (`TRAEFIK_NETWORK`, `TRAEFIK_ENTRYPOINT` = el de 443, `TRAEFIK_CERTRESOLVER`) y usa en
todos los comandos de esta guía los dos archivos:
```bash
dc() { docker compose --env-file .env.production -f docker-compose.prod.yml -f docker-compose.shared-traefik.yml "$@"; }
dc config --services        # no debe listar «router»
```
`ACME_EMAIL` ya no hace falta (los certificados los emite el Traefik existente). Si ese Traefik no redirige HTTP → HTTPS
en su entrypoint de 80, las visitas por http:// darán 404: agrega la redirección en su configuración.

## 2. Código
```bash
mkdir -p ~/apps && cd ~/apps
git clone <repo BestTimeToInvest>  BestTimeToInvest
git clone <repo BackTesting>       BackTesting     # scripts Python + result_*.json
sudo chown -R 1000:1000 BackTesting                # el contenedor corre como uid 1000
cd BestTimeToInvest && git checkout <rama a desplegar>
cp -n .env.production.example .env.production && nano .env.production   # -n: no sobrescribe uno existente
```
Con Firebase: agrega tu dominio en **Authentication → Settings → Authorized domains**.

## 3. Datos (una sola vez)
En tu Mac (la base local corre en el contenedor `buyholdtime-db`):
```bash
docker exec buyholdtime-db pg_dump -U postgres -Fc buyholdtime > bht.dump
scp bht.dump usuario@IP_VPS:~/apps/BestTimeToInvest/
```
En el VPS:
```bash
docker compose --env-file .env.production -f docker-compose.prod.yml up -d database
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T database \
  pg_restore -U postgres -d buyholdtime --clean --if-exists < bht.dump
```
Copia también a `BackTesting/` del VPS los `result_*.json` que quieras conservar.

## 4. Levantar
```bash
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build
docker compose --env-file .env.production -f docker-compose.prod.yml logs -f backend
```
La API aplica `prisma migrate deploy` al arrancar. Abre `https://tudominio.com`.

## 5. Actualizar
```bash
git pull && docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build
```

## Analítica (Umami)
Estadísticas de visitas sin cookies en `https://stats.<dominio>` (Umami v3, servidor propio): visitas, páginas, países,
procedencia, dispositivos y eventos propios (`login`, `signup`, `onboarding_completed`, `strategy_open`; `src/lib/analytics.ts`).
Respeta «No rastrear» del navegador y solo cuenta el dominio de producción. Servicios `bht-umami` y `bht-umami-db` del
compose, en el perfil `analytics` (su base va en su propia red; no la cubre `db-backup`).

1. **DNS:** registro **A** `stats` → IP del VPS.
2. **`.env.production`:** descomenta `COMPOSE_PROFILES=analytics` y genera los secretos:
   ```bash
   sed -i -e "s|^# COMPOSE_PROFILES=analytics|COMPOSE_PROFILES=analytics|" \
     -e "s|^UMAMI_DB_PASSWORD=.*|UMAMI_DB_PASSWORD=$(openssl rand -hex 24)|" \
     -e "s|^UMAMI_APP_SECRET=.*|UMAMI_APP_SECRET=$(openssl rand -hex 32)|" \
     -e "s|^UMAMI_2FA_KEY=.*|UMAMI_2FA_KEY=$(openssl rand -hex 32)|" .env.production
   ```
   (Si tu `.env.production` es anterior a esta sección, copia antes esas líneas desde `.env.production.example`.)
3. **Levantar:** `dc up -d bht-umami` y espera `healthy` en `dc ps`.
4. **Entrar de inmediato** a `https://stats.<dominio>` con **admin / umami** y cambiar la contraseña (está expuesto a
   internet; activa también la verificación en dos pasos en el perfil).
5. **Registrar el sitio:** Settings → Websites → Add website (nombre BuyHoldTime, dominio `<dominio>`) → copia su
   **Website ID** a `NEXT_PUBLIC_UMAMI_WEBSITE_ID` en `.env.production` y recompila el frontend: `dc up -d --build bht-frontend`.
6. **No contar tus visitas:** en la consola del navegador, en tu sitio: `localStorage.setItem('umami.disabled', 1)`.

Comprobar: el HTML de la home trae `stats.<dominio>/script.js` y, al navegar, Umami muestra la visita en «Realtime».

## GuruFocus Scrapper desde la Mac
El scraper corre en la Mac (el scraping sale de su IP, no de la del sitio) y escribe en la base del VPS por un túnel SSH
con el rol limitado `gurufocus_scraper` (lee `tickers`, escribe `stocks`/`snapshots` y registra sus corridas). La base
escucha en `127.0.0.1:5433` del VPS (`DB_LOOPBACK_PORT`), nunca hacia internet.

1. **VPS** (como `deploy`): `git pull && dc up -d database` (publica la base en el loopback; Postgres se reinicia unos segundos).
2. **Mac** (Terminal, en el repo): `bash deploy/gurufocus-tunnel/setup.sh <IP del VPS>`. Pide la contraseña de `root`
   del VPS una vez y:
   - crea la llave `~/.ssh/bht_db_tunnel`, que en el VPS **solo** puede reenviar `127.0.0.1:5433` (sin consola);
   - crea el rol `gurufocus_scraper` (o le cambia la contraseña), guardada en `~/.config/buyholdtime/` (600);
   - instala el túnel como servicio de launchd (`com.buyholdtime.db-tunnel`, se reconecta solo; log en
     `~/Library/Logs/bht-db-tunnel.log`);
   - apunta el scraper al túnel: `backend/.env` (`localhost:15432`, modo nativo) y `.env` raíz (`host.docker.internal:15432`,
     modo Docker), con respaldo `.bak-<fecha>`;
   - prueba la conexión con el rol limitado (conteo de tickers/stocks/snapshots del VPS).
3. Arranca el scraper como siempre: sus datos llegan a producción. Si habías puesto `ALERT_IGNORE_SOURCES=gurufocus`
   en el VPS, quítalo tras la primera corrida correcta.

Túnel: `launchctl print gui/$(id -u)/com.buyholdtime.db-tunnel` (estado) · `launchctl kickstart -k gui/$(id -u)/com.buyholdtime.db-tunnel`
(reiniciar) · `launchctl bootout gui/$(id -u)/com.buyholdtime.db-tunnel` (quitar). Volver a la base local: restaurar el
`.env.bak-<fecha>` del scraper. El botón «Sincronizar acciones» del panel (GURUFOCUS_API_URL) necesitaría además un túnel
inverso hacia la Mac: no está configurado.

## Copias de seguridad
El servicio `db-backup` (`deploy/db-backup.sh`, imagen `postgres:15-alpine`) respalda la base todos los días a las
`BACKUP_TIME` UTC (03:30 por defecto, antes de los crons de la mañana) con `pg_dump -Fc`, verifica que el archivo se
pueda leer y rota: 7 diarios, 5 de domingo y 12 del día 1 (`BACKUP_KEEP_DAILY/WEEKLY/MONTHLY`). Los domingos restaura
el respaldo en una base temporal (`buyholdtime_restore_test`), compara tablas clave con la base en vivo y la borra.
Los archivos quedan en `BACKUP_DIR` del host (por defecto `./backups`, ignorado por git); el estado, en
`backups/last_ok`, `last_error` y `last_restore_test`. La base de desarrollo (~1.2 GB) da un respaldo de ~120 MB en
~7 s y su restauración tarda ~15 s; hay que contar con ~2× el tamaño de la base libre para la prueba de restauración.

```bash
dc() { docker compose --env-file .env.production -f docker-compose.prod.yml "$@"; }
dc logs db-backup                                   # corridas
dc exec db-backup sh /opt/db-backup.sh once          # respaldo ahora (p. ej. antes de un deploy)
dc exec db-backup sh /opt/db-backup.sh restore-test  # probar la restauración ahora
cat backups/last_ok backups/last_restore_test
```

**Fuera de la VPS (pendiente, decisión del usuario):** un respaldo que solo vive en el mismo disco no protege si se
pierde la VPS. Opciones: snapshots semanales del panel de Hostinger, o copiar `backups/` a otro lado (p. ej. `rclone`
a Backblaze B2 / S3, o `rsync` a tu Mac) con un cron del host.

**Restaurar** (reemplaza la base; primero un respaldo de lo actual):
```bash
dc exec db-backup sh /opt/db-backup.sh once
dc stop backend bht-frontend
dc exec db-backup sh -c 'dropdb buyholdtime && createdb buyholdtime && pg_restore --no-owner -d buyholdtime /backups/daily/ARCHIVO.dump'
dc start backend bht-frontend
```

## Monitoreo y alertas
El backend (`src/modules/ops`) revisa a las 08:30 ET todos los días y a las 23:45 ET entre semana:
- fuentes de datos **vencidas** o sin datos (el mismo monitor del panel de admin; "atrasada" no alerta);
- la **última corrida** de cada fuente en `data_source_runs` terminada en error (market-sync, EDGAR, laboratorio,
  P/E propio del Nasdaq…);
- **respaldos**: ninguno, el último de hace más de 26 h, un error posterior al último bueno, o la prueba de
  restauración fallida o de hace más de 8 días (lee `backups/last_*`, montado en solo lectura).

Avisa cuando aparece o se resuelve un problema y recuerda cada 24 h mientras siga. Canales (cada uno se activa solo
si sus variables están en `.env.production`):
- **Telegram:** crea un bot con @BotFather → `TELEGRAM_BOT_TOKEN`; escríbele un mensaje y toma tu `chat.id` de
  `https://api.telegram.org/bot<TOKEN>/getUpdates` → `TELEGRAM_CHAT_ID`.
- **Correo (Gmail):** contraseña de aplicación de Google → `SMTP_USER`, `SMTP_PASS`, `ALERT_EMAIL_TO` (opcionales
  `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`; por defecto smtp.gmail.com:465).
- `ALERT_IGNORE_SOURCES=gurufocus,…` silencia fuentes o corridas; `ALERTS_CRON=off` apaga la revisión.

Por los mismos canales llegan los **avisos de las escaleras** de QQQ y del S&P 500 (`SIGNAL_ALERTS=off` los apaga):
- **Acciones reales del día** (23:30 ET, con los cierres): compras T0–T4, ventas V1–V5 y red de seguridad (R), un
  mensaje por acción con el tramo, la mezcla 1×/3× y la regla que se cumplió.

Y dos **avisos informativos** que no compran (el primer día de cada racha por ruta):
- **Capitulación cercana (T0):** caída, velocidad y pánico cerca de los umbrales de T0. A las 15:45 ET con cotizaciones
  en vivo de Yahoo (la ventana dura 1–3 días) y a las 23:30 ET con los cierres.
- **Cerca de T1:** BHT < 60, volatilidad cerca, crédito fuera de crisis y caída en el umbral en los últimos 5 días;
  a las 23:30 ET.

Probar los canales:
```bash
dc exec -T -w /repo/apps/backend backend npx ts-node -r tsconfig-paths/register prisma/test-alert.ts
```
Si el backend se cae no puede avisar: da de alta un monitor externo gratuito (UptimeRobot, Better Stack…) sobre
`https://tudominio.com/` y `https://tudominio.com/backend/health` (responde `{"ok":true,"db":true}`, 503 si la base
no contesta).

## Si el backend queda "unhealthy" tras restaurar el dump (error P3009)
Pasa cuando la base de origen tiene cambios de esquema aplicados sin registrar en
`_prisma_migrations` (por ejemplo con `prisma db push`). Prisma intenta aplicar esas migraciones
otra vez, la tabla ya existe y se bloquea. Si la estructura ya está en la base, márcalas como aplicadas
(sustituye los nombres por los que falten en `prisma/migrations`):
```bash
docker compose --env-file .env.production -f docker-compose.prod.yml run --rm --no-deps backend sh -c '
for m in 20261028120000_add_thermo_history 20261028130000_add_bht_forward 20261028140000_add_bht_parts 20261028150000_add_hy_bonus 20261109000000_add_oil_bonus; do
  pnpm exec prisma migrate resolve --applied "$m"
done
pnpm exec prisma migrate status'
docker compose --env-file .env.production -f docker-compose.prod.yml up -d
```
`P3008` en alguna línea solo indica que esa migración ya estaba registrada.

## Docker Engine 29
Traefik debe ser v3.6.1 o superior; las versiones anteriores no ven los contenedores y todo responde
"404 page not found". El compose ya usa `traefik:v3.6`.

## Refresco semanal del CAPE de Shiller (sustituye al launchd del Mac)
`refresh-shiller-weekly.sh` descarga el Excel de Yale, regenera los CSV y recalcula termómetro y BHT.
En el VPS se programa con cron del host (lunes 08:00 hora del servidor):
```bash
crontab -e
0 8 * * 1  cd ~/apps/BestTimeToInvest && docker compose --env-file .env.production -f docker-compose.prod.yml exec -T -e BE=/repo/apps/backend backend sh /opt/backtesting/refresh-shiller-weekly.sh
```
El log queda dentro del contenedor en `/tmp/shiller-weekly.log`. Al arrancar, el backend genera por sí solo
los CSV de `/tmp` si faltan (`apps/backend/docker/bootstrap-shiller.sh`) y el Excel descargado persiste en el volumen `bht_data`.

## Precios diarios de los tickers

El backend sincroniza solo los precios históricos y las métricas de los tickers (Yahoo) de lunes a viernes a las 23:00 hora de Nueva York (cron en el propio backend, `TickerSyncScheduler`). No hay que programar nada en el VPS.
Para ejecutarlo a mano: `docker compose --env-file .env.production -f docker-compose.prod.yml exec -T backend node -e "fetch('http://localhost:4000/tickers/sync',{method:'POST',headers:{'x-api-key':process.env.SYNC_API_KEY}}).then(r=>r.text()).then(console.log)"`.
Para desactivarlo, define `TICKER_SYNC_CRON=off` en el servicio `backend`.

## Informes SEC EDGAR

El backend actualiza solo el EPS trimestral, utilidad neta, ingresos y acciones (`prisma/sync-all-stocks-edgar.ts`) los domingos a las 03:00 hora de Nueva York. Si defines `FMP_API_KEY` también incorpora los trimestres más recientes de FMP; sin ella usa la clave `demo`, muy limitada.
Ejecución manual de un ticker: `docker compose --env-file .env.production -f docker-compose.prod.yml exec -T -w /repo/apps/backend -e SYMBOLS=AAPL backend npx ts-node prisma/sync-all-stocks-edgar.ts` (sin `SYMBOLS` recorre todos).
Para desactivar el cron define `EDGAR_SYNC_CRON=off` en el servicio `backend`.

## Notas
- Los scripts de BackTesting que corren en tu Mac contra la API ya no la ven en `localhost:4000` del VPS.
  Si quieres seguir lanzándolos desde fuera, expón la API con una regla de Traefik propia
  (`api.tudominio.com`) y usa `SYNC_API_KEY`.
- Fija versiones exactas en `apps/backend/docker/python-requirements.txt` (`pip freeze`).
- **Límite de peticiones por IP** (`apps/backend/src/config/rate-limit.ts`): el backend toma la IP del cliente del
  `X-Forwarded-For` que pone Traefik (confía solo en loopback y redes privadas). La red interna (render de Next, cron,
  scripts dentro del VPS) y las peticiones con `x-api-key` válida no se limitan. Si se pone Cloudflare u otro CDN
  delante, todas las visitas llegarían con IPs del CDN: habría que leer `CF-Connecting-IP` (o fijar sus rangos como
  proxies de confianza) antes de activarlo. Respuesta al pasar el límite: 429 con `Retry-After-short`/`-long`/`-global`.
- **Proyección de EPS de la ficha** (`apps/backend/src/modules/ticker/domain/eps-projection.ts`): por defecto mezcla
  60 % consenso de analistas (snapshot de GuruFocus) con 40 % modelo propio. `ANALYST_BLEND=off` en el entorno del
  backend la deja solo con el modelo propio (por ejemplo, si GuruFocus lo pide o al cambiar a una fuente licenciada).
