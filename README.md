# CryptoBoard

Single-page live cryptocurrency market dashboard built with plain HTML, CSS, and JavaScript (no build step required).

## Features
- **Live Market Data**: Real-time price updates, 24-hour stats, and historical OHLCV candles from the public Binance market-data mirror (`data-api.binance.vision` REST and `wss://data-stream.binance.vision` WebSocket, no API key required).
- **Toggleable Morphing Chart**: Smoothly interpolates between cryptocurrencies and timeframes (`1H`, `6H`, `24H`, `7D`, `30D`, `1Y`) and morphs directly between `Area` and `Candle` (OHLC) chart views on a HiDPI HTML5 canvas.
- **Cryptographic Axis Decode**: Left-to-right terminal character scramble (~450ms) on X-axis labels, Y-axis labels, and the hero header when switching coins or timeframes. Continuous live ticks flash emerald or crimson without scrambling so numbers remain readable.
- **Chart Overlays & Crosshair**: Toggleable bottom volume histogram bars, dashed `24h Hi/Lo` reference guides, and an interactive hover crosshair with an OHLCV tooltip.
- **Market Search & Cards**: 16 tracked USDT pairs below the main graph with instant search (`/` shortcut, `Esc` to clear), filter buttons (`All`, `Gainers`, `Losers`, `Favorites`), sort selector, live sparklines, 24h range bars, and one-click switching to the main graph.
- **Stateless & Live-Only**: Always starts fresh on `BTC / USDT` (`24H`, `Area`) with no `localStorage` and no simulated prices. Includes a live `Pause Feed` / `Resume Feed` toggle and `Retry` controls on disconnect.

## Live Feed Note
CryptoBoard uses the official public Binance market-data-only mirror (`data-api.binance.vision` and `wss://data-stream.binance.vision`) instead of Coinbase Exchange because several exchanges (including Coinbase, Kraken, `api.binance.com`, KuCoin, and OKX) are blocked on some regional ISPs via DNS redirect. The mirror provides CORS-enabled public market data globally with no API key.

## Run Locally
You can open `index.html` directly in a browser because all scripts use classic deferred loading under `window.CryptoBoard` (no ES module CORS issues on `file://`).

Alternatively, serve the folder locally from VS Code (for example using the Live Server extension) or Node.js:

```bash
npx --yes serve .
```

## Open in VS Code
From this folder, run:

```bash
code .
```

Or in VS Code, choose **File > Open Folder...** and select the `CryptoBoard` directory.

## Project Structure
- `index.html`: Semantic single-page structure and script loading order.
- `css/styles.css`: Obsidian Dark Trading Terminal theme, responsive grid, flash animations, and accessibility focus states.
- `js/config.js`: Curated 16 USDT pairs, timeframes, and public API endpoints.
- `js/format.js`: Precision price, percentage, volume, and timestamp formatters.
- `js/scramble.js`: Shared `requestAnimationFrame` cryptographic text-decode engine.
- `js/api.js`: Binance public REST client, combined WebSocket stream, reconnect backoff, and throttled sparkline queue.
- `js/chart-engine.js`: HiDPI 2D canvas chart with Area/Candle morphing, overlays, live tick tweening, and crosshair HUD.
- `js/cards.js`: Search, filter, sort, favorite toggle, and in-place live DOM/sparkline card updater.
- `js/app.js`: Stateless session state and event coordination.
