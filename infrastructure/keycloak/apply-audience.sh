#!/bin/bash
# Adds the audience that the backend requires to the tokens of a realm that already exists.
# Users, passwords and everything else stay as they are, and running it again changes nothing.
# Run it inside the container (see README.md).
set -euo pipefail
kcadm=/opt/keycloak/bin/kcadm.sh
config=$(mktemp)
trap 'rm -f "$config"' EXIT
name=knowledgeflow-backend-audience

"$kcadm" config credentials --config "$config" --server http://localhost:8080 --realm master \
  --user "$KC_BOOTSTRAP_ADMIN_USERNAME" --password "$KC_BOOTSTRAP_ADMIN_PASSWORD"
client=$("$kcadm" get clients --config "$config" -r KnowledgeFlow \
  -q clientId=knowledgeflow-frontend --fields id --format csv --noquotes)
mappers=$("$kcadm" get "clients/$client/protocol-mappers/models" --config "$config" \
  -r KnowledgeFlow --fields name --format csv --noquotes)
if grep -qx "$name" <<< "$mappers"; then
  echo "El mapper $name ya estaba."
  exit 0
fi
"$kcadm" create "clients/$client/protocol-mappers/models" --config "$config" -r KnowledgeFlow \
  -s name="$name" -s protocol=openid-connect -s protocolMapper=oidc-audience-mapper \
  -s 'config."included.client.audience"=knowledgeflow-backend' \
  -s 'config."access.token.claim"=true' -s 'config."id.token.claim"=false'
echo "Listo: los tokens nuevos ya incluyen la audiencia del backend."
