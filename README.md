# VYDRIA

VYDRIA is a private file workspace being migrated to Solana-native decentralized storage. The interface preserves the Filecoin Drive experience while the wallet and storage layers are replaced.

## Project status

**Brand and Render web/API foundation are in place. The complete storage migration is still in progress.**

The inherited dashboard previously depended on EVM/Filecoin. It must not be used as a production Solana file manager until the Solana wallet and storage provider have been implemented and verified. Workspace entry remains disabled while that migration is incomplete.

## CA management backend

VYDRIA includes a Node API served by the same Render Web Service as the frontend.

- `GET /api/public-config` — public token configuration used by the homepage.
- `GET /api/health` — Render health check.
- `GET /api/admin/config` — current config; requires `Authorization: Bearer ADMIN_API_KEY`.
- `PUT /api/admin/token-ca` — verify and publish an SPL Token / Token-2022 mint.
- `DELETE /api/admin/token-ca` — remove the public CA.

Open `/admin` after deployment. Copy the generated `ADMIN_API_KEY` from the Render service's Environment page and enter it in the admin form. The key stays in page memory and is not saved by the browser. The backend verifies the address against the configured Solana RPC and only accepts a real SPL Token mint. The published address is persisted on the Render disk and shown on the homepage with a Solscan link.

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

Vite serves the frontend on port 5173. The Node API server serves `dist/` on port 10000 by default; for local full-stack testing, set Vite's `/api` proxy or use the Render service after build. Never use a real admin key locally in a shared environment.

## Build and checks

```sh
npm run typecheck
npm run lint
npm run test
npm run build
```

## Deploy on Render

The repository includes a Render Blueprint that creates one Node Web Service:
- Build: `npm ci && npm run build`
- Start: `npm start`
- Static frontend: `dist/`
- Persistent disk: `/var/data` (stores the published CA)
- Health check: `/api/health`

The Blueprint generates `ADMIN_API_KEY`. Retrieve it from the Render Dashboard environment settings and use it at `/admin`. The Starter plan is configured because the service needs a persistent disk; the Render free web service does not provide persistent disk storage.

Connect the repository to Render and create a Blueprint from `render.yaml`. Render deploys directly from Git; no GitHub Actions workflow is required.

## Migration plan

See [docs/SOLANA_MIGRATION.md](docs/SOLANA_MIGRATION.md) for the provider decision, compatibility gaps and implementation sequence.

## Attribution

VYDRIA is based on the Filecoin Drive codebase. Existing third-party licenses and notices must be retained for their respective components and assets.
