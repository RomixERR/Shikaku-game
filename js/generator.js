(function (global) {
  'use strict';
  var SK = global.SK || (global.SK = {});

  // Ordinary levels never use 2/10/11/12: they only appear on the rare
  // extended roll (see Generator). 2 is only possible as a 1x2 or 2x1 domino,
  // where the digit has to sit in a corner, so MAX_DOMINOES caps them.
  var BASE_POOL = [3, 4, 5, 6, 7, 8, 9];
  var RARE_POOL = [2, 10, 11, 12];
  // Master validity set used by callers and tests.
  var VALUE_POOL = BASE_POOL.concat(RARE_POOL);
  var MIN_AREA = 2;
  var DOMINO_AREA = 2;
  var MAX_DOMINOES = 2;
  var RARE_12_CHANCE = 0.3;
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

  // A rectangle can hold its digit when it has a non-corner cell. The single
  // exception is the 1x2 / 2x1 domino (area 2): both of its cells are corners,
  // so there the digit is allowed to sit in a corner.
  function shapeIsLegal(area, w, h) {
    if (w * h !== area) return false;
    return w >= 3 || h >= 3 || area === DOMINO_AREA;
  }

  function hasLegalShape(value, size) {
    var shapes = allDivisorShapes(value, size);
    for (var i = 0; i < shapes.length; i++) {
      if (shapeIsLegal(value, shapes[i].w, shapes[i].h)) return true;
    }
    return false;
  }

  function allowedAreas(size, extended) {
    var pool = extended ? VALUE_POOL : BASE_POOL;
    var out = [];
    for (var i = 0; i < pool.length; i++) {
      if (pool[i] > size * size) continue;
      if (hasLegalShape(pool[i], size)) out.push(pool[i]);
    }
    return out;
  }

  function legalShapes(value, size) {
    return allDivisorShapes(value, size).filter(function (s) {
      return shapeIsLegal(value, s.w, s.h);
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

  function digitCells(rect) {
    var cells = nonCornerCells(rect);
    if (cells.length) return cells;
    if (rect.w * rect.h === DOMINO_AREA) {
      for (var ly = 0; ly < rect.h; ly++) {
        for (var lx = 0; lx < rect.w; lx++) cells.push({ x: rect.x + lx, y: rect.y + ly });
      }
    }
    return cells;
  }

  function buildShapeIndex(size, extended) {
    var areas = allowedAreas(size, extended);
    var byArea = {};
    for (var i = 0; i < areas.length; i++) {
      byArea[areas[i]] = legalShapes(areas[i], size);
    }
    return { areas: areas, byArea: byArea };
  }

  // Guillotine tiling: start from the whole board and recursively cut a
  // rectangle with a full horizontal or vertical line until every piece has an
  // allowed area and a shape that can hold its digit. This always covers the
  // board exactly once (no holes, no overlaps) and produces many small pieces,
  // which is what makes levels varied and hard. A node budget bounds
  // worst-case time, and at most MAX_DOMINOES area-2 pieces are accepted.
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
    this.dominoes = 0;
    this.nodeBudget = TILER_NODE_BUDGET;
    this.nodes = 0;
  }

  TilingGenerator.prototype.leafOk = function (r) {
    var area = r.w * r.h;
    if (area < MIN_AREA || !this.allowed[area]) return false;
    if (area === DOMINO_AREA && this.dominoes >= MAX_DOMINOES) return false;
    return shapeIsLegal(area, r.w, r.h);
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
      if (area === DOMINO_AREA) this.dominoes++;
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
      var savedDominoes = this.dominoes;
      if (this.split(a, depth + 1) && this.split(b, depth + 1)) return true;
      this.placements.length = saved;
      this.dominoes = savedDominoes;
      if (this.nodes > this.nodeBudget) return false;
    }
    return false;
  };

  TilingGenerator.prototype.generate = function () {
    this.placements = [];
    this.dominoes = 0;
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
      var cells = rng.shuffle(digitCells(rect));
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
  // Verify it covers the board exactly once, each rectangle holds exactly one
  // digit equal to its area, that digit respects the corner rule (corners only
  // for area-2 dominoes), and no level uses more than MAX_DOMINOES dominoes.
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
    var dominoes = 0;
    for (var ri = 0; ri < tiling.length; ri++) {
      var rect = tiling[ri];
      var inside = 0, val = 0, lcx = -1, lcy = -1;
      for (var yy = rect.y; yy < rect.y + rect.h; yy++) {
        for (var xx = rect.x; xx < rect.x + rect.w; xx++) {
          var key = yy + ':' + xx;
          if (digitSet[key] !== undefined) {
            inside++; val = digitSet[key]; lcx = xx - rect.x; lcy = yy - rect.y;
          }
        }
      }
      if (inside !== 1 || val !== rect.area) return false;
      var corner = isCorner(rect, lcx, lcy);
      if (rect.area === DOMINO_AREA) {
        dominoes++;
        if (!corner) return false;
      } else if (corner) {
        return false;
      }
    }
    if (dominoes > MAX_DOMINOES) return false;
    return digits.length === tiling.length;
  }

  function Generator() {
    this.cache = new Map();
  }

  // An optional seed (the player's totem) is woven into the seed string, so the
  // same totem always replays the same levels and another totem does not.
  // Without a seed the string is exactly the pre-totem one.
  Generator.prototype.generate = function (size, level, seed) {
    var tag = (seed === null || seed === undefined ? 'shikaku::' : 'shikaku::' + seed + '::') + size + '::' + level;
    var key = tag;
    if (this.cache.has(key)) return this.cache.get(key);

    var base = new SK.Rng(tag);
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
        var puzzle = { size: size, level: level, seed: tag + '::a' + attempt, digits: digits, solution: solution };
        this.cache.set(key, puzzle);
        return puzzle;
      }
    }
    throw new Error('Generation failed for ' + tag);
  };

  SK.Generator = Generator;
  SK.allowedAreas = allowedAreas;
  SK.nonCornerCells = nonCornerCells;
  SK.checkAdjacentDigits = checkAdjacentDigits;
  SK.MAX_DOMINOES = MAX_DOMINOES;
})(typeof globalThis !== 'undefined' ? globalThis : this);
