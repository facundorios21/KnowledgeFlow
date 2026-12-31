#!/bin/bash
# Makes a registered user an administrator of KnowledgeFlow. Runs inside the keycloak container:
#   docker compose ... exec -T keycloak bash -s USERNAME < infrastructure/production/make-admin.sh
set -euo pipefail
config=$(mktemp)
trap 'rm -f "$config"' EXIT
kcadm() { /opt/keycloak/bin/kcadm.sh "$@" --config "$config"; }

kcadm config credentials --server http://localhost:8080/auth --realm master \
  --user "$KC_BOOTSTRAP_ADMIN_USERNAME" --password "$KC_BOOTSTRAP_ADMIN_PASSWORD"
kcadm add-roles -r KnowledgeFlow --uusername "${1:?Missing username}" --rolename ADMIN
echo "Listo: $1 es administrador desde su próximo ingreso."
