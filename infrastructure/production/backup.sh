#!/bin/bash
# Copies the databases and the files to backups/DATE. Run it from the root of the repository.
# The copy has personal data and password hashes: store it encrypted, on another machine.
set -euo pipefail
umask 077
compose() { docker compose -f docker-compose.prod.yml --env-file .env.production "$@"; }
folder="backups/$(date +%Y-%m-%d_%H%M%S)"
mkdir -p "$folder"

compose exec -T mongodb sh -c \
  'mongodump --quiet --archive --gzip -u root -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin -d knowledgeflow' \
  > "$folder/mongodb.gz"
compose exec -T keycloak-db pg_dump --clean --if-exists -U keycloak keycloak > "$folder/keycloak.sql"
compose exec -T backend tar -C uploads -cz . > "$folder/uploads.tar.gz"
echo "Copia guardada en $folder"
