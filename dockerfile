# ── Build stage ───────────────────────────────────────────────────────────────
FROM node:24-alpine AS deps

WORKDIR /app

# Install dependencies only (layer-cached separately from source)
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

# ── Runtime stage ─────────────────────────────────────────────────────────────
FROM node:24-alpine AS runtime

# Non-root user for security
RUN addgroup -S lynkivo && adduser -S lynkivo -G lynkivo

WORKDIR /app

# Copy installed node_modules from deps stage
COPY --from=deps /app/node_modules ./node_modules

# Copy application source
COPY server.js colors.js i18n.js runtime-check.js security.js package.json ./

# Data directory — mounted as a named volume in production
RUN mkdir -p /app/data/uploads \
    && chown -R lynkivo:lynkivo /app

USER lynkivo

# Tell the app where to store persistent data
ENV DATA_DIR=/app/data

# Documentation only: the app listens on PORT from .env (compose passes it as build arg)
ARG PORT=3000
EXPOSE ${PORT}

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT:-3000}/login > /dev/null || exit 1

CMD ["node", "server.js"]