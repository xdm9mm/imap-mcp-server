/**
 * Eddington-specific addition (not upstream) — idempotent one-time account
 * provisioning for Docker deployments where there's no terminal/browser handy
 * to run the interactive setup wizard (`npm run setup` / `imap-setup`) or a
 * chat session to call the `imap_add_account` tool.
 *
 * On every container start this writes the *non-secret* identity of one
 * IMAP/SMTP account (name/host/port/user/tls) into the encrypted
 * `~/.imap-mcp/accounts.json` store, but only if an account with that name
 * doesn't already exist — it never touches an existing account, so it's safe
 * to run unconditionally in an entrypoint script.
 *
 * The password field is deliberately written as `""` — the "supplied via
 * environment variable" marker this project's `AccountManager` already
 * understands (see README.md, "Overriding Credentials via Environment
 * Variables", and `src/utils/env-credentials.ts`). The real password is never
 * read, generated, or written by this script; it must be exported as
 * `IMAP_MCP_ACCOUNT_<NAME>_IMAP_PASSWORD` (NAME = the account name,
 * uppercased, non-alphanumerics replaced with `_`) before the server starts.
 * SMTP intentionally gets no password of its own here, so it falls back to
 * the IMAP password at read time (see `assertCredentialsResolved` in
 * `src/utils/env-credentials.ts`) — set the one IMAP password env var and
 * both channels are covered, unless your account needs separate SMTP
 * credentials, in which case also set the `..._SMTP_PASSWORD` variable.
 *
 * Configuration (all non-secret; set via environment, e.g. from
 * docker-compose's `.env`):
 *   PROVISION_ACCOUNT_NAME        Friendly account name (default: "Action Pistol")
 *   PROVISION_ACCOUNT_HOST        IMAP host — required, no default
 *   PROVISION_ACCOUNT_PORT        IMAP port (default: 993)
 *   PROVISION_ACCOUNT_USER        IMAP/SMTP username — required, no default
 *   PROVISION_ACCOUNT_TLS         "true"/"false" (default: "true")
 *   PROVISION_ACCOUNT_SMTP_HOST   SMTP host (default: same as PROVISION_ACCOUNT_HOST)
 *   PROVISION_ACCOUNT_SMTP_PORT   SMTP port (default: 465)
 *   PROVISION_ACCOUNT_SMTP_SECURE "true"/"false" (default: "true")
 *   PROVISION_ACCOUNT_SKIP        Set to "true" to skip provisioning entirely
 *                                 (e.g. the account was already added by hand).
 */
import { AccountManager } from './services/account-manager.js';

function truthy(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return value.toLowerCase() !== 'false';
}

async function main() {
  if ((process.env.PROVISION_ACCOUNT_SKIP || '').toLowerCase() === 'true') {
    console.error('[provision-account] PROVISION_ACCOUNT_SKIP=true, skipping.');
    return;
  }

  const name = process.env.PROVISION_ACCOUNT_NAME || 'Action Pistol';
  const host = process.env.PROVISION_ACCOUNT_HOST;
  const user = process.env.PROVISION_ACCOUNT_USER;

  if (!host || !user) {
    console.error(
      '[provision-account] PROVISION_ACCOUNT_HOST and/or PROVISION_ACCOUNT_USER not set — ' +
        'skipping automatic provisioning. Add the account by hand instead ' +
        '(setup wizard or the imap_add_account tool), or set both variables.'
    );
    return;
  }

  const port = Number(process.env.PROVISION_ACCOUNT_PORT || 993);
  const tls = truthy(process.env.PROVISION_ACCOUNT_TLS, true);
  const smtpHost = process.env.PROVISION_ACCOUNT_SMTP_HOST || host;
  const smtpPort = Number(process.env.PROVISION_ACCOUNT_SMTP_PORT || 465);
  const smtpSecure = truthy(process.env.PROVISION_ACCOUNT_SMTP_SECURE, true);

  const accountManager = new AccountManager();
  const existing = accountManager.getAllAccounts().find((account) => account.name === name);
  if (existing) {
    console.error(
      `[provision-account] Account "${name}" already exists (id ${existing.id}) — leaving it alone.`
    );
    return;
  }

  const created = await accountManager.addAccount({
    name,
    host,
    port,
    user,
    password: '', // env-managed — see IMAP_MCP_ACCOUNT_<NAME>_IMAP_PASSWORD
    tls,
    smtp: {
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecure,
      user,
      // No smtp.password here on purpose: leaving it undefined (not even an
      // empty string) makes assertCredentialsResolved() fall back to the
      // account's own IMAP password instead of demanding a second env var.
    },
  });

  console.error(
    `[provision-account] Created account "${name}" (id ${created.id}). ` +
      'Its password is environment-managed — set ' +
      `IMAP_MCP_ACCOUNT_${name.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_IMAP_PASSWORD ` +
      'before the server starts.'
  );
}

main().catch((error) => {
  console.error('[provision-account] Failed:', error);
  process.exit(1);
});
