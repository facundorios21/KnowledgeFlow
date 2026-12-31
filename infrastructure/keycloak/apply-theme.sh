#!/bin/bash
# Turns on the KnowledgeFlow theme, in Spanish, in a realm that already exists. Users, passwords
# and clients stay as they are. Run it inside the container (see themes/README.md).
set -euo pipefail
kcadm=/opt/keycloak/bin/kcadm.sh
config=$(mktemp)
trap 'rm -f "$config"' EXIT

"$kcadm" config credentials --config "$config" --server http://localhost:8080 --realm master \
  --user "$KC_BOOTSTRAP_ADMIN_USERNAME" --password "$KC_BOOTSTRAP_ADMIN_PASSWORD"
"$kcadm" update realms/KnowledgeFlow --config "$config" \
  -s loginTheme=knowledgeflow \
  -s internationalizationEnabled=true \
  -s 'supportedLocales=["es"]' \
  -s defaultLocale=es
echo "Listo: el realm KnowledgeFlow ya usa el tema knowledgeflow."
