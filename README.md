# VYDRIA

VYDRIA is a private file workspace being migrated to Solana-native decentralized storage. The interface preserves the Filecoin Drive experience while the wallet and storage layers are replaced.

## Project status

**Brand and Node.js web/API foundation are in place. The complete Solana storage migration is still in progress.**

The inherited dashboard previously depended on EVM/Filecoin. It must not be used as a production Solana file manager until the Solana wallet and storage provider have been implemented and verified. Workspace entry remains disabled while that migration is incomplete.

## CA management backend

VYDRIA includes a Node API served by the same Namecheap cPanel Node.js application as the frontend.

- `GET /api/public-config` — public token configuration used by the homepage.
- `GET /api/health` — Node.js application health check.
- `GET /api/admin/config` — current config; requires `Authorization: Bearer ADMIN_API_KEY`.
- `PUT /api/admin/token-ca` — verify and publish an SPL Token / Token-2022 mint.
- `DELETE /api/admin/token-ca` — remove the public CA.

Open `/admin` after deployment. Copy the `ADMIN_API_KEY` from the cPanel Node.js application's Environment variables and enter it in the admin form. The key stays in page memory and is not saved by the browser. The backend verifies the address against the configured Solana RPC and only accepts a real SPL Token mint. The published address is persisted in the private `DATA_DIR` and shown on the homepage with a Solscan link.

**The CA is not hardcoded.** Until a mint address is entered through `/admin`, the homepage shows “Not published”.

## Solana storage target and constraints

The current evaluation considered:

- **Tapedrive/Tapenet:** Solana-native control plane and object-storage nodes, but in early access with pre-mainnet onboarding. Uploads require an authorized gateway/operator; do not treat it as production-ready.
- **Irys:** Solana wallet uploads and data retention, with 30-day, 1-year and permanent retention after the Cascade mainnet upgrade. This is a different storage model from mutable cloud drives. Files cannot be treated as instantly deletable; the UI and sharing model must reflect the selected retention and key-management guarantees.
- **ShdwDrive:** not selected because public status information indicates the service is inactive.

The Solana migration PR must not claim file delete/revoke parity until a provider exposes and verifies the required lifecycle semantics.

## Run locally

```sh
npm ci
npm run dev
```

For the API, use a separate terminal:

```sh
ADMIN_API_KEY=local-dev-key DATA_DIR=./.data SOLANA_CLUSTER=devnet SOLANA_RPC_URL=https://api.devnet.solana.com npm start
```

Vite serves the frontend on port 5173 and proxies `/api` to the Node API on port 10000. Open `http://localhost:5173/admin.html` for local CA management. Never use a real admin key locally in a shared environment.

## Build and checks

```sh
npm run typecheck
npm run lint
npm run test
npm run test:api
npm run build
```

## Deploy on Namecheap

VYDRIA uses a Node.js service for the CA API and static frontend, so it must run through **cPanel → Setup Node.js App** rather than a static-only `public_html` upload.

Build a minimal production bundle:

```sh
npm ci
npm run package:namecheap
```

Upload the contents of `release/namecheap/` to the cPanel application root. The bundle contains the built site, the API server and a minimal Node.js manifest; it excludes development dependencies and the inherited storage SDKs. Set the application startup file to `app.js`, configure the server environment variables in cPanel, run NPM Install and restart the app.

See the [Namecheap deployment guide](docs/DEPLOY_NAMECHEAP.md) for the exact application settings, persistent config directory, admin key and health checks.

The Node.js process serves both the site and `/api/*` from the same origin. Do not deploy only `dist/`; that would remove the admin API. Keep the CA data directory outside the web build directory and do not place secrets in Vite `VITE_*` variables.

## Migration plan

See [docs/SOLANA_MIGRATION.md](docs/SOLANA_MIGRATION.md) for the provider decision, compatibility gaps and implementation sequence.

## Attribution

VYDRIA is based on the Filecoin Drive codebase. Existing third-party licenses and notices must be retained for their respective components and assets.
