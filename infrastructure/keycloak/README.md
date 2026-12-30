# KnowledgeFlow — Keycloak Infrastructure

Contains Keycloak configuration, realm definitions (`KnowledgeFlow` realm), client templates (OIDC SPA with PKCE, backend client), and role mappings (`ADMIN`, `USER`).

## Token audience

The backend rejects (401) access tokens whose `aud` claim does not include `KEYCLOAK_AUDIENCE` (default: `knowledgeflow-backend`). The realm adds that value through the `knowledgeflow-backend-audience` mapper on the `knowledgeflow-frontend` client.

`--import-realm` skips realms that already exist, so an environment created before this mapper needs it added once, with Keycloak running:

```bash
docker compose exec keycloak bash /opt/keycloak/data/import/apply-audience.sh
```

In Git Bash on Windows, put `MSYS_NO_PATHCONV=1` before it. The same change by hand, in the admin console: **Clients → knowledgeflow-frontend → Client scopes → knowledgeflow-frontend-dedicated → Configure a new mapper (or Add mapper → By configuration) → Audience**, set *Included Client Audience* to `knowledgeflow-backend` and enable *Add to access token*. Then log in again to get a new token.
