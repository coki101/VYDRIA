# CircleCI setup for VYDRIA

CircleCI is the primary CI system for this branch. The pipeline is defined in
`.circleci/config.yml` and builds the Namecheap production package.

## Connect GitHub

1. Open https://app.circleci.com/ and sign in using the GitHub account that owns
   `coki101/VYDRIA`.
2. Create or select your CircleCI organization.
3. Create a project and connect **GitHub Cloud**. Install the CircleCI GitHub App
   on the `coki101` account and grant it access to **VYDRIA only**.
4. Select repository `coki101/VYDRIA`.
5. Use the existing config file `.circleci/config.yml`; do not ask CircleCI to
   generate a replacement file.
6. For the first setup, select branch
   `feat/vydria-solana-render-foundation`, because that is where the CircleCI
   config and Namecheap packaging implementation currently live. Do not select
   `staging` for the first build: it does not yet contain this implementation.
7. Keep the default push trigger enabled and finish project setup.

CircleCI's first GitHub Cloud connection requires an administrator or repository
administrator to authorize the GitHub App. Restrict its repository access to VYDRIA.
CircleCI documents this as a one-time authorization step.

## What the pipeline does

The `verify-and-package` job runs in a small Node.js 22.24.0 Docker container:

1. Checks out the selected commit.
2. Prints the Node/npm versions, restores npm cache and runs `npm ci`.
3. Installs Chromium for the browser tests.
4. Runs TypeScript and lint, then executes Vitest sequentially in one `threads` worker, configured in `vitest.config.ts`, to avoid spawning multiple Node.js child processes on the small runner.
5. Runs `npm run test:api`.
6. Runs `npm run package:namecheap`.
7. Stores `release/namecheap/` as a CircleCI build artifact.

No deployment wallet, private key, `ADMIN_API_KEY`, or other production secret is
required for this pipeline.

## If `npm ci` reports a lockfile mismatch

Regenerate and commit the lockfile locally using the same Node.js version as CI:

```bash
nvm install 22.24.0
nvm use 22.24.0
npm install --package-lock-only
npm ci
git add package-lock.json
git commit -m "fix: synchronize npm lockfile"
git push
```

Do not replace `npm ci` with `npm install` in the CI pipeline. The lockfile
must be updated and committed so CI remains reproducible.

## Get the Namecheap package

After a successful green build:

1. Open the VYDRIA project in CircleCI.
2. Open the successful workflow run.
3. Open **Artifacts**.
4. Download the files under `vydria-namecheap` (the `release/namecheap/`
   directory).

Upload the contents of that directory to the Namecheap cPanel application root
`/home/CPANEL_USER/vydria-app`. The package contains `app.js`, `package.json`,
`server/index.mjs`, and `dist/`.

## Branch and merge policy

Do not merge the VYDRIA foundation PR into `staging` until CircleCI has a green
run for the latest commit and the package artifact is present. The PR remains a
draft until that validation has passed.

The GitHub Actions workflow is retained as a manually dispatched fallback only.
CircleCI is responsible for normal push verification and package generation.

## Plan

CircleCI's current Free plan includes up to 6,000 build minutes per month when
using the small Docker resource class and does not require a credit card. Public
open-source Linux builds may be eligible for a separate larger credit allowance;
eligibility and the exact allowance are governed by CircleCI's current plan terms.
See https://circleci.com/pricing/ and
https://circleci.com/docs/guides/plans-pricing/credits/.
