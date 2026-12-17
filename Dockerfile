# The online game server (server/), as a small container that runs on any host
# with Docker: Fly.io, Render, Railway, Cloud Run, a VPS. See docs/online.md.
# The website itself is static and is not in this image.

# Build: bundle the server and its dependencies into one file.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY tsconfig*.json vite.server.config.ts ./
COPY server ./server
COPY src ./src
RUN npm run build:server

# Run: Node and that one file, as an unprivileged user.
FROM node:22-alpine
ENV NODE_ENV=production \
    PORT=8787
WORKDIR /app
COPY --from=build --chown=node:node /app/dist-server ./
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/healthz" || exit 1
# ALLOWED_ORIGINS must be set at run time to the site's origin, e.g.
#   docker run -e ALLOWED_ORIGINS=https://carrom.example.com -p 8787:8787 carrom-server
# For accounts, also DATABASE_URL (PostgreSQL), SMTP_URL and MAIL_FROM, from the
# host's secret store. Without DATABASE_URL, everyone plays as a guest.
# Optional: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and PUBLIC_URL for Google
# sign-in, and SENTRY_DSN for error tracking (see docs/online.md).
CMD ["node", "--enable-source-maps", "server.js"]
