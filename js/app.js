(function (global) {
  'use strict';

  var CB = (global.CryptoBoard = global.CryptoBoard || {});
  var CONFIG = CB.CONFIG;
  var Format = CB.Format;
  var Scramble = CB.ScrambleEngine;

  function findCoin(coinId) {
    for (var i = 0; i < CONFIG.COINS.length; i++) {
      if (CONFIG.COINS[i].id === coinId) return CONFIG.COINS[i];
    }
    return CONFIG.COINS[0];
  }

  function triggerFlash(el, direction) {
    if (!el || !direction) return;
    var cls = direction > 0 ? 'flash-up' : 'flash-down';
    el.classList.remove('flash-up', 'flash-down');
    void el.offsetWidth;
    el.classList.add(cls);
  }

  function App() {
    this.state = {
      activeCoin: CONFIG.DEFAULT_COIN,
      timeframe: CONFIG.DEFAULT_TIMEFRAME,
      mode: CONFIG.DEFAULT_MODE,
      showVolume: false,
      showHighLow: false,
      paused: false,
      connectionStatus: 'connecting'
    };

    this.tickers = new Map();
    this.activeCandles = [];
    this.chartAbort = null;
    this.hasLoadedInitialChart = false;

    this.dom = {
      connectionStatus: document.getElementById('connection-status'),
      connectionLabel: document.getElementById('connection-label'),
      pauseFeedBtn: document.getElementById('pause-feed-btn'),
      pauseFeedLabel: document.getElementById('pause-feed-label'),
      headerRetryBtn: document.getElementById('header-retry-btn'),

      heroLogo: document.getElementById('hero-logo'),
      heroMonogram: document.getElementById('hero-monogram'),
      heroName: document.getElementById('hero-name'),
      heroPair: document.getElementById('hero-pair'),
      heroPrice: document.getElementById('hero-price'),
      heroChange24h: document.getElementById('hero-change-24h'),
      heroChangePeriod: document.getElementById('hero-change-period'),
      heroHigh: document.getElementById('hero-high'),
      heroLow: document.getElementById('hero-low'),
      heroVolume: document.getElementById('hero-volume'),

      tfBtns: Array.prototype.slice.call(document.querySelectorAll('.tf-btn')),
      modeBtns: Array.prototype.slice.call(document.querySelectorAll('.mode-btn')),
      toggleVolumeBtn: document.getElementById('toggle-volume-btn'),
      toggleHiLowBtn: document.getElementById('toggle-hilow-btn'),

      chartOverlay: document.getElementById('chart-overlay'),
      chartOverlayText: document.getElementById('chart-overlay-text'),
      chartRetryBtn: document.getElementById('chart-retry-btn')
    };

    this.chart = new CB.ChartEngine({
      stageEl: document.getElementById('chart-stage'),
      canvas: document.getElementById('main-chart-canvas'),
      yTicksEl: document.getElementById('y-axis-ticks'),
      xTicksEl: document.getElementById('x-axis-ticks'),
      livePriceTagEl: document.getElementById('live-price-tag'),
      hoverPriceTagEl: document.getElementById('hover-price-tag'),
      hoverTimeTagEl: document.getElementById('hover-time-tag'),
      tooltipEl: document.getElementById('chart-tooltip')
    });

    var self = this;
    this.cards = new CB.CardsController({
      gridEl: document.getElementById('crypto-cards-grid'),
      searchInput: document.getElementById('coin-search'),
      searchClearBtn: document.getElementById('search-clear-btn'),
      filterBtns: document.querySelectorAll('.filter-btn'),
      sortSelect: document.getElementById('coin-sort'),
      favCountEl: document.getElementById('fav-count'),
      marketCountEl: document.getElementById('market-count'),
      emptyStateEl: document.getElementById('cards-empty-state'),
      emptyDetailEl: document.getElementById('empty-state-detail'),
      resetBtn: document.getElementById('reset-filters-btn'),
      onSelectCoin: function (coinId) {
        self.selectCoin(coinId);
      }
    });

    this.client = new CB.BinanceClient({
      onStatus: function (status) {
        self.handleConnectionStatus(status);
      },
      onTick: function (tick) {
        self.handleLiveTick(tick);
      }
    });

    this.bindControls();
    this.boot();
  }

  App.prototype.bindControls = function () {
    var self = this;

    this.dom.pauseFeedBtn.addEventListener('click', function () {
      self.state.paused = !self.state.paused;
      self.dom.pauseFeedBtn.setAttribute('aria-pressed', self.state.paused ? 'true' : 'false');
      self.dom.pauseFeedLabel.textContent = self.state.paused ? 'Resume Feed' : 'Pause Feed';
      self.dom.pauseFeedBtn.setAttribute(
        'aria-label',
        self.state.paused ? 'Resume live market updates' : 'Pause live market updates'
      );
      self.renderConnectionStatus();
    });

    this.dom.headerRetryBtn.addEventListener('click', function () {
      self.retryAll();
    });

    this.dom.chartRetryBtn.addEventListener('click', function () {
      self.loadChart(self.state.activeCoin, self.state.timeframe, true);
    });

    this.dom.tfBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tf = btn.dataset.timeframe;
        if (!tf || tf === self.state.timeframe) return;
        self.state.timeframe = tf;
        self.dom.tfBtns.forEach(function (other) {
          var active = other === btn;
          other.classList.toggle('active', active);
          other.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        self.loadChart(self.state.activeCoin, tf, true);
      });
    });

    this.dom.modeBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mode = btn.dataset.mode;
        if (!mode || mode === self.state.mode) return;
        self.state.mode = mode;
        self.dom.modeBtns.forEach(function (other) {
          var active = other === btn;
          other.classList.toggle('active', active);
          other.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        self.chart.setMode(mode);
      });
    });

    this.dom.toggleVolumeBtn.addEventListener('click', function () {
      self.state.showVolume = !self.state.showVolume;
      self.dom.toggleVolumeBtn.setAttribute('aria-pressed', self.state.showVolume ? 'true' : 'false');
      self.chart.setOverlays({ showVolume: self.state.showVolume });
    });

    this.dom.toggleHiLowBtn.addEventListener('click', function () {
      self.state.showHighLow = !self.state.showHighLow;
      self.dom.toggleHiLowBtn.setAttribute('aria-pressed', self.state.showHighLow ? 'true' : 'false');
      self.chart.setOverlays({ showHighLow: self.state.showHighLow });
    });

    this.dom.heroLogo.addEventListener('error', function () {
      self.dom.heroLogo.hidden = true;
      self.dom.heroMonogram.hidden = false;
    });

    global.addEventListener('beforeunload', function () {
      self.client.dispose();
    });
  };

  App.prototype.boot = function () {
    var self = this;
    var symbols = CONFIG.COINS.map(function (c) {
      return c.id;
    });

    this.renderHeroIdentity(this.state.activeCoin, false);
    this.showChartOverlay('Loading live chart data...', false);

    this.client.connect();

    this.client
      .fetchAllTickers()
      .then(function (snapshots) {
        snapshots.forEach(function (snap) {
          self.tickers.set(snap.id, snap);
          self.cards.updateTicker(snap, false);
        });
        self.renderHeroStats(self.state.activeCoin, false);
        var activeSnap = self.tickers.get(self.state.activeCoin);
        if (activeSnap) {
          self.chart.setHighLow(activeSnap.high24h, activeSnap.low24h);
        }
      })
      .catch(function () {
        // WebSocket stream will still hydrate live tickers if REST snapshot fails.
      });

    this.loadChart(this.state.activeCoin, this.state.timeframe, false);

    this.client.startSparklineQueue(symbols, function (sym, closes) {
      self.cards.updateSparkline(sym, closes);
    });
  };

  App.prototype.retryAll = function () {
    this.client.reconnect();
    this.loadChart(this.state.activeCoin, this.state.timeframe, false);
  };

  App.prototype.handleConnectionStatus = function (status) {
    this.state.connectionStatus = status;
    this.renderConnectionStatus();
  };

  App.prototype.renderConnectionStatus = function () {
    var status = this.state.paused ? 'paused' : this.state.connectionStatus;
    var el = this.dom.connectionStatus;
    el.className = 'status-pill status-' + status;

    if (status === 'live') {
      this.dom.connectionLabel.textContent = 'LIVE FEED';
      this.dom.headerRetryBtn.hidden = true;
    } else if (status === 'paused') {
      this.dom.connectionLabel.textContent = 'PAUSED';
      this.dom.headerRetryBtn.hidden = true;
    } else if (status === 'reconnecting') {
      this.dom.connectionLabel.textContent = 'RECONNECTING';
      this.dom.headerRetryBtn.hidden = false;
    } else if (status === 'offline') {
      this.dom.connectionLabel.textContent = 'OFFLINE';
      this.dom.headerRetryBtn.hidden = false;
    } else {
      this.dom.connectionLabel.textContent = 'CONNECTING';
      this.dom.headerRetryBtn.hidden = true;
    }
  };

  App.prototype.handleLiveTick = function (tick) {
    var prev = this.tickers.get(tick.id);
    this.tickers.set(tick.id, tick);

    if (this.state.paused) return;

    this.cards.updateTicker(tick, true);

    if (tick.id === this.state.activeCoin) {
      var direction = prev && tick.price !== prev.price ? (tick.price > prev.price ? 1 : -1) : 0;
      this.dom.heroPrice.textContent = Format.formatPrice(tick.price);
      if (direction !== 0) {
        triggerFlash(this.dom.heroPrice, direction);
      }

      var isUp = tick.changePct24h >= 0;
      this.dom.heroChange24h.textContent = Format.formatPercent(tick.changePct24h) + ' 24h';
      this.dom.heroChange24h.classList.toggle('up', isUp);
      this.dom.heroChange24h.classList.toggle('down', !isUp);

      this.dom.heroHigh.textContent = Format.formatPrice(tick.high24h);
      this.dom.heroLow.textContent = Format.formatPrice(tick.low24h);
      this.dom.heroVolume.textContent = Format.formatVolume(tick.volume24h);

      this.chart.setHighLow(tick.high24h, tick.low24h);
      if (this.activeCandles.length > 0) {
        this.chart.applyLiveTick(tick.price);
        this.renderPeriodDelta(this.activeCandles, tick.price, false);
      }
    }
  };

  App.prototype.selectCoin = function (coinId) {
    if (coinId === this.state.activeCoin) return;
    this.state.activeCoin = coinId;
    this.cards.setActiveCoin(coinId);
    this.renderHeroIdentity(coinId, true);
    this.renderHeroStats(coinId, true);
    this.loadChart(coinId, this.state.timeframe, true);

    var panel = document.querySelector('.chart-panel');
    if (panel) {
      var rect = panel.getBoundingClientRect();
      if (rect.top < 0) {
        panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  App.prototype.renderHeroIdentity = function (coinId, animate) {
    var coin = findCoin(coinId);
    this.dom.heroMonogram.textContent = coin.symbol;
    if (coin.logo) {
      this.dom.heroLogo.hidden = false;
      this.dom.heroMonogram.hidden = true;
      if (this.dom.heroLogo.getAttribute('src') !== coin.logo) {
        this.dom.heroLogo.setAttribute('src', coin.logo);
      }
    } else {
      this.dom.heroLogo.hidden = true;
      this.dom.heroMonogram.hidden = false;
    }
    var pairText = coin.symbol + ' / USDT';

    if (animate) {
      Scramble.scramble(this.dom.heroName, coin.name, { duration: 450 });
      Scramble.scramble(this.dom.heroPair, pairText, { duration: 450 });
    } else {
      this.dom.heroName.textContent = coin.name;
      this.dom.heroPair.textContent = pairText;
    }
  };

  App.prototype.renderHeroStats = function (coinId, animate) {
    var tick = this.tickers.get(coinId);
    if (!tick) {
      this.dom.heroPrice.textContent = '--';
      this.dom.heroChange24h.textContent = '--';
      this.dom.heroChange24h.classList.remove('up', 'down');
      this.dom.heroHigh.textContent = '--';
      this.dom.heroLow.textContent = '--';
      this.dom.heroVolume.textContent = '--';
      return;
    }

    var priceStr = Format.formatPrice(tick.price);
    var highStr = Format.formatPrice(tick.high24h);
    var lowStr = Format.formatPrice(tick.low24h);
    var volStr = Format.formatVolume(tick.volume24h);
    var changeStr = Format.formatPercent(tick.changePct24h) + ' 24h';
    var isUp = tick.changePct24h >= 0;

    this.dom.heroChange24h.classList.toggle('up', isUp);
    this.dom.heroChange24h.classList.toggle('down', !isUp);

    if (animate) {
      Scramble.scramble(this.dom.heroPrice, priceStr, { duration: 450 });
      Scramble.scramble(this.dom.heroHigh, highStr, { duration: 450 });
      Scramble.scramble(this.dom.heroLow, lowStr, { duration: 450 });
      Scramble.scramble(this.dom.heroVolume, volStr, { duration: 450 });
      Scramble.scramble(this.dom.heroChange24h, changeStr, { duration: 450 });
    } else {
      this.dom.heroPrice.textContent = priceStr;
      this.dom.heroHigh.textContent = highStr;
      this.dom.heroLow.textContent = lowStr;
      this.dom.heroVolume.textContent = volStr;
      this.dom.heroChange24h.textContent = changeStr;
    }
  };

  App.prototype.renderPeriodDelta = function (candles, overrideClose, animate) {
    if (!candles || candles.length === 0) {
      this.dom.heroChangePeriod.textContent = '--';
      this.dom.heroChangePeriod.classList.remove('up', 'down');
      return;
    }
    var open = candles[0].open;
    var close = Number.isFinite(overrideClose) ? overrideClose : candles[candles.length - 1].close;
    var pct = open > 0 ? ((close - open) / open) * 100 : 0;
    var text = this.state.timeframe + ': ' + Format.formatPercent(pct);

    this.dom.heroChangePeriod.classList.toggle('up', pct >= 0);
    this.dom.heroChangePeriod.classList.toggle('down', pct < 0);

    if (animate) {
      Scramble.scramble(this.dom.heroChangePeriod, text, { duration: 450 });
    } else {
      this.dom.heroChangePeriod.textContent = text;
    }
  };

  App.prototype.loadChart = function (coinId, tfKey, animate) {
    if (this.chartAbort) {
      this.chartAbort.abort();
      this.chartAbort = null;
    }

    var controller = typeof global.AbortController === 'function' ? new global.AbortController() : null;
    this.chartAbort = controller;

    if (!this.hasLoadedInitialChart) {
      this.showChartOverlay('Loading live chart data...', false);
    }

    var self = this;
    this.client
      .fetchCandles(coinId, tfKey, controller ? controller.signal : undefined)
      .then(function (candles) {
        if (controller && controller.signal.aborted) return;
        if (coinId !== self.state.activeCoin || tfKey !== self.state.timeframe) return;

        self.activeCandles = candles;
        self.hasLoadedInitialChart = true;
        self.hideChartOverlay();

        var snap = self.tickers.get(coinId);
        self.chart.setSeries(candles, {
          timeframe: tfKey,
          animate: animate,
          high24h: snap ? snap.high24h : null,
          low24h: snap ? snap.low24h : null
        });
        self.renderPeriodDelta(candles, snap ? snap.price : null, animate);
      })
      .catch(function (err) {
        if (err && err.name === 'AbortError') return;
        if (coinId !== self.state.activeCoin || tfKey !== self.state.timeframe) return;
        self.showChartOverlay(
          'Unable to load live chart data for ' + coinId + '. Check your connection and retry.',
          true
        );
      });
  };

  App.prototype.showChartOverlay = function (message, showRetry) {
    this.dom.chartOverlayText.textContent = message;
    this.dom.chartRetryBtn.hidden = !showRetry;
    this.dom.chartOverlay.hidden = false;
  };

  App.prototype.hideChartOverlay = function () {
    this.dom.chartOverlay.hidden = true;
  };

  document.addEventListener('DOMContentLoaded', function () {
    CB.app = new App();
  });
})(window);
