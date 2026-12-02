'use strict';

require('../js/prng.js');
require('../js/board.js');
require('../js/solver.js');
require('../js/generator.js');

var SK = globalThis.SK;
var SIZES = [5, 6, 7, 8, 9, 10, 11];
var VALUE_POOL = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
var RARE_AREAS = [2, 10, 11, 12];

var levelsPerSize = parseInt(process.env.LEVELS || '15', 10);
var DEEP = process.env.DEEP === '1';

var fail = 0;
var total = 0;
var hist = {};
var levelsWithTwo = 0;
var maxTwos = 0;

function assert(cond, msg) {
  if (!cond) { console.error('  FAIL:', msg); fail++; return false; }
  return true;
}

function adjBad(digits) {
  var set = {};
  digits.forEach(function (d) { set[d.y + ':' + d.x] = true; });
  for (var i = 0; i < digits.length; i++) {
    var d = digits[i];
    if (set[(d.y + 1) + ':' + d.x] || set[(d.y - 1) + ':' + d.x] ||
        set[d.y + ':' + (d.x + 1)] || set[d.y + ':' + (d.x - 1)]) return true;
  }
  return false;
}

function distinctCells(digits) {
  var s = {};
  for (var i = 0; i < digits.length; i++) {
    var k = digits[i].y + ':' + digits[i].x;
    if (s[k]) return false;
    s[k] = true;
  }
  return true;
}

function verifySolutionOnBoard(size, digits, sol) {
  var board = new SK.Board(size, digits);
  var sum = 0;
  for (var i = 0; i < sol.length; i++) {
    var p = board.place(sol[i]);
    if (!p) return { ok: false, why: 'placement-rejected ' + JSON.stringify(sol[i]) };
    sum += p.value;
  }
  if (!board.isSolved()) return { ok: false, why: 'not-fully-covered' };
  var digitSum = digits.reduce(function (a, d) { return a + d.value; }, 0);
  if (sum !== digitSum) return { ok: false, why: 'sum-mismatch ' + sum + '!=' + digitSum };
  return { ok: true };
}

function rectForDigit(digit, sol) {
  for (var i = 0; i < sol.length; i++) {
    var r = sol[i];
    if (digit.x >= r.x && digit.x < r.x + r.w && digit.y >= r.y && digit.y < r.y + r.h) return r;
  }
  return null;
}

// The corner rule: a digit may not sit in a corner of its rectangle, except on
// a 1x2 / 2x1 domino (area 2), where both cells are corners.
function cornerRuleError(digits, sol) {
  for (var i = 0; i < digits.length; i++) {
    var d = digits[i];
    var r = rectForDigit(d, sol);
    if (!r) return 'digit outside every solution rect ' + JSON.stringify(d);
    if (r.w * r.h !== d.value) return 'digit value != rect area ' + JSON.stringify(d);
    var lx = d.x - r.x, ly = d.y - r.y;
    var corner = (lx === 0 || lx === r.w - 1) && (ly === 0 || ly === r.h - 1);
    var domino = r.w * r.h === 2;
    if (domino !== corner) return 'corner-rule ' + JSON.stringify(d) + ' rect ' + JSON.stringify(r);
  }
  return null;
}

function countValue(digits, value) {
  var n = 0;
  for (var i = 0; i < digits.length; i++) if (digits[i].value === value) n++;
  return n;
}

console.log('Shikaku self-test (levels/size=' + levelsPerSize + ')');

var t0 = Date.now();

for (var si = 0; si < SIZES.length; si++) {
  var size = SIZES[si];
  var areas = SK.allowedAreas(size, false);
  var extAreas = SK.allowedAreas(size, true);
  for (var a = 0; a < areas.length; a++) {
    assert(VALUE_POOL.indexOf(areas[a]) !== -1, 'size ' + size + ' allowed area ' + areas[a] + ' not in pool');
    assert(RARE_AREAS.indexOf(areas[a]) === -1, 'size ' + size + ' base set contains rare-only area ' + areas[a]);
    assert(extAreas.indexOf(areas[a]) !== -1, 'size ' + size + ' base area ' + areas[a] + ' missing from extended set');
  }
  assert(extAreas.indexOf(2) !== -1, 'size ' + size + ' extended set lacks area 2');
  console.log('\n== Size ' + size + 'x' + size + ' | base areas: ' + areas.join(',') + ' | extended: ' + extAreas.join(',') + ' ==');

  var gen = new SK.Generator();
  var gen2 = new SK.Generator();

  for (var lvl = 1; lvl <= levelsPerSize; lvl++) {
    total++;
    var lt0 = Date.now();
    var puzzle = gen.generate(size, lvl);
    var gtime = Date.now() - lt0;
    var ok = true;

    assert(puzzle.size === size && puzzle.level === lvl, 'size ' + size + ' lvl ' + lvl + ' meta');

    assert(puzzle.digits.length > 0, 'size ' + size + ' lvl ' + lvl + ' has digits');

    for (var d = 0; d < puzzle.digits.length; d++) {
      var digit = puzzle.digits[d];
      if (VALUE_POOL.indexOf(digit.value) === -1) { console.error('  FAIL bad value', digit.value); fail++; ok = false; }
      if (digit.value > size * size) { console.error('  FAIL value too big', digit.value); fail++; ok = false; }
      if (digit.x < 0 || digit.y < 0 || digit.x >= size || digit.y >= size) { console.error('  FAIL oob digit', digit); fail++; ok = false; }
    }

    if (!distinctCells(puzzle.digits)) { console.error('  FAIL duplicate digit cells'); fail++; ok = false; }
    if (adjBad(puzzle.digits)) { console.error('  FAIL adjacent digits'); fail++; ok = false; }

    var cornerErr = cornerRuleError(puzzle.digits, puzzle.solution);
    if (cornerErr) { console.error('  FAIL', cornerErr, 'size', size, 'lvl', lvl); fail++; ok = false; }

    var twos = countValue(puzzle.digits, 2);
    if (twos > SK.MAX_DOMINOES) { console.error('  FAIL too many twos', twos, 'size', size, 'lvl', lvl); fail++; ok = false; }
    if (twos > 0) { levelsWithTwo++; if (twos > maxTwos) maxTwos = twos; }
    for (var hv = 0; hv < puzzle.digits.length; hv++) {
      var dv = puzzle.digits[hv].value;
      hist[dv] = (hist[dv] || 0) + 1;
    }

    var boardTest = verifySolutionOnBoard(size, puzzle.digits, puzzle.solution);
    if (!boardTest.ok) { console.error('  FAIL constructed-solution-invalid', boardTest.why, 'size', size, 'lvl', lvl); fail++; ok = false; }

    if (DEEP || size <= 8) {
      var solver = new SK.Solver(size, puzzle.digits);
      var sol = solver.solve();
      if (solver.exhausted) { console.error('  FAIL solver-exhausted size', size, 'lvl', lvl); fail++; ok = false; }
      if (!sol) { console.error('  FAIL solver-no-solution size', size, 'lvl', lvl); fail++; ok = false; }
      else {
        var independent = verifySolutionOnBoard(size, puzzle.digits, sol);
        if (!independent.ok) { console.error('  FAIL independent-solution', independent.why, 'size', size, 'lvl', lvl); fail++; ok = false; }
      }
    }

    var again = gen2.generate(size, lvl);
    if (JSON.stringify(again.digits) !== JSON.stringify(puzzle.digits)) {
      console.error('  FAIL non-deterministic size', size, 'lvl', lvl); fail++; ok = false;
    }

    var el = Date.now() - lt0;
    console.log('  lvl ' + lvl + ': digits=' + puzzle.digits.length + (twos ? ' two=' + twos : '') +
      ' gen=' + gtime + 'ms tot=' + el + 'ms' + (ok ? ' OK' : ' (errors above)'));
  }
}

var dt = Date.now() - t0;
var histKeys = Object.keys(hist).map(Number).sort(function (a, b) { return a - b; });
var histLine = histKeys.map(function (k) { return k + ':' + hist[k]; }).join(' ');
console.log('\nvalue histogram: ' + histLine);
console.log('levels with a 2: ' + levelsWithTwo + '/' + total + ' (' +
  Math.round(levelsWithTwo / total * 100) + '%), max twos on one level: ' + maxTwos +
  ' (cap ' + SK.MAX_DOMINOES + ')');
if (total >= 30) {
  assert(levelsWithTwo > 0, 'no level produced a 2, the rare pool is unreachable');
  assert(hist[10] || hist[11] || hist[12], 'no extended large value produced');
}
console.log('--- checked ' + total + ' levels, ' + fail + ' failures, ' + dt + 'ms ---');
process.exit(fail ? 1 : 0);
