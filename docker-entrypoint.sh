#!/bin/sh
# Eddington-specific addition (not upstream). Runs on every container start:
#   1. Idempotently provisions the configured account's non-secret identity
#      (see src/provision-account.ts) into the encrypted account store —
#      does nothing if that account already exists.
#   2. Bridges the server's stdio-only MCP transport to streamable HTTP with
#      mcp-proxy, so it can be reached like this project's other MCP servers.
#
# ~/.imap-mcp (accounts.json + the AES key) should be a mounted volume so it
# survives container recreation — see docker-compose.yaml.
set -e

node dist/provision-account.js

exec npx --no-install mcp-proxy \
  --port "${MCP_PROXY_PORT:-8486}" \
  --server stream \
  -- node dist/index.js
