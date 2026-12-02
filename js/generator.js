(function (global) {
  'use strict';
  var SK = global.SK || (global.SK = {});

  // Common areas. 12 is only ever used on a rare extended roll (see Generator).
  var BASE_POOL = [3, 4, 5, 6, 7, 8, 9];
  var RARE_POOL = [12];
  // Master validity set used by callers and tests. 2 (no non-corner shape) and
  // 10 (over-simplifies levels) are intentionally excluded.
  var VALUE_POOL = BASE_POOL.concat(RARE_POOL);
  var MIN_AREA = 3;
  var RARE_12_CHANCE = 0.2;
  var TILER_NODE_BUDGET = 40000;
  var DIGIT_NODE_BUDGET = 40000;

  function allDivisorShapes(value, size) {
    var out = [];
    for (var w = 1; w <= size; w++) {
      if (value % w !== 0) continue;
      var h = value / w;
      if (h >= 1 && h <= size) out.push({ w: w, h: h });
    }
    return out;
  }

  function hasNonCornerShape(value, size) {
    var shapes = allDivisorShapes(value, size);
    for (var i = 0; i < shapes.length; i++) {
      if (shapes[i].w >= 3 || shapes[i].h >= 3) return true;
    }
    return false;
  }

  function allowedAreas(size, extended) {
    var pool = extended ? VALUE_POOL : BASE_POOL;
    var out = [];
    for (var i = 0; i < pool.length; i++) {
      if (pool[i] > size * size) continue;
      if (hasNonCornerShape(pool[i], size)) out.push(pool[i]);
    }
    return out;
  }

  function nonCornerShapes(value, size) {
    return allDivisorShapes(value, size).filter(function (s) {
      return s.w >= 3 || s.h >= 3;
    });
  }

  function isCorner(rect, lx, ly) {
    return (lx === 0 || lx === rect.w - 1) && (ly === 0 || ly === rect.h - 1);
  }

  function nonCornerCells(rect) {
    var cells = [];
    for (var ly = 0; ly < rect.h; ly++) {
      for (var lx = 0; lx < rect.w; lx++) {
        if (!isCorner(rect, lx, ly)) cells.push({ x: rect.x + lx, y: rect.y + ly });
      }
    }
    return cells;
  }

  function buildShapeIndex(size, extended) {
    var areas = allowedAreas(size, extended);
    var byArea = {};
    for (var i = 0; i < areas.length; i++) {
      byArea[areas[i]] = nonCornerShapes(areas[i], size);
    }
    return { areas: areas, byArea: byArea };
  }

  // Guillotine tiling: start from the whole board and recursively cut a
  // rectangle with a full horizontal or vertical line until every piece has an
  // allowed area and a non-corner shape. This always covers the board exactly
  // once (no holes, no overlaps) and produces many small pieces, which is what
  // makes levels varied and hard. A node budget bounds worst-case time.
  function TilingGenerator(size, rng, extended) {
    this.size = size;
    this.rng = rng;
    this.idx = buildShapeIndex(size, extended);
    this.allowed = {};
    var maxArea = 0;
    for (var i = 0; i < this.idx.areas.length; i++) {
      this.allowed[this.idx.areas[i]] = true;
      if (this.idx.areas[i] > maxArea) maxArea = this.idx.areas[i];
    }
    this.maxArea = maxArea;
    this.placements = [];
    this.nodeBudget = TILER_NODE_BUDGET;
    this.nodes = 0;
  }

  TilingGenerator.prototype.leafOk = function (r) {
    var area = r.w * r.h;
    return area >= MIN_AREA && this.allowed[area] && (r.w >= 3 || r.h >= 3);
  };

  TilingGenerator.prototype.split = function (r, depth) {
    this.nodes++;
    if (this.nodes > this.nodeBudget) return false;
    if (depth > 240) return false;

    var area = r.w * r.h;
    if (area < MIN_AREA) return false;
    if (this.leafOk(r)) {
      r.area = area;
      this.placements.push(r);
      return true;
    }

    var N = this.size;
    var cuts = [];
    for (var x = 1; x < r.w; x++) cuts.push('x' + x);
    for (var y = 1; y < r.h; y++) cuts.push('y' + y);
    var order = this.rng.shuffle(cuts);

    for (var i = 0; i < order.length; i++) {
      var token = order[i];
      var c = parseInt(token.slice(1), 10);
      var a, b;
      if (token.charAt(0) === 'x') {
        a = { x: r.x, y: r.y, w: c, h: r.h };
        b = { x: r.x + c, y: r.y, w: r.w - c, h: r.h };
      } else {
        a = { x: r.x, y: r.y, w: r.w, h: c };
        b = { x: r.x, y: r.y + c, w: r.w, h: r.h - c };
      }
      if (a.w * a.h < MIN_AREA || b.w * b.h < MIN_AREA) continue;
      var saved = this.placements.length;
      if (this.split(a, depth + 1) && this.split(b, depth + 1)) return true;
      this.placements.length = saved;
      if (this.nodes > this.nodeBudget) return false;
    }
    return false;
  };

  TilingGenerator.prototype.generate = function () {
    this.placements = [];
    this.nodes = 0;
    return this.split({ x: 0, y: 0, w: this.size, h: this.size }, 0)
      ? this.placements.slice()
      : null;
  };

  function assignDigits(size, placements, rng) {
    var digitGrid = new Array(size * size).fill(0);
    var order = rng.shuffle(placements);
    var assigned = [];
    var budget = DIGIT_NODE_BUDGET;
    var nodes = 0;

    function adjacent(x, y) {
      var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (var k = 0; k < dirs.length; k++) {
        var nx = x + dirs[k][0], ny = y + dirs[k][1];
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        if (digitGrid[ny * size + nx]) return true;
      }
      return false;
    }

    function rec(pos) {
      if (pos === order.length) return true;
      nodes++;
      if (nodes > budget) return false;
      var rect = order[pos];
      var cells = rng.shuffle(nonCornerCells(rect));
      for (var c = 0; c < cells.length; c++) {
        var cell = cells[c];
        if (adjacent(cell.x, cell.y)) continue;
        digitGrid[cell.y * size + cell.x] = rect.area;
        assigned.push({ x: cell.x, y: cell.y, value: rect.area });
        if (rec(pos + 1)) return true;
        assigned.pop();
        digitGrid[cell.y * size + cell.x] = 0;
        if (nodes > budget) return false;
      }
      return false;
    }

    return rec(0) ? assigned : null;
  }

  function checkAdjacentDigits(digits) {
    var set = {};
    for (var i = 0; i < digits.length; i++) set[digits[i].y + ':' + digits[i].x] = true;
    for (var j = 0; j < digits.length; j++) {
      var d = digits[j];
      if (set[(d.y + 1) + ':' + d.x]) return false;
      if (set[(d.y - 1) + ':' + d.x]) return false;
      if (set[d.y + ':' + (d.x + 1)]) return false;
      if (set[d.y + ':' + (d.x - 1)]) return false;
    }
    return true;
  }

  // Fast proof of passability: the generated tiling is itself a winning layout.
  // Verify it covers the board exactly once and each rectangle holds exactly one
  // digit equal to its area.
  function verifyConstructedSolution(size, tiling, digits) {
    var cover = new Uint8Array(size * size);
    for (var i = 0; i < tiling.length; i++) {
      var r = tiling[i];
      if (r.x < 0 || r.y < 0 || r.x + r.w > size || r.y + r.h > size) return false;
      if (r.w * r.h !== r.area) return false;
      for (var y = r.y; y < r.y + r.h; y++) {
        for (var x = r.x; x < r.x + r.w; x++) {
          var idx = y * size + x;
          if (cover[idx]) return false;
          cover[idx] = 1;
        }
      }
    }
    for (var c = 0; c < cover.length; c++) if (!cover[c]) return false;

    var digitSet = {};
    for (var d = 0; d < digits.length; d++) {
      var cell = digits[d];
      var k = cell.y + ':' + cell.x;
      if (digitSet[k]) return false;
      digitSet[k] = cell.value;
    }
    for (var ri = 0; ri < tiling.length; ri++) {
      var rect = tiling[ri];
      var inside = 0, val = 0;
      for (var yy = rect.y; yy < rect.y + rect.h; yy++) {
        for (var xx = rect.x; xx < rect.x + rect.w; xx++) {
          var key = yy + ':' + xx;
          if (digitSet[key] !== undefined) { inside++; val = digitSet[key]; }
        }
      }
      if (inside !== 1 || val !== rect.area) return false;
    }
    return digits.length === tiling.length;
  }

  function Generator() {
    this.cache = new Map();
  }

  Generator.prototype.generate = function (size, level) {
    var key = size + ':' + level;
    if (this.cache.has(key)) return this.cache.get(key);

    var base = new SK.Rng('shikaku::' + size + '::' + level);
    var roll = base.child('ext');
    var extended = roll.float() < RARE_12_CHANCE;
    var maxAttempts = 80;
    for (var attempt = 0; attempt < maxAttempts; attempt++) {
      var rng = base.child('a' + attempt);
      var gen = new TilingGenerator(size, rng, extended);
      var tiling = gen.generate();
      if (!tiling) continue;

      var digits = assignDigits(size, tiling, rng);
      if (!digits) continue;
      if (!checkAdjacentDigits(digits)) continue;
      if (digits.length !== tiling.length) continue;

      if (verifyConstructedSolution(size, tiling, digits)) {
        var solution = tiling.map(function (r) { return { x: r.x, y: r.y, w: r.w, h: r.h }; });
        var puzzle = { size: size, level: level, seed: 'shikaku::' + size + '::' + level + '::a' + attempt, digits: digits, solution: solution };
        this.cache.set(key, puzzle);
        return puzzle;
      }
    }
    throw new Error('Generation failed for size ' + size + ' level ' + level);
  };

  SK.Generator = Generator;
  SK.allowedAreas = allowedAreas;
  SK.nonCornerCells = nonCornerCells;
  SK.checkAdjacentDigits = checkAdjacentDigits;
})(typeof globalThis !== 'undefined' ? globalThis : this);
