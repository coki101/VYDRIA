# VYDRIA — Solana migration

## Goal

Replace the inherited EVM/Filecoin runtime with a Solana wallet and a Solana-native storage provider while keeping the existing file-manager UX wherever the underlying semantics remain equivalent.

## Provider decision

**Target: Tapedrive/Tapenet, initially on Devnet.**

Tapedrive uses Solana as its control plane: Solana tracks participating nodes, storage placement and shared state; Tapedrive nodes store the data. Its documented product model includes encrypted objects, independent storage nodes, storage reservation, HTTP/S3 gateways, and revocable sharing.

The trade-off is availability: Tapedrive is currently early access and its quickstart targets Solana Devnet. Devnet requires SOL for transaction fees/account rent and TAPE for storage capacity. Do not present this as a production mainnet integration until the provider confirms mainnet availability and the end-to-end flows have passed tests.

References:
- [Tapedrive overview](https://docs.tape.network/)
- [Tapedrive quickstart](https://docs.tape.network/quickstart)
- [Tapedrive networks](https://docs.tape.network/concepts/networks)
- [Tapedrive privacy and sharing](https://docs.tape.network/guides/privacy-and-sharing)
- [Tapedrive Rust SDK](https://docs.tape.network/reference/rust-sdk)

## Wallet layer

Use the official Solana Kit integration rather than porting the old EVM connector patterns:

- `@solana/kit`
- `@solana/kit-plugin-rpc`
- `@solana/kit-plugin-wallet`
- `@solana/react`

The Solana React wallet hooks use Wallet Standard. The current Solana Kit wallet plugin requires React 19.3.1 or newer; upgrade React and React DOM together before adding the provider.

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

The Tapedrive Rust SDK and browser-compatible privacy crate must be evaluated for a browser build. If the chosen gateway requires server credentials, those credentials must live in a dedicated backend, never in Vite `VITE_*` variables or the browser bundle.

## Feature mapping and gaps

| Existing UX | Solana migration |
|---|---|
| EVM wallet connection | Solana Wallet Standard |
| Synapse session permissions | Wallet-signed, least-privilege storage authorization |
| Filecoin data sets | Tapedrive tapes/reservations |
| Filecoin pieces/CIDs | Tapedrive object identifiers and receipts |
| Encrypted upload | Client-side encryption before object upload |
| File/folder listing | Encrypted metadata index plus provider object listing |
| Download and preview | Gateway read followed by local decryption |
| Share links | Provider share grants; verify expiry and revocation semantics |
| Scheduled deletion | Provider deletion workflow; verify whether removal is immediate or queued |
| Replication count | Provider-reported redundancy/availability, not a fabricated copy count |

Do not silently map Filecoin deletion to local-only hiding. The UI must report the provider's actual deletion state. Do not claim privacy for names or paths unless those metadata fields are encrypted before upload.

## Implementation phases

### Phase 1 — wallet and network
1. Add Solana Kit client and Wallet Standard connection.
2. Default to Devnet; show the selected cluster in the UI.
3. Add message-signature authentication without creating transactions for read-only access.
4. Test connect, reconnect, account change, disconnect and wallet rejection.

### Phase 2 — storage adapter
1. Prove browser-compatible Tapedrive signing and object upload/download.
2. Implement storage reservation and balance checks.
3. Add encrypted metadata and per-object encryption.
4. Implement list, upload, download, delete and recovery.
5. Test large files, interrupted uploads, duplicate uploads and multiple tabs.

### Phase 3 — sharing and operational UX
1. Implement revocable share grants.
2. Verify revoke behavior and link expiry.
3. Replace Filecoin-only labels, statuses and storage-budget calculations.
4. Add integration tests against Devnet and a failure/recovery test suite.

### Phase 4 — production readiness
1. Confirm Tapedrive mainnet availability and economics.
2. Re-run security review for encryption, key storage, metadata leakage and share grants.
3. Run real end-to-end tests with production wallets and low-value test files.
4. Only then enable mainnet and publish the Render production URL.

## Hosting boundary

Render Static Site serves the Vite build only. It does not host Tapedrive storage nodes and does not provide an application API/database. Keep provider storage decentralised. Add a separate Render Web Service only if the adapter requires a server-side gateway/signing service; never put wallet seed phrases or long-lived private keys in that service.

## Gateway integration constraint

Tapedrive's public Devnet gateway documents decoded `GET` routes for objects, but its S3 upload interface is exposed by a gateway that an operator runs (or a dedicated operator provides). S3 writes require SigV4 credentials and an authorized tape delegate. Therefore, a browser app cannot simply send uploads to the public read gateway.

Before choosing the browser upload path, prove one of these approaches end to end:

1. A wallet-signing browser SDK that writes directly to Tapedrive without exposing a long-lived key.
2. A dedicated gateway service with short-lived, scoped credentials and a safe delegate authorization model.

Do not place S3 access keys, wallet seeds, tape cassettes or encryption keys in `VITE_*` environment variables. A server-side gateway must not receive the user's plaintext or private encryption material.

Gateway references:
- [Gateway HTTP API](https://docs.tape.network/reference/gateway-api) — documents public reads and private read proofs.
- [S3 Compatibility](https://docs.tape.network/guides/s3-compatibility) — documents operator-run gateways, SigV4, delegates, uploads and deletes.
- [Networks](https://docs.tape.network/concepts/networks) — confirms Devnet/Edgenet and that mainnet is in preparation.
