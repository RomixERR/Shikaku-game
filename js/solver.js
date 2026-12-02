(function (global) {
  'use strict';
  var SK = global.SK || (global.SK = {});

  function divisorShapes(value, size) {
    var out = [];
    for (var w = 1; w <= size; w++) {
      if (value % w !== 0) continue;
      var h = value / w;
      if (h >= 1 && h <= size) out.push({ w: w, h: h });
    }
    return out;
  }

  function buildContext(size, digits) {
    var N = size;
    var digitGrid = new Array(N * N).fill(-1);
    var digitCells = [];
    for (var i = 0; i < digits.length; i++) {
      var d = digits[i];
      var idx = d.y * N + d.x;
      digitGrid[idx] = d.value;
      digitCells.push({ x: d.x, y: d.y, value: d.value, idx: idx });
    }
    digitCells.sort(function (a, b) { return a.value - b.value; });
    var shapes = {};
    for (var j = 0; j < digitCells.length; j++) {
      shapes[digitCells[j].value] = divisorShapes(digitCells[j].value, N);
    }
    var fullMask = (BigInt(1) << BigInt(N * N)) - BigInt(1);
    return { N: N, digitGrid: digitGrid, digitCells: digitCells, shapes: shapes, fullMask: fullMask };
  }

  function rectHasOnlyDigit(ctx, x, y, w, h, allowIdx) {
    var N = ctx.N;
    for (var yy = y; yy < y + h; yy++) {
      for (var xx = x; xx < x + w; xx++) {
        var idx = yy * N + xx;
        if (ctx.digitGrid[idx] !== -1 && idx !== allowIdx) return false;
      }
    }
    return true;
  }

  function rectCellsFree(occ, x, y, w, h, N) {
    for (var yy = y; yy < y + h; yy++) {
      for (var xx = x; xx < x + w; xx++) {
        if ((occ >> BigInt(yy * N + xx)) & BigInt(1)) return false;
      }
    }
    return true;
  }

  function setBits(occ, x, y, w, h, N) {
    var o = occ;
    for (var yy = y; yy < y + h; yy++) {
      for (var xx = x; xx < x + w; xx++) o |= BigInt(1) << BigInt(yy * N + xx);
    }
    return o;
  }

  function firstEmpty(occ, cellCount) {
    for (var i = 0; i < cellCount; i++) {
      if (!((occ >> BigInt(i)) & BigInt(1))) return i;
    }
    return -1;
  }

  function Solver(size, digits) {
    this.ctx = buildContext(size, digits);
    this.nodeBudget = 500000;
  }

  // Single memoized DFS. Returns array of placements on success, null if unsolvable
  // (or null with this.exhausted=true if the node budget was hit).
  Solver.prototype.solve = function () {
    var ctx = this.ctx;
    var N = ctx.N;
    var memo = new Set();
    var path = [];
    var nodes = 0;
    this.exhausted = false;

    var self = this;
    function dfs(occ) {
      if (occ === ctx.fullMask) return true;
      if (++nodes > self.nodeBudget) { self.exhausted = true; return false; }
      if (memo.has(occ)) return false;

      var cell = firstEmpty(occ, N * N);
      var ex = cell % N, ey = Math.floor(cell / N);

      var cand = [];
      for (var di = 0; di < ctx.digitCells.length; di++) {
        var d = ctx.digitCells[di];
        var shapes = ctx.shapes[d.value];
        for (var si = 0; si < shapes.length; si++) {
          var w = shapes[si].w, h = shapes[si].h;
          var xLo = Math.max(0, Math.max(ex, d.x) - w + 1);
          var xHi = Math.min(Math.min(ex, d.x), N - w);
          var yLo = Math.max(0, Math.max(ey, d.y) - h + 1);
          var yHi = Math.min(Math.min(ey, d.y), N - h);
          for (var y = yLo; y <= yHi; y++) {
            for (var x = xLo; x <= xHi; x++) {
              if (!rectCellsFree(occ, x, y, w, h, N)) continue;
              if (!rectHasOnlyDigit(ctx, x, y, w, h, d.idx)) continue;
              cand.push({ di: di, d: d, w: w, h: h, x: x, y: y });
            }
          }
        }
      }

      if (cand.length === 0) { memo.add(occ); return false; }

      var perDigit = {};
      for (var ci = 0; ci < cand.length; ci++) perDigit[cand[ci].di] = (perDigit[cand[ci].di] || 0) + 1;
      cand.sort(function (a, b) { return perDigit[a.di] - perDigit[b.di]; });

      for (var k = 0; k < cand.length; k++) {
        var c = cand[k];
        path.push({ x: c.x, y: c.y, w: c.w, h: c.h });
        if (dfs(setBits(occ, c.x, c.y, c.w, c.h, N))) return true;
        path.pop();
        if (self.exhausted) return false;
      }
      memo.add(occ);
      return false;
    }

    return dfs(BigInt(0)) ? path : null;
  };

  Solver.prototype.isSolvable = function () {
    return this.solve() !== null && !this.exhausted;
  };

  Solver.prototype.solveSolution = function () {
    return this.solve();
  };

  function isSolvable(size, digits) {
    return new Solver(size, digits).isSolvable();
  }

  SK.Solver = Solver;
  SK.isSolvable = isSolvable;
  SK.divisorShapes = divisorShapes;
})(typeof globalThis !== 'undefined' ? globalThis : this);
