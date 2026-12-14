# syntax=docker/dockerfile:1.7
# -----------------------------------------------------------------------------
# Resume Builder web (Next.js) - production image, standalone output
#
#   deps    -> npm ci
#   build   -> next build with NEXT_STANDALONE=1 (output: "standalone")
#   runtime -> only .next/standalone + static + public, non-root "node" user
# -----------------------------------------------------------------------------
ARG NODE_IMAGE=node:22-alpine

# ---------- deps ----------
FROM ${NODE_IMAGE} AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

# ---------- build ----------
FROM deps AS build
WORKDIR /app
COPY . .
# Server-side calls (SSR / route handlers) reach the API on the internal Docker network.
# The browser always uses the same-origin /rb-api path (see src/lib/api.ts).
ARG NEXT_PUBLIC_API_URL=http://backend:4000
# Public site origin, e.g. https://resume.example.com (used for canonical links, sitemap, robots).
ARG NEXT_PUBLIC_SITE_URL=
# GA4 measurement id (G-XXXXXXXXXX). NEXT_PUBLIC_* values are inlined at BUILD time, so it must be a build arg.
# Empty = no analytics code or CSP hosts at all. The tag still loads only after the visitor accepts analytics cookies.
ARG NEXT_PUBLIC_GA_ID=
# Cloudflare Turnstile SITE key (public by design) for the signed-out PDF tools. Empty = no widget and no CSP hosts.
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY=
# Set to 1 at go-live (same rebuild as PDF_GUEST_ENABLED=1): switches the page/OG wording to "Free, no sign-up needed".
ARG NEXT_PUBLIC_PDF_GUEST_COPY=
# Frontend git SHA for public/version.json (the build context has no .git). Pass --build-arg GIT_SHA=...
ARG GIT_SHA=
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} \
    NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL} \
    NEXT_PUBLIC_GA_ID=${NEXT_PUBLIC_GA_ID} \
    NEXT_PUBLIC_TURNSTILE_SITE_KEY=${NEXT_PUBLIC_TURNSTILE_SITE_KEY} \
    NEXT_PUBLIC_PDF_GUEST_COPY=${NEXT_PUBLIC_PDF_GUEST_COPY} \
    GIT_SHA=${GIT_SHA} \
    NEXT_TELEMETRY_DISABLED=1 \
    NEXT_STANDALONE=1 \
    NODE_ENV=production
# prebuild (scripts/copy-pdf-worker.mjs) copies the pdf.js worker into public/pdfjs/, so it ships in the
# runtime image below. PDF tools run in the browser: no extra system packages are needed here.
RUN npm run build

# ---------- runtime ----------
# Plain Alpine + the distro nodejs package (about 85 MB) instead of node:22-alpine (about 160 MB).
# The app is built on node:22-alpine (musl) so native modules (sharp) match this musl runtime.
FROM alpine:3.22 AS runtime
RUN apk add --no-cache nodejs tini \
 && addgroup -g 1000 node && adduser -D -u 1000 -G node node
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    NODE_OPTIONS=--max-old-space-size=192 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    API_INTERNAL_URL=http://backend:4000 \
    API_URL=http://backend:4000

COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# Lifts Node's 5-minute request timeout so slow large file uploads are not cut off.
COPY --from=build --chown=node:node /app/server-timeouts.cjs ./server-timeouts.cjs
# No source maps in the runtime image (they are never served and only add size).
# Slim 2: the wasm32 sharp fallback (~9 MB) is never used on linux-musl-x64 where the native binding exists.
RUN find . -name "*.map" -type f -delete \
 && rm -rf /app/node_modules/@img/sharp-wasm32 \
 && test -d /app/node_modules/@img/sharp-linuxmusl-x64

# Build revision (OCI label); the version.json inside the image carries the same SHA.
ARG GIT_SHA=
LABEL org.opencontainers.image.revision="${GIT_SHA}" org.opencontainers.image.title="cvotter-frontend" org.opencontainers.image.source="https://github.com/M-Muzammil-Devops/resume-builder-frontend"

USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=40s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/robots.txt').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "--require", "./server-timeouts.cjs", "server.js"]
