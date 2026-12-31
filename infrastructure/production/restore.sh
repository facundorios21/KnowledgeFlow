#!/bin/bash
# Replaces the current data with a copy made by backup.sh:
#   bash infrastructure/production/restore.sh backups/DATE
# The services must have been started once, with the same .env.production.
set -euo pipefail
compose() { docker compose -f docker-compose.prod.yml --env-file .env.production "$@"; }
folder="${1:?Missing the folder of the copy}"
for file in mongodb.gz keycloak.sql uploads.tar.gz; do
  [ -s "$folder/$file" ] || { echo "Falta $folder/$file"; exit 1; }
done

compose stop backend keycloak
compose exec -T mongodb sh -c \
  'mongorestore --quiet --drop --archive --gzip -u root -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin' \
  < "$folder/mongodb.gz"
# Emptied first: tables added by a newer Keycloak would stop it from upgrading an older copy
{ echo 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'; cat "$folder/keycloak.sql"; } |
  compose exec -T keycloak-db psql -q -v ON_ERROR_STOP=1 --single-transaction -U keycloak keycloak > /dev/null
compose run --rm --no-deps -T backend tar -C uploads -xz < "$folder/uploads.tar.gz"
compose up -d --wait
echo "Datos restaurados desde $folder"
