# T3 Connect Relay

The [relay](../../docs/internals/06_t3-connect.md) brokers access and delivers notifications.
Regular API and WebSocket traffic goes through the tunnel to the host. It also transcribes voice input
for signed-in accounts with one shared OpenRouter key, within daily caps. Check the
[authorization boundaries](../../docs/internals/04_environment-auth.md) before changing
credentials. Change the [database schema](src/persistence/schema.ts) and migrations together.

## Working Locally

After `vp i` at the repository root, run `vp test run` in `infra/relay` or focus on one story:

```sh
vp test run stories/AuthAndLinking.story.ts
```

Story suites (`stories/*.story.ts`) boot the real relay runtime (`src/runtime.ts`) via
`testkit/story/Story.ts` against migrated in-memory Postgres (`PGlite`) and real SQLite
`HookInboxStore`, faking only external boundaries (`IdentityProvider`, Cloudflare,
APNs/FCM/T3 Chat HTTP).

## Deployment

This fork self-hosts the relay. PostgreSQL runs as a Dokploy service and the Worker reaches it
through an existing Cloudflare Hyperdrive configuration, which connects to the private database
through a Workers VPC service. Neither is provisioned by this stack.

Migrate the database first, then deploy with the Alchemy CLI (`vp run --filter t3code-relay deploy`
is `alchemy deploy` in this directory):

```sh
vp run --filter t3code-relay migrate
vp run --filter t3code-relay deploy -- --stage prod
```

`migrate` ([`scripts/migrate.ts`](./scripts/migrate.ts)) applies `migrations/postgres` with
Drizzle's migrator, which records applied migrations by folder name in `drizzle.relay_migrations`.
Before migrating it renames journal rows that the fork recorded under other names, so databases
migrated by the fork's relay upgrade in place. It reads `DATABASE_MIGRATION_URL`, falling back to
`DATABASE_URL`.

The stack provisions the Cloudflare Worker, queues, rate limiters, and the managed endpoint DNS
zones, and binds the Hyperdrive configuration named by `DATABASE_HYPERDRIVE_ID`. The database
password lives only in Hyperdrive. Copy [`infra/relay/.env.example`](./.env.example) to
`infra/relay/.env` and fill in the deployment-specific values before deploying. Alchemy loads that
file from the relay directory. Runtime secrets include the scoped Cloudflare token, Clerk, APNs, and
optional FCM credentials. The Worker uses one least-privilege `CLOUDFLARE_RUNTIME_API_TOKEN` with
**Cloudflare Tunnel: Edit** on the relay account and **DNS: Edit** on `RELAY_TUNNEL_ZONE_NAME`, only
to provision and remove managed environment endpoints. Set `APNS_ENABLED=false` for an Android-only
development deployment without Apple credentials. Production adopts the configured API and tunnel DNS
zones as retained Cloudflare resources. Personal stages reference the production-owned zones and
bind whichever Hyperdrive configuration their env file names, so point theirs at a non-production
database.

Alchemy defaults personal deployments to the `dev_$USER` stage. Relay custom domains apply the same
DNS-safe sanitization as Alchemy physical resource names, so `prod` uses
`relay.<RELAY_API_ZONE_NAME>` and `dev_julius` uses
`relay-dev-julius.<RELAY_API_ZONE_NAME>`. Managed environment endpoints are provisioned below
`RELAY_TUNNEL_ZONE_NAME`, which may be a different Cloudflare zone. Production tunnel hostnames use
`prod-<digest>.<RELAY_TUNNEL_ZONE_NAME>`; personal stages use
`<stage>-<digest>.<RELAY_TUNNEL_ZONE_NAME>`. `RELAY_DOMAIN` remains available as an explicit API
domain override.

The relay provisions no tracing backend. Use Cloudflare Worker logs for diagnostics.

### Deployment CI

The relay is versioned separately from client releases. `.github/workflows/deploy-relay.yml` deploys
the shared Alchemy `prod` stage on every push to `main` while the `RELAY_DEPLOY_ENABLED` variable is
`true`. Before deploying it starts the Dokploy PostgreSQL service if Dokploy does not report it
running, then migrates through a `cloudflared access tcp` listener, and after deploying it checks
`/health`, which queries the database. A manual run with `dry_run` plans the deploy without migrating
or applying anything. Pull requests do not deploy relay stages.

The repository must define these Actions variables:

- `CLOUDFLARE_ACCOUNT_ID`
- `RELAY_DEPLOY_ENABLED`

The `production` GitHub environment must define these Actions variables:

- `CLOUDFLARE_ACCOUNT_ID`
- `DATABASE_HYPERDRIVE_ID`
- `DATABASE_TUNNEL_HOSTNAME` for CI migrations through Cloudflare Access
- `DOKPLOY_URL` and `DOKPLOY_POSTGRES_ID` for the relay PostgreSQL service
- `RELAY_API_ZONE_NAME`
- `RELAY_TUNNEL_ZONE_NAME`
- `RELAY_DOMAIN`
- `CLERK_PUBLISHABLE_KEY`
- `CLERK_JWT_AUDIENCE`
- `CLERK_JWT_TEMPLATE`
- `APNS_ENVIRONMENT`
- `APNS_TEAM_ID`
- `APNS_KEY_ID`
- `APNS_BUNDLE_ID`

The `production` GitHub environment must define these Actions secrets:

- `CLOUDFLARE_API_TOKEN`, used only by Alchemy while deploying
- `CLOUDFLARE_RUNTIME_API_TOKEN`, bound into the Worker
- `DATABASE_MIGRATION_URL`, a `127.0.0.1:15433` URL for the CI listener
- `DATABASE_ACCESS_CLIENT_ID` and `DATABASE_ACCESS_CLIENT_SECRET` for Cloudflare Access
- `DOKPLOY_AUTH_TOKEN`
- `CLERK_SECRET_KEY`
- `APNS_PRIVATE_KEY`
- `FCM_SERVICE_ACCOUNT` when Android push is enabled
- `OPENROUTER_API_KEY` when voice input is enabled
- `T3CHAT_LINK_SECRET`, optional, shared with T3 Chat's `T3CODE_LINK_SECRET`. Without it the
  T3 Chat account link is off. Local and preview stages can set `T3CHAT_URL` to point
  at another T3 Chat deployment; production uses `https://t3.chat`.

Voice input also reads optional `VOICE_INPUT_*` variables; see
[Relay voice input](../../docs/operations/relay-voice-input.md).

The release workflow reads the production relay's public URL and Clerk publishable key from the same
environment for downstream desktop, CLI, and hosted web builds.

See:

- [T3 Connect setup](../../docs/operations/02_connect-setup.md) for Clerk keys, JWT templates, and sign-up restrictions.
- [Relay observability](../../docs/operations/05_relay-observability.md) for diagnostics.
- [T3 Connect architecture](../../docs/internals/06_t3-connect.md) for environment linking and trust boundaries.
