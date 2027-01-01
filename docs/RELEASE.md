# VYDRIA release process

## Branch flow

All feature, fix and documentation changes target `staging`.

```text
feature branch → pull request → staging → Namecheap production
```

Use a dedicated branch and a conventional commit title. Do not push unfinished storage-provider code directly to the production hosting account.

## Validation gate

Before a change is merged into `staging`, the GitHub Actions workflow must pass:

1. TypeScript type check.
2. Biome lint.
3. Unit tests.
4. Node API smoke tests with a mocked Solana RPC.
5. Production Vite build and Namecheap package creation.

The CI artifact is named `vydria-namecheap-<commit-sha>`. It contains the deployable files under the application root. The current repository Actions run has not yet been validated successfully; do not treat an artifact as deployable until the workflow finishes green.

## Deploy to Namecheap

See [DEPLOY_NAMECHEAP.md](DEPLOY_NAMECHEAP.md) for the application settings and environment variables.

1. Back up the current private `DATA_DIR` before replacing application files.
2. Build `release/namecheap/` from the exact commit being released.
3. Upload the contents of the package to the cPanel Node.js application root.
4. Run NPM Install in **Setup Node.js App** and restart the application.
5. Check `/api/health`, `/api/public-config`, the landing page and `/admin`.
6. Confirm apex and www HTTPS before enabling the Cloudflare proxy and Full (strict).

Keep `ADMIN_API_KEY` and `DATA_DIR` in cPanel environment settings. Never commit secrets, upload a private admin key, or place the CA JSON file under `dist/`.

## Production readiness

The current release is a branded Solana migration preview with CA administration. It is not yet a production file-storage service.

Do not enable Mainnet file uploads until:
- a storage provider is selected based on current Mainnet availability and contractual retention terms;
- a Solana Wallet Standard integration and server authorization flow are implemented;
- encryption and key recovery are tested;
- upload, listing, download, retention/deletion, recovery and sharing have passed real end-to-end tests;
- costs and data-retention semantics are disclosed in the UI.

The storage workspace stays disabled until these conditions are met.
