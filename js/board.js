(function (global) {
  'use strict';
  var SK = global.SK || (global.SK = {});

  function Board(size, digits) {
    this.size = size;
    this.cellCount = size * size;
    this.digitAt = new Array(this.cellCount).fill(null);
    this.cellOwner = new Array(this.cellCount).fill(-1);
    this.placements = [];
    this._nextId = 1;
    this.coveredCount = 0;

    if (digits) {
      for (var i = 0; i < digits.length; i++) {
        var d = digits[i];
        this.digitAt[this.index(d.x, d.y)] = d.value;
      }
    }
  }

  Board.prototype.index = function (x, y) {
    return y * this.size + x;
  };

  Board.prototype.inBounds = function (x, y) {
    return x >= 0 && y >= 0 && x < this.size && y < this.size;
  };

  Board.prototype.isDigit = function (x, y) {
    return this.digitAt[this.index(x, y)] !== null;
  };

  Board.prototype.getDigit = function (x, y) {
    return this.digitAt[this.index(x, y)];
  };

  Board.prototype.eachCell = function (rect, fn) {
    for (var y = rect.y; y < rect.y + rect.h; y++) {
      for (var x = rect.x; x < rect.x + rect.w; x++) {
        if (fn(x, y, this.index(x, y)) === false) return false;
      }
    }
    return true;
  };

  Board.prototype.rectFromCells = function (a, b) {
    var x1 = Math.min(a.x, b.x);
    var y1 = Math.min(a.y, b.y);
    var x2 = Math.max(a.x, b.x);
    var y2 = Math.max(a.y, b.y);
    return { x: x1, y: y1, w: x2 - x1 + 1, h: y2 - y1 + 1 };
  };

  Board.prototype.isValidRect = function (rect) {
    return this.validateRect(rect).ok;
  };

  Board.prototype.validateRect = function (rect) {
    if (!rect || rect.w < 1 || rect.h < 1) return { ok: false, reason: 'empty' };
    if (rect.x < 0 || rect.y < 0) return { ok: false, reason: 'oob' };
    if (rect.x + rect.w > this.size || rect.y + rect.h > this.size) return { ok: false, reason: 'oob' };

    var digitCount = 0;
    var digitValue = null;
    var bad = null;
    var self = this;

    this.eachCell(rect, function (x, y, idx) {
      if (self.cellOwner[idx] !== -1) { bad = 'overlap'; return false; }
      var dv = self.digitAt[idx];
      if (dv !== null) {
        digitCount++;
        digitValue = dv;
        if (digitCount > 1) { bad = 'multi'; return false; }
      }
      return true;
    });

    if (bad) return { ok: false, reason: bad };
    if (digitCount === 0) return { ok: false, reason: 'nodigit' };
    if (rect.w * rect.h !== digitValue) return { ok: false, reason: 'area' };
    return { ok: true, reason: 'ok', value: digitValue };
  };

  Board.prototype.canPlace = function (rect) {
    if (rect.x < 0 || rect.y < 0) return false;
    if (rect.x + rect.w > this.size || rect.y + rect.h > this.size) return false;
    var self = this;
    return this.eachCell(rect, function (x, y, idx) {
      return self.cellOwner[idx] === -1;
    });
  };

  Board.prototype.place = function (rect) {
    var v = this.validateRect(rect);
    if (!v.ok) return null;
    var id = this._nextId++;
    var placement = { id: id, x: rect.x, y: rect.y, w: rect.w, h: rect.h, value: v.value };
    this.placements.push(placement);
    var self = this;
    this.eachCell(placement, function (x, y, idx) {
      self.cellOwner[idx] = id;
      self.coveredCount++;
    });
    return placement;
  };

  Board.prototype.placementAt = function (x, y) {
    if (!this.inBounds(x, y)) return null;
    var id = this.cellOwner[this.index(x, y)];
    if (id === -1) return null;
    for (var i = 0; i < this.placements.length; i++) {
      if (this.placements[i].id === id) return this.placements[i];
    }
    return null;
  };

  Board.prototype.removePlacement = function (placement) {
    if (!placement) return false;
    var idx = this.placements.indexOf(placement);
    if (idx === -1) return false;
    var self = this;
    this.eachCell(placement, function (x, y, i) {
      self.cellOwner[i] = -1;
      self.coveredCount--;
    });
    this.placements.splice(idx, 1);
    return true;
  };

  Board.prototype.removeAt = function (x, y) {
    return this.removePlacement(this.placementAt(x, y));
  };

  Board.prototype.clearPlacements = function () {
    this.placements = [];
    this.cellOwner = new Array(this.cellCount).fill(-1);
    this.coveredCount = 0;
  };

  Board.prototype.isSolved = function () {
    return this.coveredCount === this.cellCount;
  };

  Board.prototype.digitList = function () {
    var out = [];
    for (var i = 0; i < this.cellCount; i++) {
      if (this.digitAt[i] !== null) {
        out.push({ x: i % this.size, y: Math.floor(i / this.size), value: this.digitAt[i] });
      }
    }
    return out;
  };

  SK.Board = Board;
})(typeof globalThis !== 'undefined' ? globalThis : this);
