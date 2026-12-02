(function (global) {
  'use strict';

  function hash32(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function Rng(seed) {
    this.next = typeof seed === 'string' ? mulberry32(hash32(seed)) : mulberry32(seed >>> 0);
  }

  Rng.prototype.float = function () {
    return this.next();
  };

  Rng.prototype.int = function (n) {
    return Math.floor(this.next() * n);
  };

  Rng.prototype.pick = function (arr) {
    return arr[this.int(arr.length)];
  };

  Rng.prototype.shuffle = function (arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = this.int(i + 1);
      var tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  };

  Rng.prototype.child = function (salt) {
    return new Rng(hash32(String(salt) + ':' + Math.floor(this.next() * 4294967296)));
  };

  SK = global.SK || (global.SK = {});
  SK.Rng = Rng;
})(typeof globalThis !== 'undefined' ? globalThis : this);
