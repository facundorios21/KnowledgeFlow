# KnowledgeFlow — Keycloak Infrastructure

Contains Keycloak configuration, realm definitions (`KnowledgeFlow` realm), client templates (OIDC SPA with PKCE, backend client), and role mappings (`ADMIN`, `USER`).

## Token audience

The backend rejects (401) access tokens whose `aud` claim does not include `KEYCLOAK_AUDIENCE` (default: `knowledgeflow-backend`). The realm adds that value through the `knowledgeflow-backend-audience` mapper on the `knowledgeflow-frontend` client.

`--import-realm` skips realms that already exist, so an environment created before this mapper needs it added once, with Keycloak running:

```bash
docker compose exec keycloak bash /opt/keycloak/data/import/apply-audience.sh
```

In Git Bash on Windows, put `MSYS_NO_PATHCONV=1` before it. The same change by hand, in the admin console: **Clients → knowledgeflow-frontend → Client scopes → knowledgeflow-frontend-dedicated → Configure a new mapper (or Add mapper → By configuration) → Audience**, set *Included Client Audience* to `knowledgeflow-backend` and enable *Add to access token*. Then log in again to get a new token.

## Actualizar Keycloak

La versión está fija en `docker-compose.yml` y `docker-compose.prod.yml`. Al arrancar, una versión nueva adapta la base de datos, y **después no se puede volver a la anterior sin una copia**.

1. Leer la [guía de cambios](https://www.keycloak.org/docs/latest/upgrading/) y comparar `themes/knowledgeflow/login/template.ftl` con el `template.ftl` del tema `base` nuevo.
2. Hacer una copia. En producción, con `infrastructure/production/backup.sh`. En desarrollo:

   ```bash
   docker compose exec -T keycloak-db pg_dump -U keycloak keycloak > keycloak.sql
   ```

   Tiene datos personales: no hay que subirla al repositorio.
3. Cambiar la versión en los dos archivos y correr `docker compose up -d --wait keycloak`.
4. Correr los tests E2E, y probar en el navegador el ingreso, el registro y la salida.

El archivo del realm tiene que llamarse `KnowledgeFlow-realm.json`: desde la versión 26, Keycloak no arranca si el nombre no coincide con el del realm.
