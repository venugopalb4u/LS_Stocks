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
| **Watchlist (left)** | Your lists (List 1, 2, 3, renamable). Click a stock to open it. Drag its right edge to resize |
| **Chart row** | `Chart` / `Overview` / `Option Chain` tabs, **Quick view**, **+ Buy**, price, **Option chain: On/Off**, **Split chart**, and the stock name with its logo |
| **Chart toolbar** | `▴` collapse, timeframes, Candles/Line, **Indicators ▾**, **ƒx**, **Clean**, **Save** |
| **Chart** | Candles, volume, lines, and the RSI / MACD panels below |
| **Period buttons (bottom)** | 1D, 5D, 1M, 3M, 6M, 1Y, 5Y |
| **Drawing toolbar** | The small movable box on the chart's left edge |
| **Rail (right)** | Watchlist, Chart, OI Analysis, Portfolio, Trade ideas, Ranking, Sectors, Alerts, Backtest, Settings |

📷 `02-screen-map.png`: the full screen with the areas above labelled.

**Tip:** the `▴` at the left of the toolbar hides the whole control bar, leaving only the timeframes, so the chart gets more room. The same arrow next to the price hides the price/signal band.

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

**The legend line** (top left of the chart) shows the stock, timeframe and the **Open, High, Low, Close** of a candle, its change in rupees and percent, and its volume.

- **Hover any candle** and the legend switches to that candle, with its high, low, change and percent change. This works on every timeframe. Move off the chart to go back to the latest candle.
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

**Averages**: SMA 20, SMA 50, **SMA 100**, SMA 200 and Bollinger bands.

**Panels**: RSI, MACD, and Trade levels (swing entry / stop / target).

**Pivots**: Classic, Fibonacci, Camarilla or CPR, with an option to show pivot rates.

Click anywhere outside the menu to close it.

📷 `04-indicators-menu.png`: the menu open.

---

## 6. Lines the app draws for you

### 6.1 Trend channel

A trend line fitted to the bars **on screen**, with an upper and a lower line around it.

- Outer lines are thick, the middle line is thin and dotted.
- It runs about two trading days past the last candle so you can read where support or resistance is heading.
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

Record a purchase first: **Portfolio** page → fill *Stock, Quantity, Buy price, Buy date* → **Add buy**. (Or use **+ Buy** above any chart. This does not place an order with your broker.)

On that stock's chart you then see:

- A dashed **purple line at your average buy price**, labelled with your **quantity and your profit or loss in rupees and percent**, for example `Bought 105 · -₹78,686 (-43.7%)`. It updates with the live price.
- An **arrow and label on each buy date** (`B 105 @ 1715.19`).

The line is kept on screen even when the price is far from it.

From the Portfolio table, click **📈 Chart** to open the chart in a window with the clean filters.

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
| Toolbar collapsed (▴) and price band hidden | automatically | browser |
| Option chain popup, OI panel and watchlist sizes | automatically | browser |
| Option chain On/Off and OI panel On/Off | automatically | browser |
| Big-volume level and ZigZag sensitivity | automatically | browser |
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

*Always treat the app's signals and levels as a guide, not financial advice.*
