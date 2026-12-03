# Build stage — NEXT_PUBLIC_* vars are inlined into the client bundle and the
# /api rewrite target is baked into the standalone server at build time, so
# these must be build ARGs.
FROM node:22-slim AS build
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_CURRENCY=$
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
ENV NEXT_PUBLIC_CURRENCY=${NEXT_PUBLIC_CURRENCY}
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/api/package.json apps/api/package.json
RUN npm ci --workspace apps/web
COPY apps/web apps/web
RUN npm run build --workspace apps/web

# Runtime stage — only the standalone server (next.config `output:
# "standalone"`), its traced node_modules, static assets and public files.
FROM node:22-slim AS runtime
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
