FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN npm ci
COPY apps apps
COPY packages packages
COPY scripts/build-worker.mjs scripts/build-worker.mjs
ARG API_ONLY=false
RUN npm run db:generate -w @rsl/api && if [ "$API_ONLY" != "true" ]; then node scripts/build-worker.mjs && npm run build -w @rsl/web; fi
WORKDIR /app/apps/api
CMD ["sh", "-c", "npx prisma db push && if [ -f /app/datasets/slovo/reference-manifest.json ]; then npx tsx src/import-references.ts /app/datasets/slovo/reference-manifest.json; fi && npm start"]
