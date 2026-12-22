# LS Stocks: implementation plan and deployment steps (Azure Static Web Apps and subdomains)

## Purpose and summary

This document records how the LS web applications were put on the internet under one domain, **venustechnosoft.com**, so a developer who joins later can repeat, repair or extend it. Each app's website (the frontend) is hosted on **Azure Static Web Apps** on the free plan, deployed automatically by **GitHub Actions** whenever code is pushed to the `main` branch, and reached through its own **subdomain** created with a DNS record at the domain registrar.

A static web app only serves the built website. Each app's **API and database** run somewhere else, and the website is told that address when it is built.

| App | Subdomain | Status |
|---|---|---|
| LS Nursery | https://nursery.venustechnosoft.com | Live. Frontend and backend both deployed; login and data work. |
| LS Schools | https://schools.venustechnosoft.com | Frontend live. Backend not hosted yet, so the site shows its login page but cannot sign in. |
| LS Hospitals | https://hospitals.venustechnosoft.com | Frontend live. Backend not hosted yet, so the site shows its login page but cannot sign in. |
| LS Finance | https://finance.venustechnosoft.com | Frontend live. Backend not hosted yet, so the site shows its login page but cannot sign in. |
| LS Stocks | https://stox.venustechnosoft.com | Frontend live. The app now has its own sign-in. Backend not hosted yet. |

Last updated: 21 December 2026.

## How the pieces fit together

| Piece | What it is | Where it lives |
|---|---|---|
| Domain | `venustechnosoft.com`, registered through Squarespace Domains (renews automatically; the renewal date is shown on the domain's Overview page). | Squarespace account |
| DNS | One **CNAME** record per app (`name` pointing at the app's `azurestaticapps.net` address). The existing `www`, `MX` and Google verification records belong to the company website and email and must not be changed. | Squarespace > Domains > DNS Settings > Custom records |
| Website hosting | One free **Azure Static Web App** per app. It serves the built files from a global network and issues and renews the HTTPS certificate for the subdomain. | Azure resource group `ls-nursery-rg`, plan Free, region East Asia |
| Build and deploy | A **GitHub Actions** workflow in each repository builds the frontend and uploads it. A deployment token authorises the upload. | `.github/workflows/` in each repo; token stored as a GitHub secret |
| API and database | Separate from the website. Nursery: Azure Container Apps + Neon PostgreSQL. The other four: not hosted yet. | See *Backend hosting* |

Request flow for a visitor: browser asks DNS for the subdomain, DNS answers with the Azure address (CNAME), Azure returns the website over HTTPS, and the website then calls the API address that was baked in at build time.

## All apps and their Azure resources

| App | GitHub repo | Static Web App | Azure address | Custom domain |
|---|---|---|---|---|
| LS Nursery | Lsons_Nursery | ls-nursery-web | lively-pond-00d32d500.5.azurestaticapps.net | nursery.venustechnosoft.com |
| LS Schools | LS_Schools | ls-schools-web | proud-smoke-0fd8dec00.6.azurestaticapps.net | schools.venustechnosoft.com |
| LS Hospitals | LS_Hospitals | ls-hospitals-web | salmon-pebble-0960d3f00.8.azurestaticapps.net | hospitals.venustechnosoft.com |
| LS Finance | LS_Finance | ls-finance-web | gray-dune-0cb28e800.4.azurestaticapps.net | finance.venustechnosoft.com |
| LS Stocks | LS_Stocks | ls-stocks-web | ambitious-sea-0292d5500.6.azurestaticapps.net | stox.venustechnosoft.com |

| App | Workflow file (in .github/workflows) | GitHub secret holding the deployment token |
|---|---|---|
| LS Nursery | azure-static-web-apps-lively-pond-00d32d500.yml | AZURE_STATIC_WEB_APPS_API_TOKEN_LIVELY_POND_00D32D500 |
| LS Schools | azure-static-web-apps-proud-smoke-0fd8dec00.yml | AZURE_STATIC_WEB_APPS_API_TOKEN_PROUD_SMOKE_0FD8DEC00 |
| LS Hospitals | azure-static-web-apps-salmon-pebble-0960d3f00.yml | AZURE_STATIC_WEB_APPS_API_TOKEN_SALMON_PEBBLE_0960D3F00 |
| LS Finance | azure-static-web-apps-gray-dune-0cb28e800.yml | AZURE_STATIC_WEB_APPS_API_TOKEN_GRAY_DUNE_0CB28E800 |
| LS Stocks | azure-static-web-apps-ambitious-sea-0292d5500.yml | AZURE_STATIC_WEB_APPS_API_TOKEN_AMBITIOUS_SEA_0292D5500 |

> Secret *values* are never written in documents or code. To read or rotate a token: Azure portal > the Static Web App > Overview > Manage deployment token; then GitHub > repo > Settings > Secrets and variables > Actions.

## This app: LS Stocks

| Item | Value |
|---|---|
| GitHub repository | github.com/venugopalb4u/LS_Stocks (branch `main`) |
| Static Web App | `ls-stocks-web` (Free plan, resource group `ls-nursery-rg`) |
| Azure address | https://ambitious-sea-0292d5500.6.azurestaticapps.net |
| Public address | https://stox.venustechnosoft.com |
| Workflow | `.github/workflows/azure-static-web-apps-ambitious-sea-0292d5500.yml` |
| Deployment token secret | `AZURE_STATIC_WEB_APPS_API_TOKEN_AMBITIOUS_SEA_0292D5500` |
| Build output deployed | `frontend/dist` (built in the workflow, not by Azure) |
| Status | Frontend live. The app now has its own sign-in. Backend not hosted yet. |

All API calls and both WebSockets (`/ws/quotes`, `/ws/alerts`) go through `apiUrl()` and `wsUrl()` in `frontend/src/server.ts`. In the Android app the address is typed on the first screen; on the web it is the build-time `VITE_API_URL` (empty means the page's own address). The GitHub Actions workflow sets `VITE_API_URL` from the repository variable `API_URL`.

## Step by step: create the Static Web App

Do this once per app. Everything is free.

1. Azure portal > search **Static Web Apps** > **Create**.
2. **Basics:** subscription, resource group `ls-nursery-rg`, name like `ls-schools-web`, plan type **Free**, source **GitHub** (sign in, choose the organisation, repository and branch `main`). Build preset **Custom**, app location `/frontend`, API location empty, output location `dist`.
3. **Deployment configuration:** keep **Deployment token** selected.
4. **Advanced:** leave the region (East Asia) and leave *Enterprise-grade edge* unticked (it needs the paid plan). **Tags:** optional.
5. **Review + create** (check the plan says Free) > **Create**.
6. Azure now adds a workflow file and a repository secret to the GitHub repo by itself (commit message *ci: add Azure Static Web Apps workflow file*). Run `git pull` before editing anything locally, or your push will be rejected.
7. Replace that generated workflow with the one in the next section (keep Azure's file name and its secret name).

## The GitHub Actions workflow

Replace `<NAME>` with the secret name from the table above. The file lives in `.github/workflows/` and runs on every push to `main` that changes `frontend/`, or when started manually from the Actions tab.

```yaml
name: Azure Static Web Apps CI/CD

on:
  push:
    branches: [main]
    paths:
      - 'frontend/**'
      - '.github/workflows/azure-static-web-apps-*.yml'
  workflow_dispatch:

jobs:
  build_and_deploy_job:
    runs-on: ubuntu-latest
    name: Build and Deploy Job
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
          cache-dependency-path: frontend/package-lock.json

      - name: Build
        working-directory: frontend
        env:
          VITE_API_URL: ${{ vars.API_URL }}
        run: |
          npm ci
          npm run build

      - name: Deploy
        uses: Azure/static-web-apps-deploy@v1
        with:
          azure_static_web_apps_api_token: ${{ secrets.AZURE_STATIC_WEB_APPS_API_TOKEN_<NAME> }}
          action: upload
          app_location: frontend/dist
          output_location: ""
          skip_app_build: true
```

**Why the site is built in the workflow instead of by Azure.** Azure's default build tool (Oryx) scans the app folder, finds the Capacitor `android/` folder (Gradle and Java files) and fails with *Platform 'java' version '' is unsupported*. Building with Node in the workflow and uploading the finished `frontend/dist` (`skip_app_build: true`) avoids it. All five repos use this pattern.

**Single-page app routing.** Add `frontend/public/staticwebapp.config.json` so refreshing or opening a deep link returns the app instead of a 404:

```json
{
  "navigationFallback": {
    "rewrite": "/index.html",
    "exclude": ["/assets/*", "/*.svg", "/*.png", "/*.ico"]
  }
}
```

**Repository variable.** In GitHub > repo > Settings > Secrets and variables > Actions > **Variables**, create `API_URL` with the backend's address (for example `https://api.example.com`, no trailing slash). It is public inside the built website, so never put a secret in it.

## Step by step: connect the subdomain

1. Azure portal > the Static Web App > **Overview**: copy its address (`something.N.azurestaticapps.net`).
2. Squarespace > Domains > `venustechnosoft.com` > **DNS Settings** > Custom records > **Add record**: type **CNAME**, name = the subdomain only (for example `schools`, not the full name), data = the Azure address. TTL can be short (30 seconds) while testing; raise it to about an hour afterwards. Leave the `www` CNAME, the `MX` record and the Google `TXT` record alone.
3. Azure > the Static Web App > **Custom domains** > **Add** > **Custom domain on other DNS** > enter the full name (for example `schools.venustechnosoft.com`) > **Next**. The CNAME is already in place, so just click **Add** when it enables.
4. Wait for the status to change from *Adding* to **Validated**. Azure issues the HTTPS certificate on its own and renews it. The certificate can lag a few minutes behind *Validated*.
5. Open the site and press Ctrl+F5. Optionally, **Set default** makes the custom domain the main address and redirects the `azurestaticapps.net` one.

> Add the custom domain in Azure as soon as the CNAME exists. Until then, Azure answers the subdomain with its default certificate, and browsers or antivirus show *invalid certificate name*.

## What each frontend needs in code

- **A configurable API address.** The site is on one host and its API on another, so the frontend must know the API address. How this app does it is described under *This app* above.
- **`frontend/public/staticwebapp.config.json`** (shown above) for page refreshes and deep links.
- **No hostname guesses.** Do not decide production by checking the page's hostname for one specific domain (that is how Nursery's login broke on the new subdomain). Prefer a build-time setting.
- **Mobile builds.** The Android and iOS apps (Capacitor) are built separately and use a typed or baked-in server address; they do not use the Azure site.

## Backend hosting (API and database)

- The backend (FastAPI, Python, SQLite today) is **not hosted yet**. It runs on a PC with `run-all.cmd`; the Android app talks to that PC (`run-backend-phone.cmd`).
- **Sign-in.** Every `/api` route and both WebSockets need a token (`backend/app/auth.py`). Accounts live in the backend database (`users` table; passwords are scrypt hashes). The sign-in screen has a **Create an account** option: it is open for the very first account (which also takes over purchases recorded before accounts existed), and after that only while `SIGNUP_CODE` is set in `backend/.env` (people must type the code). Accounts can also be made with `create-user.cmd`, or with `ADMIN_USERNAME` and `ADMIN_PASSWORD` for the first start only. Sign-up collects first name, last name, mobile number and email (email unique per account; stored on the `users` table, editable under Settings > Account; blank for accounts made with `create-user.cmd`). **Access modes:** each user account is **Education** or **Full features** (admins are always full; accounts that existed before keep full, except those that were on the old free trial, which were moved to Education once). New accounts start in Education (`SIGNUP_MODE=education`); the admin switches each one on the Users page. Education accounts get the chart, watchlists, portfolio, option chain figures, sectors, results alerts and an Overview tab explaining each indicator's current reading. They get no BUY/SELL verdicts, entry/stop/target levels, Trade ideas, New opportunity, Ranking, Backtest, Compare, OI verdict or signal and digest alerts; the server refuses those (403), not only the screen. The chart's drawn trend lines, pivots and support/resistance lines are still shown. **Roles and subscriptions:** every account is an admin or a user. The first account (or, on an upgrade, the earliest one) is the admin: it never expires and sees the Users page, where it starts or extends a plan (Free, 1, 3 or 6 months, or End now) and makes others admin or user. Accounts that existed before subscriptions keep Free, permanent access. **Sign-up is open to anyone** (`SIGNUP_OPEN=false` closes it; `SIGNUP_CODE` still adds a code if set; five sign-ups per address per 10 minutes). A new sign-up gets Education access with no end date (`SIGNUP_PLAN`, default `free`). There is no trial, price or payment screen. A **Request full access** button (top bar, account menu, Settings > Account) only records the request (`users.plan_requested`). Payment is arranged offline; the admin then opens the **Users** page (tabs Access requests, Near to expire, Active, Expired and All users; search by name, mobile or email; role filter) and presses **Grant full access** or **Dismiss**, or sets Access per user. The admin can still give a timed plan (1, 3 or 6 months, or End now): when it ends the server answers 402 to everything except the account page, sign-in and the request, and data is kept. **Online payment (Razorpay) is built but switched off:** to turn it on set `ONLINE_PAYMENTS = true` in `frontend/src/business.ts` and add `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` and `PRICE_1M/3M/6M` to `backend/.env`; the pricing and refund pages return with it. Command line: `python -m app.users plan <name> <free|1m|3m|6m|ended> [extend]`, `admin <name>`, `user <name>`. **Each account has its own portfolio** (`holdings.user`), **watchlists** (`watchlists.user`), **alert inbox, alert settings and scanner/digest** (`alerts.user`, per-account `kv` keys `u:<name>:...`); a live alert is pushed only to that account's WebSocket. Everything made before accounts existed is taken over by the first account (or, on an upgrade, the earliest one). Only the broker login and live feed are still shared by all accounts (one broker session per server). Five wrong tries lock that username and address out for 10 minutes. Tokens last 30 days and stop working when the password is changed. `AUTH_REQUIRED=false` switches sign-in off for local work: never on a public server.
- When hosting it: set the repository variable `API_URL`, and set `CORS_ORIGINS=https://stox.venustechnosoft.com` in the backend's `backend/.env`. The scanner and alerts run inside the backend and need it running during market hours (09:00 to 16:00 IST), and the live prices use WebSockets, so a host that sleeps when idle is not suitable.
- Broker logins (Upstox, Fyers, Angel One) are started from Settings while signed in; the broker's redirect back is accepted only for a login started in the last 10 minutes.

**Where the backends will run.** Not decided for four apps. Rough monthly costs (approximate, check the provider's pricing before deciding):

| Option | Approx. cost | Notes |
|---|---|---|
| One VPS running Docker Compose (Postgres + all APIs + Caddy for HTTPS) | about $5 to $25 | Cheapest. Hetzner (Singapore) about 5 EUR; DigitalOcean Bangalore, Vultr, AWS Lightsail Mumbai about $20 to $24 for 4 GB. You do backups and updates. Best fit for Stocks (WebSockets, scanner). |
| Azure Container Apps + Neon Postgres (what Nursery uses) | free tier, then usage | Scales to zero, so first request is slow. Same pattern for the three Python apps (needs a Dockerfile and a deploy workflow). |
| Google Cloud Run + Cloud SQL | about $10 to $15 | Pay per use for the API; the database is the main cost. |

Moving between hosts is easy if each app is run with Docker and its settings are in environment variables: restore a `pg_dump`, start the stack, change the DNS record (use a short TTL before the move).

## Troubleshooting deployment problems

| What you see | Cause | Fix |
|---|---|---|
| Workflow fails: *Platform 'java' version '' is unsupported* | Azure's Oryx build found the Capacitor `android/` folder | Build in the workflow and set `skip_app_build: true` (see workflow section) |
| Deploy step fails with an authorisation or token error | The repo secret is missing or its name does not match the workflow | Copy the token from *Manage deployment token* into a secret with the exact name from the table |
| `git push` rejected right after creating the app | Azure pushed its own workflow commit | `git pull --rebase` first |
| Browser or antivirus: *invalid certificate name* | Custom domain not yet added/validated in Azure, so the default certificate is served | Add it under Custom domains and wait for Validated; reload |
| Azure's Add button stays grey | DNS record not visible yet | Check the CNAME name has only the subdomain; wait a few minutes; reopen the panel |
| Site loads but login says *Connection failed*, console shows 404 on `/health` | The frontend is calling its own address instead of the API | Set `API_URL` (or fix the hostname check) and redeploy |
| Console: WebSocket 503 (Stocks) | No backend behind the site | Expected until a backend exists |
| Refreshing a page gives 404 | `staticwebapp.config.json` missing from `frontend/public` | Add it and redeploy |
| First request after idle is slow (Nursery) | Neon database autosuspend and Container Apps scale-to-zero | Raise autosuspend delay, or schedule a keep-warm ping |
| Changed code but the site is unchanged | The workflow only runs when `frontend/` changes, or the run failed | Check the Actions tab; run the workflow manually |

## Security notes

- Never commit tokens, passwords, `.env` files or database files. Deployment tokens live only in GitHub secrets.
- Anything in `VITE_*` variables is visible in the built website. Use them for public addresses only.
- Set each backend's CORS list to its own subdomain only. Never use `*` in production.
- HTTPS only. Azure provides the certificates for the websites; the backend host must provide its own.
- Hospitals (patient records), Schools (student records) and Finance (financial records) need strong passwords, backups and access control before real data is entered.
- LS Stocks signs users in with its own accounts (hashed passwords, signed tokens, slowed-down guessing). Keep `AUTH_REQUIRED` on for any server reachable from the internet and use a long password.

## Maintenance and adding another app

- **Certificates** renew by themselves. **The domain** renews automatically; check the renewal date and payment method in the Squarespace account.
- **Rollback:** in GitHub, revert the commit on `main` (or re-run an older successful workflow run); the site updates in a few minutes.
- **Cost:** the Static Web Apps are on the Free plan. Check the plan's current limits (apps per subscription, custom domains per app, bandwidth) if you add more.

**Checklist to add a new app** (for example `LS_Clinic`):

1. Create the Static Web App (section *Create the Static Web App*), then `git pull`.
2. Replace Azure's workflow with the standard one, add `staticwebapp.config.json`, make the frontend read `VITE_API_URL`.
3. Add the CNAME in Squarespace, then the custom domain in Azure; wait for Validated.
4. Host the backend, set `API_URL` and the backend's CORS setting, push, and test sign-in on the new address.
5. Add the new app to the table in this document in every repo's `implementationplan` folder.
