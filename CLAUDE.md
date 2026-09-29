# CLAUDE.md

## Eddington fork context (read this section first)

This is Mark's personal fork of
[nikolausm/imap-mcp-server](https://github.com/nikolausm/imap-mcp-server),
deployed to give AI agents scoped IMAP/SMTP access to the Action Pistol (AP)
club's shared mailbox (`actionpistol@fcvcc.org`, SiteGround-hosted), as part
of his home-lab project, "Eddington." `upstream` is the original project;
`origin` (this fork) is where the Eddington-specific work happens. Everything
below this section is upstream's own `CLAUDE.md`, left in place — this repo
already shipped one, unlike the sibling Outlook/Gmail forks, so the two are
stacked here instead of being separate files.

### Read this first

The full decision record lives in the sibling repo `eddington-shared`
(private, checked out alongside this one — `../eddington-shared` if you're on
the same machine as Mark's other Eddington work):

- `notes/2026-09-28-ap-email-agent-access.md` — why this candidate was picked
  over `Wh1isper/mcp-email-server`, the account-scope decision (read + send,
  no delete), and the protocol/host details.
- `TODO.md` — the AP club email item tracks this across the whole project.
- `mcp/servers.md` — the hosting/transport pattern this project's other
  self-hosted MCP servers use (`ha-mcp`, `unifi-network-mcp`, `synology-mcp`,
  all Docker containers on `hServer-L1`, streamable HTTP). This server
  follows the same pattern; it gets its own stub entry there once deployed.
- `README.md`'s "Local vs External" section — this server itself is **Local**
  (runs on Mark's own hardware) even though the AP club's SiteGround-hosted
  mailbox is an **External** third-party service it talks to.

### Hard rule: keep this fork generic, and never touch the real password

Nothing committed here should include Mark's *personal* account identifiers,
LAN IPs/hostnames, or any secret/token. (The AP club's own mail host/account
name are not secret — they're published on the club's own webmail
Mail-Client-Setup page — so `.env.example` documents them directly; only the
password is a placeholder.) This fork is public on GitHub (forks of a public
repo can't be made private), so treat everything committed here as
world-readable.

**No agent working in this repo should ever generate, request, hardcode, or
otherwise handle `actionpistol@fcvcc.org`'s real webmail password.** Capturing
it in Mark's password manager and putting the real value into a local,
gitignored `.env` (see `.env.example`) is a manual, human-only step.

### What's already built here (this fork's own additions, not upstream's)

- `src/provision-account.ts` (+ its `dist/provision-account.js` build target
  added to `build.mjs`) — idempotently writes the AP account's non-secret
  identity (name/host/port/user/tls) into the encrypted account store on
  every container start, leaving the password as the `""` "environment-
  managed" marker this project's own `AccountManager` already supports. Never
  touches an account that already exists. Verified locally: creates the
  account on first run, is a no-op on a second run, and the stored password
  field really is `encrypt("")`, not a real secret.
- `Dockerfile` — multi-stage Node 22 Alpine build (upstream ships none, only
  npm/npx/source-install instructions). Runs as a non-root `mcp` user.
- `docker-entrypoint.sh` — runs the provisioning script, then bridges
  upstream's stdio-only MCP transport (`StdioServerTransport`, confirmed in
  `src/index.ts` — no HTTP option exists) to streamable HTTP with
  [`mcp-proxy`](https://www.npmjs.com/package/mcp-proxy) (`npx mcp-proxy
  --port ... --server stream -- node dist/index.js`), added as a plain
  runtime dependency in the release image. This is the "stdio-to-HTTP bridge"
  called out as needed in the shared note.
- `docker-compose.yaml` / `.env.example` — local-dev-shaped compose file
  (matching the convention in `xdm9mm/synology-mcp`), plus the account/tool
  configuration below. `docker-compose.yaml` mounts `~/.imap-mcp` as a named
  volume so the encrypted account store survives container recreation.
- **Tool scope, enforced server-side via `IMAP_MCP_ENABLED_TOOLS`** (not
  `IMAP_MCP_READ_ONLY`, which would also block send): read/search/list tools
  plus `imap_send_email`, `imap_save_draft`, `imap_reply_to_email`,
  `imap_forward_email`. Every delete/bulk-delete tool, and every
  account-mutating tool (`imap_add_account`/`imap_update_account`/
  `imap_remove_account`), is left off the allowlist. See `.env.example`'s
  `IMAP_MCP_ENABLED_TOOLS` for the exact list and its reasoning — it also
  flags a few tools (mark-as-read, flag/unflag, move, create-folder) that
  were left out because the shared note's decision didn't call for them, not
  because they're unsafe; add them later if the account's real usage needs
  them.

### Next steps for whoever picks this up (Phase: Testing)

1. **Credentials (Mark, manual, not an agent task):** capture
   `actionpistol@fcvcc.org`'s webmail password in the password manager, copy
   `.env.example` to `.env` on the deployment host, and fill in
   `IMAP_MCP_ACCOUNT_ACTION_PISTOL_IMAP_PASSWORD` there. Nothing else in this
   repo needs the password.
2. **Build and smoke-test the image**: `docker compose build && docker
   compose up`, then confirm `docker logs ap-imap-mcp` shows the provisioning
   line and the mcp-proxy startup banner, and that `curl` against
   `http://localhost:8486/mcp` gets an MCP response (once an MCP client or
   `curl`-based smoke test is available — this wasn't exercised against the
   real mailbox since that needs the password, which is explicitly out of
   scope for whoever/whatever builds this without password-manager access).
3. **Verify the real IMAP/SMTP connection** once the password is in place:
   confirm login succeeds, a search/read tool works, and a real send (to a
   test address) works — SiteGround is a "custom" host in this project's
   presets, not one of the 15+ built-in providers, so don't assume it behaves
   identically to Gmail/Outlook.
4. **Deploy to `hServer-L1`**: `/srv/shared/ap-imap-mcp` + this
   `docker-compose.yaml`, matching `ha-mcp`/`unifi-network-mcp`/
   `synology-mcp`. Confirm `MCP_PROXY_PORT` (default `8486` here) doesn't
   collide with anything already running there (`8086` is ha-mcp, `3000` is
   unifi-network-mcp, `8485` is synology-mcp as of this writing).
5. **Once live**: add the connection details to
   `eddington-shared/mcp/servers.md` (same format as the existing entries),
   register it with `claude mcp add --scope user` on whichever machines need
   it, and update `eddington-shared/TODO.md`'s AP email item / the shared
   note's Decisions section to record it as deployed.
6. **Revisit the tool allowlist and the delete guardrail** once there's a
   track record of real use, per the shared note's own suggestion (a
   draft-then-send gate on top of the allowlist, if send needs more oversight
   than the allowlist alone gives it).

---

Guidance for Claude Code (claude.ai/code) when working in this repository.

The full, agent-agnostic project guide — architecture, build/test commands,
security rules, and conventions — lives in **@AGENTS.md**. Read it first.

## Claude-specific notes

- This is an IMAP/SMTP **MCP server** (TypeScript, ESM). It uses **`imapflow`**
  for IMAP and **`nodemailer`** for SMTP. (It does **not** use `node-imap`.)
- Credentials are stored AES-256 encrypted under `~/.imap-mcp/`; all tools
  return JSON-formatted text.
- When adding an IMAP/SMTP operation:
  1. Implement it in the relevant service (`ImapService` / `SmtpService`).
  2. Expose it via the matching tool file in `src/tools/`.
  3. Keep tool names (`imap_*`) stable; write LLM-oriented `.describe()` text.
  4. Update types in `src/types/index.ts`, plus `README.md` and tests.
- Before committing `src/` changes: `npm run build && npm test` (keep it green).
- Follow the security rules in @AGENTS.md — no secret logging, no telemetry,
  no destructive mail ops without explicit guard logic.
