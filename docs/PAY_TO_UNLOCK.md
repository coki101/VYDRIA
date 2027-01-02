# Pay to Unlock

Open Drive with a Solana wallet, unlock the vault and choose the tag icon on an uploaded file. Set a name, license, USDC price and optional buyer address, expiry and sales cap. Share the complete URL including the fragment. Reopen that panel to copy the link, refresh sales or stop new purchases. The seller's USDC destination is the wallet that authenticated the file upload.

Open the link with a wallet that supports Wallet Standard message and transaction signing. Verify the seller, terms, total and both recipients before signing. Keep the link and return with the same wallet to check a pending payment or download again. The buyer needs native USDC in the associated token account and SOL for fees and, if missing, the recipient accounts. Each wallet buys each link once. A wallet that receives a payment share cannot buy the same offer.

## Payment and delivery

- [Transaction builder](../src/solana/transaction.mjs) pins the Mainnet USDC mint and the platform wallet. Each whole cent maps to 9,500 micro-USDC for the creator and 500 for VYDRIA. Two idempotent account creations, both checked transfers and a unique order memo execute atomically. No platform signing key is needed.
- [Sales API](../server/sales.mjs) checks the genesis hash, simulates the quote and reconstructs the exact signed message. It verifies the buyer signature and reserves a slot in SQLite before sending. Wallet modifications to this message are rejected. Only a finalized, successful result for that signature unlocks delivery. Pending signatures survive restarts. Buyers and sellers can refresh status. During an RPC outage, check the existing signature on Solscan before retrying. Use a trustworthy Mainnet RPC with transaction history.
- [Browser](../src/solana/sales.tsx) validates file decryption before listing. A fresh AES-GCM key in the URL fragment protects the file key. The server receives a digest and encrypted envelopes. The seller's own copy of the link secret is protected by the vault. The server applies another AES-GCM layer to the delivery envelope. The buyer signs a challenge containing the fingerprint of an ephemeral RSA-OAEP key. The server wraps delivery for that session's device only after payment. The browser verifies the ciphertext hash and decrypts locally.
- This is server-mediated delivery. Trust in the application origin, RPC and seller remains necessary. The service cannot guarantee content quality, prevent redistribution after download, revoke previous copies, or refund an on-chain transfer. Titles and licenses are visible to eligible link visitors. Transfers and wallet addresses are public. Keep the full URL private when appropriate.
- Closing a link does not revoke a purchase. Paid or pending orders prevent file deletion. A free link must be revoked before listing. Up to 20 links per file including closed links.

## Operations

Run npm ci, npm run test:api, npm run lint and npm run package:namecheap. Follow the [Namecheap deployment guide](DEPLOY_NAMECHEAP.md). Deploy the entire release including server/transaction.cjs. Keep DATA_DIR private and persistent. Back up mainnet.sqlite consistently and protect delivery-v1.key separately. The key is generated on first listing and is essential for all previous purchases. Never replace it with a new key. Restore the original key if lost. Preserve the data directory during rollbacks.

Smoke tests use temporary keys, a local RPC fixture and no real funds. Before promoting paid sales, verify a small authorized purchase with two different wallets, inspect both USDC transfers and test repeat delivery. There is no background polling process once the checkout closes.
