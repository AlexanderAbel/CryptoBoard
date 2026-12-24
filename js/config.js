(function (global) {
  'use strict';

  var CB = (global.CryptoBoard = global.CryptoBoard || {});

  CB.CONFIG = {
    REST_BASE: 'https://data-api.binance.vision/api/v3',
    WS_BASE: 'wss://data-stream.binance.vision/stream',
    DEFAULT_COIN: 'BTCUSDT',
    DEFAULT_TIMEFRAME: '24H',
    DEFAULT_MODE: 'area',
    COINS: [
      { id: 'BTCUSDT', symbol: 'BTC', name: 'Bitcoin', logo: 'assets/logos/btc.png' },
      { id: 'ETHUSDT', symbol: 'ETH', name: 'Ethereum', logo: 'assets/logos/eth.png' },
      { id: 'SOLUSDT', symbol: 'SOL', name: 'Solana', logo: 'assets/logos/sol.png' },
      { id: 'XRPUSDT', symbol: 'XRP', name: 'XRP', logo: 'assets/logos/xrp.png' },
      { id: 'ADAUSDT', symbol: 'ADA', name: 'Cardano', logo: 'assets/logos/ada.png' },
      { id: 'DOGEUSDT', symbol: 'DOGE', name: 'Dogecoin', logo: 'assets/logos/doge.png' },
      { id: 'AVAXUSDT', symbol: 'AVAX', name: 'Avalanche', logo: 'assets/logos/avax.png' },
      { id: 'LINKUSDT', symbol: 'LINK', name: 'Chainlink', logo: 'assets/logos/link.png' },
      { id: 'DOTUSDT', symbol: 'DOT', name: 'Polkadot', logo: 'assets/logos/dot.jpg' },
      { id: 'LTCUSDT', symbol: 'LTC', name: 'Litecoin', logo: 'assets/logos/ltc.png' },
      { id: 'BCHUSDT', symbol: 'BCH', name: 'Bitcoin Cash', logo: 'assets/logos/bch.png' },
      { id: 'UNIUSDT', symbol: 'UNI', name: 'Uniswap', logo: 'assets/logos/uni.png' },
      { id: 'ATOMUSDT', symbol: 'ATOM', name: 'Cosmos', logo: 'assets/logos/atom.png' },
      { id: 'XLMUSDT', symbol: 'XLM', name: 'Stellar', logo: 'assets/logos/xlm.jpg' },
      { id: 'AAVEUSDT', symbol: 'AAVE', name: 'Aave', logo: 'assets/logos/aave.png' },
      { id: 'NEARUSDT', symbol: 'NEAR', name: 'NEAR Protocol', logo: 'assets/logos/near.jpg' }
    ],
    TIMEFRAMES: {
      '1H': { key: '1H', label: '1H', interval: '1m', limit: 60, spanSec: 3600 },
      '6H': { key: '6H', label: '6H', interval: '5m', limit: 72, spanSec: 21600 },
      '24H': { key: '24H', label: '24H', interval: '15m', limit: 96, spanSec: 86400 },
      '7D': { key: '7D', label: '7D', interval: '1h', limit: 168, spanSec: 604800 },
      '30D': { key: '30D', label: '30D', interval: '6h', limit: 120, spanSec: 2592000 },
      '1Y': { key: '1Y', label: '1Y', interval: '1d', limit: 365, spanSec: 31536000 }
    },
    CANDLE_CACHE_TTL_MS: 45000,
    SPARKLINE_CONCURRENCY: 3,
    SPARKLINE_DELAY_MS: 100,
    COLORS: {
      bull: '#00E599',
      bullRgb: [0, 229, 153],
      bear: '#FB7185',
      bearRgb: [251, 113, 133],
      accent: '#38BDF8',
      grid: 'rgba(255, 255, 255, 0.055)',
      crosshair: 'rgba(155, 168, 188, 0.55)',
      hiLo: 'rgba(155, 168, 188, 0.5)'
    }
  };
})(window);
