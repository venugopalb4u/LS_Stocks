# LS Stocks: Chart Guide

A walk-through of everything on the stock chart: what each feature is, how to turn it on, and how to read it.
Written for someone opening the app for the first time.

> **Screenshots.** The places marked **📷** are where a screenshot belongs. The list of shots to capture, with file names, is in [images/README.md](images/README.md).
> Save each one in the `docs/images` folder under that name and add `![caption](images/name.png)` under the 📷 line.

**Contents**

1. [Quick start (5 steps)](#1-quick-start)
2. [The screen at a glance](#2-the-screen-at-a-glance)
3. [Timeframes and period buttons](#3-timeframes-and-period-buttons)
4. [Reading the chart](#4-reading-the-chart): price, hover, live price
5. [Indicators menu](#5-indicators-menu)
6. [Lines the app draws for you](#6-lines-the-app-draws-for-you): trend channel, ZigZag, range, big volume, OI levels
7. [RSI and MACD panels](#7-rsi-and-macd-panels) and [extra indicators (ƒx)](#8-extra-indicators-ƒx)
8. [Pivot points](#9-pivot-points)
9. [Drawing and zoom tools](#10-drawing-and-zoom-tools)
10. [Your buys on the chart](#11-your-buys-on-the-chart)
11. [Option chain and OI analysis](#12-option-chain-and-oi-analysis)
12. [Clean, Save, Quick view and Split chart](#13-clean-save-quick-view-and-split-chart)
13. [Chart popups](#14-chart-popups)
14. [Everything that is remembered](#15-everything-that-is-remembered)
15. [Live data: how fresh is it?](#16-live-data-how-fresh-is-it)
16. [Troubleshooting](#17-troubleshooting)
17. [Example: a 5-minute routine before a trade](#18-example-a-5-minute-routine-before-a-trade)
18. [New opportunity page](#19-new-opportunity-page): tabs, filters, buy checklist, sell triggers
19. [Compare stocks from the watchlist](#20-compare-stocks-from-the-watchlist)
20. [Trade ideas filters](#21-trade-ideas-filters)
21. [Sector performance and the stocks inside each sector](#22-sector-performance-and-the-stocks-inside-each-sector)
22. [Home page: indices, currencies and commodities](#23-home-page-indices-currencies-and-commodities)
23. [US stocks page](#24-us-stocks-page)
24. [Dividend, result and split circles](#25-dividend-result-and-split-circles)
25. [Accounts: education mode, full access and the broker](#26-accounts-education-mode-full-access-and-the-broker)
26. [Language: English, Telugu and Hindi](#31-language-english-telugu-and-hindi)
27. [Volume spikes page](#32-volume-spikes-page)
28. [Who traded: who was behind a volume spike](#33-who-traded-who-was-behind-a-volume-spike)
29. [IPO page (subscribers)](#34-ipo-page-subscribers)
30. [Ranking and Sectors: Analysis filter, Adv filter and Compare](#35-ranking-and-sectors-analysis-filter-adv-filter-and-compare)
31. [Adding to a watchlist and favourites](#36-adding-to-a-watchlist-and-favourites)
32. [Price reminders and the Ratings page](#37-price-reminders-and-the-ratings-page)
33. [Company: who owns it, results, rating and growth path](#38-company-who-owns-it-results-rating-and-growth-path)
34. [Results: quarterly results this month and next](#39-results-quarterly-results-this-month-and-next)

---

## 1. Quick start

1. Start the app (`run-all.cmd`, or `python main.py` in `backend` and `npm run dev` in `frontend`) and open <http://localhost:5191>.
2. In the **watchlist** on the left, search an NSE symbol (for example `KEI`) and add it. Click it to open its chart.
3. The chart opens on **1D** candles over the **last 6 months**. This is the view to judge the trend from.
4. Open **Indicators ▾** and tick what you want to see. Press **Save** so every chart opens that way.
5. For live prices, log in to your broker once a day under **Settings** (see the main [README](../README.md)). Without it, prices are about 15 minutes late.

📷 `01-first-chart.png`: the chart right after opening a stock.

---

## 2. The screen at a glance

| Area | What it is |
|---|---|
| **Top bar** | The LS Stocks logo, live NIFTY and BANKNIFTY, market open/closed, theme (the broker button is for admins only) |
| **Watchlist (left)** | Your lists (List 1, 2, 3, renamable). Click a stock to open it. **Drag a stock** up or down to reorder the list. Hover a stock and click **☆** to make it a favourite (click **★** to remove it), and click the **☆ / ★** button beside **Compare** to show favourites only. **Compare** turns on checkboxes to compare 2 or 3 stocks. Drag its right edge to resize |
| **Chart row** | `Chart` / `Overview` / `Option Chain` tabs, **Quick view**, **+ Add**, price, **Option chain: On/Off**, **Split chart**, and the stock name with its logo |
| **Chart toolbar** | Minimised by default: just the `▾` arrow and a summary such as `1D · Candles`. Click `▾` to show the timeframes, Candles/Line, **Indicators ▾**, **ƒx**, **Clean** and **Save** |
| **Chart** | Candles, volume, lines, and the RSI / MACD panels below |
| **Period buttons (bottom)** | 1D, 5D, 1M, 3M, 6M, 1Y, 5Y |
| **Drawing toolbar** | The small movable box on the chart's left edge |
| **Rail (right)** | Watchlist, **Home**, Chart, **US stocks**, OI Analysis, Portfolio, Trade ideas, Ranking, Sectors, **New opportunity**, Alerts, Backtest, Settings, **Help** |

📷 `02-screen-map.png`: the full screen with the areas above labelled.

**Tip:** every chart opens with its controls **minimised**, so the chart gets the room. Click the `▾` arrow at the left of the toolbar to show the timeframes and the other buttons, and `▴` to minimise them again. The same goes for the **Indicators** pill inside the chart, which lists the RSI, MACD and extra-indicator rows. The main chart remembers whether you left the controls open; chart windows (popups, compare) always start minimised. The arrow next to the price hides the price/signal band.

---

## 3. Timeframes and period buttons

There are two sets of buttons and they work together.

**Top row = candle size** (how long one candle lasts): `1m 5m 15m 1H 2H 4H 1D 1W`.

**Bottom row = how far back to look**: `1D 5D 1M 3M 6M 1Y 5Y`. Each one also picks a sensible candle size:

| Button | Candles | Shows |
|---|---|---|
| 1D | 5 minute | the latest trading day |
| 5D | 15 minute | last 5 trading days |
| 1M | hourly | last month |
| 3M | daily | last 3 months |
| **6M** | **daily** | **last 6 months (the default)** |
| 1Y | daily | last year |
| 5Y | weekly | last 5 years |

**Default on opening:** top row **1D**, bottom row **6M**. This is deliberate: the 6-month daily view is the best place to see the trend before you decide anything.

**Steps**
1. To look at today's movement, click **1D** in the bottom row (5 minute candles).
2. To go back to the trend, click **6M**.
3. To use a custom candle size, click one in the top row. The bottom selection clears, because you chose the candle size yourself.
4. Click the lit bottom button again to **reset the view** after you have zoomed or scrolled.

**2H and 4H** are built from hourly candles, counted from the 9:15 open. 4H candles run 9:15 to 13:15 and 13:15 to close. 2H candles start at 9:15, 11:15, 13:15 and 15:15 (the last one is just the final hour).

All times are Indian time (IST).

📷 `03-timeframes.png`: both button rows with 1D and 6M lit.

---

## 4. Reading the chart

**The legend line** (top left of the chart) shows the stock and timeframe. **Hover any candle or point** and the **Open, High, Low, Close**, the change in rupees and percent, and the volume appear beside the stock name, on one line.

- **Hover any candle** (or any point on a line chart) to see that bar's values in the legend. This works on every timeframe. Move off the chart and they disappear.
- After the volume, `(2.1× avg)` means that candle traded 2.1 times its recent average volume.

**Live price.** When your broker is connected, the last candle moves with every price tick (about every 2 seconds). A new candle opens on time, on the clock, without waiting for a refresh.

**Axis tags.** Coloured tags on the right edge show only a price. Point at one to see its name (for example *Range high* or *OI support*).

**Candles or Line.** The `Candles / Line` switch changes the main series.

---

## 5. Indicators menu

Click **Indicators ▾**. The number in brackets is how many things are switched on. The menu has four groups.

**Lines**

| Item | What it draws |
|---|---|
| Trend channel | A trend line with an upper and lower band through the bars you can see |
| ZigZag (HH/HL/LH/LL) | Swing highs and lows, with the percent move of each leg |
| Range high / low | Horizontal lines at the top and bottom of the recent range (off until you tick it) |
| Big volume days | Thick bars where volume was unusually high |
| OI support / resistance | Option-writer support and resistance levels |

**Moving averages**: choose **SMA** (simple) or **EMA** (exponential, reacts faster) in the drop-down, then tick the periods to show. The colours are fixed so you can tell them apart at a glance, and each tick box has a colour key: **20 blue, 50 green, 100 orange, 200 red** (the 200 line is thicker). Bollinger bands are listed under it.

**Panels**: RSI, MACD, and Trade levels (swing entry / stop / target).

**Pivots**: Classic, Fibonacci, Camarilla or CPR, with an option to show pivot rates.

Click anywhere outside the menu to close it.

📷 `04-indicators-menu.png`: the menu open.

---

## 6. Lines the app draws for you

### 6.1 Trend channel

A trend line fitted to the bars **on screen**, with an upper and a lower line around it.

- Outer lines are thick, the middle line is thin and dotted.
- It is **projected the next 100 candles** (dotted edges, on every timeframe, with the same slope as the channel) so you can see where the trend and its upper and lower levels are heading. The chart keeps room on the right for it.
- **It follows the view.** Zoom, scroll, or switch to weekly and it is recalculated for the bars you now see.

**How to use it:** price riding the lower line in an uptrend is a pullback entry area; price at the upper line is a place to be careful.

### 6.2 ZigZag

Connects the real swings, ignoring small noise.

- **Green leg** = price went up. **Red leg** = price went down.
- Each swing is labelled **HH** (higher high), **HL** (higher low), **LH** (lower high) or **LL** (lower low).
- The tag on the middle of a leg is the percent move, for example `+14.9%` or `-14.0%`. Very short legs have no tag, to avoid clutter.
- **Sensitivity.** When ZigZag is ticked, a drop-down appears: *very fine, fine, normal, coarse, very coarse*. Fine shows more swings, coarse shows only the big ones.

**Reading it:** a run of HH + HL is an uptrend; LH + LL is a downtrend; the first HL after LLs (or LH after HHs) is a possible turn.

### 6.3 Range high / low

Two thin horizontal lines (orange = *Range high*, blue = *Range low*) from the **highest high** and **lowest low** of the recent swing peaks and troughs (up to the last 30 visible candles).

- The line is solid across the chart and **dotted to the right** (the future, 100 bars).
- Price tags on the right show both values.
- It also follows the view and every timeframe.

**Use:** a stock stuck between the two lines is in a range. A close beyond one is a breakout.

### 6.4 Big volume days

Candles whose volume is far above the 20-candle average are drawn as **thick bars** with a tag such as `5.1×` (five times the average). They show where big players entered.

- Green tag = a rising candle, red tag = a falling one.
- **Level:** in the menu, choose *Big volume: 1.5× / 2× / 2.5× / 3× / 4× / 5× average or more*. The default is 2.5×.
- **Who traded:** on a daily chart, click a tag to see who may have been behind that day's volume (see [section 33](#33-who-traded-who-was-behind-a-volume-spike)).

**Use:** note the date of a big-volume day and watch what price does around that level afterwards.

### 6.5 OI support / resistance

Support and resistance taken from **option open interest**. See [section 12](#12-option-chain-and-oi-analysis).

📷 `05-overlays.png`: a chart with trend channel, ZigZag, range lines and big-volume bars.

---

## 7. RSI and MACD panels

Tick **RSI** and **MACD** under *Panels*. Each opens in its own panel under the price.

- **Panel size:** each panel opens **at least 120 px tall** so it is readable immediately. Drag the divider between panels to make one taller; your height is remembered.
- **Legend row** at the top of each panel has three small icons:
  - 👁 hide or show the indicator,
  - ⋯ settings (periods, levels),
  - ⓘ a plain-language explanation.
- **RSI (14)** shows 30/70 bands. Below 30 is oversold, above 70 overbought.
- **MACD (12, 26, 9)** shows the MACD line, signal line and histogram. A cross of the lines, or a histogram changing sign, is the signal.
- Settings accept valid values only; errors appear inline in the dialog.

📷 `06-rsi-macd.png`: price chart with both panels open.

## 8. Extra indicators (ƒx)

Click **ƒx** to open a searchable list of 10 more indicators: **Supertrend, VWAP, EMA crossover, Stochastic, ADX / DMI, ATR, Parabolic SAR, Donchian channel, OBV, CCI**.

- **Add / Remove** each from the list. Their legend rows (👁 ⋯ ⓘ) work like RSI's.
- Overlay indicators (Supertrend, VWAP...) draw on the price. Oscillators (Stochastic, ADX...) get their own panel, **at most 3 panels** at once (an inline message tells you when you reach the limit).
- The picker can be moved and resized; it remembers its position and size.

---

## 9. Pivot points

Pick a type in **Indicators ▾ → Pivots**. Levels are drawn for the **last 3 periods**, each across its own period.

| Timeframe | Pivot period |
|---|---|
| 1m, 5m, 15m | daily |
| 1H, 2H, 4H | weekly |
| 1D | monthly |
| 1W | yearly |

- Labels: **P** (pivot), **R1–R3** (resistance), **S1–S3** (support).
- Tick **Pivot rates** to print each level's price at the right.

---

## 10. Drawing and zoom tools

The small toolbar on the chart's left edge:

| Button | What it does |
|---|---|
| ⠿ (grip) | **Drag** to move the toolbar anywhere |
| ▴ / ▾ | Collapse or expand the tools |
| ⬚ | **Zoom to an area:** click it, then drag a box over the bars |
| ▭ | **Box:** drag over bars to mark them. It stays, and can be moved and resized |
| ─ | **Horizontal line:** click at a price |
| ╱ | **Trend line:** drag from point to point; it extends to the right |
| + / − | Zoom in / out |
| ⟲ | Reset the view to the default window |
| 🗑 | Remove all drawings on this stock |

**Notes**
- Drawings are tied to price and time, so they **stay in place** when you zoom or change timeframe, and appear on **all timeframes**.
- They are saved **per stock**.
- **Esc** cancels the tool you were using.

📷 `07-drawing-tools.png`: toolbar with a box and a trend line drawn.

---

## 11. Your buys on the chart

Record a purchase first: **Portfolio** page → fill *Stock, Quantity, Buy price, Buy date* → **Add to portfolio**. (Or use **+ Add** above any chart; a buy checklist popup appears first, see section 19. This does not place an order with your broker.)

On that stock's chart you then see:

- A dashed **purple line at your average buy price**, labelled with your **quantity and your profit or loss in rupees and percent**, for example `Bought 105 · -₹78,686 (-43.7%)`. It updates with the live price.
- An **arrow and label on each buy date** (`B 105 @ 1715.19`).

The line is kept on screen even when the price is far from it.

From the Portfolio table, click **📈 Chart** to open the chart in a window with the clean filters.

**Sell triggers.** The Portfolio page checks every stock you hold and shows a banner and a badge (**⚠ Book profit?** or **⛔ Trend broken**) when it is at the top of its channel, shows heavy red volume near the highs, has RSI above 70 turning down, or has closed below its last higher low. See [section 19](#19-new-opportunity-page).

📷 `15-sell-triggers.png`: the Portfolio page with the sell-trigger banner and badges.

📷 `08-buy-line.png`: the purple buy line with profit/loss.

---

## 12. Option chain and OI analysis

For stocks and indices that have options (needs the Upstox login).

### 12.1 Option chain (floating popup)

**Option chain: On/Off** (top right of the chart row) shows a small movable window with the strikes centred on the price. It remembers its size and position.

### 12.2 OI analysis panel

Open it from the **OI Analysis** rail item (it appears under the chart). Views: **OI, Chg. OI, PCR, Max pain**. Drag its top edge to resize.

- **Colours:** **Call OI = red** (call writers cap the price, so calls resist), **Put OI = green** (put writers defend a level, so puts support).
- **Bands under the strikes** explain the jargon:
  - **ITM** (in the money): already has value, calls at strikes below the price and puts above it.
  - **ATM** (at the money): the strike nearest the price.
  - **OTM** (out of the money): no value yet, calls above the price and puts below it.
- Hover a bar for the exact figures and its ITM/OTM status.

### 12.3 OI support and resistance levels

The panel shows a line such as:

> Resistance **430** (avg 438.2) · Support **410** (avg 411.4)

- **Resistance** = the strike **above** the price with the most Call OI.
- **Support** = the strike **below** the price with the most Put OI.
- **avg** = the OI-weighted average of the **three biggest** strikes on that side. It is the centre of the zone, steadier than a single strike.

**Draw them on the chart:** *Indicators ▾ → OI support / resistance*. You get four lines: solid red (resistance), dashed red (average resistance), solid green (support) and dashed green (average support). They use the nearest expiry and refresh every minute.

**How to use them**
- **Buy** near support with a stop just below it; **book profit or sell** near resistance.
- A close **beyond** a level means the option sellers are giving way, so the level may fail.
- It is a guide, not advice.

📷 `09-oi-analysis.png`: OI panel with red calls, green puts and the ITM/ATM/OTM bands.
📷 `10-oi-lines.png`: the four OI lines on the price chart.

---

## 13. Clean, Save, Quick view and Split chart

### Clean
Removes every extra at once: SMA/Bollinger lines, pivots, trade levels, RSI, MACD and extra indicators. It **keeps** price, volume, trend channel, ZigZag and range lines. It lights up while the chart is clean, and turns off by itself when you add something back. Add the ones you want one by one.

### Save
Saves your **indicator setup** (candles/line, which averages and lines are on, ZigZag sensitivity, big-volume level, pivots and rates, trade levels, RSI/MACD and their settings, extra indicators) in your browser, so new charts open that way.
- **Not saved:** the stock, the timeframe/period (charts always open on 1D and 6M), zoom position.
- Drawings and panel heights are remembered separately and automatically.
- The main chart and the second Split chart keep separate saved setups.

### Quick view
The **Quick view** button hides the watchlist, right-hand menu, drawing toolbar, option chain, OI panel, and the price/signal band, leaving the chart with its RSI and MACD panels. Click **Exit quick view** or press **Esc** to return. (Turn RSI and MACD on first; Quick view shows what you already have enabled.)

### Split chart
Shows two charts side by side, each with its own timeframe (the second opens on 15m). Drag the divider between them to resize. Click **Single chart** to go back.

📷 `11-quick-view.png`: Quick view on.

---

## 14. Chart popups

You can look at a chart **without leaving the page you are on**, in a window that you can **move** (drag its title bar) and **resize** (drag its edges). It remembers its size and position.

- **Trade ideas** cards have a chart button to inspect a stock before adding it to a list.
- **Portfolio** rows have **📈 Chart**, which opens it with the clean filters and your buy price.
- Every chart popup has a **☆ star** (add or remove from favourites) and a **+ Watchlist ▾** menu (choose which list to add the stock to) in its title bar; see [section 36](#36-adding-to-a-watchlist-and-favourites).

Popups open on 1D and 6M like the main chart.

---

## 15. Everything that is remembered

| What | Remembered | How |
|---|---|---|
| Indicators, chart type, ZigZag, pivots | when you press **Save** | browser |
| Drawings | automatically, **per stock** | browser |
| RSI / MACD panel heights | automatically (never below 120 px) | browser |
| Drawing toolbar position and open/closed | automatically | browser |
| Chart controls open or minimised (main chart) and price band hidden | automatically | browser |
| Option chain popup, OI panel and watchlist sizes | automatically | browser |
| Watchlist order (per list), favourite stars and the favourites-only filter | automatically | browser |
| Option chain On/Off and OI panel On/Off | automatically | browser |
| Big-volume level and ZigZag sensitivity | automatically | browser |
| New opportunity: tab, every filter, and the sort | automatically | browser |
| Language | automatically | browser |
| Timeframe / period | never: always 1D + 6M | n/a |

Because this is stored in the browser, a different browser or computer starts fresh.

---

## 16. Live data: how fresh is it?

| Situation | Candle delay |
|---|---|
| Broker logged in (Upstox / Angel One / Fyers) | seconds |
| No broker login | about **15 minutes** (Yahoo) |

With a broker: the page refreshes candles about every 5 seconds while the market is open, but **redraws the chart only when a new candle forms or every 20 seconds**, so it does not flicker. The last candle's price follows the live feed every ~2 seconds in between. The volume bar and the indicator values on the newest candle therefore update every 20 seconds.

Broker tokens expire daily: log in again each morning.

---

## 17. Troubleshooting

| Problem | What to do |
|---|---|
| Chart is 15 minutes behind | Log in to a broker under Settings (daily) |
| A panel (RSI/MACD) is missing | Indicators ▾ → Panels. In Quick view it shows only what is enabled |
| Too many lines | Press **Clean**, then add back what you need |
| Lines look wrong after zooming | Click the lit period button (or ⟲) to reset the view |
| No OI lines | The stock may have no options, or the Upstox login is missing. The Indicators menu shows the reason |
| A logo shows initials | No logo was found for that company. Put your own picture in `backend/data/logos/SYMBOL.png` |
| Chart shows no data | The symbol may be wrong or not on Yahoo. Try the NSE symbol (for example `KEI`) |
| New opportunity tab is empty | Filters are stacked. Loosen the strictest first: MACD *Turning up* to *Any*, Volume 2× to 1.5×, *Within* to 5%, or **Reset filters**. The tab counts show where stocks are |
| Delivery % shows nothing | NSE's daily file could not be reached. It is retried every 15 minutes. The score and checklist work without it |
| No sell triggers on Portfolio | None are active, or the first check is still loading. They refresh every 5 minutes |
| A results date looks wrong | It comes from Yahoo and can be an estimate. Check the company's announcement |

---

## 18. Example: a 5-minute routine before a trade

1. Open the stock. You land on **1D + 6M**.
2. **Trend:** look at the trend channel and ZigZag. Are the swings HH/HL (up) or LH/LL (down)? Note the % of the last legs.
3. **Range:** is price stuck between the range lines, or breaking one?
4. **Volume:** are there big-volume days (thick bars)? Where is price compared with those days?
5. **Momentum:** open **RSI** and **MACD**. Oversold and turning up, or overbought and rolling over?
6. **Averages:** tick SMA 50, 100, 200. Price above all three is strong; below all three is weak.
7. **Option writers:** tick **OI support / resistance**. How far is price from the nearest red and green lines?
8. **Zoom in:** click **1D** (bottom row) to see today's candles and pick an exact entry. Draw a horizontal line at your stop.
9. **If you hold it:** check the purple buy line: how far are you from your average price, and is the price above your stop?
10. Press **Quick view** to look at the final picture without distractions.
11. **Finding the stock in the first place:** open **New opportunity**, pick **Best ranked** or **Pullback to a higher low**, and view the chart of a candidate.
12. **Before buying:** click **Buy…** and read the checklist (volume quality, delivery %, reward against risk, results date). Proceed only if you agree.
13. **After buying:** watch the Portfolio page for **sell triggers**, and book profit at the top of the channel or on heavy red volume.

*Always treat the app's signals and levels as a guide, not financial advice.*


---

## 19. New opportunity page

Open **New opportunity** in the right-hand menu. It scans the **Nifty 200** (plus anything on your watchlists) for stocks to **buy**. The page has four **tabs**, so each view stays light:

| Tab | What it shows |
|---|---|
| **Pullback to a higher low** | Stocks in a real uptrend that dipped back to a higher low near the bottom of their channel. The usual best place to buy |
| **Breakouts & retest** | Uptrend stocks breaking above a recent high, or (the safer entry) coming back to **retest the higher high they broke** |
| **Reversal watch** | Stocks still below their highs: near a lower low, near a lower high, or breaking out of a downtrend. A watch list. Wait for a higher low to form above the low before buying |
| **Best ranked** | Every uptrend setup in one list, sorted by **score** |

The number on each tab is how many stocks match your filters (before news and results are checked).

**What "uptrend" means here.** Two things must both be true: the **channel slopes up** (a straight line through the last six months of closes, with a band 2 standard deviations either side) **and** the last swings were a **higher high (HH) then a higher low (HL)**, the same ZigZag labels you see on the chart. Switch **Uptrend only** off to see every stock.

📷 `12-new-opp-tabs.png`: the four tabs with their counts and a few rows.

**Filters** sit in the left panel, which shows them in place of the watchlist while you are on this page. They change with the tab. From the top down:

| # | Filter | What it means |
|---|---|---|
| 1 | **Uptrend only** and **Trend**: price *Above / Below / Any* the **50 / 100 / 200-day** average | The trend tests. 50 reacts fastest, 100 is the medium-term line, 200 the long-term trend |
| 2 | The tab's own setup | *Pullback*: **coming down from a higher high (HH → HL)**. *Breakouts*: **Retest of broken HH** or **Breakout above HH**. *Reversal watch*: **Lower low / Lower high / Downtrend breakout**. *Best ranked*: **Score at least** |
| 3 | **Volume**: *Buy side / Sell side / Both*, at least 1.5× to 3× | A day that traded that many times its 20-day average volume. **Buy side** counts only green days (close above open), **Sell side** only red days. The switch turns the test off |
| 4 | **RSI** level and **MACD** | RSI zone with a *Rising* switch (higher than 3 days ago). MACD: Any, above its signal line, turning up (above the signal line or a rising histogram) or below it |
| 5 | **Days**: 5 / 10 / 20 | How far back to look for the heavy-volume day and for a breakout |
| 6 | **Within** 1 / 2 / 3 / 5 / 8 / 10 % or *Any* | How close the price must be to the swing level (pullbacks) |
| 7 | **Place in channel** | Where the price sits between the lower line (0%) and the upper line (100%): bottom 25%, bottom 45% or under 70% |
| 8 | **Hide extended** | Breakouts and Best ranked: leave out stocks in the top 10% of the channel. Chasing them has the least room left |
| 9 | **Reward : risk** | At least 1.5:1, 2:1 or 3:1 (see below) |
| 10 | **Delivery %** | NSE's share of the day's traded shares actually taken home: 40%, 50% or 60% and up |
| 11 | **Positive news confirms** | Keeps only stocks with a positive headline about results, orders, an upgrade, a dividend or an expansion, and no clearly bad headline |
| 12 | **Skip results soon** | Leaves out stocks reporting results within 7 or 14 days |
| 13 | **Market cap** and **Sector** | Chips with the number of matches for each |

📷 `13-new-opp-filters.png`: the left filter panel on the Pullback tab.

### Retest of a broken higher high

A **higher high (HH)** is a swing top above the previous top. When price closes above it, runs at least 3% past it, and never closes 3% back under it, the level turns from a ceiling into a floor. When price falls back to that level (from 1.5% under to 4% over) it is a **retest**. Buyers who missed the breakout get a second, safer chance: the **stop goes just under the broken level**, so the risk is small. The row shows the level, how many days ago it broke, how far the stock ran, and how far above the level it is now.

### Volume quality (smart money)

Big buyers leave footprints. Look for:
1. A **green** day on **2 to 3× the usual volume** (the *Volume* filter).
2. The spike **at the swing low**, not in the middle of nowhere. The row shows **✓ strong, at the low**.
3. The candle **closed in the upper half** of its range: buyers held the move.
4. **Volume dried up on the way down** to the low (quiet selling) and expanded on the bounce.
5. A high **delivery %** (50% or more): investors took the shares home. A spike with low delivery is mostly day traders.

*Delivery % comes from NSE's public daily file. Candle colour is only a proxy for buy and sell volume; the exchange does not publish who bought.*

### Reward against risk, stop and target

Each row shows a **stop** (just under the nearest support: the last swing low, or the broken level for a breakout or retest), a **target** (the upper channel line or the last swing high, whichever is higher) and the **ratio**. **2:1** means you stand to make twice what you risk. The ratio is capped at 10. Click **View chart** to see the stop and target drawn.

### Score

A 0 to 100 total of what lines up: uptrend 20, place in the channel 15, volume quality 30, RSI 10, MACD 10, reward against risk 10, delivery % 5. Above 65 is strong, 45 to 65 is middling. It ranks; it does not predict.

### The buy checklist (popup)

Click **Buy…** on a row, **+ Add** above any chart, or **Add more** in the Portfolio. Before the buy form opens, a popup shows the checklist, each line ✓ good, ! warning or ✕ bad, with a plain-language reason: uptrend structure, place in the channel, heavy buying volume, heavy selling volume, quality of the volume, delivery %, RSI, MACD, reward against risk, results date, and any sell trigger already active. The top line is the verdict: **Setup lines up**, **Wait or buy small**, or **Not a good buy now**. You decide: **Proceed** continues to the form, **Cancel** closes it. Nothing is ordered with your broker.

📷 `14-buy-checklist.png`: the buy checklist popup.

### Sell triggers (profit booking alerts)

On the **Portfolio** page, every stock you hold is checked. A banner at the top and a badge on the stock list the reasons to think about selling:

- **⚠ At the top of its channel** (90% or more): a good place to book part of the profit.
- **⚠ Heavy selling** near the highs: a red day on 2× the usual volume in the last 2 days.
- **⚠ RSI above 70 and turning down.**
- **⛔ Closed below the last higher low**: the uptrend structure is broken. Exit or tighten the stop.

The same triggers show as a small chip under **Channel** on New opportunity rows, and in the buy checklist.

### Results dates

Buying just before results is a coin flip. Rows show **📅 Results in N days** when results are due within 14 days, and the checklist flags them. The date comes from Yahoo and may be an estimate.

**Reading a row:** price and today's change; which averages the price is above, and ▲ uptrend; the setup level (price, distance, how long ago); the **channel bar** with the percent up the channel; the heaviest volume day and delivery %; RSI and MACD; risk : reward with stop and target; the score; the latest **news**; and the **Buy…**, **View chart** and **Add to watchlist** buttons.

**Steps**
1. Open **New opportunity** and wait for the first scan (about 20 seconds).
2. Pick a tab. Start with **Best ranked** or **Pullback to a higher low**.
3. If the list is empty, loosen the strictest filter first. MACD *Turning up* and *Volume 2×* remove the most. Try *Any* for MACD or 1.5× volume.
4. Click **View chart** to check that the higher low looks like real support, with a big green volume bar near it.
5. Click **Buy…**, read the checklist, and proceed only if you agree.
6. After buying, watch the **Portfolio** page for sell triggers.

*A screen, not advice. News is matched by company name and its tone comes from a simple word count, so an odd headline can slip in: read the headline before relying on it. Open the Overview tab before you invest.*

---

## 20. Compare stocks from the watchlist

Not sure which of two or three stocks to buy? Put them side by side.

**Steps**
1. In the watchlist (left panel) click **Compare** in the header. Checkboxes appear beside each stock, and a bar shows how many you have chosen.
2. Tick **2 or 3** stocks (three is the most). Clicking a row ticks it instead of opening it.
3. Click **Compare** in the bar. A window opens.
4. Read the window from the top down:
   - **The pick:** a banner names the **best to buy** and why (for example the highest score, the best reward against risk, the cheapest place in its channel, the strongest buying volume, the highest delivery %). It also lists any failed checks to watch out for. If none of them looks good, it says so and names the closest.
   - **Charts side by side:** a line chart of each stock over the last 6 months, with its price and verdict above. The best stock has a green border and a ★.
   - **The table below:** one column per stock. The winning cell of each row is highlighted.
5. Click **Buy…** under a stock to see its buy checklist, or **Open chart** to open it in the main chart. **Cancel** in the watchlist header leaves compare mode.
6. **Move** the window by dragging its title bar and **resize** it from the bottom-right corner. It remembers its place and size. The charts grow with the window.
7. **Change the stocks while the window is open.** It does not block the page, so the watchlist stays usable. Click **×** at the top-right of a stock's column (or untick it in the watchlist) to remove it, then tick another stock in the watchlist and it appears. The comparison and the pick update at once. With only one stock left the window waits for you to tick another. Close it with **×** at the top or **Esc**; your ticks stay, and **Compare** in the watchlist bar reopens it.

📷 `16-compare.png`: the compare window with two or three stocks.

**What the table compares**

| Row | Better means |
|---|---|
| Verdict | *Setup lines up* beats *Wait or buy small* beats *Not a good buy now* |
| Score | Higher |
| Uptrend | Rising channel with a higher high then a higher low |
| Place in channel | Lower: more room to rise before the upper line |
| Reward : risk | Higher, with the stop and target shown |
| Heaviest buying (10 days) | Higher: a bigger green volume spike, and whether it was at the swing low |
| Heaviest selling (10 days) | Lower |
| Delivery % | Higher: investors, not day traders |
| RSI, MACD | Shown for information |
| Return 1M, 3M, 6M | Shown for information |
| Results | A date within 14 days is shown in red |
| Sell triggers | How many are active |
| Checklist | Counts of ✓, ! and ✕, and the names of the failed checks |

The pick is made by verdict first, then score, so a stock with a failed checklist does not win over one that lines up. Use it to narrow the choice, then read the failed checks and look at the chart. *Not advice.*

---

## 21. Trade ideas filters

The **Trade ideas** page lists swing setups (Buy, Sell / avoid, Watch) found by scanning about 70 liquid NSE stocks. Click **☰ Filters** at the right of the Buy / Sell / Watch tabs to open the **Filters window**, and narrow the list by where each stock sits on its swings.

The window **floats over the list**: drag its title bar to move it, drag the bottom-right corner to resize it, **×** or **Esc** closes it. It does not block the page, so the cards and the tab counts update as you click. While it is open the **watchlist folds to the left** to give the cards more room; drag the blue strip at its edge to the right to pull the watchlist back out. It returns to its normal width when you close the window. A row of small tags under the Filters button lists what is active, with **Clear filters**. Filters are remembered in the browser.

**The filters, from the top**

| # | Filter | What it means |
|---|---|---|
| 1 | **Setup**: *Any / Pullback / At HH / At HL*, with **Within** 1 to 10% | Uses the chart's ZigZag labels. **At HH**: the price is within that % of the last **higher high**, so near its highs (or just through it). **At HL**: the price is within that % above the last **higher low**, where buyers stepped in before. **Pullback**: the stock is in an uptrend structure (HH then HL) and has dipped back more than that % under the higher high but is still more than that % above the higher low: part-way down, not yet at support. The number beside each chip is how many ideas in the tab match it |
| 2 | **Uptrend only**, **Trend** *above / below* the **50 / 100 / 200-day** | A rising six-month channel with HH then HL; and the moving-average test |
| 3 | **Volume**: *Buy side / Sell side / Both*, at least 1.5× to 3×, in the last 5 / 10 / 20 days | A day that traded that many times its 20-day average. Buy side counts only green days |
| 4 | **RSI** level and **MACD** | RSI zone with a *Rising* switch; MACD above its signal, turning up, or below |
| 5 | **Place in channel** | Bottom 25%, 45% or under 70% of the six-month channel |
| 6 | **Reward : risk** | The idea's own ratio, at least 1.5:1, 2:1 or 3:1 |
| 7 | **Delivery %** | NSE's delivered share of the last day's volume, 40% and up |
| 8 | **Market cap** and **Sector** | Moved here from the page, with the number of matches for each |

Each card also shows tags for what it matches (for example `▲ uptrend`, `at HL (1.2% above)`, `pullback (5.1% under HH)`). Filters that need swing data leave out an idea that has none. The Buy / Sell / Watch tab you are on decides which ideas are filtered, and the tab counts follow the filters.

**Compare ideas.** Click **Compare** beside **☰ Filters**. Checkboxes appear on the cards (clicking a card ticks it). Tick 2 or 3, then click **Compare** in the bar to open the same compare window as the watchlist (section 20): line charts side by side, the table below and the pick for the best to buy. It stays open while you change the stocks: click **×** on a column to remove one, then tick another card. Ticks stay when you switch between the Buy, Sell and Watch tabs. **Cancel compare** clears them.

📷 `17-ideas-filters.png`: the Trade ideas page with the floating Filters window.

*Not advice: a setup shows where a stock sits, not that it will rise. Check the chart and use the buy checklist before buying.*

---

## 22. Sector performance and the stocks inside each sector

Open **Sectors** in the right-hand menu. Each tile is a Nifty sector index (Pharma, Metal, PSU, Infra, Energy, FMCG, Bank, Realty, Auto, IT) with its 1-week move, how that compares with the Nifty 50, and its 1-month and 3-month moves. Green is up, red is down; the deeper the colour the bigger the move.

**See the stocks inside a sector**
1. **Click a tile.** It gets a blue outline and a list opens **below** the tiles.
2. The list shows every stock in that sector's Nifty index, **sorted by today's change, highest gain first**, with the price, the rupee change and the percent change. The header counts how many are up and how many are down.
3. Click a row (or **View chart**) to see its chart in a movable window. **Open full chart** goes to the main chart.
4. Click another tile to switch sector, or click the same tile again to close the list.
5. **Filter the stocks.** Click **☰ Filters** at the top right. The same floating Filters window as Trade ideas (section 21) opens, and it is applied to the stocks of the sector you picked: **setup** (pullback, at HH, at HL), uptrend, trend against the 50 / 100 / 200-day, volume, RSI / MACD, place in channel, reward : risk and delivery %. The list updates as you click, and the header shows `n of m stocks`. Each row also shows tags such as `▲ uptrend` or `at HL (1.2% above)`. While the window is open the watchlist folds to the left; drag the blue strip to pull it back. The Sectors page remembers its own filters, separate from Trade ideas. Market cap and sector chips are not shown here, because the sector is already chosen.

The list refreshes every 20 seconds. Prices are real-time when a broker is connected (Settings), otherwise about 15 minutes delayed. The stocks are the **constituents of each NSE sector index**, fetched from NSE once a day (the last copy is kept in `backend/data/sector_members.json` in case NSE cannot be reached). A stock with no quote is shown with dashes at the bottom.

**How to use it:** find the sector that is leading (a green tile with a good "vs Nifty"), click it, and look at which stocks lead or lag. A leader in a leading sector is a stronger candidate than a stock going up alone; a stock that lags its sector may be catching up or may be weak. Then check it with **New opportunity** or **Trade ideas**.

📷 `18-sector-stocks.png`: a sector tile selected with its stock list below.


## 23. Using LS Stocks on your phone (Android app)

**Where is the file?** In the project folder `LS_Stocks\mobile\`, named `app-ls-stocks_<MMddyyyyHHmm>.apk` (for example `app-ls-stocks_122320261225.apk`). Use the newest one. A rebuild writes a fresh file in `frontend\android\app\build\outputs\apk\debug\app-debug.apk`, which is then copied into `mobile\`.

**Install and connect, step by step**
1. On the PC, double-click `run-backend-phone.cmd` and leave its window open. If Windows asks, allow it on **Private** networks.
2. Connect the phone to the **same Wi-Fi** as the PC.
3. On the PC, open a command window, type `ipconfig` and note the **IPv4 Address** (for example 192.168.0.105).
4. Copy the `.apk` to the phone (USB, WhatsApp to yourself, Drive) and open it. Allow "install unknown apps" if asked.
5. Open **LS Stocks**. The first screen asks for the server address: type `http://192.168.0.105:8201` (your PC's address) and press Connect. If it cannot reach the PC, a red message appears under the box.
6. To change the address later: **More > Settings > Server > Change server address**.

**Getting around on the phone**
- The **bottom bar** has Watchlist, Chart, Portfolio, Ideas and **More**. More opens a sheet with New opportunity, OI Analysis, Ranking, Sectors, Alerts, Backtest, Settings and Help.
- Tap **Watchlist** to see your stocks full-screen; tap a stock and it opens its chart.
- On **New opportunity**, the blue **Filters** button near your thumb opens the filters as a sheet.
- Compare, Filters, the buy checklist and the option chain open as sheets from the bottom instead of floating windows.

**Signing in**
- The app asks for a username and password the first time on each device, and remembers you for 30 days. If no account exists yet, the screen starts on **Create your account**: choose a username and a password of 8 or more characters, and you are signed in. That first account also takes over any purchases you recorded before sign-in existed.
- After the first account, **Create an account** appears only if the owner has set a `SIGNUP_CODE` in `backend/.env`; new people must type that code. Otherwise ask the owner to run `create-user.cmd` on the PC.
- **Each account has its own portfolio, watchlists, alerts and alert settings.** Nobody can see or change another account's purchases, lists or alert inbox, and the background scanner and morning digest run for each account on its own stocks and settings. A new account starts with three lists (List 1 to 3) holding five starter stocks. Only the **broker login and live feed are shared** by all accounts: there is one broker session per server.
- Change the password or sign out under **More > Settings > Account**. Changing the password signs every device out.
- Five wrong passwords in a row lock that username out for 10 minutes.
- A phone app built before sign-in was added cannot sign in. Install a newer APK.

**Good to know**
- The PC must be on with `run-backend-phone.cmd` running, otherwise the app shows no data.
- Broker login (Upstox, Angel One, Fyers) is done on the PC; the phone shows the data the PC has.
- Rebuilding the app: see `mobile/README.md`.

## 24. LS Stocks: implementation plan and deployment steps (Azure Static Web Apps and subdomains)

### Purpose and summary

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

### How the pieces fit together

| Piece | What it is | Where it lives |
|---|---|---|
| Domain | `venustechnosoft.com`, registered through Squarespace Domains (renews automatically; the renewal date is shown on the domain's Overview page). | Squarespace account |
| DNS | One **CNAME** record per app (`name` pointing at the app's `azurestaticapps.net` address). The existing `www`, `MX` and Google verification records belong to the company website and email and must not be changed. | Squarespace > Domains > DNS Settings > Custom records |
| Website hosting | One free **Azure Static Web App** per app. It serves the built files from a global network and issues and renews the HTTPS certificate for the subdomain. | Azure resource group `ls-nursery-rg`, plan Free, region East Asia |
| Build and deploy | A **GitHub Actions** workflow in each repository builds the frontend and uploads it. A deployment token authorises the upload. | `.github/workflows/` in each repo; token stored as a GitHub secret |
| API and database | Separate from the website. Nursery: Azure Container Apps + Neon PostgreSQL. The other four: not hosted yet. | See *Backend hosting* |

Request flow for a visitor: browser asks DNS for the subdomain, DNS answers with the Azure address (CNAME), Azure returns the website over HTTPS, and the website then calls the API address that was baked in at build time.

### All apps and their Azure resources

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

### This app: LS Stocks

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

### Step by step: create the Static Web App

Do this once per app. Everything is free.

1. Azure portal > search **Static Web Apps** > **Create**.
2. **Basics:** subscription, resource group `ls-nursery-rg`, name like `ls-schools-web`, plan type **Free**, source **GitHub** (sign in, choose the organisation, repository and branch `main`). Build preset **Custom**, app location `/frontend`, API location empty, output location `dist`.
3. **Deployment configuration:** keep **Deployment token** selected.
4. **Advanced:** leave the region (East Asia) and leave *Enterprise-grade edge* unticked (it needs the paid plan). **Tags:** optional.
5. **Review + create** (check the plan says Free) > **Create**.
6. Azure now adds a workflow file and a repository secret to the GitHub repo by itself (commit message *ci: add Azure Static Web Apps workflow file*). Run `git pull` before editing anything locally, or your push will be rejected.
7. Replace that generated workflow with the one in the next section (keep Azure's file name and its secret name).

### The GitHub Actions workflow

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

### Step by step: connect the subdomain

1. Azure portal > the Static Web App > **Overview**: copy its address (`something.N.azurestaticapps.net`).
2. Squarespace > Domains > `venustechnosoft.com` > **DNS Settings** > Custom records > **Add record**: type **CNAME**, name = the subdomain only (for example `schools`, not the full name), data = the Azure address. TTL can be short (30 seconds) while testing; raise it to about an hour afterwards. Leave the `www` CNAME, the `MX` record and the Google `TXT` record alone.
3. Azure > the Static Web App > **Custom domains** > **Add** > **Custom domain on other DNS** > enter the full name (for example `schools.venustechnosoft.com`) > **Next**. The CNAME is already in place, so just click **Add** when it enables.
4. Wait for the status to change from *Adding* to **Validated**. Azure issues the HTTPS certificate on its own and renews it. The certificate can lag a few minutes behind *Validated*.
5. Open the site and press Ctrl+F5. Optionally, **Set default** makes the custom domain the main address and redirects the `azurestaticapps.net` one.

> Add the custom domain in Azure as soon as the CNAME exists. Until then, Azure answers the subdomain with its default certificate, and browsers or antivirus show *invalid certificate name*.

### What each frontend needs in code

- **A configurable API address.** The site is on one host and its API on another, so the frontend must know the API address. How this app does it is described under *This app* above.
- **`frontend/public/staticwebapp.config.json`** (shown above) for page refreshes and deep links.
- **No hostname guesses.** Do not decide production by checking the page's hostname for one specific domain (that is how Nursery's login broke on the new subdomain). Prefer a build-time setting.
- **Mobile builds.** The Android and iOS apps (Capacitor) are built separately and use a typed or baked-in server address; they do not use the Azure site.

### Backend hosting (API and database)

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

### Troubleshooting deployment problems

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

### Security notes

- Never commit tokens, passwords, `.env` files or database files. Deployment tokens live only in GitHub secrets.
- Anything in `VITE_*` variables is visible in the built website. Use them for public addresses only.
- Set each backend's CORS list to its own subdomain only. Never use `*` in production.
- HTTPS only. Azure provides the certificates for the websites; the backend host must provide its own.
- Hospitals (patient records), Schools (student records) and Finance (financial records) need strong passwords, backups and access control before real data is entered.
- LS Stocks signs users in with its own accounts (hashed passwords, signed tokens, slowed-down guessing). Keep `AUTH_REQUIRED` on for any server reachable from the internet and use a long password.

### Maintenance and adding another app

- **Certificates** renew by themselves. **The domain** renews automatically; check the renewal date and payment method in the Squarespace account.
- **Rollback:** in GitHub, revert the commit on `main` (or re-run an older successful workflow run); the site updates in a few minutes.
- **Cost:** the Static Web Apps are on the Free plan. Check the plan's current limits (apps per subscription, custom domains per app, bandwidth) if you add more.

**Checklist to add a new app** (for example `LS_Clinic`):

1. Create the Static Web App (section *Create the Static Web App*), then `git pull`.
2. Replace Azure's workflow with the standard one, add `staticwebapp.config.json`, make the frontend read `VITE_API_URL`.
3. Add the CNAME in Squarespace, then the custom domain in Azure; wait for Validated.
4. Host the backend, set `API_URL` and the backend's CORS setting, push, and test sign-in on the new address.
5. Add the new app to the table in this document in every repo's `implementationplan` folder.

---

## 23. Home page: indices, currencies and commodities

**Home** (second item in the right-hand menu) is the page the app opens on. It is a market overview in tiles.

- **Indian indices:** NIFTY 50, BANK NIFTY and the other main indices, with the change in points and percent.
- **Currencies:** the **US Dollar Index** (the dollar against six major currencies) and **USD / INR** (rupees per dollar). Both matter for market analysis: a strong dollar usually pulls foreign money out of Indian stocks.
- **Commodities:** **Gold**, **Silver** and **Crude oil** from **MCX** in rupees (gold and silver per 10 grams and per kg, crude per barrel), using the nearest futures contract. If MCX prices are not available, the page falls back to the international price.
- **₹ INR / $ USD switch** at the top of the page: choose **$ USD** to see the commodities in dollars, for users who think in dollars.

Click any tile to see its chart in a movable popup, with **+ Add** to put it on your watchlist. The popup uses the same chart and tools as the main chart. A commodity added to the watchlist shows its MCX tag.

*MCX history is available for the current contract only. Prices are delayed about 15 minutes unless the admin has connected the broker.*

---

## 24. US stocks page

**US stocks** (globe icon in the right-hand menu) is a separate page for US shares. It is **not mixed with the Indian list**:

- Its watchlists (List 1, 2, 3) are **separate** from the Indian ones. A new account starts with AAPL, MSFT, NVDA, GOOGL and AMZN. Switching back to **Chart** restores your Indian watchlist.
- **Search** by company name or ticker (for example `tesla` finds TSLA) and press add. Class shares are written with a dash, for example `BRK-B`.
- The **chart, indicators, drawing tools, timeframes, Overview signals, compare, Quick view and Split chart** work as for NSE stocks. Times on intraday candles are New York time, and prices are in dollars.
- The top bar shows **US market open / closed**. Prices may be delayed. US holidays are not tracked, so on a holiday the page may say open.
- These features are **Indian-only** and are hidden on this page: option chain, OI analysis, portfolio, trade ideas, ranking, sectors, backtest and the Sector tab. Alerts work as usual.

---

## 25. Dividend, result and split circles

Along the **bottom of the volume bars** (just above RSI and MACD), small circles mark corporate events. **Point at a circle** (or tap it) for the details.

| Circle | Meaning | The popup shows |
|---|---|---|
| **D** (amber) | Dividend, ex-date | Amount per share, the yield on the current price, and for a coming one, the days left |
| **R** (blue) | Results announcement | Date, the **EPS estimate**, the **reported EPS** and the surprise (beat or miss) once announced |
| **S** (purple) | Stock split | The ratio, for example 1 : 5, and what it means for the share price |

A **solid** circle is a past event; a **dashed** one is **coming** (the chart reserves space to the right of the last candle so future dates show). Events cover the last five years and apply to NSE and US stocks.

Tick or untick **Dividends and results** in the **Indicators** menu to show or hide them. A split also explains why an old price looks very different on the chart. The small **LS** logo at the chart's bottom-left is ours. The chart is drawn with TradingView Lightweight Charts, credited in the footer.

---

## 26. Accounts: education mode, full access and the broker

**Education mode.** New accounts start in education mode. The charts, indicators and the lessons are available, but the trading signals, ideas and levels that tell you what to buy or sell are not. This is for learning, not advice.

**Request full access.** Click **Request full access** (top bar or the locked panels). Fill in the short form and send it. There is **no online payment and no free-trial clock**. The admin sees your request under **Users, Access requests**, takes payment offline, and presses **Grant** (or **Dismiss**). Your account then switches to full access, with the access period the admin sets. When it ends you return to education mode.

**Forgot your password?** On the sign-in page click **Forgot password?**. Type your username and the page shows the email on the account with most of it hidden (for example `ve*******@gmail.com`). Type the **full** address and a 6-digit code is emailed to it. Enter the code and choose a new password (8 or more characters). The code works once, for 15 minutes, with 5 tries, and only 3 codes can be requested an hour. The old password is never emailed, because it is stored only as a one-way hash and cannot be read back, even by the owner. An account with no email on file needs the owner to reset it.

**Admin.** Administrators always have full access. They manage users, requests and roles on the **Users** page.

**Broker login.** Connecting a broker for live prices (Settings) is **admin only**. Regular users do not see the broker card, the broker name or the **Needs Upstox** hints, and the server refuses broker actions from them. All users share the live prices the admin enables.

## 27. Screen sizes: phone, tablet, laptop and big monitor

The app lays itself out for the screen it is on. Nothing needs to be dragged or resized by hand.

- **Phone (up to 760 px wide).** A bottom bar (Watchlist, Chart, Portfolio, Ideas, More) replaces the side menu. The chart header is slim: the price and signal band are collapsed (the small arrow next to the price opens them), and the chart controls are **one row of icons**: timeframe (a dropdown), Candles / Line (one icon that flips), **Indicators** (sliders icon with a count), **ƒx** (formula, with a count), **Clean** (eraser) and **Save** (disk). Chart popups fill the screen under the top bar, with a large close button. The watchlist footer is hidden to save room. The top bar keeps only the controls (**language, day / night, bell, account**) so they are all in view; the index prices are on **Home**.
- **Tablet (761 to 1000 px).** The menu runs across the top and all items share the width, so none is cut off.
- **Laptop (1001 to 1799 px).** The standard layout. The side menu on the right is **as wide as its longest label**, so words such as "opportunity" and "Watchlist" always fit.
- **Big monitors.** From 1800 px the whole app is scaled up (15%, then 35% from 2300 px and 70% from 3000 px) so text and buttons stay comfortable instead of tiny.

## 28. Chart popups: switching stocks, minimise and maximise

A stock opened from Home, Trade ideas, New opportunity, Portfolio and similar pages appears in a chart popup.

- **Opens at the right size.** The popup is sized to your browser window (about 94% wide and 90% tall, centred) every time, and refits if the window changes. It does not remember a size you once dragged it to.
- **Coloured title bar.** The stock name, the stock switcher, the **minimise (–)**, **maximise (☐)** and **close (×)** buttons sit on a blue bar that separates them from the chart. Drag the bar to move the window. Esc closes it.
- **Maximise** fills the whole screen; press it again to go back. **Minimise** shrinks the popup to its title bar in the bottom-right corner (the chart stays loaded and the page behind stays usable); press the restore button to bring it back.
- **Switch stock without leaving.** The dropdown next to the name lists your **favourites first, then every stock in your watchlists** (Indian and US). Pick one and the chart changes. The entry / stop / target lines and the Add button belong to the stock you opened first, so they are hidden after you switch.
- **Stock wheel (bottom right).** A small spinner shows the previous, current and next stock. **Swipe or scroll up** for the next stock and **down** for the previous one, or tap the faded rows or the ▲ ▼ arrows. The chart changes at once and the names slide smoothly. On a phone the same wheel appears on the **Chart** screen (not in split view or while the watchlist is open) within thumb reach.
- **Period buttons.** 1D, 5D, 1M, 3M, 6M, 1Y and 5Y under the chart are smaller and set in from the edge so a rounded phone screen does not clip them.

## 29. Recently viewed (Home page)

The top of the **Home** page lists the stocks whose charts you opened lately, newest first (up to 12, kept in your browser, separate for each user). Indices, commodities and currencies are not included.

Each card shows today's price and change, and a marker: a blue tick means the stock is already in a watchlist, **+ add** means it is not. Click a card to open its chart popup; if you like it, press **+ Add to List** there. **Clear** next to the heading forgets the list. The section is hidden until you have opened a stock.

## 30. Chart changes in this release

- The **trend channel is projected 100 candles ahead** as two dotted edges with the same slope as the channel (the middle line is not projected). Before, a squeezed projection made the dotted lines look almost vertical.
- The **D / R / S circles** (dividends, results, splits) now sit at the bottom of the **volume bars**, above RSI and MACD, instead of along the bottom of the whole chart.
- On a phone the chart used to keep a zoom saved before the screen had settled and could show only the last few weeks or the empty future. The view now fits itself until you zoom or drag it yourself.

---

## 31. Language: English, Telugu and Hindi

Next to the day / night icon in the top bar (and on the sign-in page) is a **globe button** with the language code. Click it and choose **English**, **తెలుగు** (Telugu) or **हिन्दी** (Hindi).

- The whole app changes at once, with no reload, and your choice is remembered in this browser.
- Menus, buttons, filters, table headings, signal labels (Buy, Sell, Watch…), the IPO page, the Home page and the **Who traded** popup are translated. Telugu uses everyday native words where they exist.
- Sentences the server writes from live data (for example the reading in **Who traded**, company announcements) and the long explanations stay in English for now.
- In Telugu or Hindi the **Help** page shows a short guide in that language, with a button to open the full English guide.
- On a phone the top bar keeps only the controls (language, day / night, bell, account) so they are all in view. The index prices are on **Home**.

---

## 32. Volume spikes page

**Volume spikes** (third item in the right-hand menu) shows **where the volume is**: stocks trading at least **2× their usual volume**, and the large deals by big institutions.

- **Volume spikes.** Choose **All 4 days, Today, 1 day ago, 2 days ago** or **3 days ago**, and **All / Buy volume / Sell volume**. *Buy volume* is a spike on a green (rising) day, where buyers were in control; *sell volume* is a spike on a red day. Each card shows the price, the change and the multiple, for example **11.1× buy volume**.
- **NSE and BSE.** The same company can appear twice, once for each exchange, with a slightly different price. The card now says **NSE** or **BSE** beside the name.
- **FII and DII volume spikes.** Large bulk and block deals by foreign (FII) and Indian (DII) institutions, taken from NSE's deal files for the last four trading days. Funds are recognised by name, so treat it as a guide.
- Click a card to open its chart popup. The popup header shows the **price and the day's change** beside the name.

---

## 33. Who traded: who was behind a volume spike

On a **daily (1D)** chart, a large-volume bar carries a tag such as **50.5×**. **Click the tag** to see who may have been behind that day's volume. It works for NSE stocks, and for BSE charts it uses the same company's NSE listing (the popup says so).

The popup shows:

- **Facts:** the volume and how many times the usual it was, the price change, the **delivery %** (the share of the day's shares actually taken home) and the number of trades.
- **A reading** in one line, for example *Mostly trading-firm churn*, *Net buying by named investors*, *Shares moved between accounts* or *No named deal*.
- **The reasons**, in plain words: which named clients bought and sold, what share of the day they made up, and what the delivery % says. A **low delivery %** means most of the volume was squared off the same day, which is day traders and trading firms, not investors.
- **Clients NSE named that day:** name, type (foreign fund, Indian fund / insurer, trading firm, other), bought, sold and net. A **round trip** chip means a client bought and sold almost the same quantity, so it did not take a position.
- **Company announcements** around the day, and the **promoter holding** with its change on the quarter before.

**What it cannot do.** NSE names a buyer or seller only in **bulk deals** (a day's trades of 0.5% of the company's shares or more) and **block deals**, published after the close. It does not say who made up the rest of the volume, and mutual fund holdings are in the fund houses' own monthly reports. The popup says so when the volume cannot be traced. It is a reading of public data, not advice.

The tag is clickable on daily charts only (not intraday or weekly bars). The lookup covers the last year.

---

## 34. IPO page (subscribers)

**IPOs** (right-hand menu) is for **subscribers and admins**. Everyone else sees a locked page that explains how to subscribe.

- **Tabs:** **Open now**, **Upcoming**, **Listing soon** and **Listed**, each with a count, from NSE's public IPO data. SME issues are included and marked.
- **Period chips** (current month, last 3 months and so on) limit the listed ones, and a **summary strip** shows how many opened above the issue price, the average listing gain and the average gain since.
- **Analysis filter and Adv filter** work like those on **Trade ideas**: sort, board (Mainboard / SME), issue type, price band, listing gain, gain since issue and more. Active filters show as chips, and **Reset** clears them.
- **Each IPO** shows the price band or issue price, the dates, subscription by group (mainboard), the **listing gain** (the first trade of the day it listed against the issue price) and the **price now against issue**. The **IPO read** says whether it is *strong*, *dipped*, *below issue* or *steady*.
- **Compare** (tick boxes) puts several listed IPOs side by side so you can see which kind of IPO went on to do well and look for an opportunity.
- Click a listed IPO to see its chart since listing before adding it to a watchlist.

*SME shares often have no price history from the data source, so their listing record may be empty.*

---

## 35. Ranking and Sectors: Analysis filter, Adv filter and Compare

- **Ranking** has an **Analysis** filter: sort (including A to Z), **Signal** chips (Buy, Buy dip, Watch, Accumulate…) and **Structure** chips (rising channel, higher high / higher low…). It is the same idea as on **Trade ideas**.
- **Sector performance** has the same **Analysis** filter for the stocks inside a sector. The older filter is now named **Adv filter**.
- **Compare** (tick up to three stocks, then Compare) opens them side by side in a popup, with the buy button, exactly as on **Trade ideas**.
- Pick a sector tile first: the filters apply to its stocks.

---

## 36. Adding to a watchlist and favourites

- **Search by code or name.** The watchlist search matches both: typing `tata` finds Tata Motors, TCS and the other Tata companies, not only symbols that start with those letters. NSE and BSE listings are shown as separate rows. The list **scrolls** when there are many results.
- **Choose the list.** With more than one watchlist, clicking a result shows **Add to: List 1 | List 2 | List 3**. Pick one and the stock goes there, and the panel switches to that list. With a single list it is added at once. A list that already holds the stock is greyed with a tick.
- **View the chart first.** The small chart icon on a result opens a chart popup without adding the stock.
- **In every chart popup** (from Home, Trade ideas, IPOs, Ratings, Ranking, Portfolio and the rest) the title bar has a **☆ star** (add or remove from favourites) and a **+ Watchlist ▾** menu that lists your lists with their counts, so you can add the stock to the one you want. A list that already has it shows **✓ added**.
- Favourites are the starred stocks. The **★** button above the watchlist shows only favourites, and the stock switcher in a popup lists them first.

---

## 37. Price reminders and the Ratings page

- **Price reminder.** The bell next to a chart (and in a popup) opens **Price reminder**: enter a price, add a note if you wish, and press save. When the stock reaches it, the reminder appears under **Alerts** on the Home page. Delete a reminder with its **×**.
- **Ratings** (right-hand menu) lists recent brokerage calls (Buy, Hold, Sell, with the target and the upside) read from news headlines, for the stocks in your lists and, per stock, in a **Ratings** tab. Add a stock with **+** or star it right from the list.

---

## 38. Company: who owns it, results, rating and growth path

Next to **Analyse** (above the chart and in every chart popup) the **Company** button opens a report on the business behind the share. It is shown for shares (NSE, BSE and US), not for indices, currencies or commodities.

- **About:** head office (city, state, country), the year it started, sector and industry, employees, market value, website, **what the company does**, a pie of **who owns it** (promoters and insiders, institutions, public) and the senior management.
- **Sales, profit and debt:** the last three years as bar graphs (sales against net profit, debt against shareholders' equity), the **CAGR** (steady yearly growth) of sales and profit, the profit margin and debt to equity, pies of **where each 100 of sales went** and **how the company is funded**, and a table of the yearly figures. Amounts are in ₹ crore for Indian companies.
- **Quarterly results:** the **financial year so far** (how many of its four quarters are reported, sales and profit to date, and the change on the same quarters last year), a graph of sales against net profit for the latest five quarters, and a table with sales, profit, operating margin and growth against the same quarter a year earlier (**YoY**) and against the quarter before (**QoQ**), with a short read of the trend. The graph labels each bar **Q1 to Q4** with its months, and the **next, unreported quarter** is drawn as a hollow bar with a **Next result** card: the tentative result date and days to go, what analysts expect (EPS with its range, sales, an approximate profit), the number of analysts, and the dividend picture (last payouts, yield, any announced ex-date). **Hover a bar (tap on a phone)** for the same details of any quarter. Yahoo sometimes skips a quarter; then the comparison shows *no year-ago figure*. For US companies the "year so far" card is left out because each company's year ends in a different month.
- **Rating and growth path:** a score out of 100 and a verdict (**Good**, **Average** or **Weak performer**) built from sales growth, profit growth, profit margin, return on equity, debt and cash flow, with the reason for every line, then a **Trend and action** block (the **current trend** from the daily chart, the **swing trend** over days to weeks, the **long-term trend** over months to years, and one **overall stance** such as *Buy on pull-back / Accumulate*, *Hold*, *Reduce on rallies* or *Avoid*, which combines the business rating with the chart; the buy / hold calls are part of full access, education accounts see the plain trend only), followed by a short written **growth path** (is profit growing faster than sales, how the latest year compares, how heavy the debt is, what the price already expects).

The rating and the growth path are written automatically by fixed rules from the company's reported annual figures (Yahoo Finance): the same numbers always give the same words. It is **not** a language-model opinion and it describes the past, not the future. For banks and lenders, debt, sales and margin are not comparable and are left out of the rating. Figures are cached for a day. Not financial advice.

## 39. Results: quarterly results this month and next

**Results** (second menu item after IPOs, Indian market only) lists the companies announcing quarterly results in **This month** or **Next month**, grouped **week by week**. Each card shows the announcement date and weekday, the quarter it covers (for example Q3 FY 2026-27, Oct–Dec 2026), the **expected EPS** (with the lowest and highest analyst estimate), the **expected sales**, and the **dividend** (last year's amount, the yield and the last ex-dividend date). A **Dividend on agenda** tag shows when the board meeting lists a dividend.

A date is **Confirmed** when the company has told NSE its board-meeting date, and **Tentative** when it is only Yahoo's estimate. NSE lists a meeting only after the company announces it (usually one to two weeks ahead), so next month fills in as it comes closer. Expectations cover Nifty 200 companies only.

The page has the same three tools as Trade ideas: **Analysis filter** (sort by date, A to Z, expected EPS or dividend yield, and the structure chips HH / HL), **Compare** (tick 2 or 3 companies) and **Adv filter** (confirmed or tentative, Nifty 200 or all companies, dividend, expectation, sector). **View chart** opens the chart; the add button puts the share in the active watchlist.

Estimates are often missed and dates can move. Not financial advice.
