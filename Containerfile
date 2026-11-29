# -----------------------------------------------------------------------------
# Coalrr Next.js - Production Containerfile for Podman / OCI
# Multi-stage build optimized for Next.js Standalone + Prisma 7
# -----------------------------------------------------------------------------

# 1. Base / Dependencies Stage
FROM node:22-bookworm-slim AS deps
RUN apt-get update && apt-get install -y --no-install-recommends \
    openssl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy dependency manifests
COPY package.json package-lock.json ./
COPY prisma ./prisma/
COPY prisma.config.ts ./

# Clean production/dev install for building with reduced memory overhead
RUN npm ci --no-audit --progress=false --fetch-retries=5 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000

# -----------------------------------------------------------------------------
# 2. Builder Stage
# -----------------------------------------------------------------------------
FROM node:22-bookworm-slim AS builder
RUN apt-get update && apt-get install -y --no-install-recommends \
    openssl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production
ENV DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5432/coalrr?schema=public"
ENV NODE_OPTIONS="--max-old-space-size=4096"

# Generate Prisma Client & Build Standalone Next.js App
RUN npx prisma generate
RUN npm run build

# -----------------------------------------------------------------------------
# 3. Runner Stage (Minimal, Rootless)
# -----------------------------------------------------------------------------
FROM node:22-bookworm-slim AS runner
WORKDIR /app

ENV NODE_ENV=development
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENV NEXT_TELEMETRY_DISABLED=1

ENV LIBREOFFICE_PATH=/usr/bin/soffice

# Install OpenSSL required by Prisma runtime engine, CA certificates, and headless LibreOffice for docx-to-pdf conversion
RUN apt-get update && apt-get install -y --no-install-recommends \
    openssl \
    ca-certificates \
    libreoffice-nogui \
    fonts-dejavu-core \
    fonts-liberation \
    && rm -rf /var/lib/apt/lists/*

# Create persistent storage directories with proper permissions
RUN mkdir -p /app/uploads && chown -R node:node /app/uploads

# Set unprivileged user
USER node

# Copy standalone output and static assets
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/docs ./docs
COPY --from=builder --chown=node:node /app/AGENTS.md ./AGENTS.md
COPY --from=builder --chown=node:node /app/.agents/rules ./.agents/rules

# Ensure upload directory exists inside standalone structure if referenced locally
RUN mkdir -p uploads

EXPOSE 3000

CMD ["node", "server.js"]
