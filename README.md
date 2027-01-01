# VYDRIA

VYDRIA is a private file workspace being migrated to Solana-native decentralized storage. The interface preserves the Filecoin Drive experience while the wallet and storage layers are replaced.

## Project status

**Brand and Render foundation are being prepared. The Solana storage adapter is not yet complete.**

The inherited Filecoin/Synapse runtime is still present in this fork. Do not treat the current dashboard as a production Solana application, and do not connect a wallet with real funds until the Solana wallet and storage adapters have been implemented and verified.

## Target architecture

- **Wallet and identity:** Solana Wallet Standard using the official Solana Kit React integration.
- **Storage target:** Tapedrive/Tapenet, with Solana coordinating ownership and access while independent storage nodes store encrypted objects.
- **Client-side privacy:** encrypt file content and private metadata before upload; keep private keys and share secrets in the user's wallet/browser.
- **Hosting:** Render Static Site serves the Vite frontend. Storage remains a separate decentralized service; Render is not a storage node.

The initial integration target is **Solana Devnet**. Tapedrive's current documentation describes the network as early access and pre-mainnet; Devnet requires SOL for Solana fees and TAPE for reserved storage capacity. Mainnet availability must be confirmed before a production launch.

## Run locally

```sh
npm ci
npm run dev
```

Open `http://localhost:5173`.

## Build and checks

```sh
npm run typecheck
npm run lint
npm run test
npm run build
```

## Deploy on Render

The repository includes `render.yaml`. Connect this GitHub repository to Render and create a Blueprint from that file. It builds with:

```sh
npm ci && npm run build
```

and publishes `dist/`. Render can auto-deploy commits directly from GitHub; no GitHub Actions workflow is required.

## Migration plan

See [docs/SOLANA_MIGRATION.md](docs/SOLANA_MIGRATION.md) for the provider decision, compatibility gaps and implementation sequence.

## Attribution

VYDRIA is based on the Filecoin Drive codebase. Existing third-party licenses and notices must be retained for their respective components and assets.
