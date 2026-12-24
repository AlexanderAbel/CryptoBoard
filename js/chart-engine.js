(function (global) {
  'use strict';

  var CB = (global.CryptoBoard = global.CryptoBoard || {});
  var CONFIG = CB.CONFIG;
  var Format = CB.Format;
  var Scramble = CB.ScrambleEngine;

  var DATA_MORPH_MS = 550;
  var MODE_MORPH_MS = 420;
  var OVERLAY_VOL_MS = 280;
  var OVERLAY_HILO_MS = 220;
  var LIVE_TWEEN_MS = 160;
  var Y_TICK_COUNT = 6;
  var X_TICK_COUNT = 6;
  var PAD_TOP = 26;
  var PAD_BOTTOM_BASE = 22;
  var PAD_BOTTOM_VOL = 0.22;
  var PAD_LEFT = 12;
  var PAD_RIGHT = 12;

  var reducedMotionQuery =
    typeof global.matchMedia === 'function'
      ? global.matchMedia('(prefers-reduced-motion: reduce)')
      : null;

  function prefersReducedMotion() {
    return Boolean(reducedMotionQuery && reducedMotionQuery.matches);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function computeBounds(candles) {
    var min = Infinity;
    var max = -Infinity;
    var maxVol = 0;

    for (var i = 0; i < candles.length; i++) {
      var c = candles[i];
      if (c.low < min) min = c.low;
      if (c.high > max) max = c.high;
      if (c.volume > maxVol) maxVol = c.volume;
    }

    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      return { min: 0, max: 1, maxVol: 1 };
    }

    var span = max - min;
    if (span <= 0) {
      var fallback = Math.max(Math.abs(max) * 0.01, 0.0001);
      min -= fallback;
      max += fallback;
    } else {
      min -= span * 0.08;
      max += span * 0.08;
    }

    return {
      min: min,
      max: max,
      maxVol: maxVol > 0 ? maxVol : 1
    };
  }

  function sampleCandleAt(candles, u) {
    if (!candles || candles.length === 0) {
      return { time: 0, open: 0, high: 0, low: 0, close: 0, volume: 0 };
    }
    if (candles.length === 1) return candles[0];

    var idx = u * (candles.length - 1);
    var lo = Math.floor(idx);
    var hi = Math.min(candles.length - 1, lo + 1);
    var frac = idx - lo;
    var a = candles[lo];
    var b = candles[hi];

    return {
      time: lerp(a.time, b.time, frac),
      open: lerp(a.open, b.open, frac),
      high: lerp(a.high, b.high, frac),
      low: lerp(a.low, b.low, frac),
      close: lerp(a.close, b.close, frac),
      volume: lerp(a.volume, b.volume, frac)
    };
  }

  function resampleCandles(candles, targetCount) {
    var out = new Array(targetCount);
    for (var i = 0; i < targetCount; i++) {
      var u = targetCount === 1 ? 0 : i / (targetCount - 1);
      out[i] = sampleCandleAt(candles, u);
    }
    return out;
  }

  function rgbString(rgb, alpha) {
    return (
      'rgba(' +
      Math.round(rgb[0]) +
      ', ' +
      Math.round(rgb[1]) +
      ', ' +
      Math.round(rgb[2]) +
      ', ' +
      alpha +
      ')'
    );
  }

  function ChartEngine(elements) {
    this.stageEl = elements.stageEl;
    this.canvas = elements.canvas;
    this.ctx = this.canvas.getContext('2d');
    this.yTicksEl = elements.yTicksEl;
    this.xTicksEl = elements.xTicksEl;
    this.livePriceTagEl = elements.livePriceTagEl;
    this.hoverPriceTagEl = elements.hoverPriceTagEl;
    this.hoverTimeTagEl = elements.hoverTimeTagEl;
    this.tooltipEl = elements.tooltipEl;

    this.width = 0;
    this.height = 0;
    this.dpr = Math.min(global.devicePixelRatio || 1, 2);

    this.timeframe = CONFIG.DEFAULT_TIMEFRAME;
    this.mode = CONFIG.DEFAULT_MODE;
    this.showVolume = false;
    this.showHighLow = false;
    this.high24h = null;
    this.low24h = null;

    this.candles = [];
    this.bounds = { min: 0, max: 1, maxVol: 1 };
    this.displayBounds = { min: 0, max: 1, maxVol: 1 };
    this.accentRgb = CONFIG.COLORS.bullRgb.slice();

    this.dataMorph = null;
    this.modeMorph = this.mode === 'candle' ? 1 : 0;
    this.modeTarget = this.modeMorph;
    this.modeAnim = null;

    this.volMorph = 0;
    this.volTarget = 0;
    this.volAnim = null;

    this.hiLoMorph = 0;
    this.hiLoTarget = 0;
    this.hiLoAnim = null;

    this.liveTween = null;
    this.hoverIndex = -1;
    this.pointerActive = false;
    this.rafId = 0;

    this.yTickNodes = [];
    this.xTickNodes = [];
    this.initAxisNodes();
    this.bindEvents();
    this.resize();
  }

  ChartEngine.prototype.initAxisNodes = function () {
    this.yTicksEl.innerHTML = '';
    this.xTicksEl.innerHTML = '';
    this.yTickNodes = [];
    this.xTickNodes = [];

    for (var i = 0; i < Y_TICK_COUNT; i++) {
      var yNode = document.createElement('span');
      yNode.className = 'y-tick';
      this.yTicksEl.appendChild(yNode);
      this.yTickNodes.push(yNode);
    }

    for (var j = 0; j < X_TICK_COUNT; j++) {
      var xNode = document.createElement('span');
      xNode.className = 'x-tick';
      this.xTicksEl.appendChild(xNode);
      this.xTickNodes.push(xNode);
    }
  };

  ChartEngine.prototype.bindEvents = function () {
    var self = this;

    if (typeof global.ResizeObserver === 'function') {
      this.resizeObserver = new global.ResizeObserver(function () {
        self.resize();
      });
      this.resizeObserver.observe(this.canvas.parentElement);
    } else {
      global.addEventListener('resize', function () {
        self.resize();
      });
    }

    this.canvas.addEventListener('pointermove', function (e) {
      self.handlePointerMove(e);
    });
    this.canvas.addEventListener('pointerleave', function () {
      self.clearHover();
    });
  };

  ChartEngine.prototype.resize = function () {
    var parent = this.canvas.parentElement;
    if (!parent) return;
    var rect = parent.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    this.width = rect.width;
    this.height = rect.height;
    this.dpr = Math.min(global.devicePixelRatio || 1, 2);

    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.positionAxisNodes();
    this.draw();
  };

  ChartEngine.prototype.getPlotArea = function () {
    var left = PAD_LEFT;
    var right = this.width - PAD_RIGHT;
    var top = PAD_TOP;
    var bottom = this.height - PAD_BOTTOM_BASE;
    var plotW = Math.max(10, right - left);
    var plotH = Math.max(10, bottom - top);
    var priceBottom = bottom - plotH * PAD_BOTTOM_VOL * this.volMorph * 0.45;
    var priceH = Math.max(10, priceBottom - top);
    return {
      left: left,
      right: right,
      top: top,
      bottom: bottom,
      priceBottom: priceBottom,
      width: plotW,
      height: plotH,
      priceHeight: priceH
    };
  };

  ChartEngine.prototype.priceToY = function (price, bounds, area) {
    var span = bounds.max - bounds.min || 1;
    var ratio = (price - bounds.min) / span;
    return area.priceBottom - ratio * area.priceHeight;
  };

  ChartEngine.prototype.indexToX = function (index, count, area) {
    if (count <= 1) return area.left + area.width / 2;
    return area.left + (index / (count - 1)) * area.width;
  };

  ChartEngine.prototype.positionAxisNodes = function () {
    var area = this.getPlotArea();
    var yCount = this.yTickNodes.length;
    for (var i = 0; i < yCount; i++) {
      var frac = i / Math.max(yCount - 1, 1);
      var y = area.top + frac * area.priceHeight;
      this.yTickNodes[i].style.top = y.toFixed(1) + 'px';
    }

    var xCount = this.xTickNodes.length;
    for (var j = 0; j < xCount; j++) {
      var xFrac = 0.06 + (j / Math.max(xCount - 1, 1)) * 0.88;
      var x = area.left + xFrac * area.width;
      this.xTickNodes[j].style.left = x.toFixed(1) + 'px';
    }
  };

  ChartEngine.prototype.updateAxisLabels = function (candles, bounds, tfKey, animateScramble) {
    this.positionAxisNodes();
    var yCount = this.yTickNodes.length;
    for (var i = 0; i < yCount; i++) {
      var ratio = 1 - i / Math.max(yCount - 1, 1);
      var price = bounds.min + ratio * (bounds.max - bounds.min);
      var label = Format.formatAxisPrice(price);
      if (animateScramble) {
        Scramble.scramble(this.yTickNodes[i], label, { duration: 450 });
      } else {
        this.yTickNodes[i].textContent = label;
      }
    }

    var xCount = this.xTickNodes.length;
    for (var j = 0; j < xCount; j++) {
      var u = 0.06 + (j / Math.max(xCount - 1, 1)) * 0.88;
      var sample = sampleCandleAt(candles, u);
      var timeLabel = sample && sample.time ? Format.formatAxisTime(sample.time, tfKey) : '--';
      if (animateScramble) {
        Scramble.scramble(this.xTickNodes[j], timeLabel, { duration: 450 });
      } else {
        this.xTickNodes[j].textContent = timeLabel;
      }
    }
  };

  ChartEngine.prototype.getTargetRgb = function (candles) {
    if (!candles || candles.length < 2) return CONFIG.COLORS.bullRgb.slice();
    var first = candles[0].open;
    var last = candles[candles.length - 1].close;
    return (last >= first ? CONFIG.COLORS.bullRgb : CONFIG.COLORS.bearRgb).slice();
  };

  ChartEngine.prototype.setSeries = function (newCandles, options) {
    if (!newCandles || newCandles.length === 0) return;
    var opts = options || {};
    var tfKey = opts.timeframe || this.timeframe;
    var shouldAnimate = Boolean(opts.animate) && this.candles.length > 0 && !prefersReducedMotion();

    var nextCandles = newCandles.map(function (c) {
      return {
        time: c.time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume
      };
    });
    var nextBounds = computeBounds(nextCandles);
    var nextRgb = this.getTargetRgb(nextCandles);

    if (typeof opts.high24h === 'number') this.high24h = opts.high24h;
    if (typeof opts.low24h === 'number') this.low24h = opts.low24h;

    this.timeframe = tfKey;
    this.liveTween = null;

    if (shouldAnimate) {
      var currentSnapshot = this.getRenderableState();
      var fromResampled = resampleCandles(currentSnapshot.candles, nextCandles.length);
      this.dataMorph = {
        startTime: performance.now(),
        duration: DATA_MORPH_MS,
        fromCandles: fromResampled,
        toCandles: nextCandles,
        fromBounds: currentSnapshot.bounds,
        toBounds: nextBounds,
        fromRgb: currentSnapshot.rgb,
        toRgb: nextRgb
      };
    } else {
      this.dataMorph = null;
      this.displayBounds = {
        min: nextBounds.min,
        max: nextBounds.max,
        maxVol: nextBounds.maxVol
      };
      this.accentRgb = nextRgb.slice();
    }

    this.candles = nextCandles;
    this.bounds = nextBounds;

    this.updateAxisLabels(nextCandles, nextBounds, tfKey, Boolean(opts.animate));

    if (this.pointerActive) {
      this.hoverIndex = Math.min(this.hoverIndex, nextCandles.length - 1);
      this.updateHoverUI();
    }

    this.ensureLoop();
    this.draw();
  };

  ChartEngine.prototype.setMode = function (mode) {
    if (mode !== 'area' && mode !== 'candle') return;
    if (this.mode === mode) return;
    this.mode = mode;
    var target = mode === 'candle' ? 1 : 0;
    this.modeTarget = target;

    if (prefersReducedMotion()) {
      this.modeMorph = target;
      this.modeAnim = null;
      this.draw();
      return;
    }

    this.modeAnim = {
      startTime: performance.now(),
      duration: MODE_MORPH_MS,
      from: this.modeMorph,
      to: target
    };
    this.ensureLoop();
  };

  ChartEngine.prototype.setOverlays = function (opts) {
    var now = performance.now();
    if (typeof opts.showVolume === 'boolean' && opts.showVolume !== this.showVolume) {
      this.showVolume = opts.showVolume;
      this.volTarget = opts.showVolume ? 1 : 0;
      if (prefersReducedMotion()) {
        this.volMorph = this.volTarget;
        this.volAnim = null;
      } else {
        this.volAnim = {
          startTime: now,
          duration: OVERLAY_VOL_MS,
          from: this.volMorph,
          to: this.volTarget
        };
      }
    }

    if (typeof opts.showHighLow === 'boolean' && opts.showHighLow !== this.showHighLow) {
      this.showHighLow = opts.showHighLow;
      this.hiLoTarget = opts.showHighLow ? 1 : 0;
      if (prefersReducedMotion()) {
        this.hiLoMorph = this.hiLoTarget;
        this.hiLoAnim = null;
      } else {
        this.hiLoAnim = {
          startTime: now,
          duration: OVERLAY_HILO_MS,
          from: this.hiLoMorph,
          to: this.hiLoTarget
        };
      }
    }

    this.positionAxisNodes();
    this.ensureLoop();
    this.draw();
  };

  ChartEngine.prototype.setHighLow = function (high24h, low24h) {
    this.high24h = Number.isFinite(high24h) ? high24h : null;
    this.low24h = Number.isFinite(low24h) ? low24h : null;
    if (this.showHighLow) {
      this.draw();
    }
  };

  ChartEngine.prototype.applyLiveTick = function (price) {
    if (!Number.isFinite(price) || this.candles.length === 0) return;
    if (this.dataMorph) {
      var lastTarget = this.dataMorph.toCandles[this.dataMorph.toCandles.length - 1];
      lastTarget.close = price;
      if (price > lastTarget.high) lastTarget.high = price;
      if (price < lastTarget.low) lastTarget.low = price;
      this.dataMorph.toBounds = computeBounds(this.dataMorph.toCandles);
      this.dataMorph.toRgb = this.getTargetRgb(this.dataMorph.toCandles);
    }

    var last = this.candles[this.candles.length - 1];
    var prevClose = last.close;
    last.close = price;
    if (price > last.high) last.high = price;
    if (price < last.low) last.low = price;

    var nextBounds = computeBounds(this.candles);
    var boundsChanged =
      Math.abs(nextBounds.max - this.bounds.max) > (this.bounds.max - this.bounds.min) * 0.02 ||
      Math.abs(nextBounds.min - this.bounds.min) > (this.bounds.max - this.bounds.min) * 0.02;
    this.bounds = nextBounds;

    if (!this.dataMorph) {
      this.accentRgb = this.getTargetRgb(this.candles);
      if (prefersReducedMotion()) {
        this.displayBounds = {
          min: nextBounds.min,
          max: nextBounds.max,
          maxVol: nextBounds.maxVol
        };
        this.liveTween = null;
      } else {
        this.liveTween = {
          startTime: performance.now(),
          duration: LIVE_TWEEN_MS,
          fromClose: prevClose,
          toClose: price,
          fromBounds: {
            min: this.displayBounds.min,
            max: this.displayBounds.max,
            maxVol: this.displayBounds.maxVol
          },
          toBounds: nextBounds
        };
      }

      if (boundsChanged) {
        this.updateAxisLabels(this.candles, this.bounds, this.timeframe, false);
      }
    }

    this.ensureLoop();
    this.draw();
  };

  ChartEngine.prototype.getRenderableState = function () {
    var now = performance.now();

    if (this.dataMorph) {
      var t = Math.min(1, (now - this.dataMorph.startTime) / this.dataMorph.duration);
      var e = easeInOutCubic(t);
      var len = this.dataMorph.toCandles.length;
      var interpolated = new Array(len);

      for (var i = 0; i < len; i++) {
        var a = this.dataMorph.fromCandles[i];
        var b = this.dataMorph.toCandles[i];
        interpolated[i] = {
          time: lerp(a.time, b.time, e),
          open: lerp(a.open, b.open, e),
          high: lerp(a.high, b.high, e),
          low: lerp(a.low, b.low, e),
          close: lerp(a.close, b.close, e),
          volume: lerp(a.volume, b.volume, e)
        };
      }

      return {
        candles: interpolated,
        bounds: {
          min: lerp(this.dataMorph.fromBounds.min, this.dataMorph.toBounds.min, e),
          max: lerp(this.dataMorph.fromBounds.max, this.dataMorph.toBounds.max, e),
          maxVol: lerp(this.dataMorph.fromBounds.maxVol, this.dataMorph.toBounds.maxVol, e)
        },
        rgb: [
          lerp(this.dataMorph.fromRgb[0], this.dataMorph.toRgb[0], e),
          lerp(this.dataMorph.fromRgb[1], this.dataMorph.toRgb[1], e),
          lerp(this.dataMorph.fromRgb[2], this.dataMorph.toRgb[2], e)
        ]
      };
    }

    var renderCandles = this.candles;
    if (this.liveTween && this.candles.length > 0) {
      var lt = Math.min(1, (now - this.liveTween.startTime) / this.liveTween.duration);
      var le = easeOutCubic(lt);
      renderCandles = this.candles.slice();
      var tip = renderCandles[renderCandles.length - 1];
      renderCandles[renderCandles.length - 1] = {
        time: tip.time,
        open: tip.open,
        high: tip.high,
        low: tip.low,
        close: lerp(this.liveTween.fromClose, this.liveTween.toClose, le),
        volume: tip.volume
      };
      this.displayBounds = {
        min: lerp(this.liveTween.fromBounds.min, this.liveTween.toBounds.min, le),
        max: lerp(this.liveTween.fromBounds.max, this.liveTween.toBounds.max, le),
        maxVol: lerp(this.liveTween.fromBounds.maxVol, this.liveTween.toBounds.maxVol, le)
      };
    }

    return {
      candles: renderCandles,
      bounds: this.displayBounds,
      rgb: this.accentRgb
    };
  };

  ChartEngine.prototype.stepAnimations = function (now) {
    var active = false;

    if (this.dataMorph) {
      if (now - this.dataMorph.startTime >= this.dataMorph.duration) {
        this.displayBounds = {
          min: this.bounds.min,
          max: this.bounds.max,
          maxVol: this.bounds.maxVol
        };
        this.accentRgb = this.getTargetRgb(this.candles);
        this.dataMorph = null;
      } else {
        active = true;
      }
    }

    if (this.modeAnim) {
      var mt = Math.min(1, (now - this.modeAnim.startTime) / this.modeAnim.duration);
      this.modeMorph = lerp(this.modeAnim.from, this.modeAnim.to, easeInOutCubic(mt));
      if (mt >= 1) {
        this.modeMorph = this.modeTarget;
        this.modeAnim = null;
      } else {
        active = true;
      }
    }

    if (this.volAnim) {
      var vt = Math.min(1, (now - this.volAnim.startTime) / this.volAnim.duration);
      this.volMorph = lerp(this.volAnim.from, this.volAnim.to, easeOutCubic(vt));
      this.positionAxisNodes();
      if (vt >= 1) {
        this.volMorph = this.volTarget;
        this.volAnim = null;
      } else {
        active = true;
      }
    }

    if (this.hiLoAnim) {
      var ht = Math.min(1, (now - this.hiLoAnim.startTime) / this.hiLoAnim.duration);
      this.hiLoMorph = lerp(this.hiLoAnim.from, this.hiLoAnim.to, easeOutCubic(ht));
      if (ht >= 1) {
        this.hiLoMorph = this.hiLoTarget;
        this.hiLoAnim = null;
      } else {
        active = true;
      }
    }

    if (this.liveTween) {
      if (now - this.liveTween.startTime >= this.liveTween.duration) {
        this.displayBounds = {
          min: this.bounds.min,
          max: this.bounds.max,
          maxVol: this.bounds.maxVol
        };
        this.liveTween = null;
      } else {
        active = true;
      }
    }

    return active;
  };

  ChartEngine.prototype.ensureLoop = function () {
    if (this.rafId) return;
    var self = this;

    function frame(now) {
      var keepGoing = self.stepAnimations(now);
      self.draw();
      if (keepGoing) {
        self.rafId = global.requestAnimationFrame(frame);
      } else {
        self.rafId = 0;
      }
    }

    this.rafId = global.requestAnimationFrame(frame);
  };

  ChartEngine.prototype.draw = function () {
    var ctx = this.ctx;
    var w = this.width;
    var h = this.height;
    if (w <= 0 || h <= 0) return;

    ctx.clearRect(0, 0, w, h);

    var area = this.getPlotArea();
    var state = this.getRenderableState();
    var candles = state.candles;
    var bounds = state.bounds;
    var rgb = state.rgb;

    // 1. Hairline chart plot gridlines (strictly inside plot area).
    ctx.strokeStyle = CONFIG.COLORS.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var g = 0; g < Y_TICK_COUNT; g++) {
      var gy = Math.round(area.top + (g / (Y_TICK_COUNT - 1)) * area.priceHeight) + 0.5;
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
    }
    ctx.stroke();

    if (!candles || candles.length === 0) {
      this.livePriceTagEl.hidden = true;
      return;
    }

    // 2. Volume histogram overlay.
    if (this.volMorph > 0.01) {
      var maxVolHeight = area.height * PAD_BOTTOM_VOL * this.volMorph;
      var slotW = area.width / Math.max(candles.length, 1);
      var barW = Math.max(1.5, Math.min(12, slotW * 0.65));

      for (var v = 0; v < candles.length; v++) {
        var vc = candles[v];
        var vx = this.indexToX(v, candles.length, area);
        var vh = (vc.volume / bounds.maxVol) * maxVolHeight;
        var isUpBar = vc.close >= vc.open;
        ctx.fillStyle = isUpBar
          ? rgbString(CONFIG.COLORS.bullRgb, 0.24 * this.volMorph)
          : rgbString(CONFIG.COLORS.bearRgb, 0.24 * this.volMorph);
        ctx.fillRect(vx - barW / 2, area.bottom - vh, barW, vh);
      }
    }

    // 3. 24h High / Low reference lines overlay.
    if (this.hiLoMorph > 0.01) {
      this.drawHighLowGuides(ctx, area, bounds);
    }

    // 4. Area / Line layer (fades out as modeMorph approaches 1).
    var areaAlpha = 1 - this.modeMorph;
    if (areaAlpha > 0.01) {
      this.drawAreaSeries(ctx, candles, bounds, area, rgb, areaAlpha);
    }

    // 5. Candlestick layer (expands from close point as modeMorph goes 0 -> 1).
    if (this.modeMorph > 0.01) {
      this.drawCandlesSeries(ctx, candles, bounds, area, this.modeMorph);
    }

    // 6. Dashed live current price line & right-rail badge.
    var tip = candles[candles.length - 1];
    var tipY = this.priceToY(tip.close, bounds, area);
    var clampedTipY = Math.max(area.top, Math.min(area.priceBottom, tipY));

    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = rgbString(rgb, 0.55);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, Math.round(clampedTipY) + 0.5);
    ctx.lineTo(w, Math.round(clampedTipY) + 0.5);
    ctx.stroke();
    ctx.restore();

    var isBullPeriod = tip.close >= candles[0].open;
    this.livePriceTagEl.hidden = false;
    this.livePriceTagEl.textContent = Format.formatAxisPrice(tip.close);
    this.livePriceTagEl.style.top = clampedTipY.toFixed(1) + 'px';
    this.livePriceTagEl.classList.toggle('down', !isBullPeriod);

    // 7. Interactive hover crosshair.
    if (this.pointerActive && this.hoverIndex >= 0 && this.hoverIndex < candles.length) {
      this.drawCrosshair(ctx, candles[this.hoverIndex], this.hoverIndex, candles.length, bounds, area, rgb);
    }
  };

  ChartEngine.prototype.drawHighLowGuides = function (ctx, area, bounds) {
    var alpha = this.hiLoMorph;
    var guides = [];
    if (Number.isFinite(this.high24h)) {
      guides.push({ label: '24H HIGH', value: this.high24h, rgb: CONFIG.COLORS.bullRgb });
    }
    if (Number.isFinite(this.low24h)) {
      guides.push({ label: '24H LOW', value: this.low24h, rgb: CONFIG.COLORS.bearRgb });
    }

    ctx.save();
    ctx.font = '500 10px "IBM Plex Mono", monospace';
    for (var i = 0; i < guides.length; i++) {
      var g = guides[i];
      var rawY = this.priceToY(g.value, bounds, area);
      var outOfBounds = rawY < area.top - 4 || rawY > area.priceBottom + 4;
      var y = Math.max(area.top + 8, Math.min(area.priceBottom - 8, rawY));

      if (!outOfBounds) {
        ctx.setLineDash([6, 5]);
        ctx.strokeStyle = rgbString(g.rgb, 0.45 * alpha);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, Math.round(y) + 0.5);
        ctx.lineTo(this.width, Math.round(y) + 0.5);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      var text = g.label + ' ' + Format.formatAxisPrice(g.value);
      var tw = ctx.measureText(text).width + 12;
      var lx = area.left + 4;
      var ly = y - 10;

      ctx.fillStyle = 'rgba(15, 19, 26, ' + (0.9 * alpha) + ')';
      ctx.fillRect(lx, ly - 8, tw, 16);
      ctx.strokeStyle = rgbString(g.rgb, 0.5 * alpha);
      ctx.strokeRect(lx + 0.5, ly - 7.5, tw - 1, 15);
      ctx.fillStyle = rgbString(g.rgb, alpha);
      ctx.textBaseline = 'middle';
      ctx.fillText(text, lx + 6, ly);
    }
    ctx.restore();
  };

  ChartEngine.prototype.drawAreaSeries = function (ctx, candles, bounds, area, rgb, alpha) {
    var count = candles.length;
    var points = new Array(count);

    for (var i = 0; i < count; i++) {
      points[i] = {
        x: this.indexToX(i, count, area),
        y: this.priceToY(candles[i].close, bounds, area)
      };
    }

    // Fill gradient under curve.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (var j = 1; j < count; j++) {
      ctx.lineTo(points[j].x, points[j].y);
    }
    ctx.lineTo(points[count - 1].x, area.priceBottom);
    ctx.lineTo(points[0].x, area.priceBottom);
    ctx.closePath();

    var grad = ctx.createLinearGradient(0, area.top, 0, area.priceBottom);
    grad.addColorStop(0, rgbString(rgb, 0.22 * alpha));
    grad.addColorStop(1, rgbString(rgb, 0.0));
    ctx.fillStyle = grad;
    ctx.fill();

    // Primary stroke line.
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (var k = 1; k < count; k++) {
      ctx.lineTo(points[k].x, points[k].y);
    }
    ctx.strokeStyle = rgbString(rgb, alpha);
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();

    // Subtle live beacon halo on tip (only glow per R-13).
    var lastPt = points[count - 1];
    ctx.beginPath();
    ctx.arc(lastPt.x, lastPt.y, 9, 0, Math.PI * 2);
    ctx.fillStyle = rgbString(rgb, 0.22 * alpha);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(lastPt.x, lastPt.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = rgbString(rgb, alpha);
    ctx.fill();

    ctx.restore();
  };

  ChartEngine.prototype.drawCandlesSeries = function (ctx, candles, bounds, area, morph) {
    var count = candles.length;
    var slotW = area.width / Math.max(count, 1);
    var bodyW = Math.max(2, Math.min(13, slotW * 0.62)) * (0.4 + 0.6 * morph);

    ctx.save();
    for (var i = 0; i < count; i++) {
      var c = candles[i];
      var x = this.indexToX(i, count, area);
      var yClose = this.priceToY(c.close, bounds, area);
      var yOpenTarget = this.priceToY(c.open, bounds, area);
      var yHighTarget = this.priceToY(c.high, bounds, area);
      var yLowTarget = this.priceToY(c.low, bounds, area);

      // Expand candlesticks vertically out of each close point during mode morph.
      var yOpen = lerp(yClose, yOpenTarget, morph);
      var yHigh = lerp(yClose, yHighTarget, morph);
      var yLow = lerp(yClose, yLowTarget, morph);

      var isUp = c.close >= c.open;
      var colorRgb = isUp ? CONFIG.COLORS.bullRgb : CONFIG.COLORS.bearRgb;
      ctx.strokeStyle = rgbString(colorRgb, morph);
      ctx.fillStyle = rgbString(colorRgb, morph);
      ctx.lineWidth = 1.25;

      // Wick.
      var wickX = Math.round(x) + 0.5;
      ctx.beginPath();
      ctx.moveTo(wickX, yHigh);
      ctx.lineTo(wickX, yLow);
      ctx.stroke();

      // Body.
      var top = Math.min(yOpen, yClose);
      var bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
      ctx.fillRect(x - bodyW / 2, top, bodyW, bodyH);
    }
    ctx.restore();
  };

  ChartEngine.prototype.drawCrosshair = function (ctx, candle, index, count, bounds, area, rgb) {
    var x = this.indexToX(index, count, area);
    var y = this.priceToY(candle.close, bounds, area);

    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = CONFIG.COLORS.crosshair;
    ctx.lineWidth = 1;

    ctx.beginPath();
    ctx.moveTo(Math.round(x) + 0.5, 0);
    ctx.lineTo(Math.round(x) + 0.5, this.height);
    ctx.moveTo(0, Math.round(y) + 0.5);
    ctx.lineTo(this.width, Math.round(y) + 0.5);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#0F131A';
    ctx.fill();
    ctx.strokeStyle = rgbString(rgb, 1);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  };

  ChartEngine.prototype.handlePointerMove = function (e) {
    if (this.candles.length === 0) return;
    var rect = this.canvas.getBoundingClientRect();
    var px = e.clientX - rect.left;
    var area = this.getPlotArea();
    var ratio = (px - area.left) / Math.max(area.width, 1);
    var clamped = Math.max(0, Math.min(1, ratio));
    var idx = Math.round(clamped * (this.candles.length - 1));

    this.pointerActive = true;
    this.hoverIndex = idx;
    this.updateHoverUI();
    this.draw();
  };

  ChartEngine.prototype.updateHoverUI = function () {
    if (!this.pointerActive || this.hoverIndex < 0 || this.hoverIndex >= this.candles.length) {
      return;
    }
    var c = this.candles[this.hoverIndex];
    var area = this.getPlotArea();
    var x = this.indexToX(this.hoverIndex, this.candles.length, area);
    var y = this.priceToY(c.close, this.displayBounds, area);
    var isUp = c.close >= c.open;
    var deltaClass = isUp ? 'up' : 'down';

    this.hoverPriceTagEl.hidden = false;
    this.hoverPriceTagEl.textContent = Format.formatAxisPrice(c.close);
    this.hoverPriceTagEl.style.top = Math.max(12, Math.min(area.priceBottom, y)).toFixed(1) + 'px';

    this.hoverTimeTagEl.hidden = false;
    this.hoverTimeTagEl.textContent = Format.formatAxisTime(c.time, this.timeframe);
    this.hoverTimeTagEl.style.left = Math.max(36, Math.min(this.width - 36, x)).toFixed(1) + 'px';

    this.tooltipEl.hidden = false;
    this.tooltipEl.innerHTML =
      '<div class="tooltip-time">' +
      Format.formatTooltipTime(c.time, this.timeframe) +
      '</div>' +
      '<div class="tooltip-grid">' +
      '<span class="tooltip-key">Open</span><span class="tooltip-val">' + Format.formatPrice(c.open) + '</span>' +
      '<span class="tooltip-key">High</span><span class="tooltip-val">' + Format.formatPrice(c.high) + '</span>' +
      '<span class="tooltip-key">Low</span><span class="tooltip-val">' + Format.formatPrice(c.low) + '</span>' +
      '<span class="tooltip-key">Close</span><span class="tooltip-val ' + deltaClass + '">' + Format.formatPrice(c.close) + '</span>' +
      '<span class="tooltip-key">Vol</span><span class="tooltip-val">' + Format.formatVolume(c.volume) + '</span>' +
      '</div>';

    var tipRect = this.tooltipEl.getBoundingClientRect();
    var left = x + 16;
    if (left + tipRect.width > this.width - 8) {
      left = x - tipRect.width - 16;
    }
    var top = Math.max(10, Math.min(this.height - tipRect.height - 10, y - tipRect.height / 2));
    this.tooltipEl.style.left = Math.max(8, left).toFixed(1) + 'px';
    this.tooltipEl.style.top = top.toFixed(1) + 'px';
  };

  ChartEngine.prototype.clearHover = function () {
    this.pointerActive = false;
    this.hoverIndex = -1;
    this.tooltipEl.hidden = true;
    this.hoverPriceTagEl.hidden = true;
    this.hoverTimeTagEl.hidden = true;
    this.draw();
  };

  CB.ChartEngine = ChartEngine;
})(window);
