(function (global) {
  'use strict';

  var CB = (global.CryptoBoard = global.CryptoBoard || {});
  var CONFIG = CB.CONFIG;
  var Format = CB.Format;

  function drawSparkline(canvas, points, isUp) {
    if (!canvas || !points || points.length < 2) return;
    var ctx = canvas.getContext('2d');
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    var w = 96;
    var h = 36;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    var min = Infinity;
    var max = -Infinity;
    for (var i = 0; i < points.length; i++) {
      if (points[i] < min) min = points[i];
      if (points[i] > max) max = points[i];
    }
    var span = max - min || 1;
    var pad = 3;
    var color = isUp ? CONFIG.COLORS.bull : CONFIG.COLORS.bear;

    ctx.beginPath();
    for (var j = 0; j < points.length; j++) {
      var x = (j / (points.length - 1)) * w;
      var y = h - pad - ((points[j] - min) / span) * (h - pad * 2);
      if (j === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    var grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, isUp ? 'rgba(0, 229, 153, 0.22)' : 'rgba(251, 113, 133, 0.22)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fill();
  }

  function triggerFlash(el, direction) {
    if (!el || !direction) return;
    var cls = direction > 0 ? 'flash-up' : 'flash-down';
    el.classList.remove('flash-up', 'flash-down');
    void el.offsetWidth;
    el.classList.add(cls);
  }

  function CardsController(options) {
    this.gridEl = options.gridEl;
    this.searchInput = options.searchInput;
    this.searchClearBtn = options.searchClearBtn;
    this.filterBtns = Array.prototype.slice.call(options.filterBtns);
    this.sortSelect = options.sortSelect;
    this.favCountEl = options.favCountEl;
    this.marketCountEl = options.marketCountEl;
    this.emptyStateEl = options.emptyStateEl;
    this.emptyDetailEl = options.emptyDetailEl;
    this.resetBtn = options.resetBtn;
    this.onSelectCoin = options.onSelectCoin;

    this.activeCoin = CONFIG.DEFAULT_COIN;
    this.filter = 'all';
    this.sort = 'default';
    this.query = '';
    this.favorites = new Set();

    this.coinMap = new Map();
    this.cardRefs = new Map();
    this.tickerMap = new Map();
    this.sparkMap = new Map();

    this.buildCards();
    this.bindEvents();
    this.applyFilterAndSort();
  }

  CardsController.prototype.buildCards = function () {
    var self = this;
    var frag = document.createDocumentFragment();

    CONFIG.COINS.forEach(function (coin, index) {
      self.coinMap.set(coin.id, { coin: coin, order: index });

      var article = document.createElement('article');
      article.className = 'coin-card';
      article.dataset.coinId = coin.id;
      if (coin.id === self.activeCoin) {
        article.classList.add('active');
      }

      var selectBtn = document.createElement('button');
      selectBtn.type = 'button';
      selectBtn.className = 'coin-card-select';
      selectBtn.setAttribute('aria-pressed', coin.id === self.activeCoin ? 'true' : 'false');
      selectBtn.setAttribute('aria-label', 'Show ' + coin.name + ' (' + coin.symbol + '/USDT) chart');

      var top = document.createElement('div');
      top.className = 'card-top';
      var logoWrap = document.createElement('span');
      logoWrap.className = 'coin-logo-wrap card-logo-wrap';
      logoWrap.setAttribute('aria-hidden', 'true');
      var logoImg = document.createElement('img');
      logoImg.className = 'coin-logo-img';
      logoImg.src = coin.logo;
      logoImg.alt = '';
      logoImg.width = 34;
      logoImg.height = 34;
      logoImg.decoding = 'async';
      var mono = document.createElement('span');
      mono.className = 'coin-logo-fallback';
      mono.textContent = coin.symbol;
      mono.hidden = true;
      logoImg.addEventListener('error', function () {
        logoImg.hidden = true;
        mono.hidden = false;
      });
      logoWrap.appendChild(logoImg);
      logoWrap.appendChild(mono);
      var idGroup = document.createElement('span');
      idGroup.className = 'card-id-group';
      var nameEl = document.createElement('span');
      nameEl.className = 'card-name';
      nameEl.textContent = coin.name;
      var symEl = document.createElement('span');
      symEl.className = 'card-symbol';
      symEl.textContent = coin.symbol + ' / USDT';
      idGroup.appendChild(nameEl);
      idGroup.appendChild(symEl);
      top.appendChild(logoWrap);
      top.appendChild(idGroup);

      var mid = document.createElement('div');
      mid.className = 'card-mid';
      var priceBlock = document.createElement('span');
      priceBlock.className = 'card-price-block';
      var priceEl = document.createElement('span');
      priceEl.className = 'card-price mono';
      priceEl.textContent = '--';
      var pctEl = document.createElement('span');
      pctEl.className = 'delta-badge mono';
      pctEl.textContent = '--';
      priceBlock.appendChild(priceEl);
      priceBlock.appendChild(pctEl);

      var sparkCanvas = document.createElement('canvas');
      sparkCanvas.className = 'card-sparkline';
      sparkCanvas.width = 96;
      sparkCanvas.height = 36;
      sparkCanvas.setAttribute('aria-hidden', 'true');
      mid.appendChild(priceBlock);
      mid.appendChild(sparkCanvas);

      var bottom = document.createElement('div');
      bottom.className = 'card-bottom';
      var meta = document.createElement('div');
      meta.className = 'card-meta-row';
      var volLabel = document.createElement('span');
      volLabel.textContent = 'VOL';
      var volEl = document.createElement('span');
      volEl.textContent = '--';
      meta.appendChild(volLabel);
      meta.appendChild(volEl);

      var track = document.createElement('div');
      track.className = 'range-track';
      track.setAttribute('aria-hidden', 'true');
      var fill = document.createElement('div');
      fill.className = 'range-fill';
      track.appendChild(fill);
      bottom.appendChild(meta);
      bottom.appendChild(track);

      selectBtn.appendChild(top);
      selectBtn.appendChild(mid);
      selectBtn.appendChild(bottom);

      selectBtn.addEventListener('click', function () {
        self.onSelectCoin(coin.id);
      });

      var favBtn = document.createElement('button');
      favBtn.type = 'button';
      favBtn.className = 'coin-fav-btn';
      favBtn.setAttribute('aria-pressed', 'false');
      favBtn.setAttribute('aria-label', 'Add ' + coin.name + ' to favorites');
      favBtn.textContent = '\u2606';
      favBtn.addEventListener('click', function () {
        self.toggleFavorite(coin.id);
      });

      article.appendChild(selectBtn);
      article.appendChild(favBtn);
      frag.appendChild(article);

      self.cardRefs.set(coin.id, {
        article: article,
        selectBtn: selectBtn,
        favBtn: favBtn,
        priceEl: priceEl,
        pctEl: pctEl,
        volEl: volEl,
        rangeFill: fill,
        sparkCanvas: sparkCanvas
      });
    });

    this.gridEl.appendChild(frag);
  };

  CardsController.prototype.bindEvents = function () {
    var self = this;

    this.searchInput.addEventListener('input', function () {
      self.query = self.searchInput.value.trim().toLowerCase();
      self.searchClearBtn.hidden = self.query.length === 0;
      self.applyFilterAndSort();
    });

    this.searchInput.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && self.searchInput.value.length > 0) {
        self.clearSearch();
      }
    });

    this.searchClearBtn.addEventListener('click', function () {
      self.clearSearch();
      self.searchInput.focus();
    });

    global.addEventListener('keydown', function (e) {
      var tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
      if (e.key === '/' && tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
        e.preventDefault();
        self.searchInput.focus();
      }
    });

    this.filterBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        self.filter = btn.dataset.filter || 'all';
        self.filterBtns.forEach(function (other) {
          var isActive = other === btn;
          other.classList.toggle('active', isActive);
          other.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        });
        self.applyFilterAndSort();
      });
    });

    this.sortSelect.addEventListener('change', function () {
      self.sort = self.sortSelect.value || 'default';
      self.applyFilterAndSort();
    });

    this.resetBtn.addEventListener('click', function () {
      self.resetFilters();
    });
  };

  CardsController.prototype.clearSearch = function () {
    this.query = '';
    this.searchInput.value = '';
    this.searchClearBtn.hidden = true;
    this.applyFilterAndSort();
  };

  CardsController.prototype.resetFilters = function () {
    this.query = '';
    this.searchInput.value = '';
    this.searchClearBtn.hidden = true;
    this.filter = 'all';
    this.sort = 'default';
    this.sortSelect.value = 'default';
    this.filterBtns.forEach(function (btn) {
      var isAll = btn.dataset.filter === 'all';
      btn.classList.toggle('active', isAll);
      btn.setAttribute('aria-pressed', isAll ? 'true' : 'false');
    });
    this.applyFilterAndSort();
  };

  CardsController.prototype.setActiveCoin = function (coinId) {
    this.activeCoin = coinId;
    this.cardRefs.forEach(function (ref, id) {
      var active = id === coinId;
      ref.article.classList.toggle('active', active);
      ref.selectBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  };

  CardsController.prototype.toggleFavorite = function (coinId) {
    var entry = this.coinMap.get(coinId);
    var ref = this.cardRefs.get(coinId);
    if (!entry || !ref) return;

    if (this.favorites.has(coinId)) {
      this.favorites.delete(coinId);
      ref.favBtn.setAttribute('aria-pressed', 'false');
      ref.favBtn.setAttribute('aria-label', 'Add ' + entry.coin.name + ' to favorites');
      ref.favBtn.textContent = '\u2606';
    } else {
      this.favorites.add(coinId);
      ref.favBtn.setAttribute('aria-pressed', 'true');
      ref.favBtn.setAttribute('aria-label', 'Remove ' + entry.coin.name + ' from favorites');
      ref.favBtn.textContent = '\u2605';
    }

    this.favCountEl.textContent = String(this.favorites.size);
    this.applyFilterAndSort();
  };

  CardsController.prototype.updateTicker = function (tick, allowFlash) {
    var ref = this.cardRefs.get(tick.id);
    if (!ref) return;

    var prev = this.tickerMap.get(tick.id);
    var direction = 0;
    if (allowFlash && prev && Number.isFinite(prev.price) && tick.price !== prev.price) {
      direction = tick.price > prev.price ? 1 : -1;
    }

    this.tickerMap.set(tick.id, tick);

    ref.priceEl.textContent = Format.formatPrice(tick.price);
    if (direction !== 0) {
      triggerFlash(ref.priceEl, direction);
    }

    var isUp = tick.changePct24h >= 0;
    ref.pctEl.textContent = Format.formatPercent(tick.changePct24h);
    ref.pctEl.classList.toggle('up', isUp);
    ref.pctEl.classList.toggle('down', !isUp);
    ref.volEl.textContent = Format.formatVolume(tick.volume24h);

    var rangeSpan = tick.high24h - tick.low24h;
    var pctPos = rangeSpan > 0 ? Math.max(0, Math.min(100, ((tick.price - tick.low24h) / rangeSpan) * 100)) : 50;
    ref.rangeFill.style.width = pctPos.toFixed(1) + '%';
    ref.rangeFill.classList.toggle('down', !isUp);

    var spark = this.sparkMap.get(tick.id);
    if (spark && spark.length > 1) {
      spark[spark.length - 1] = tick.price;
      drawSparkline(ref.sparkCanvas, spark, isUp);
    }

    if (this.filter === 'gainers' || this.filter === 'losers' || this.sort !== 'default') {
      this.applyFilterAndSort();
    }
  };

  CardsController.prototype.updateSparkline = function (coinId, closes) {
    this.sparkMap.set(coinId, closes.slice());
    var ref = this.cardRefs.get(coinId);
    if (!ref) return;
    var tick = this.tickerMap.get(coinId);
    var isUp = tick ? tick.changePct24h >= 0 : closes[closes.length - 1] >= closes[0];
    drawSparkline(ref.sparkCanvas, closes, isUp);
  };

  CardsController.prototype.applyFilterAndSort = function () {
    var self = this;
    var matched = [];

    CONFIG.COINS.forEach(function (coin, order) {
      var tick = self.tickerMap.get(coin.id);
      var show = true;

      if (self.query) {
        var haystack = (coin.name + ' ' + coin.symbol + ' ' + coin.id).toLowerCase();
        if (haystack.indexOf(self.query) === -1) show = false;
      }

      if (show && self.filter === 'gainers') {
        show = Boolean(tick && Number.isFinite(tick.changePct24h) && tick.changePct24h > 0);
      } else if (show && self.filter === 'losers') {
        show = Boolean(tick && Number.isFinite(tick.changePct24h) && tick.changePct24h < 0);
      } else if (show && self.filter === 'favorites') {
        show = self.favorites.has(coin.id);
      }

      var ref = self.cardRefs.get(coin.id);
      ref.article.hidden = !show;
      if (show) {
        matched.push({ coin: coin, order: order, tick: tick, article: ref.article });
      }
    });

    matched.sort(function (a, b) {
      if (self.sort === 'price') {
        return (b.tick ? b.tick.price : -Infinity) - (a.tick ? a.tick.price : -Infinity);
      }
      if (self.sort === 'change') {
        return (b.tick ? b.tick.changePct24h : -Infinity) - (a.tick ? a.tick.changePct24h : -Infinity);
      }
      if (self.sort === 'volume') {
        return (b.tick ? b.tick.volume24h : -Infinity) - (a.tick ? a.tick.volume24h : -Infinity);
      }
      return a.order - b.order;
    });

    for (var i = 0; i < matched.length; i++) {
      this.gridEl.appendChild(matched[i].article);
    }

    var countLabel = matched.length === 1 ? '1 pair' : matched.length + ' pairs';
    this.marketCountEl.textContent = countLabel;

    var isEmpty = matched.length === 0;
    this.emptyStateEl.hidden = !isEmpty;
    if (isEmpty) {
      if (this.filter === 'favorites' && this.favorites.size === 0 && !this.query) {
        this.emptyDetailEl.textContent = 'Click the star icon on any coin card to track favorites in this session.';
      } else {
        this.emptyDetailEl.textContent = 'Try a different search term or reset your active filter.';
      }
    }
  };

  CB.CardsController = CardsController;
})(window);
