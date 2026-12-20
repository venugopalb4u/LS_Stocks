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
| **Top bar** | Search, live NIFTY and BANKNIFTY, theme, broker button |
| **Watchlist (left)** | Your lists (List 1, 2, 3, renamable). Click a stock to open it. **Drag a stock** up or down to reorder the list. Hover a stock and click **☆** to make it a favourite (click **★** to remove it), and click the **☆ / ★** button beside **Compare** to show favourites only. **Compare** turns on checkboxes to compare 2 or 3 stocks. Drag its right edge to resize |
| **Chart row** | `Chart` / `Overview` / `Option Chain` tabs, **Quick view**, **+ Buy**, price, **Option chain: On/Off**, **Split chart**, and the stock name with its logo |
| **Chart toolbar** | Minimised by default: just the `▾` arrow and a summary such as `1D · Candles`. Click `▾` to show the timeframes, Candles/Line, **Indicators ▾**, **ƒx**, **Clean** and **Save** |
| **Chart** | Candles, volume, lines, and the RSI / MACD panels below |
| **Period buttons (bottom)** | 1D, 5D, 1M, 3M, 6M, 1Y, 5Y |
| **Drawing toolbar** | The small movable box on the chart's left edge |
| **Rail (right)** | Watchlist, Chart, OI Analysis, Portfolio, Trade ideas, Ranking, Sectors, **New opportunity**, Alerts, Backtest, Settings, **Help** |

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
| Range high / low | Horizontal lines at the top and bottom of the recent range |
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
- It is **projected the next 50 candles** (dotted, on every timeframe) so you can see where the trend and its upper and lower levels are heading. The chart keeps room on the right for it.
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

Record a purchase first: **Portfolio** page → fill *Stock, Quantity, Buy price, Buy date* → **Add buy**. (Or use **+ Buy** above any chart; a buy checklist popup appears first, see section 19. This does not place an order with your broker.)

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

Click **Buy…** on a row, **+ Buy** above any chart, or **Buy more** in the Portfolio. Before the buy form opens, a popup shows the checklist, each line ✓ good, ! warning or ✕ bad, with a plain-language reason: uptrend structure, place in the channel, heavy buying volume, heavy selling volume, quality of the volume, delivery %, RSI, MACD, reward against risk, results date, and any sell trigger already active. The top line is the verdict: **Setup lines up**, **Wait or buy small**, or **Not a good buy now**. You decide: **Proceed** continues to the form, **Cancel** closes it. Nothing is ordered with your broker.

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

**Where is the file?** In the project folder `LS_Stocks\mobile\`, named `app-ls-stocks_<MMddyyyyHHmm>.apk` (for example `app-ls-stocks_121820261550.apk`). Use the newest one. A rebuild writes a fresh file in `frontend\android\app\build\outputs\apk\debug\app-debug.apk`, which is then copied into `mobile\`.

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

**Good to know**
- The PC must be on with `run-backend-phone.cmd` running, otherwise the app shows no data.
- Broker login (Upstox, Angel One, Fyers) is done on the PC; the phone shows the data the PC has.
- Rebuilding the app: see `mobile/README.md`.
