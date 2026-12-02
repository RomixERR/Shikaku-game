(function (global) {
  'use strict';
  var SK = global.SK || (global.SK = {});

  var VALUE_POOL = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12];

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

  function allowedAreas(size) {
    var out = [];
    for (var i = 0; i < VALUE_POOL.length; i++) {
      if (VALUE_POOL[i] > size * size) continue;
      if (hasNonCornerShape(VALUE_POOL[i], size)) out.push(VALUE_POOL[i]);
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

  function buildShapeIndex(size) {
    var areas = allowedAreas(size);
    var byArea = {};
    for (var i = 0; i < areas.length; i++) {
      byArea[areas[i]] = nonCornerShapes(areas[i], size);
    }
    return { areas: areas, byArea: byArea };
  }

  function TilingGenerator(size, rng) {
    this.size = size;
    this.rng = rng;
    this.idx = buildShapeIndex(size);
    this.occ = new Uint8Array(size * size);
    this.placements = [];
    this.nodeBudget = 250000;
    this.nodes = 0;
  }

  TilingGenerator.prototype.firstEmpty = function () {
    for (var i = 0; i < this.occ.length; i++) if (!this.occ[i]) return i;
    return -1;
  };

  TilingGenerator.prototype.rectFree = function (x, y, w, h) {
    var N = this.size;
    if (x < 0 || y < 0 || x + w > N || y + h > N) return false;
    for (var yy = y; yy < y + h; yy++) {
      for (var xx = x; xx < x + w; xx++) {
        if (this.occ[yy * N + xx]) return false;
      }
    }
    return true;
  };

  TilingGenerator.prototype.mark = function (x, y, w, h, v) {
    var N = this.size;
    for (var yy = y; yy < y + h; yy++) {
      for (var xx = x; xx < x + w; xx++) this.occ[yy * N + xx] = v;
    }
  };

  // Prune: no empty connected region may have fewer than 3 cells (smallest tile area).
  TilingGenerator.prototype.noSmallHole = function () {
    var N = this.size;
    var visited = new Uint8Array(N * N);
    var stack = [];
    for (var start = 0; start < this.occ.length; start++) {
      if (this.occ[start] || visited[start]) continue;
      var count = 0;
      stack.length = 0;
      stack.push(start);
      visited[start] = 1;
      while (stack.length) {
        var cur = stack.pop();
        count++;
        var cx = cur % N, cy = (cur - cx) / N;
        if (cx + 1 < N && !this.occ[cur + 1] && !visited[cur + 1]) { visited[cur + 1] = 1; stack.push(cur + 1); }
        if (cx - 1 >= 0 && !this.occ[cur - 1] && !visited[cur - 1]) { visited[cur - 1] = 1; stack.push(cur - 1); }
        if (cy + 1 < N && !this.occ[cur + N] && !visited[cur + N]) { visited[cur + N] = 1; stack.push(cur + N); }
        if (cy - 1 >= 0 && !this.occ[cur - N] && !visited[cur - N]) { visited[cur - N] = 1; stack.push(cur - N); }
      }
      if (count < 3) return false;
    }
    return true;
  };

  TilingGenerator.prototype.candidatesForCell = function (cx, cy) {
    var N = this.size;
    var out = [];
    var areas = this.idx.areas;
    for (var ai = 0; ai < areas.length; ai++) {
      var area = areas[ai];
      var shapes = this.idx.byArea[area];
      for (var si = 0; si < shapes.length; si++) {
        var w = shapes[si].w, h = shapes[si].h;
        var xLo = Math.max(0, cx - w + 1), xHi = Math.min(cx, N - w);
        var yLo = Math.max(0, cy - h + 1), yHi = Math.min(cy, N - h);
        for (var y = yLo; y <= yHi; y++) {
          for (var x = xLo; x <= xHi; x++) {
            if (this.rectFree(x, y, w, h)) out.push({ x: x, y: y, w: w, h: h, area: area });
          }
        }
      }
    }
    out = this.rng.shuffle(out);
    out.sort(function (a, b) { return b.area - a.area; });
    return out;
  };

  TilingGenerator.prototype.fill = function () {
    var cell = this.firstEmpty();
    if (cell === -1) return true;

    this.nodes++;
    if (this.nodes > this.nodeBudget) return false;

    var cx = cell % this.size, cy = Math.floor(cell / this.size);
    var cands = this.candidatesForCell(cx, cy);

    for (var i = 0; i < cands.length; i++) {
      var r = cands[i];
      this.mark(r.x, r.y, r.w, r.h, 1);
      this.placements.push(r);
      if (this.fill()) return true;
      this.placements.pop();
      this.mark(r.x, r.y, r.w, r.h, 0);
      if (this.nodes > this.nodeBudget) return false;
    }
    return false;
  };

  TilingGenerator.prototype.generate = function () {
    this.occ.fill(0);
    this.placements = [];
    this.nodes = 0;
    return this.fill() ? this.placements.slice() : null;
  };

  function assignDigits(size, placements, rng) {
    var digitGrid = new Array(size * size).fill(0);
    var order = rng.shuffle(placements);
    var assigned = [];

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
    var maxAttempts = 80;
    for (var attempt = 0; attempt < maxAttempts; attempt++) {
      var rng = base.child('a' + attempt);
      var gen = new TilingGenerator(size, rng);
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
