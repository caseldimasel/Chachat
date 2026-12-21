# Imagen de producción de Chachat (Node sin dependencias externas).
# Los datos viven en /data: monta ahí un volumen persistente.
FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY server ./server
COPY public ./public
COPY scripts/admin.mjs ./scripts/admin.mjs
ENV NODE_ENV=production PORT=8080 DB_FILE=/data/db.json
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
CMD ["node", "server/index.js"]
