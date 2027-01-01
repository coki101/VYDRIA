# Deploy VYDRIA on Namecheap cPanel

Before building the hosting package, connect the repository to CircleCI using [the CircleCI setup guide](./CI_CIRCLECI.md). A green CircleCI run publishes the Namecheap package as a build artifact.

VYDRIA uses a small Node.js HTTP server for the CA administration API and serves the Vite build from the same origin. Do not deploy only the `dist/` folder: `/api/*` and `/admin` need the Node.js server.

Namecheap documents Node.js applications on Shared Hosting through **cPanel → Setup Node.js App**:
- [Host a Node.js app on Shared Hosting](https://www.namecheap.com/support/knowledgebase/article/10853/27/how-to-host-a-nodejs-app-on-shared-hosting-cpanel/)
- [Setup Node.js App plugin](https://www.namecheap.com/support/knowledgebase/article/10047/2182/how-to-work-with-the-setup-nodejs-app-plugin/)

## 1. Build the production package

On a development machine or CI runner with Node.js 22:

```sh
npm ci
npm run package:namecheap
```

This creates `release/namecheap/` with only:
- `dist/` — Vite production site and admin page;
- `server/index.mjs` — the Node.js API/static server;
- `app.js` — the cPanel startup entry;
- `package.json` — a minimal production manifest with no application dependencies.

The full source tree, development dependencies, wallet code and build toolchain are not uploaded to the hosting account.

## 2. Create the cPanel application

In cPanel, open **Setup Node.js App → Create Application** and use:

| Setting | Value |
|---|---|
| Node.js version | 22.x (or another supported version 22+) |
| Application mode | Production |
| Application root | `vydria-app` |
| Application URL | `vydria.store` at the root path |
| Application startup file | `app.js` |

Create the application root as `vydria-app` directly under your cPanel home directory (for example, `/home/CPANEL_USER/vydria-app`). Keep it separate from the domain document root (`/home/CPANEL_USER/vydria.store`) and from `public_html`; the cPanel application URL maps the domain to the Node.js process. If cPanel asks for a relative Application root, enter `vydria-app`.

If **Setup Node.js App** is not present in your cPanel, stop here and ask Namecheap support to confirm that Node.js applications are enabled for this hosting plan. Do not substitute a static-only upload: it would leave the CA API unavailable.

## 3. Upload the package

Upload the *contents* of `release/namecheap/` into the application root, so that `app.js`, `package.json`, `server/` and `dist/` are directly inside it.

Do not upload the repository's original `package.json`, `package-lock.json` or `node_modules`. The package manifest is deliberately minimal so the hosting account does not install the unused Filecoin/EVM development stack.

In **Setup Node.js App**, choose **Run NPM Install**. The production package has no third-party runtime dependencies. Then restart the application.

## 4. Set server environment variables

Add these in the cPanel application's **Environment variables** panel:

| Variable | Initial value |
|---|---|
| `ADMIN_API_KEY` | Generate a unique random secret of at least 32 bytes |
| `DATA_DIR` | `/home/CPANEL_USER/vydria-data` |
| `SOLANA_CLUSTER` | `devnet` |
| `SOLANA_RPC_URL` | `https://api.devnet.solana.com` |

Replace `CPANEL_USER` with the account's actual cPanel username. The server creates `DATA_DIR` on first write. Keep it outside the web build directory so the persisted CA configuration is not served as a public file. Namecheap supplies `PORT`; do not hardcode it.

Generate the admin secret locally, for example:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Paste the output directly into cPanel. Do not add it to `.env.example`, GitHub, `VITE_*` variables, or the uploaded package. The default cluster is Devnet; change both Solana variables to Mainnet only when the token CA and production network have been explicitly confirmed.

## 5. Verify the deployment

After restarting the app, check:

1. `https://vydria.store/api/health` returns JSON with `ok: true`.
2. `https://vydria.store/api/public-config` returns the public config and reports Devnet.
3. `https://vydria.store/admin` opens the private CA administration page.
4. The homepage loads its CA state from the same-origin `/api/public-config` endpoint.

The admin page does not store the secret in browser storage. Enter it when needed; it remains in that page's memory.

## 6. SSL and Cloudflare

Install/verify an origin certificate for `vydria.store` in Namecheap first. Once HTTPS works directly at the origin, Cloudflare can proxy the A and www records and use **Full (strict)** SSL/TLS. Do not enable HSTS until HTTPS and redirects have been verified on both the apex and www hostnames.

## Operating limits

The CA configuration is stored in one local JSON file and written atomically. Keep this deployment to one Node.js instance. If the application later needs multiple instances or higher availability, move the config to managed database storage before scaling. Namecheap shared hosting is suitable for the current low-traffic website and API foundation; it is not the decentralized storage provider.
