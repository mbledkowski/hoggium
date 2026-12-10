# syntax=docker/dockerfile:1.7.1@sha256:a57df69d0ea827fb7266491f2813635de6f17269be881f696fbfdf2d83dda33e
#
# page-renderer: bundled FOSS Chromium renderer that Hoggium image exports and heatmap screenshots
# use instead of the external Browserless container. One image; RENDERER_MODE selects the runtime
# mode (cdp or screenshot, see server.mjs). Build context is this directory.
#
# Same Debian base as the other Node runtime images so Chromium and its libraries pick up Debian
# security fixes on rebuild.

ARG NODE_IMAGE=node:26-trixie-slim
FROM ${NODE_IMAGE}

# From https://github.com/nodejs/docker-node/blob/main/documentation.md#node-gyp-alpine
ENV NODE_ICU_DATA=/usr/local/lib/icu

ARG DEBIAN_FRONTEND=noninteractive
ARG DEPS_CACHE_BUST=pinned
# tini: pid 1 that reaps the processes Chromium leaves behind. The fonts cover the CJK, Thai and
# Arabic pages heatmap screenshots are taken of, plus the Arial/Times/Courier substitutes and emoji.
RUN echo "deps cache bust: ${DEPS_CACHE_BUST}" && \
    apt-get update && \
    apt-get install -y --no-install-recommends \
        ca-certificates \
        chromium \
        fonts-freefont-ttf \
        fonts-ipafont-gothic \
        fonts-noto-core \
        fonts-liberation \
        fonts-noto-color-emoji \
        fonts-thai-tlwg \
        fonts-wqy-zenhei \
        tini \
    && chromium --version && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && \
    npm cache clean --force

# EasyList is dual licensed (GPL-3.0-or-later or CC-BY-SA-3.0-or-later) and EasyList Cookie List is
# CC-BY-3.0; both allow redistribution with attribution, kept in THIRD-PARTY-NOTICES. The lists change
# daily, so they are fetched from their official hosts at build time (like the apt packages above)
# and never at runtime; build-blocklists.mjs refuses anything that is not a filter list.
ARG EASYLIST_URL=https://easylist.to/easylist/easylist.txt
ARG EASYPRIVACY_URL=https://easylist.to/easylist/easyprivacy.txt
ARG ANNOYANCE_URL=https://easylist.to/easylist/fanboy-annoyance.txt
ARG COOKIE_URL=https://secure.fanboy.co.nz/fanboy-cookiemonster.txt
COPY build-blocklists.mjs ./
RUN EASYLIST_URL="${EASYLIST_URL}" EASYPRIVACY_URL="${EASYPRIVACY_URL}" \
    ANNOYANCE_URL="${ANNOYANCE_URL}" COOKIE_URL="${COOKIE_URL}" \
    node build-blocklists.mjs && \
    rm build-blocklists.mjs

COPY server.mjs config.mjs capacity.mjs errors.mjs http.mjs browser.mjs blocklists.mjs cdp.mjs screenshot.mjs ./
COPY THIRD-PARTY-NOTICES ./

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/healthz').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

ENTRYPOINT ["tini", "--"]
CMD ["node", "server.mjs"]
