FROM node:22-slim AS base

# Copy Deno binary (default JS runtime required by yt-dlp for YouTube EJS challenges)
COPY --from=denoland/deno:bin /deno /usr/local/bin/deno

# Install system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    python3 \
    python3-pip \
    curl \
    ca-certificates \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

# Keep yt-dlp[default] updated on build (pass --build-arg YTDLP_CACHEBUST=<ts> to force refresh)
ARG YTDLP_CACHEBUST=1
RUN pip3 install --no-cache-dir -U "yt-dlp[default]" --break-system-packages

WORKDIR /app

# ── Dependencies ──────────────────────────────────────────────────────────────
FROM base AS deps
COPY package*.json ./
RUN npm ci --only=production

# ── Builder ───────────────────────────────────────────────────────────────────
FROM base AS builder
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# ── Runner ────────────────────────────────────────────────────────────────────
FROM base AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN groupadd --system --gid 1001 nodejs \
    && useradd --system --uid 1001 nextjs

# Create required directories
RUN mkdir -p /app/outputs /app/tmp \
    && chown -R nextjs:nodejs /app

WORKDIR /app

COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

USER nextjs

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENV OUTPUT_DIR=/app/outputs
ENV TEMP_DIR=/app/tmp
ENV MAX_CONCURRENT_JOBS=1
ENV XDG_CACHE_HOME=/tmp/.cache

CMD ["node", "server.js"]
