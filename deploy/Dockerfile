# syntax=docker/dockerfile:1
# WG-Intranet „Die Netten von Oben“
# Build aus dem Repository-Wurzelverzeichnis: docker build -f deploy/Dockerfile -t wg-intranet .

ARG NODE_VERSION=22.14.0

# ---- Stage 1: Frontend bauen ----
FROM node:${NODE_VERSION}-slim AS build
WORKDIR /app

# HINWEIS: Im Repository liegt noch keine package-lock.json. Deshalb fällt der
# Build auf `npm install` zurück. Sobald ein Lockfile eingecheckt ist
# (`npm install` lokal ausführen und package-lock.json committen), wird
# automatisch `npm ci` verwendet und der Build ist reproduzierbar.
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

COPY scripts ./scripts
COPY web ./web
COPY assets ./assets
RUN node scripts/build.mjs

# ---- Stage 2: Laufzeit-Image mit Produktionsdateien ----
FROM node:${NODE_VERSION}-slim AS runtime
ENV NODE_ENV=production \
    DATA_DIR=/data \
    PORT=8080 \
    HOST=0.0.0.0
WORKDIR /app

COPY package.json package-lock.json* ./
# Siehe Hinweis oben zum fehlenden Lockfile.
RUN if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi \
    && npm cache clean --force

COPY server ./server
COPY scripts/add-user.mjs ./scripts/add-user.mjs
COPY apps.json ./apps.json
COPY --from=build /app/web/dist ./web/dist

# /data gehört dem Nutzer „node“ (UID 1000), damit ein neues benanntes Volume
# beschreibbar ist.
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8080

# Kein curl im Image: Healthcheck per Node (fetch ist in Node 22 eingebaut).
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:8080/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "server/index.js"]
