#!/bin/bash
# Checks from outside that an installation answers and that it does not show what it should not:
#   bash infrastructure/production/check.sh DOMAIN
set -uo pipefail
domain="${1:?Missing the domain}"
options=(--silent --max-time 10)
[ "$domain" = localhost ] && options+=(--insecure) # its certificate is not a public one
failed=0

expect() { # what it is, expected status, address, extra curl options
  local status
  status=$(curl "${options[@]}" "${@:4}" --output /dev/null --write-out '%{http_code}' "$3")
  if [ "$status" = "$2" ]; then
    echo "ok     $1"
  else
    echo "FALLA  $1: respondió $status en vez de $2"
    failed=1
  fi
}

# The certificate may take some seconds the first time
curl "${options[@]}" --retry 15 --retry-delay 2 --retry-all-errors --output /dev/null "https://$domain/"

expect "La aplicación abre" 200 "https://$domain/"
expect "HTTP lleva a HTTPS" 308 "http://$domain/"
expect "La API pide sesión" 401 "https://$domain/api/v1/documents"
expect "La documentación de la API no se publica" 404 "https://$domain/api/docs"
expect "La consola de Keycloak no se publica" 404 "https://$domain/auth/admin/"
expect "El realm administrador no se publica" 404 "https://$domain/auth/realms/master"
expect "Un usuario de ejemplo no puede entrar" 400 \
  "https://$domain/auth/realms/KnowledgeFlow/protocol/openid-connect/token" \
  --data "client_id=knowledgeflow-frontend&grant_type=password&username=admin_user&password=Admin123!"
expect "Los avisos en vivo se conectan" 101 \
  "https://$domain/socket.io/?EIO=4&transport=websocket" --http1.1 --max-time 3 \
  --header "Connection: Upgrade" --header "Upgrade: websocket" \
  --header "Sec-WebSocket-Version: 13" --header "Sec-WebSocket-Key: a25vd2xlZGdlZmxvdy0xMg=="

issuer=$(curl "${options[@]}" "https://$domain/auth/realms/KnowledgeFlow/.well-known/openid-configuration")
if [[ "$issuer" == *"\"issuer\":\"https://$domain/auth/realms/KnowledgeFlow\""* ]]; then
  echo "ok     El ingreso usa el dominio"
else
  echo "FALLA  El ingreso no usa https://$domain"
  failed=1
fi
exit "$failed"
