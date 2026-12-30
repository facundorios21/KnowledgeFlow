# KnowledgeFlow — Keycloak Infrastructure

Contains Keycloak configuration, realm definitions (`KnowledgeFlow` realm), client templates (OIDC SPA with PKCE, backend client), and role mappings (`ADMIN`, `USER`).

## Login theme

`themes/knowledgeflow` gives the login, registration and password screens the look of the app, in Spanish. Only the page shell (`template.ftl`), the expired page, the styles and the texts are ours. The other forms come from Keycloak's `base` theme. The colors are copied from `frontend/src/styles.css`: change both together.

A new environment uses the theme from the start. `--import-realm` skips realms that already exist, so an environment created before the theme needs these two commands once, with the services running. They keep the users, their passwords and the clients:

```bash
docker compose up -d keycloak
docker compose exec keycloak bash /opt/keycloak/data/import/apply-theme.sh
```

Wait until Keycloak is healthy (`docker compose ps`) before the second one. In Git Bash on Windows, put `MSYS_NO_PATHCONV=1` before it.

The script signs in with `KEYCLOAK_ADMIN` and `KEYCLOAK_ADMIN_PASSWORD`. If that password was changed later, use the admin console instead, in the `KnowledgeFlow` realm:

1. **Realm settings → Themes → Login theme:** `knowledgeflow`.
2. **Realm settings → Localization:** turn on *Internationalization*, and leave *Español* as the only supported locale and the default one.

Password recovery needs a mail server, in **Realm settings → Email**. Without one, the screen shows an error when it tries to send the email.
