# Two images from one file. `api`: the API, the worker and the tools for the database. `web`: the website. fly.api.toml and
# fly.web.toml say which machine runs what, docs/DEPLOY.md how it all comes together.
# No secret is ever part of an image. They come from the host when a machine starts.
#
# NOT BUILT YET by Docker: images could not be fetched where this was written. The same steps were done by hand in an empty
# folder, and both servers started from it.

FROM node:26-slim AS base
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# The version of pnpm stands in one place, `packageManager` in package.json.
RUN npm install --global "$(node -p "require('./package.json').packageManager.split('+')[0]")"

# ---- The API and the worker ----------------------------------------------------------------------------------------
FROM base AS api-files
COPY tsconfig.base.json ./
COPY apps/api apps/api
COPY apps/worker apps/worker
COPY packages packages
COPY db/migrations db/migrations
RUN pnpm install --prod --frozen-lockfile --filter "@eightblocks/api..." --filter "@eightblocks/worker..."

FROM node:26-slim AS api
ENV NODE_ENV=production
COPY --from=api-files --chown=node:node /app /app
USER node
# `tsx` reads our TypeScript as it is. pnpm is not in this image: it would try to install something before it runs a script.
WORKDIR /app/apps/api
EXPOSE 4000
CMD ["node", "--import", "tsx", "src/main.ts"]

# ---- The website ---------------------------------------------------------------------------------------------------
FROM base AS web-files
ENV NEXT_TELEMETRY_DISABLED=1
# These become part of the scripts in the browser. None of them is a secret.
ARG RELEASE
ARG NEXT_PUBLIC_MAP_TILES_URL
ARG NEXT_PUBLIC_MAP_CREDIT
COPY tsconfig.base.json name.json app-links.json ./
COPY apps/web apps/web
COPY packages packages
RUN pnpm install --frozen-lockfile --filter "@eightblocks/web..."
RUN cd apps/web && pnpm build

FROM node:26-slim AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=web-files --chown=node:node /app/apps/web/.next/standalone /app
USER node
WORKDIR /app/apps/web
EXPOSE 3000
CMD ["node", "server.js"]
