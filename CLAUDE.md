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
2. ~~Build and smoke-test the image~~ — **done 2026-09-29** on `hServer-L1`
   directly (no credentials, no live mailbox): `docker build` succeeded clean;
   ran with no `PROVISION_ACCOUNT_*`/password vars and provisioning correctly
   soft-skipped; `docker top` confirmed the real process tree (`npm exec
   mcp-proxy` → `mcp-proxy` → `node dist/index.js`); `docker stop -t 10`
   returned in 0.26s with exit 0, so the `npx`-wrapper signal-forwarding
   concern from the code review didn't materialize — no entrypoint change
   needed. Image/container were removed afterward (smoke test only, not a
   deploy). Full writeup in
   `eddington-shared/notes/2026-09-28-ap-email-agent-access.md`.
3. ~~Push the built image to the private registry~~ — **done 2026-10-06**.
   Split `docker-compose.yaml` into a base file (`image:
   vault.eddington.place:5443/imap-mcp-server:latest`) plus a local-dev-only
   `docker-compose.override.yaml` (`build: .`, untracked, same convention as
   the `ms-365-mcp-server` fork). Built on `hLaptop-L2` via `docker compose
   build`, pushed with `docker push
   vault.eddington.place:5443/imap-mcp-server:latest` — no separate
   `docker tag` step needed since the override's build output is already
   named by the base file's `image:`.
4. ~~Verify the real IMAP/SMTP connection~~ — **done 2026-10-06**, over the
   deployed server's own streamable-HTTP MCP endpoint (manual JSON-RPC
   `tools/call`, no client registered yet at that point): `imap_test_account`
   confirmed a real IMAP login and folder list, `imap_get_unread_count`
   confirmed a real read, `imap_send_email` confirmed a real SMTP send
   (delivered, auto-saved to `INBOX.Sent`). SiteGround behaved as a normal
   custom IMAP/SMTP host — nothing provider-specific needed.
5. ~~Deploy to `hServer-L1`~~ — **done 2026-10-06**. Pulled the pushed image
   into `/srv/shared/ap-imap-mcp` + the base `docker-compose.yaml` (no
   Dockerfile, no git clone on the host). `MCP_PROXY_PORT` `8486` confirmed
   free against `ha-mcp` (`8086`), `unifi-network-mcp` (`3000`),
   `synology-mcp` (`8485`), and `outlook-mcp` (`8487`).
6. ~~Once live~~ — **done 2026-10-06**: connection details added to
   `eddington-shared/mcp/servers.md`, registered with `claude mcp add
   --transport http --scope user ap-imap-mcp http://192.168.1.126:8486/mcp`
   on `hLaptop-L2` (not yet on other machines), and
   `eddington-shared/TODO.md`/the shared note updated to record it as
   deployed. Full writeup:
   `eddington-shared/notes/2026-09-28-ap-email-agent-access.md`'s
   "Deployment (2026-10-06)" section.
7. **Still open — revisit the tool allowlist and the delete guardrail** once
   there's a track record of real use, per the shared note's own suggestion (a
   draft-then-send gate on top of the allowlist, if send needs more oversight
   than the allowlist alone gives it). Also still open: who else has access to
   the club mailbox today.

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
