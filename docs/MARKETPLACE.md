# Marketplace

Open /marketplace without a wallet to search by text, filter by category and maximum USDC price, sort by price and compare up to three products. Review the seller wallet and full license before continuing to [Pay to Unlock](PAY_TO_UNLOCK.md). Descriptions and licenses are supplied by sellers. Publication does not establish ownership or validate file contents.

## Publishing

Create a paid link in Drive. Choose List on Marketplace, select a category, enter a description and publish. The title, size, seller wallet, terms, price and listing details become public. Keep sensitive information out of those fields. Existing links remain private by default. Wallet-restricted offers cannot be listed.

Unlisting removes discovery. Existing links and paid deliveries remain valid. Close sales to stop new orders. Expired, fully reserved and sold-out offers disappear from search.

## Operations

Public GET /api/drive/marketplace returns paginated metadata. Public checkout uses /buy?product=ID. Listing gives the server custody of the link secret, encrypted at rest with the delivery key. The server can recover it. The buyer receives access wrapped for their authenticated device after payment verification. Unlisting retains the encrypted secret for paid buyers.

Follow the [Namecheap deployment guide](DEPLOY_NAMECHEAP.md). Back up the database, encrypted files and persistent delivery-v1.key in the private data directory before updating. Keep backups secure and separate from public assets. The listings table is created on startup. Run npm run test:api for catalog and access checks and npm run package:namecheap for release packaging.
