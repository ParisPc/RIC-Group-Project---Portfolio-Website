# Portfolio Bros backend

The Node.js service serves the existing frontend and its authenticated portfolio API. It uses MySQL for both application data and durable login sessions.

## Local development

1. Install Node.js 20+ and MySQL 8. Use the existing secured database setup; do not rerun the full schema against an existing database.
2. Copy `.env.example` to `.env`. Set the local database values, TLS CA path when applicable, and a random `SESSION_SECRET` of at least 32 characters. Keep `.env` out of Git.
3. For an existing database, run `.\Backend\apply-session-migration.ps1` from the repository root and enter the MySQL administrator password at the hidden prompt. This adds only `portfolio_sessions` and grants the app account access to that table; it does not modify existing portfolio rows. A fresh secured schema already creates this table and grant.
4. In `Backend`, run `npm ci`, `npm run check`, and `npm start`. The default address is `http://127.0.0.1:3000`; set `HOST` and `PORT` to override it.
5. Check `/api/health`, then run `npm test`. The integration suite starts a temporary production-mode backend, verifies secure cookies and session survival across a server restart, and tests authentication, portfolio updates, publishing, and account isolation.

The local `.env.example` defaults to development mode, where cookies are not marked `Secure` so they work over local HTTP. The `HttpOnly` and `SameSite=Strict` attributes remain enabled. Sessions are stored in MySQL in every environment.

Integration tests create uniquely named accounts. The least-privilege app account cannot delete users, so test accounts remain unless cleanup is explicitly enabled with `TEST_CLEANUP=1`, `TEST_DB_USER`, and `TEST_DB_PASSWORD` set to a separate test administrator with permission to delete those accounts. These credentials must be supplied through the environment, never committed.

## Production deployment requirements

Production hosting is not configured by this repository. Before starting with `NODE_ENV=production`:

- Provision a Node.js 20+ runtime and a MySQL database reachable over TLS. Use a least-privilege app account and provide its credentials and trusted CA path through the host's secret/environment configuration.
- Apply `migrations/001-portfolio-sessions.sql` once as a database administrator for an existing database. It creates the session table if absent and grants the app account access only to that table. Fresh installs can use the secured `Database Complete/portfolio_schema.sql`.
- Set `SESSION_SECRET` to a cryptographically random value of at least 32 characters. Never reuse the local development secret.
- Set `NODE_ENV=production`, `DB_SSL_CA`, `HOST`, and `PORT`. Production startup requires a trusted MySQL CA and an explicit `TRUST_PROXY` value.
- Terminate HTTPS at a trusted reverse proxy and forward the original protocol. Set `TRUST_PROXY` to the exact proxy hop count or trusted proxy IP/CIDR list (for example, `1` only when exactly one proxy is in front of the app). Do not use wildcard or untrusted proxy settings. Production cookies are `Secure`, `HttpOnly`, and `SameSite=Strict`.
- Bind `HOST` to loopback when the proxy is on the same host, or to the private interface required by the hosting platform. Restrict direct access to the application port.
- Run `npm ci`, `npm audit`, `npm run check`, and `npm test` before release. Run the server under a process manager and monitor `/api/health`.

The server does not provision infrastructure, a reverse proxy, certificates, or a paid hosting service. Static hosting alone cannot run this API. Existing browser-only drafts are not automatically imported, and the editor still supports one project and one education entry.
