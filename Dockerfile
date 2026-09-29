# Eddington-specific addition (not upstream) — upstream ships no Dockerfile,
# only npm/npx/source-install instructions (README.md "Installation"). This
# containerizes the server for the same Docker-on-hServer-L1 pattern used by
# this project's other self-hosted MCP servers (ha-mcp, unifi-network-mcp,
# synology-mcp) — see ../eddington-shared/mcp/servers.md.
#
# The upstream server only speaks MCP over stdio (src/index.ts uses
# StdioServerTransport, no HTTP transport option) — see ../eddington-shared's
# notes/2026-09-28-ap-email-agent-access.md for why. This image bridges it to
# streamable HTTP with `mcp-proxy` (https://github.com/punkpeye/mcp-proxy,
# npm `mcp-proxy` — the same tool named as the accepted pattern in that note),
# added as a plain runtime dependency rather than vendored.

FROM node:22-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

FROM node:22-alpine AS release

WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/public ./public
COPY --from=builder /app/package*.json ./

# --omit=dev installs only upstream's runtime deps (imapflow, nodemailer,
# etc.) per package.json; mcp-proxy is this fork's own addition on top, not
# part of upstream's dependency list.
RUN npm ci --omit=dev --ignore-scripts \
  && npm install --omit=dev --no-save mcp-proxy@^6

COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh \
  && addgroup -S mcp && adduser -S mcp -G mcp -h /home/mcp \
  && mkdir -p /home/mcp/.imap-mcp \
  && chown -R mcp:mcp /home/mcp /app

USER mcp
ENV HOME=/home/mcp

# Streamable HTTP port mcp-proxy listens on (see docker-compose.yaml /
# .env.example for MCP_PROXY_PORT). Not the IMAP/SMTP ports, which are
# outbound connections this container makes, not inbound ones it serves.
EXPOSE 8486

ENTRYPOINT ["./docker-entrypoint.sh"]
