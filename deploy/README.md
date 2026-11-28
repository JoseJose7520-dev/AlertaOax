# Despliegue de AlertaOax

El sistema corre en una instancia EC2 de AWS (Ubuntu) con Nginx, PM2 y PostgreSQL. Para publicar una nueva versión después de fusionar un pull request, entra por SSH y ejecuta:

```
bash ~/AlertaOax/deploy/desplegar.sh
```

El script hace, en orden, y se detiene en el primer error:

1. Descarga la última versión de `main` (se niega si hay cambios sin guardar en el servidor).
2. Instala las dependencias del backend y aplica las migraciones (`npm run db:init`, que se puede repetir) y actualiza los albergues oficiales (`npm run db:albergues -- --solo-reales`, que además quita los albergues de ejemplo para que en el mapa solo haya refugios reales).
3. Reinicia la API con PM2 (`alertaoax-api`).
4. Compila el frontend (`npm run build`).
5. Publica la compilación en `/var/www/alertaoax` (conserva los archivos de verificación de Google Search Console).
6. Comprueba que `https://alertaoax.online/api/health` responda; si no, muestra los últimos registros de PM2.

Variables opcionales: `DESTINO` (carpeta de Nginx), `PM2_APP` (nombre del proceso), `URL_SALUD` (dirección de la revisión) y `SIN_PULL=1` (despliega lo que ya está en la carpeta, sin descargar).

Requisitos en el servidor: `backend/.env` configurado, PM2 instalado y el proceso `alertaoax-api` creado la primera vez con `pm2 start src/server.js --name alertaoax-api` dentro de `backend`.

## Respaldo diario de la base de datos (AO-421)

Se programa una sola vez (repetirlo no duplica la tarea):

```
bash ~/AlertaOax/deploy/instalar-respaldo.sh
```

Agrega a `cron` un respaldo todos los días a las 3:15 a. m. de Oaxaca (09:15 UTC) y hace uno de prueba en ese momento. Cada respaldo:

- se guarda en `~/respaldos/bd/alertaoax_AAAA-MM-DD_HHMM.dump` (formato comprimido de `pg_dump`);
- se revisa con `pg_restore --list` antes de darlo por bueno, y si sale dañado se descarta;
- toma la conexión de `backend/.env` y pasa la contraseña por un archivo temporal, no por la línea de comandos;
- borra los respaldos con más de 14 días (`DIAS_RESPALDO` para cambiarlo).

El resultado de cada noche queda en `~/respaldos/respaldo.log`. Comandos útiles:

```
bash ~/AlertaOax/deploy/respaldo-bd.sh          # respaldo manual en cualquier momento
ls -lh ~/respaldos/bd/                          # respaldos guardados
tail ~/respaldos/respaldo.log                   # cómo fueron los últimos
bash ~/AlertaOax/deploy/restaurar-bd.sh ~/respaldos/bd/alertaoax_2026-11-28_0915.dump
```

`restaurar-bd.sh` pide escribir `RESTAURAR`, hace antes un respaldo del estado actual y reinicia la API al terminar.

## Encabezados de seguridad (AO-422)

La API ya responde con los encabezados de `helmet`. Para la página (lo que sirve Nginx) se incluye `deploy/nginx/encabezados-seguridad.conf` dentro de `location / { ... }` del bloque HTTPS de `/etc/nginx/sites-enabled/alertaoax`:

```
include /home/ubuntu/AlertaOax/deploy/nginx/encabezados-seguridad.conf;
```

y luego `sudo nginx -t && sudo systemctl reload nginx`. Agrega HSTS, `nosniff`, bloqueo de iframes, `Referrer-Policy`, `Permissions-Policy` y una política de contenido (CSP) que solo permite cargar lo propio, el botón de Google y los mapas de OpenStreetMap. Se comprueba con `curl -sI https://alertaoax.online | grep -i -E "strict|frame|content-security"`.

Los accesos fallidos (contraseña o código incorrectos, Google rechazado, bloqueos por demasiados intentos) se guardan 90 días en la tabla `accesos_fallidos`, el administrador los consulta en **Administración → Seguridad** y también aparecen en `pm2 logs alertaoax-api` con la etiqueta `[seguridad]`.
