# One image for the API, worker, migrations and the admin console.
# Build:  docker compose build      (see docker-compose.yml for the build args)

FROM node:22-slim AS build
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /app
COPY . .
# The Expo app isn't part of the server image (only its package.json is copied, to keep the lockfile valid).
RUN pnpm install --frozen-lockfile --filter "!@nav/mobile"
ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ARG NEXT_PUBLIC_GOOGLE_CLIENT_ID=
ARG NEXT_PUBLIC_DEV_LOGIN=false
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_GOOGLE_CLIENT_ID=$NEXT_PUBLIC_GOOGLE_CLIENT_ID \
    NEXT_PUBLIC_DEV_LOGIN=$NEXT_PUBLIC_DEV_LOGIN \
    NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @nav/api build && pnpm --filter @nav/worker build && pnpm --filter @nav/admin build

FROM node:22-slim AS runtime
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate && apt-get update && apt-get install -y --no-install-recommends tini && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 LOCAL_STORAGE_DIR=/data/uploads
COPY --from=build /app /app
RUN mkdir -p /data/uploads && chown -R node:node /data /app/apps/admin/.next
USER node
ENTRYPOINT ["/usr/bin/tini", "--"]
# Overridden per service in docker-compose.yml
CMD ["node", "apps/api/dist/index.js"]
