# syntax=docker/dockerfile:1
# Comptes de Révision DEMS : PocketBase (un seul binaire Go, base SQLite), service « comptes » du projet app-dems.
# - comptes (adresse électronique + mot de passe haché par PocketBase), progression et options de chaque compte ;
# - schéma et règles d'accès dans pb_migrations/ (appliqués au démarrage) ; règles complémentaires dans pb_hooks/ ;
# - l'interface d'administration /_/ n'est jamais publiée : Caddy la bloque, accès par tunnel SSH seulement.
# Construction (sur le VPS) : docker build --build-arg PB_VERSION=<version> -t 127.0.0.1:8050/app-dems-comptes:<version> serveur
ARG PB_VERSION=0.36.7

FROM alpine:3.22 AS telechargement
ARG PB_VERSION
RUN apk add --no-cache ca-certificates unzip wget
WORKDIR /t
# Archive officielle et liste d'empreintes publiées avec la version ; l'empreinte de l'archive doit y figurer.
RUN wget -q "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_amd64.zip" \
 && wget -q "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/checksums.txt" \
 && grep " pocketbase_${PB_VERSION}_linux_amd64.zip\$" checksums.txt | sha256sum -c - \
 && unzip -q "pocketbase_${PB_VERSION}_linux_amd64.zip" pocketbase && chmod 0755 pocketbase

FROM alpine:3.22
RUN apk add --no-cache ca-certificates tzdata wget && adduser -D -H -u 10030 comptes && install -d -o 10030 -g 10030 /pb /pb/pb_data
COPY --from=telechargement /t/pocketbase /usr/local/bin/pocketbase
COPY pb_migrations /pb/pb_migrations
COPY pb_hooks /pb/pb_hooks
USER 10030
WORKDIR /pb
EXPOSE 8090
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD wget -q -O /dev/null -T 4 http://127.0.0.1:8090/api/health || exit 1
CMD ["pocketbase", "serve", "--http=0.0.0.0:8090", "--dir=/pb/pb_data", "--migrationsDir=/pb/pb_migrations", "--hooksDir=/pb/pb_hooks", "--automigrate=false"]
