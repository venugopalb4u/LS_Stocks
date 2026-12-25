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
| LS Stocks | https://stox.venustechnosoft.com | Live. Website on Azure Static Web Apps, API on Azure Container Apps, database on Neon PostgreSQL. Own sign-in with emailed password reset. |

Last updated: 22 December 2026.

## How the pieces fit together

| Piece | What it is | Where it lives |
|---|---|---|
| Domain | `venustechnosoft.com`, registered through Squarespace Domains (renews automatically; the renewal date is shown on the domain's Overview page). | Squarespace account |
| DNS | One **CNAME** record per app (`name` pointing at the app's `azurestaticapps.net` address). The existing `www`, `MX` and Google verification records belong to the company website and email and must not be changed. | Squarespace > Domains > DNS Settings > Custom records |
| Website hosting | One free **Azure Static Web App** per app. It serves the built files from a global network and issues and renews the HTTPS certificate for the subdomain. | Azure resource group `ls-nursery-rg`, plan Free, region East Asia |
| Build and deploy | A **GitHub Actions** workflow in each repository builds the frontend and uploads it. A deployment token authorises the upload. | `.github/workflows/` in each repo; token stored as a GitHub secret |
| API and database | Separate from the website. Nursery and Stocks: Azure Container Apps + Neon PostgreSQL. The other three: not hosted yet. | See *Backend hosting* |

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
| Status | Live. Website on Azure Static Web Apps, API on Azure Container Apps, database on Neon PostgreSQL. Own sign-in with emailed password reset. |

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

- **Hosting (live).** The API (FastAPI, Python) runs in a Docker container on **Azure Container Apps** (`ls-stocks-api`, resource group `ls-stocks-rg`, Central India), deployed by `.github/workflows/deploy-backend.yml`: GitHub builds `backend/Dockerfile`, pushes the image to GitHub Container Registry (tagged with the commit ID) and updates the Container App. The database is **PostgreSQL on Neon** (database `LS_Stocks`, schema `lsstocks`, the same schema name as local development). On a PC the app still runs with `run-all.cmd` on SQLite, or on the local PostgreSQL when `DATABASE_URL` is set in `backend/.env` (`deploy/setup_local_postgres.py`); the Android app talks to a PC (`run-backend-phone.cmd`) or to the hosted API.
- **Sign-in.** Every `/api` route and both WebSockets need a token (`backend/app/auth.py`). Accounts live in the backend database (`users` table; passwords are scrypt hashes). The sign-in screen has a **Create an account** option: it is open for the very first account (which also takes over purchases recorded before accounts existed), and after that only while `SIGNUP_CODE` is set in `backend/.env` (people must type the code). Accounts can also be made with `create-user.cmd`, or with `ADMIN_USERNAME` and `ADMIN_PASSWORD` for the first start only. Sign-up collects first name, last name, mobile number and email (email unique per account; stored on the `users` table, editable under Settings > Account; blank for accounts made with `create-user.cmd`). **Access modes:** each user account is **Education** or **Full features** (admins are always full; accounts that existed before keep full, except those that were on the old free trial, which were moved to Education once). New accounts start in Education (`SIGNUP_MODE=education`); the admin switches each one on the Users page. Education accounts get the chart, watchlists, portfolio, option chain figures, sectors, results alerts and an Overview tab explaining each indicator's current reading. They get no BUY/SELL verdicts, entry/stop/target levels, Trade ideas, New opportunity, Ranking, Backtest, Compare, OI verdict or signal and digest alerts; the server refuses those (403), not only the screen. The chart's drawn trend lines, pivots and support/resistance lines are still shown. **Roles and subscriptions:** every account is an admin or a user. The first account (or, on an upgrade, the earliest one) is the admin: it never expires and sees the Users page, where it starts or extends a plan (Free, 1, 3 or 6 months, or End now) and makes others admin or user. Accounts that existed before subscriptions keep Free, permanent access. **Sign-up is open to anyone** (`SIGNUP_OPEN=false` closes it; `SIGNUP_CODE` still adds a code if set; five sign-ups per address per 10 minutes). A new sign-up gets Education access with no end date (`SIGNUP_PLAN`, default `free`). There is no trial, price or payment screen. A **Request full access** button (top bar, account menu, Settings > Account) only records the request (`users.plan_requested`). Payment is arranged offline; the admin then opens the **Users** page (tabs Access requests, Near to expire, Active, Expired and All users; search by name, mobile or email; role filter) and presses **Grant full access** or **Dismiss**, or sets Access per user. The admin can still give a timed plan (1, 3 or 6 months, or End now): when it ends the server answers 402 to everything except the account page, sign-in and the request, and data is kept. **Online payment (Razorpay) is built but switched off:** to turn it on set `ONLINE_PAYMENTS = true` in `frontend/src/business.ts` and add `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` and `PRICE_1M/3M/6M` to `backend/.env`; the pricing and refund pages return with it. Command line: `python -m app.users plan <name> <free|1m|3m|6m|ended> [extend]`, `admin <name>`, `user <name>`. **Each account has its own portfolio** (`holdings.user`), **watchlists** (`watchlists.user`), **alert inbox, alert settings and scanner/digest** (`alerts.user`, per-account `kv` keys `u:<name>:...`); a live alert is pushed only to that account's WebSocket. Everything made before accounts existed is taken over by the first account (or, on an upgrade, the earliest one). Only the broker login and live feed are still shared by all accounts (one broker session per server). Five wrong tries lock that username and address out for 10 minutes. Tokens last 30 days and stop working when the password is changed. `AUTH_REQUIRED=false` switches sign-in off for local work: never on a public server.
- **Settings** are kept in Azure, not in the code: Container App secrets `database-url`, `auth-secret`, `upstox-token`, `smtp-password`, and plain settings `DB_SCHEMA`, `AUTH_REQUIRED`, `CORS_ORIGINS=https://stox.venustechnosoft.com`, `API_URL`, `WEB_URL=https://stox.venustechnosoft.com` (the address put in emails and used for broker-login redirects), `DATA_DIR=/tmp/lsdata`, `SMTP_HOST/PORT/USER/FROM`. The repository variable `API_URL` (the API address, no trailing slash) is what the website build reads. The Container App scales to zero when idle, so the first request after a quiet period is slow and the alert scan pauses; for an always-on API use `az containerapp update -n ls-stocks-api -g ls-stocks-rg --min-replicas 1` (a few dollars a month). The container disk is replaced on each release, so broker logins are not kept: the one-year Upstox read-only token (`UPSTOX_ANALYTICS_TOKEN`) is used instead.
- **One-time setup** is `deploy/setup-container-app.ps1` (needs `az login` and `gh auth login`). It creates the resource group, Container Apps environment and app, stores the secrets, saves the GitHub secrets `AZURE_CREDENTIALS`, `AZURE_CONTAINER_APP_NAME` and `AZURE_RESOURCE_GROUP`, runs the first build, asks you to make the image package public (GitHub > Packages > ls-stocks-api > Package settings > Change visibility), points the app at the image, sets `API_URL` and rebuilds the website. After that every push to `main` that changes `backend/` releases the API. Data is copied to Neon once with `deploy/migrate_sqlite_to_postgres.py <neon address> --schema lsstocks` (it refuses a database that already has accounts).
- **Email** (password-reset codes, alerts) goes through Google Workspace SMTP (`smtp.gmail.com:465`) with an app password. One mailbox sends for all apps; each app uses its own alias as the visible sender (`ls-stox@`, `ls-nursery@`, `ls-schools@`, `ls-hospitals@`, `ls-finance@venustechnosoft.com`), added under Admin console > Directory > Users > Email aliases and then under Gmail > Settings > Accounts > Send mail as. The domain needs SPF, DKIM and DMARC records (see Troubleshooting), or Gmail rejects the mail.
- **Forgot password.** Passwords are stored as one-way hashes, so the old password can never be emailed. The sign-in page asks for the username, shows the account email masked, asks for the full address, emails a 6-digit code (15 minutes, 5 tries, 3 codes an hour) and then sets a new password. The new password may not be one of the last three the account has used (the current one and the two before it; only hashes are kept, in the `kv` table under `pwhist:<user>`). When the reset succeeds, a second email ("Your LS Stocks password was reset") tells the user to sign in again with the new password and gives the website address (`WEB_URL`, or the first `https://` site in `CORS_ORIGINS`). That email never contains the password, and if it cannot be sent the reset still stands.
- **Loading screen.** While the server wakes up the website shows a branded loading screen with feature tips, and retries for about a minute before it reports that the server cannot be reached.
- Broker logins (Upstox, Fyers, Angel One) are started from Settings while signed in; the broker's redirect back is accepted only for a login started in the last 10 minutes.

**Where the backends will run.** Decided for Nursery and Stocks; not for the other three. Rough monthly costs (approximate, check the provider's pricing before deciding):

| Option | Approx. cost | Notes |
|---|---|---|
| One VPS running Docker Compose (Postgres + all APIs + Caddy for HTTPS) | about $5 to $25 | Cheapest. Hetzner (Singapore) about 5 EUR; DigitalOcean Bangalore, Vultr, AWS Lightsail Mumbai about $20 to $24 for 4 GB. You do backups and updates. Best fit for Stocks (WebSockets, scanner). |
| Azure Container Apps + Neon Postgres (what Nursery and Stocks use) | free tier, then usage | Scales to zero, so first request is slow. Same pattern for the other Python apps: copy LS Stocks' `backend/Dockerfile`, `.github/workflows/deploy-backend.yml` and `deploy/setup-container-app.ps1`, then change the names. |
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

**Backend, database and email problems** (found while putting LS Stocks online; they apply to the other apps too):

| What you see | Cause | Fix |
|---|---|---|
| The website loads but nothing works; requests go to the site's own address | No backend was hosted, and `API_URL` was not set | Host the API (Container Apps), set the repository variable `API_URL`, re-run the website workflow |
| `az` is *not recognized* in the VS Code terminal right after installing the Azure CLI | The terminal was opened before the install, so its PATH is old | Close the terminal tab (or restart VS Code) and open a new one; check with `az version` |
| `az login` works but the next command fails with *AADSTS50076 ... you must use multi-factor authentication* | The sign-in did not complete the MFA step for this directory | `az logout`, then `az login --use-device-code --tenant <tenant id>` and approve MFA in the browser; check with `az group list` |
| A PowerShell script stops with *RemoteException* on a harmless Azure CLI warning | Windows PowerShell turns text on stderr into an error when it is redirected (`2>$null`) and errors are set to Stop | Run existence checks inside a helper that relaxes `$ErrorActionPreference`, and test `$LASTEXITCODE` |
| Script ran, but the Container App had no settings or secrets | `az ... -o tsv` prints the word *None* when a query finds nothing, and the script read that as *exists*; the later settings step failed quietly | Treat *None* as empty and stop when the settings command fails; set the missing values with `az containerapp secret set` and `az containerapp update --set-env-vars` |
| Browser: *Disallowed CORS origin* (preflight returns 400) | `CORS_ORIGINS` was not set on the Container App | Set `CORS_ORIGINS=https://<subdomain>.venustechnosoft.com` and wait for the new revision to run |
| Deploy step: *Failed to provision revision ... image is invalid* | The image package on GitHub Container Registry is private, so Azure cannot pull it | GitHub > Packages > the image > Package settings > Change visibility > Public (the image holds code only; secrets live in Azure) |
| Git Bash turns `/tmp/x` in an `az` command into `C:/Users/...` | MSYS path conversion rewrites Unix-looking arguments | Set `MSYS_NO_PATHCONV=1`, or run the command from PowerShell |
| Tables landed in `public`, or the schema is ignored, on Neon | Neon's pooled connection ignores the `search_path` startup option | Qualify tables with the schema in the code (SQLAlchemy `schema_translate_map`) instead of setting `search_path` |
| Tests sent a real email after Gmail settings were added to `.env` | The settings loader reads `backend/.env`, tests included | In the test setup blank `SMTP_*` and `WHATSAPP_*` in the environment so tests never send |
| The bounce *550 5.7.26 Your email has been blocked because the sender is unauthenticated* when mailing a Gmail address | The domain had no SPF or DKIM record | Add TXT `@` = `v=spf1 include:_spf.google.com ~all`, TXT `_dmarc` = `v=DMARC1; p=none; rua=mailto:<admin address>`, and start DKIM in Admin console > Apps > Google Workspace > Gmail > Authenticate email; wait for DNS, then re-test (the message's *Show original* page lists SPF / DKIM / DMARC) |
| *Show original* of a mail to your own Workspace address shows no SPF or DKIM lines | Mail inside one Workspace is not authenticated like outside mail | Test by sending to an outside address (a Gmail account) instead |
| Gmail asks to verify a *Send mail as* alias | Aliases are added in the Admin console but Gmail still lists senders itself | Click Send Verification; the message arrives in the same mailbox; click its link |
| No *App passwords* page in the Google account | 2-Step Verification is off or not allowed by the admin | Turn on 2-Step Verification (Admin console > Security > Authentication > 2-step verification must allow it) |
| *Email is not set up on this server* (503) on Forgot password | `SMTP_HOST`, `SMTP_USER` or `SMTP_PASSWORD` is missing where the backend runs | Set all three (locally in `backend/.env`, on Azure as a secret and settings) and restart the backend |
| After the first successful test mail, Gmail still warned or the mail went to spam | SPF existed but DKIM was never switched on (the Google page said *Email authentication was not verified*) | Do the DKIM steps below; the test mail's *Show original* page must show SPF, DKIM and DMARC all `PASS` |
| Google: *Email authentication was not verified. Allow 48 hours for DNS...* | The DKIM TXT record was not in DNS yet, or sat under the wrong name | Add TXT `google._domainkey` with the full `v=DKIM1; k=rsa; p=...` value copied from the console, wait, then press **Start authentication** (screenshot 1) |
| `Resolve-DnsName -Type TXT google._domainkey.venustechnosoft.com` says *DNS name does not exist* | The record was not published (or the provider doubled the domain in the name) | Add or fix it in the DNS panel that the domain's nameservers belong to (`Resolve-DnsName -Type NS venustechnosoft.com`); the name field takes only `google._domainkey` (screenshots 2 and 3) |
| The record is saved but Google still fails | The 2048-bit key is long (over 255 characters) and was cut off or pasted with extra quotes or spaces | Re-copy the value from Google; it must end in `IDAQAB`. Providers store it as several strings, which is normal |
| How to know DKIM is live | | `Resolve-DnsName -Type TXT google._domainkey.venustechnosoft.com` returns the `v=DKIM1...` strings (screenshot 4); then press **Start authentication** and send a test mail |
| Emails (reset confirmation, broker redirects) point at `http://localhost:5191` | `WEB_URL` was not set on the Container App | Container Apps > `ls-stocks-api` > Application > Containers > Edit and deploy > the container > Environment variables > Add `WEB_URL` = `https://stox.venustechnosoft.com` > Save > Create; or `az containerapp update -n ls-stocks-api -g ls-stocks-rg --set-env-vars WEB_URL=https://stox.venustechnosoft.com` |
| Did my push reach Azure? | | Container Apps > Containers shows the image tag: it is the Git commit ID that `deploy-backend.yml` built (screenshot 5); compare it with `git log -1` |
| *Choose a password you have not used in your last 3 passwords* on reset or change | The new password matches the current one or one of the two before it | Pick a different password; an older one (four or more changes back) is allowed again |
| Sign-in text boxes are invisible | The box colour matched the page and the border was too faint | Give inputs the field colour, a 1.5 px border and a focus ring (fixed in `App.css`) |

**Screenshots for the email (DKIM) setup** (kept in `images/`):

1. Google Admin > Gmail > Authenticate email, before the DNS record existed (*Not authenticating email*, the TXT name `google._domainkey` and its value):
   ![Google asks for the DKIM record](images/dkim-authenticate-not-verified.png)
2. The check from PowerShell before the record was published:
   ![DNS name does not exist](images/dkim-dns-name-not-exist.png)
3. The domain's DNS panel with the CNAME records for the five apps, the MX, SPF, DMARC and DKIM records:
   ![DNS records table](images/dns-records-table.png)
4. The same check after the record was added; it now returns the key:
   ![DKIM record resolves](images/dkim-dns-resolves.png)
5. The Container App's image tag (the Git commit ID of the release that is running):
   ![Container image tag](images/container-app-image-tag.png)

The proof that it worked: the password-reset mail arrived in Gmail from `ls-stox@venustechnosoft.com`, delivered after one second, and *Show original* listed **SPF: PASS, DKIM: PASS (domain venustechnosoft.com), DMARC: PASS**.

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
