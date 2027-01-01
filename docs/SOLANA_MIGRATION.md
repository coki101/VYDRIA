# VYDRIA — Solana migration

## Goal

Replace the inherited EVM/Filecoin runtime with a Solana wallet and a Solana-native storage provider while keeping the existing file-manager UX wherever the underlying semantics remain equivalent.

## Storage provider assessment (1 January 2027)

There is no verified, production-ready provider in this review that gives VYDRIA every Filecoin Drive capability with the same semantics.

| Provider | Current fit | Important limitation |
|---|---|---|
| Tapedrive / Tapenet | Closest to mutable object storage, Solana control plane, storage nodes and share grants | Early access / pre-mainnet onboarding; uploads rely on an authorized gateway/operator. Not ready to be represented as a public production backend. |
| Irys | Cascade mainnet retention terms (30 days, 1 year, permanent) and a published Solana browser SDK | Retention terms exist, but the latest official Gateway update found (16 October 2026) still described Gateway as running on Devnet; an independent review with evidence through 29 December 2026 also found no confirmed Gateway mainnet deployment. Do not assume the current browser SDK is compatible with the new Gateway until a live upload/retrieval proof passes. |
| shdwDrive | Historically offered upload, list and delete flows | Public project status lists the service as inactive; not selected. |

Sources:
- [Tapedrive repository and early-access notice](https://github.com/spool-labs/tape)
- [Irys JS SDK](https://github.com/Irys-xyz/js-sdk)
- [Cascade on Irys Mainnet](https://teapaw.org/irys_xyz/article/2084463872174379098) (retention terms)
- [Irys Gateway status, 16 October 2026](https://teapawt.net/irys_xyz/article/2111126160805437459) (Gateway still on Devnet in the published update)
- [Independent Irys review, evidence through 29 December 2026](https://protocoldossier.com/projects/irys/) (no confirmed Gateway mainnet deployment in the reviewed evidence)
- [Irys Gateway roadmap update (16 October 2026)](https://teapawt.net/irys_xyz/article/2111126160805437459)
- [shdwDrive status review](https://solanacompass.com/projects/shdwdrive)
- [shdwDrive SDK documentation](https://docs.shdwdrive.com/guide/start-building)

**Decision:** keep the provider boundary explicit. Run a Tapedrive Devnet proof-of-concept for mutable file operations; run an Irys Mainnet-compatible SDK proof for time-bounded and archival objects. Do not select one as the production provider until the upload, download, listing, key recovery, expiry/deletion and sharing tests pass.

Do not claim immediate deletion or revocable sharing on Irys just because an item can be hidden from the local file list. Irys records are retained according to the selected storage term. Tapedrive is the more promising mutable-storage path but is not yet a production Mainnet dependency.

## Wallet layer

Use the official Solana Kit integration rather than porting the old EVM connector patterns:

- `@solana/kit`
- `@solana/kit-plugin-rpc`
- `@solana/kit-plugin-wallet`
- `@solana/react`

The Solana React wallet hooks use Wallet Standard. The current Solana Kit wallet plugin requires React 19.3.1 or later; upgrade React and React DOM together before adding the provider.

Reference: [Solana React hooks](https://solana.com/developers/docs/frontend/react-hooks).

## Required adapter boundary

Create one storage-provider interface and move UI components away from Filecoin-specific types:

- `connectWallet / disconnectWallet / signMessage`
- `reserveStorage(capacity, duration)`
- `uploadObject(file, metadata, encryptionContext)`
- `listObjects(cursor)`
- `downloadObject(objectId)`
- `deleteObject(objectId)`
- `createShare(objectId, recipient)`
- `revokeShare(shareId)`
- `getStorageStatus(objectId)`

A provider is not production-ready until all of these are implemented or the unsupported operations are explicitly removed from the UX. Wallet addresses must be authenticated with a signed, nonce-bound message on the server before authorizing any server-side action.

## Feature mapping and gaps

| Existing UX | Solana migration |
|---|---|
| EVM wallet connection | Solana Wallet Standard |
| Synapse session permissions | Wallet-signed, least-privilege storage authorization |
| Filecoin data sets | Provider storage reservations / tapes |
| Filecoin pieces/CIDs | Provider object identifiers and upload receipts |
| Encrypted upload | Client-side encryption before object upload |
| File/folder listing | Authenticated metadata index plus provider object listing |
| Download and preview | Gateway read followed by local decryption |
| Share links | Provider share grants; verify expiry and revocation semantics |
| Scheduled deletion | Provider deletion/retention workflow; do not replace with local-only hiding |
| Replication count | Provider-reported redundancy/availability, not a fabricated copy count |

## CA management backend

The CA API is separate from the storage-provider adapter. It stores a public SPL mint address in a private persistent directory on the Namecheap hosting account, validates the address against the configured Solana RPC and only publishes accounts owned by the SPL Token or Token-2022 program that return token supply metadata.

- Public: `GET /api/public-config`
- Admin read: `GET /api/admin/config`
- Admin write: `PUT /api/admin/token-ca`
- Admin clear: `DELETE /api/admin/token-ca`

All admin calls require a bearer `ADMIN_API_KEY`; the key is generated by Render and is not included in the frontend bundle.

## Implementation phases

### Phase 1 — wallet and network
1. Add Solana Kit client and Wallet Standard connection.
2. Default to Devnet for the Tapedrive proof-of-concept; display the selected cluster.
3. Add message-signature authentication with nonce verification.
4. Test connect, reconnect, account change, disconnect and wallet rejection.

### Phase 2 — storage proof-of-concept
1. Prove browser-compatible Tapedrive signing and object upload/download.
2. Independently validate Irys current Gateway / Cascade compatibility and storage-term selection.
3. Choose one supported storage path per retention mode.
4. Add encrypted metadata and per-object encryption.
5. Implement listing, download, deletion/expiry and interrupted-operation recovery.

### Phase 3 — sharing and operational UX
1. Implement revocable share grants where the provider supports them.
2. Verify revoke behavior and link expiry.
3. Replace Filecoin-only labels, statuses and storage-budget calculations.
4. Add integration tests against the selected Solana storage network.

### Phase 4 — production readiness
1. Confirm provider Mainnet availability, terms and economics.
2. Review encryption, metadata leakage, key storage and share-grant security.
3. Run real end-to-end tests with production wallets and low-value test files.
4. Only then enable production uploads and publish the Render URL.

## Hosting boundary

Namecheap cPanel runs the Node.js web service through **Setup Node.js App**. The process serves the Vite build and the small CA administration API from one origin; it does not host decentralized storage nodes. The CA config lives in a private directory outside the public build. Keep the service to one instance while this config uses a local JSON file. If VYDRIA later scales horizontally, move the config store to managed Postgres before scaling.

The production bundle is generated by `npm run package:namecheap`. It includes only `dist/`, `server/index.mjs`, an `app.js` entry point and a minimal `package.json`; it excludes the frontend development toolchain and unused storage SDK packages. See [Namecheap deployment](DEPLOY_NAMECHEAP.md).

Never place wallet seed phrases, private keys, provider S3 credentials or encryption secrets in Vite `VITE_*` variables.
