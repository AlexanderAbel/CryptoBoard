(function (global) {
  'use strict';

  var CB = (global.CryptoBoard = global.CryptoBoard || {});
  var CONFIG = CB.CONFIG;

  function parseKline(row) {
    return {
      time: Math.floor(Number(row[0]) / 1000),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[7])
    };
  }

  function parseTickerSnapshot(item) {
    return {
      id: item.symbol,
      price: Number(item.lastPrice),
      open24h: Number(item.openPrice),
      high24h: Number(item.highPrice),
      low24h: Number(item.lowPrice),
      volume24h: Number(item.quoteVolume),
      changePct24h: Number(item.priceChangePercent),
      time: Math.floor(Date.now() / 1000)
    };
  }

  function parseWsTicker(payload) {
    if (!payload || !payload.s) return null;
    return {
      id: payload.s,
      price: Number(payload.c),
      open24h: Number(payload.o),
      high24h: Number(payload.h),
      low24h: Number(payload.l),
      volume24h: Number(payload.q),
      changePct24h: Number(payload.P),
      time: Math.floor(Number(payload.E || Date.now()) / 1000)
    };
  }

  function BinanceClient(options) {
    var opts = options || {};
    this.onStatus = typeof opts.onStatus === 'function' ? opts.onStatus : function () {};
    this.onTick = typeof opts.onTick === 'function' ? opts.onTick : function () {};
    this.symbols = CONFIG.COINS.map(function (c) {
      return c.id;
    });

    this.ws = null;
    this.reconnectTimer = 0;
    this.reconnectAttempt = 0;
    this.isDisposed = false;
    this.candleCache = new Map();
    this.sparklineCache = new Map();
    this.sparkQueueStopped = false;
  }

  BinanceClient.prototype.setStatus = function (status) {
    this.onStatus(status);
  };

  BinanceClient.prototype.connect = function () {
    this.isDisposed = false;
    this.clearReconnect();
    this.closeSocket();

    var streamQuery = this.symbols
      .map(function (s) {
        return s.toLowerCase() + '@ticker';
      })
      .join('/');
    var url = CONFIG.WS_BASE + '?streams=' + streamQuery;

    this.setStatus(this.reconnectAttempt > 0 ? 'reconnecting' : 'connecting');

    var ws;
    try {
      ws = new global.WebSocket(url);
    } catch (err) {
      this.setStatus('offline');
      this.scheduleReconnect();
      return;
    }

    this.ws = ws;
    var self = this;

    ws.onopen = function () {
      if (self.ws !== ws) return;
      self.reconnectAttempt = 0;
      self.setStatus('live');
    };

    ws.onmessage = function (event) {
      if (self.ws !== ws) return;
      var msg;
      try {
        msg = JSON.parse(event.data);
      } catch (err) {
        return;
      }
      var tick = parseWsTicker(msg && msg.data ? msg.data : msg);
      if (tick && Number.isFinite(tick.price)) {
        self.onTick(tick);
      }
    };

    ws.onerror = function () {
      if (self.ws !== ws) return;
      if (self.reconnectAttempt >= 2) {
        self.setStatus('offline');
      }
    };

    ws.onclose = function () {
      if (self.ws !== ws || self.isDisposed) return;
      self.ws = null;
      if (self.reconnectAttempt >= 3) {
        self.setStatus('offline');
      } else {
        self.setStatus('reconnecting');
      }
      self.scheduleReconnect();
    };
  };

  BinanceClient.prototype.scheduleReconnect = function () {
    this.clearReconnect();
    if (this.isDisposed) return;
    var delay = Math.min(15000, 1000 * Math.pow(2, this.reconnectAttempt));
    this.reconnectAttempt += 1;
    var self = this;
    this.reconnectTimer = global.setTimeout(function () {
      self.connect();
    }, delay);
  };

  BinanceClient.prototype.clearReconnect = function () {
    if (this.reconnectTimer) {
      global.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = 0;
    }
  };

  BinanceClient.prototype.closeSocket = function () {
    if (this.ws) {
      var prev = this.ws;
      this.ws = null;
      prev.onopen = null;
      prev.onmessage = null;
      prev.onerror = null;
      prev.onclose = null;
      try {
        prev.close();
      } catch (err) {
        // Ignore close errors on torn-down sockets.
      }
    }
  };

  BinanceClient.prototype.reconnect = function () {
    this.reconnectAttempt = 0;
    this.connect();
  };

  BinanceClient.prototype.dispose = function () {
    this.isDisposed = true;
    this.sparkQueueStopped = true;
    this.clearReconnect();
    this.closeSocket();
  };

  BinanceClient.prototype.fetchAllTickers = function (signal) {
    var url =
      CONFIG.REST_BASE +
      '/ticker/24hr?symbols=' +
      encodeURIComponent(JSON.stringify(this.symbols));

    return global.fetch(url, { signal: signal }).then(function (res) {
      if (!res.ok) {
        throw new Error('Market snapshot failed (HTTP ' + res.status + ')');
      }
      return res.json();
    }).then(function (rows) {
      if (!Array.isArray(rows)) {
        throw new Error('Unexpected market snapshot format');
      }
      return rows.map(parseTickerSnapshot);
    });
  };

  BinanceClient.prototype.fetchCandles = function (symbol, tfKey, signal) {
    var tf = CONFIG.TIMEFRAMES[tfKey];
    if (!tf) return Promise.reject(new Error('Unknown timeframe: ' + tfKey));

    var cacheKey = symbol + ':' + tfKey;
    var cached = this.candleCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < CONFIG.CANDLE_CACHE_TTL_MS) {
      return Promise.resolve(cached.candles.slice());
    }

    var url =
      CONFIG.REST_BASE +
      '/klines?symbol=' +
      encodeURIComponent(symbol) +
      '&interval=' +
      encodeURIComponent(tf.interval) +
      '&limit=' +
      tf.limit;

    var self = this;
    return global.fetch(url, { signal: signal })
      .then(function (res) {
        if (!res.ok) {
          throw new Error('Chart history failed (HTTP ' + res.status + ')');
        }
        return res.json();
      })
      .then(function (rows) {
        if (!Array.isArray(rows) || rows.length === 0) {
          throw new Error('No chart data returned for ' + symbol);
        }
        var candles = rows.map(parseKline).filter(function (c) {
          return (
            Number.isFinite(c.time) &&
            Number.isFinite(c.open) &&
            Number.isFinite(c.high) &&
            Number.isFinite(c.low) &&
            Number.isFinite(c.close)
          );
        });
        candles.sort(function (a, b) {
          return a.time - b.time;
        });
        self.candleCache.set(cacheKey, {
          fetchedAt: Date.now(),
          candles: candles
        });
        return candles.slice();
      });
  };

  BinanceClient.prototype.startSparklineQueue = function (symbols, onSparkline) {
    this.sparkQueueStopped = false;
    var queue = symbols.slice();
    var self = this;
    var active = 0;

    function next() {
      if (self.sparkQueueStopped) return;
      while (active < CONFIG.SPARKLINE_CONCURRENCY && queue.length > 0) {
        var sym = queue.shift();
        if (self.sparklineCache.has(sym)) {
          onSparkline(sym, self.sparklineCache.get(sym));
          continue;
        }
        active += 1;
        fetchOne(sym);
      }
    }

    function fetchOne(sym) {
      var url =
        CONFIG.REST_BASE +
        '/klines?symbol=' +
        encodeURIComponent(sym) +
        '&interval=1h&limit=24';

      global.fetch(url)
        .then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        })
        .then(function (rows) {
          if (self.sparkQueueStopped || !Array.isArray(rows)) return;
          var closes = rows
            .map(function (r) {
              return Number(r[4]);
            })
            .filter(Number.isFinite);
          if (closes.length > 1) {
            self.sparklineCache.set(sym, closes);
            onSparkline(sym, closes);
          }
        })
        .catch(function () {
          // Leave sparkline blank on individual failure rather than fabricating points.
        })
        .finally(function () {
          active -= 1;
          if (!self.sparkQueueStopped && queue.length > 0) {
            global.setTimeout(next, CONFIG.SPARKLINE_DELAY_MS);
          }
        });
    }

    next();
  };

  CB.BinanceClient = BinanceClient;
})(window);
