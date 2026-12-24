(function (global) {
  'use strict';

  var CB = (global.CryptoBoard = global.CryptoBoard || {});
  var GLYPHS = '0123456789ABCDEF$%.:/-+';
  var DEFAULT_DURATION = 450;
  var GLYPH_INTERVAL_MS = 32;

  var reducedMotionQuery =
    typeof global.matchMedia === 'function'
      ? global.matchMedia('(prefers-reduced-motion: reduce)')
      : null;

  var activeJobs = new Map();
  var rafId = 0;

  function prefersReducedMotion() {
    return Boolean(reducedMotionQuery && reducedMotionQuery.matches);
  }

  function randomGlyph() {
    return GLYPHS.charAt(Math.floor(Math.random() * GLYPHS.length));
  }

  function escapeHtml(ch) {
    if (ch === '&') return '&amp;';
    if (ch === '<') return '&lt;';
    if (ch === '>') return '&gt;';
    return ch;
  }

  function renderFrame(job, now) {
    var elapsed = now - job.startTime;
    var done = elapsed >= job.duration;

    if (done) {
      job.el.textContent = job.target;
      return true;
    }

    var shouldCycleGlyph = now - job.lastGlyphAt >= GLYPH_INTERVAL_MS;
    if (shouldCycleGlyph) {
      job.lastGlyphAt = now;
    }

    var out = '';
    var lockedRun = '';
    var scrambleRun = '';

    for (var i = 0; i < job.target.length; i++) {
      var targetChar = job.target.charAt(i);
      if (targetChar === ' ' || elapsed >= job.revealAt[i]) {
        if (scrambleRun) {
          out += '<span class="scramble-glyph">' + scrambleRun + '</span>';
          scrambleRun = '';
        }
        lockedRun += escapeHtml(targetChar);
      } else {
        if (lockedRun) {
          out += lockedRun;
          lockedRun = '';
        }
        if (shouldCycleGlyph || !job.currentGlyphs[i]) {
          job.currentGlyphs[i] = randomGlyph();
        }
        scrambleRun += escapeHtml(job.currentGlyphs[i]);
      }
    }

    if (lockedRun) out += lockedRun;
    if (scrambleRun) out += '<span class="scramble-glyph">' + scrambleRun + '</span>';

    job.el.innerHTML = out;
    return false;
  }

  function tick(now) {
    var toDelete = [];
    activeJobs.forEach(function (job, el) {
      if (!el.isConnected) {
        toDelete.push(el);
        return;
      }
      var finished = renderFrame(job, now);
      if (finished) {
        toDelete.push(el);
      }
    });

    for (var i = 0; i < toDelete.length; i++) {
      activeJobs.delete(toDelete[i]);
    }

    if (activeJobs.size > 0) {
      rafId = global.requestAnimationFrame(tick);
    } else {
      rafId = 0;
    }
  }

  function scramble(el, targetText, options) {
    if (!el) return;
    var text = targetText == null ? '' : String(targetText);
    var opts = options || {};
    var duration = typeof opts.duration === 'number' ? opts.duration : DEFAULT_DURATION;

    activeJobs.delete(el);

    if (prefersReducedMotion() || duration <= 0 || text.length === 0) {
      el.textContent = text;
      return;
    }

    var now = performance.now();
    var len = text.length;
    var revealAt = new Array(len);
    var currentGlyphs = new Array(len);

    for (var i = 0; i < len; i++) {
      var base = (i / Math.max(len, 1)) * (duration * 0.72);
      var jitter = Math.random() * Math.min(55, duration * 0.14);
      revealAt[i] = Math.min(duration - 16, base + jitter);
      currentGlyphs[i] = randomGlyph();
    }

    activeJobs.set(el, {
      el: el,
      target: text,
      duration: duration,
      startTime: now,
      lastGlyphAt: now,
      revealAt: revealAt,
      currentGlyphs: currentGlyphs
    });

    if (!rafId) {
      rafId = global.requestAnimationFrame(tick);
    }
  }

  function cancel(el) {
    activeJobs.delete(el);
  }

  CB.ScrambleEngine = {
    scramble: scramble,
    cancel: cancel
  };
})(window);
