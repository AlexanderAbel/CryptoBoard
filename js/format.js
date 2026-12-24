(function (global) {
  'use strict';

  var CB = (global.CryptoBoard = global.CryptoBoard || {});

  function isFiniteNum(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function decimalsForPrice(v) {
    var abs = Math.abs(v);
    if (abs >= 1000) return 2;
    if (abs >= 10) return 2;
    if (abs >= 1) return 3;
    if (abs >= 0.01) return 4;
    return 6;
  }

  function formatPrice(value) {
    if (!isFiniteNum(value)) return '--';
    var digits = decimalsForPrice(value);
    return (
      '$' +
      value.toLocaleString('en-US', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits
      })
    );
  }

  function formatAxisPrice(value) {
    if (!isFiniteNum(value)) return '--';
    var abs = Math.abs(value);
    var digits;
    if (abs >= 10000) digits = 0;
    else if (abs >= 100) digits = 1;
    else if (abs >= 1) digits = 2;
    else if (abs >= 0.01) digits = 4;
    else digits = 5;

    return (
      '$' +
      value.toLocaleString('en-US', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits
      })
    );
  }

  function formatPercent(pct) {
    if (!isFiniteNum(pct)) return '--';
    var sign = pct > 0 ? '+' : '';
    return sign + pct.toFixed(2) + '%';
  }

  function formatVolume(usdVolume) {
    if (!isFiniteNum(usdVolume)) return '--';
    if (usdVolume >= 1e9) return '$' + (usdVolume / 1e9).toFixed(2) + 'B';
    if (usdVolume >= 1e6) return '$' + (usdVolume / 1e6).toFixed(2) + 'M';
    if (usdVolume >= 1e3) return '$' + (usdVolume / 1e3).toFixed(1) + 'K';
    return '$' + usdVolume.toFixed(0);
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function formatAxisTime(unixSec, tfKey) {
    if (!isFiniteNum(unixSec)) return '--';
    var d = new Date(unixSec * 1000);
    if (tfKey === '1H' || tfKey === '6H' || tfKey === '24H') {
      return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }
    if (tfKey === '7D' || tfKey === '30D') {
      return MONTHS[d.getMonth()] + ' ' + d.getDate();
    }
    return MONTHS[d.getMonth()] + " '" + String(d.getFullYear()).slice(-2);
  }

  function formatTooltipTime(unixSec, tfKey) {
    if (!isFiniteNum(unixSec)) return '--';
    var d = new Date(unixSec * 1000);
    var datePart = MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
    if (tfKey === '1Y') return datePart;
    return datePart + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  CB.Format = {
    isFiniteNum: isFiniteNum,
    formatPrice: formatPrice,
    formatAxisPrice: formatAxisPrice,
    formatPercent: formatPercent,
    formatVolume: formatVolume,
    formatAxisTime: formatAxisTime,
    formatTooltipTime: formatTooltipTime
  };
})(window);
