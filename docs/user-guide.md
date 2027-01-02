# VYDRIA preview guide

VYDRIA is being rebuilt as a Solana-oriented private file workspace. This preview contains the public landing page and the token contract-address (CA) information panel. **File uploads, wallet connection, file listing, downloads and sharing are not enabled yet.**

Do not use this preview to store important files or send funds for storage. The former Filecoin/EVM workspace is not mounted by the public application.

## What is available

- The VYDRIA landing page and theme switch.
- A public token CA panel. It reports “Not published” until an administrator verifies a real SPL Token or Token-2022 mint on the configured Solana cluster.
- A separate `/admin` page for authorized administrators to publish or remove the CA.
- A health endpoint at `/api/health`.

The interactive storage animation is a visual explanation only. It does not discover live storage nodes, upload files, or verify storage proofs.

## What is not available

- Solana wallet connection or transaction signing.
- File encryption keys, upload, listing or download.
- Storage reservations, retention selection or deletion.
- Share links, expiry or revocation.

These features will remain disabled until a provider is selected and end-to-end tests prove its actual behavior. In particular, do not assume that removing a file from a local list deletes stored content, or that a hidden link can be revoked.

## Token CA administration

Only an administrator should use `/admin`.

1. Set a random `ADMIN_API_KEY` in the cPanel Node.js application's environment variables.
2. Open `https://vydria.store/admin` over HTTPS.
3. Enter the admin key and load the current configuration.
4. Enter a real SPL Token or Token-2022 mint address from the selected cluster.
5. Publish only after checking that the mint and cluster are correct.

The backend validates the address against the configured Solana RPC and stores the public CA in a private `DATA_DIR`. The admin key is not a wallet key and must never be shared. Never enter a seed phrase or private key in the admin page.

## Network status

The initial configuration uses Solana Devnet. A Devnet CA is not a Mainnet token address. Do not switch to `mainnet-beta` until the intended mint and the production RPC have both been verified.

## Deployment and support

See the [Namecheap deployment guide](DEPLOY_NAMECHEAP.md), the [architecture notes](architecture.md), and the [Solana migration plan](SOLANA_MIGRATION.md).

Report problems through the [VYDRIA GitHub repository](https://github.com/coki101/VYDRIA/issues).
