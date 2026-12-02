'use strict';

require('../js/prng.js');
require('../js/board.js');
require('../js/solver.js');
require('../js/generator.js');

var SK = globalThis.SK;
var SIZES = [5, 6, 7, 8, 9, 10, 11];
var VALUE_POOL = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12];

var levelsPerSize = parseInt(process.env.LEVELS || '15', 10);
var DEEP = process.env.DEEP === '1';

var fail = 0;
var total = 0;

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

console.log('Shikaku self-test (levels/size=' + levelsPerSize + ')');

var t0 = Date.now();

for (var si = 0; si < SIZES.length; si++) {
  var size = SIZES[si];
  var areas = SK.allowedAreas(size);
  for (var a = 0; a < areas.length; a++) {
    assert(VALUE_POOL.indexOf(areas[a]) !== -1, 'size ' + size + ' allowed area ' + areas[a] + ' not in pool');
  }
  console.log('\n== Size ' + size + 'x' + size + ' | allowed areas: ' + areas.join(',') + ' ==');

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
    console.log('  lvl ' + lvl + ': digits=' + puzzle.digits.length + ' gen=' + gtime + 'ms tot=' + el + 'ms' + (ok ? ' OK' : ' (errors above)'));
  }
}

var dt = Date.now() - t0;
console.log('\n--- checked ' + total + ' levels, ' + fail + ' failures, ' + dt + 'ms ---');
process.exit(fail ? 1 : 0);
