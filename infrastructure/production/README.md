# KnowledgeFlow en producción

Una sola máquina con Docker. Caddy es lo único que se ve desde afuera: consigue y renueva el certificado HTTPS y reparte los pedidos.

| Dirección | Va a |
| :--- | :--- |
| `/api/*` y `/socket.io/*` | `backend` |
| `/auth/realms/KnowledgeFlow/*` y `/auth/resources/*` | `keycloak` |
| El resto de `/auth` | `404`: la consola de administración no queda en internet |
| Todo lo demás | `frontend` |

`docker-compose.prod.yml` es un archivo aparte, con volúmenes propios. No comparte datos, usuarios de ejemplo ni claves con `docker-compose.yml`, que es solo para desarrollo.

## Instalar

Hace falta un servidor con Docker y Compose, 4 GB de memoria, los puertos 80 y 443 abiertos y un dominio que apunte a él.

1. Copiar `.env.production.example` a `.env.production` y completarlo. Las claves se crean con `openssl rand -hex 32`. Guardar una copia fuera del servidor.
2. Levantar todo:

   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build --wait
   ```

3. Entrar al dominio, crear una cuenta y hacerla administradora, con su nombre de usuario:

   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.production \
     exec -T keycloak bash -s USUARIO < infrastructure/production/make-admin.sh
   ```

4. Revisar desde afuera que responda y que no muestre de más:

   ```bash
   bash infrastructure/production/check.sh DOMINIO
   ```

Para actualizar: hacer una copia de seguridad, traer los cambios con `git pull` y repetir los pasos 2 y 4.

`MONGO_*_PASSWORD` y `KEYCLOAK_*_PASSWORD` se aplican solo la primera vez, cuando se crean los datos. Cambiarlas después en el archivo no cambia las de las bases, y los servicios dejan de conectarse.

## Copias de seguridad

```bash
bash infrastructure/production/backup.sh
bash infrastructure/production/restore.sh backups/FECHA
```

La copia incluye MongoDB, las cuentas de Keycloak y los archivos subidos. Tiene datos personales: hay que guardarla cifrada y en otra máquina. Restaurar **reemplaza** los datos actuales y corta el servicio menos de un minuto. No se copia Redis: un documento que estaba en cola se vuelve a procesar desde su pantalla.

`docker compose down` conserva los datos. `down -v` los borra.

## Qué cambia respecto de desarrollo

- Las bases de datos no publican puertos ni tienen salida a internet, y MongoDB pide clave. La aplicación usa un usuario que solo accede a su base.
- El backend no arranca con la clave interna de desarrollo, solo acepta pedidos del dominio propio y no publica Swagger.
- El realm no tiene usuarios de ejemplo, pide claves de 10 caracteres y frena los intentos repetidos de adivinarlas.
- Los logs rotan: hasta 50 MB por servicio.

## Pendiente antes de abrirla al público

- **Correo:** sin un servidor SMTP en Keycloak no se puede verificar el email ni recuperar la clave. Por eso el realm oculta "Olvidé mi contraseña".
- **Keycloak al día:** solo la última versión recibe correcciones de seguridad. Antes de [actualizarlo](../keycloak/README.md#actualizar-keycloak) hay que hacer una copia.
- **Una sola copia de cada servicio:** si la máquina se cae, la aplicación también.

## Probarla en una PC

Con `DOMAIN=localhost` usa un certificado propio, que el navegador marca como no seguro. Conviene abrirla en una ventana privada: el navegador recuerda que `localhost` va por HTTPS y después no abre `http://localhost:5173`.
