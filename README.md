# LS Stocks

Indian-market (NSE) stock tracker: live watchlist, candlestick/line charts with RSI, MACD, moving averages, Bollinger Bands and pivot points (Classic, Fibonacci, Camarilla, CPR). Next: news, events, sector analysis, swing and long-term buy/sell signals, and email/WhatsApp/in-app alerts. FastAPI + React (Vite, TypeScript), SQLite. Runs on a PC now, hosted later.

## Run

```
cd backend
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
cd ..\frontend
npm install
cd ..
run-all.cmd
```

**Policy pages** (public): `/legal/terms`, `/legal/privacy`, `/legal/contact`. Put your name, address, email, phone and city in `frontend/src/business.ts`; blanks show as "[to be added]".

**Home page:** the first screen after sign-in. Cards for NIFTY 50, BANK NIFTY and the commodities gold (per 10 g), silver (per kg) and crude oil (per barrel) as MCX futures in rupees, live from Upstox (`backend/app/mcx.py`; the symbol `MCX:GOLD` always means the nearest contract more than 3 days from expiry). Without an Upstox connection the cards fall back to Yahoo's delayed dollar futures with a rupee estimate. The list is in `backend/app/home.py`. A card opens the chart in a popup with an Add to watchlist button. US stocks come next.

**US stocks page:** the **US stocks** item in the right-hand menu opens a page of its own, with its own watchlists (starting with AAPL, MSFT, NVDA, GOOGL, AMZN; search by company name or ticker, Yahoo data). The chart, indicators, pivots, split chart, drawing tools, Overview signals and compare are the same as for NSE stocks. NSE-only tools (option chain, OI, portfolio, trade ideas, ranking, sectors, backtest, alerts) are not available for US stocks yet. Charts use New York time.

**Full access:** there is no trial or online payment. A user presses **Request full access**; you arrange payment offline, then press **Grant full access** on the Users page. Razorpay support is built but hidden (`ONLINE_PAYMENTS` in `frontend/src/business.ts`; it also needs the keys and prices in `backend/.env`, and brings back the pricing and refund pages).

**Education mode:** new accounts see indicator explanations only (no BUY/SELL, levels, ideas or signal alerts) until the admin gives them Full features on the Users page (`SIGNUP_MODE` in `backend/.env`).

**Sign-in:** the app asks for a username and password. The first time, choose **Create your account** on the sign-in screen (it asks for first name, last name, mobile and email; you can edit them in Settings > Account) (or run `create-user.cmd`). Each account has its own portfolio, watchlists, alerts and alert settings (only the broker login is shared); the first account is the admin and manages access (the Users page in the right-hand menu; sign-up is open to anyone and gives Education access); if `SIGNUP_CODE` is set in `backend/.env`, sign-up asks for it. Forgot it: `create-user.cmd password`. For local work only, `AUTH_REQUIRED=false` in `backend/.env` switches it off (never on a public server). Open http://localhost:5191. API docs: http://localhost:8201/api/docs. Tests: `cd backend && .venv\Scripts\python -m pytest`.

**Language:** the globe button beside the day / night icon switches the app between English, Telugu and Hindi (also on the sign-in page); the choice is remembered in the browser. Known phrases are swapped on screen by `frontend/src/i18n.ts` using the word list in `frontend/src/i18nDict.ts` (add a row there to translate more); anything not listed stays in English. The Help page shows `docs/GUIDE.te.md` or `docs/GUIDE.hi.md` in those languages.

**Volume spikes and Who traded:** the **Volume spikes** page lists stocks trading at 2x or more their usual volume plus FII and DII deals. On a daily chart, clicking a big-volume tag (for example 50.5x) opens **Who traded**: the bulk and block deal clients NSE names, delivery %, company announcements and promoter holding (`backend/app/whotraded.py`, endpoint `GET /api/stocks/{symbol}/who-traded?date=YYYY-MM-DD`; a BSE share is read through its NSE listing). NSE does not name buyers of ordinary volume, and the popup says so.

**IPOs:** the **IPOs** page is for subscribers and admins (`/api/ipos`, NSE public data, `backend/app/ipos.py`): Open now / Upcoming / Listing soon / Listed, filters, and Compare for listed IPOs.

**Watchlists:** search matches both the code and the company name; with several lists a result asks which list to use; every chart popup has a favourites star and a **+ Watchlist** menu. Ranking and Sectors have the same Analysis and Adv filters as Trade ideas.

**Using the chart:** see the [Chart Guide](docs/CHART_GUIDE.md) for every chart feature, with steps and examples. The same guide is in the app under **Help**.

**Finding buys:** the **New opportunity** page scans the Nifty 200 in four tabs (pullback to a higher low, breakouts and retest, reversal watch, best ranked), with a pre-buy checklist and sell triggers on the Portfolio page. See section 19 of the guide.

## Deploying to stox.venustechnosoft.com

The website (the `frontend` folder) is published to Azure Static Web Apps by `.github/workflows/azure-static-web-apps-*.yml`. A static site cannot run the Python API, so the API is deployed separately, the same way LS Nursery is: GitHub Actions builds a Docker image (`backend/Dockerfile`), pushes it to GitHub's container registry and updates an **Azure Container App**. The data is on **Neon** Postgres. Without the API the page opens but every request fails.

**Database.** Locally the app uses the SQLite file `backend/stocks.db`. Set `DATABASE_URL` (and optionally `DB_SCHEMA`) in `backend/.env`, or in the server's settings, to use Postgres instead; the tables are created on the first start. Like the other apps, dev can run on the local PostgreSQL: `cd backend`, then `.venv\Scripts\python.exe ..\deploy\setup_local_postgres.py postgres` (asks for the password) uses the database `LS_Stocks`, schema `lsstocks`, writes the two settings into `backend/.env` (not committed) and copies `stocks.db` into it once. Remove those two lines to go back to SQLite. Tests always use their own SQLite file.

**First release (once)**
1. Install the Azure CLI and the GitHub CLI, then `az login` and `gh auth login`.
2. Copy the dev data into Neon, into the schema `lsstocks`: `cd backend`, then `.venv\Scripts\python.exe ..\deploy\migrate_sqlite_to_postgres.py <neon address> --schema lsstocks`. It copies whatever `backend/.env` points at and refuses a database that already has accounts.
3. From this folder run `deploy\setup-container-app.ps1` (it asks for the Neon address). It creates the Azure resources, stores the secrets in Azure, saves the three GitHub secrets (`AZURE_CREDENTIALS`, `AZURE_CONTAINER_APP_NAME`, `AZURE_RESOURCE_GROUP`), runs the first build, sets the `API_URL` variable and rebuilds the website. You make the image package public once when it asks.

**Every release after that.** Push to `main`: a change under `backend/` builds and releases the API, a change under `frontend/` publishes the website. No script is needed.

Password-reset emails need the SMTP settings (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, for Gmail an app password) in the server's settings. The setup script copies them from `backend/.env` into Azure; to add them later: `az containerapp secret set -n ls-stocks-api -g ls-stocks-rg --secrets "smtp-password=<app password>"` then `az containerapp update -n ls-stocks-api -g ls-stocks-rg --set-env-vars SMTP_HOST=smtp.gmail.com SMTP_PORT=465 SMTP_USER=<gmail address> SMTP_PASSWORD=secretref:smtp-password`.

Optional: map `api.venustechnosoft.com` to the Container App (Azure portal, Custom domains) and put that address in the `API_URL` variable.

Limits of the free tier: Neon sleeps after 5 idle minutes (wakes in about a second). The Container App scales to zero when idle (`-MinReplicas 0`, the default), so the first request after a quiet period is slow and the background alert scan does not run while it sleeps; use `-MinReplicas 1` for an always-on API (a few USD a month). The container disk is replaced on every release, so a broker login saved there is lost: use the one-year Upstox read-only token (`UPSTOX_ANALYTICS_TOKEN`), which the setup script copies from your `backend/.env` into Azure.

## Android app

The phone app is the same web app in a Capacitor shell, with a phone layout (bottom bar, bigger text, sheets). It reads data from the backend on your PC.

- **APK file:** `mobile/app-ls-stocks_<date-time>.apk` in this repo (full path: `LS_Stocks\mobile\`). Use the newest one.
- **Steps:** run `run-backend-phone.cmd` on the PC, put the phone on the same Wi-Fi, install the APK, and enter `http://<PC IP>:8201` on first start. Details and rebuild commands: [mobile/README.md](mobile/README.md). Section 23 of the Chart Guide explains using it.

## Status

Done: New opportunity scanner (uptrend channel + HH/HL structure, retest of broken highs, volume quality, NSE delivery %, reward:risk, score, buy checklist, sell triggers), watchlist, NSE history/quotes via yfinance (~15 min delayed), indicators (RSI, MACD, SMA/EMA, Bollinger, ATR, 4 pivot types), interactive charts, live prices over WebSocket, news (Google News RSS + word-list sentiment), events (earnings, dividends, splits), sector strength (Nifty sector indices), swing and long-term signal engines, ranked Opportunities table, Sectors heatmap.

Signals: each factor scores -1..+1, the weighted sum gives BUY/SELL/WATCH. Swing weights: trend 20, MACD 20, RSI 15, pivots 15, volume 10, news 10, sector 10 (BUY at +0.30, needs reward:risk 1.5+, held at WATCH when results are within 2 days). Long-term adds fundamentals (ROE, debt, growth, P/E), 200-day trend and dips; labels ACCUMULATE / HOLD / REDUCE. Weights live in `backend/app/signals.py` and should be tuned with the backtester.

Alerts: a scan runs every 15 min on weekdays 9:00-16:00 IST. An alert fires when a signal *changes* to BUY/SELL (once per stock/profile/day), when results are within 3 days, and as a morning digest. In-app alerts always arrive (bell count, toast, Alerts page); email and WhatsApp are optional, held during quiet hours and sent together afterwards. Configure under *Settings*.

## Optional setup (backend/.env, copy from .env.example)

- **Broker login (Upstox, Angel One, Fyers):** one-time, create an app with each broker you use and register the redirect URL `http://localhost:8201/api/brokers/<upstox|angelone|fyers>/callback`; put its key/secret in `.env` (see `.env.example`) and restart. Then *Settings, Log in with ...* signs you in on the broker own page. Tokens expire daily, so log in each morning. Real-time quotes (every 2 s) and today intraday candles replace delayed Yahoo data; anything the broker cannot map falls back to Yahoo. If several are connected, the latest login is used. Only Upstox is verified-by-design for the option chain; Angel One and Fyers logins are untested against the live APIs.
- **Email:** SMTP_HOST/PORT/USER/PASSWORD (Gmail: smtp.gmail.com, 465, an app password).
- **WhatsApp:** Meta WhatsApp Cloud API. WHATSAPP_TOKEN, WHATSAPP_PHONE_ID and an approved message template (one text variable) in WHATSAPP_TEMPLATE; without a template only numbers that messaged you in the last 24 h receive messages.

Backtest (*Backtest* page, `backend/app/backtest.py`): replays the swing signal on up to 10 years of daily data with no look-ahead (entry at next open, stop wins ties, gaps fill at the open, costs both sides), reports win rate, profit factor, drawdown vs buy-and-hold, per-stock results and which factors helped. News, results dates and the long-term signal cannot be backtested.

Options OI (*Option Chain* tab, `backend/app/options.py`): Upstox option chain per expiry with an OI signal (PCR, max pain, put/call OI walls as support/resistance, fresh put vs call writing, long/short buildup). Needs the Upstox login and an F&O stock or index. The Ideas table gets an *Options OI* column.

UI: light theme (Inter font) with a top bar of live NIFTY/BANKNIFTY, watchlist panel on the left and a navigation rail on the right.

Planned: Docker for hosting.

Not financial advice.
