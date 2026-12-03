'use strict';

require('../js/prng.js');
require('../js/board.js');
require('../js/solver.js');
require('../js/generator.js');
require('../js/game.js');

var SK = globalThis.SK;
var SIZES = [5, 6, 7, 8, 9, 10, 11];
var VALUE_POOL = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
var RARE_AREAS = [10, 11, 12]; // 2 moved into the base pool
var TOTEMS = SK.TOTEMS;

var levelsPerSize = parseInt(process.env.LEVELS || '15', 10);
var DEEP = process.env.DEEP === '1';

var fail = 0;
var total = 0;
var hist = {};
var levelsWithTwo = 0;
var maxTwos = 0;
var regeneratedLevels = 0;
var stillDominantLevels = 0;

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

// Largest share of one digit value among all digits on the board.
function dominantShare(digits) {
  var counts = {}, best = 0;
  for (var i = 0; i < digits.length; i++) {
    var v = digits[i].value;
    counts[v] = (counts[v] || 0) + 1;
    if (counts[v] > best) best = counts[v];
  }
  return best / digits.length;
}

// Number of regenerations baked into a seeded puzzle seed string:
// 'shikaku::<seed + regen>::<size>::<level>::<attempt>'. Returns -1 on a
// format mismatch.
function regenOf(seedString, baseSeed, size, level) {
  var m = /^shikaku::(\d+)::(\d+)::(\d+)::a\d+$/.exec(seedString);
  if (!m) return -1;
  if (Number(m[2]) !== size || Number(m[3]) !== level) return -1;
  return Number(m[1]) - baseSeed;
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
  assert(areas.indexOf(2) !== -1, 'size ' + size + ' base set lacks area 2');
  assert(areas.indexOf(size) === -1, 'size ' + size + ' base set contains its own size value');
  assert(extAreas.indexOf(size) === -1, 'size ' + size + ' extended set contains its own size value');
  console.log('\n== Size ' + size + 'x' + size + ' | base areas: ' + areas.join(',') + ' | extended: ' + extAreas.join(',') + ' ==');

  var gen = new SK.Generator();
  var gen2 = new SK.Generator();

  for (var lvl = 1; lvl <= levelsPerSize; lvl++) {
    total++;
    var totem = TOTEMS[(lvl - 1) % TOTEMS.length];
    var lt0 = Date.now();
    var puzzle = gen.generate(size, lvl, totem.seed);
    var gtime = Date.now() - lt0;
    var ok = true;

    assert(puzzle.size === size && puzzle.level === lvl, 'size ' + size + ' lvl ' + lvl + ' meta');

    assert(puzzle.digits.length > 0, 'size ' + size + ' lvl ' + lvl + ' has digits');

    for (var d = 0; d < puzzle.digits.length; d++) {
      var digit = puzzle.digits[d];
      if (VALUE_POOL.indexOf(digit.value) === -1) { console.error('  FAIL bad value', digit.value); fail++; ok = false; }
      if (digit.value === size) { console.error('  FAIL digit equals board size', digit); fail++; ok = false; }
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

    var again = gen2.generate(size, lvl, totem.seed);
    if (JSON.stringify(again.digits) !== JSON.stringify(puzzle.digits)) {
      console.error('  FAIL non-deterministic size', size, 'lvl', lvl); fail++; ok = false;
    }
    var regen = regenOf(puzzle.seed, totem.seed, size, lvl);
    if (regen < 0) {
      console.error('  FAIL seed string', puzzle.seed, 'size', size, 'lvl', lvl); fail++; ok = false;
    } else {
      assert(regen <= SK.MAX_REGENERATIONS, 'size ' + size + ' lvl ' + lvl + ' regeneration out of range: ' + puzzle.seed);
      if (regen > 0) regeneratedLevels++;
    }
    var share = dominantShare(puzzle.digits);
    if (share > 0.5) {
      stillDominantLevels++;
      assert(regen === SK.MAX_REGENERATIONS, 'size ' + size + ' lvl ' + lvl +
        ' dominant field kept without exhausting regens (share ' + share.toFixed(2) + ', regen=' + regen + ')');
    }

    var el = Date.now() - lt0;
    console.log('  lvl ' + lvl + ' ' + totem.emoji + ' seed=' + totem.seed + ': digits=' + puzzle.digits.length +
      (twos ? ' two=' + twos : '') + ' gen=' + gtime + 'ms tot=' + el + 'ms' + (ok ? ' OK' : ' (errors above)'));
  }
}

console.log('\n== Totems and seeds ==');
assert(TOTEMS.length === 5, 'expected 5 totems, got ' + TOTEMS.length);
var seenIds = {}, seenSeeds = {};
for (var ti = 0; ti < TOTEMS.length; ti++) {
  var entry = TOTEMS[ti];
  assert(!seenIds[entry.id], 'duplicate totem id ' + entry.id);
  assert(!seenSeeds[entry.seed], 'duplicate totem seed ' + entry.seed);
  seenIds[entry.id] = true; seenSeeds[entry.seed] = true;
  assert(SK.totemById(entry.id) === entry, 'totemById cannot find ' + entry.id);
}
assert(SK.totemById('nope') === null, 'totemById accepted an unknown id');

var seedSignatures = {};
for (var si2 = 0; si2 < TOTEMS.length; si2++) {
  var totemSeed = TOTEMS[si2].seed;
  var tp = new SK.Generator().generate(7, 4, totemSeed);
  var tpAgain = new SK.Generator().generate(7, 4, totemSeed);
  if (JSON.stringify(tp.digits) !== JSON.stringify(tpAgain.digits)) {
    console.error('  FAIL seed replay differs', totemSeed); fail++;
  }
  if (adjBad(tp.digits) || !distinctCells(tp.digits)) {
    console.error('  FAIL seed level cells', totemSeed); fail++;
  }
  var seedCornerErr = cornerRuleError(tp.digits, tp.solution);
  if (seedCornerErr) { console.error('  FAIL', seedCornerErr, 'seed', totemSeed); fail++; }
  if (countValue(tp.digits, 2) > SK.MAX_DOMINOES) { console.error('  FAIL seed twos cap', totemSeed); fail++; }
  if (!verifySolutionOnBoard(7, tp.digits, tp.solution).ok) {
    console.error('  FAIL seed solution on board', totemSeed); fail++;
  }
  var sig = JSON.stringify(tp.digits);
  seedSignatures[sig] = (seedSignatures[sig] || 0) + 1;
  console.log('  ' + TOTEMS[si2].emoji + ' ' + TOTEMS[si2].id + ' seed=' + totemSeed +
    ' digits=' + tp.digits.length + ' key=' + tp.seed);
}
var distinctSeeds = Object.keys(seedSignatures).length;
assert(distinctSeeds >= 3, 'totem seeds give too few different levels: ' + distinctSeeds + '/' + TOTEMS.length);
console.log('  distinct levels across totem seeds: ' + distinctSeeds + '/' + TOTEMS.length);

var seedless = new SK.Generator().generate(7, 4);
assert(seedless.seed.indexOf('shikaku::7::4::') === 0,
  'seedless generation lost its pre-totem seed string: ' + seedless.seed);

// Storage rules for the totem, on a stand-in localStorage since Node has none.
console.log('\n== Totem storage ==');
var hadLocalStorage = 'localStorage' in globalThis;
var fakeStorage = {};
globalThis.localStorage = {
  getItem: function (k) { return Object.prototype.hasOwnProperty.call(fakeStorage, k) ? fakeStorage[k] : null; },
  setItem: function (k, v) { fakeStorage[k] = String(v); },
  removeItem: function (k) { delete fakeStorage[k]; }
};
var STORE_KEY = 'shikaku.v1';

var store = new SK.GameStore();
assert(store.totem === null, 'a fresh store already has a totem');
assert(store.seedValue() === null, 'a fresh store already has a seed');
assert(store.setTotem('nope') === null, 'the store accepted an unknown totem id');
assert(store.totem === null, 'an unknown totem id was stored anyway');
var chosen = store.setTotem('angel');
assert(chosen && chosen.seed === 777, 'setTotem did not return the angel totem');
assert(store.seedValue() === 777, 'seedValue is not the angel seed');
var saved = fakeStorage[STORE_KEY];
assert(typeof saved === 'string' && saved.indexOf('angel') !== -1, 'the totem id never reached storage');
assert(typeof saved === 'string' && saved.indexOf('777') === -1, 'the seed itself leaked into storage');

var reloaded = new SK.GameStore();
assert(reloaded.totem === 'angel', 'the totem did not survive a reload');
assert(reloaded.seedValue() === 777, 'the seed did not survive a reload');

fakeStorage[STORE_KEY] = JSON.stringify({ progress: { 7: 3 }, settings: { allowRemove: false }, totem: 'goblin' });
var damaged = new SK.GameStore();
assert(damaged.totem === null, 'an unknown stored totem was kept');
assert(damaged.completed(7) === 3, 'progress next to a bad totem was lost');
assert(damaged.settings.allowRemove === false, 'settings next to a bad totem were lost');

fakeStorage[STORE_KEY] = JSON.stringify({ progress: { 7: 2 }, settings: { allowRemove: true } });
var legacy = new SK.GameStore();
assert(legacy.totem === null, 'a pre-totem save invented a totem');
assert(legacy.completed(7) === 2, 'a pre-totem save lost its progress');

var game = new SK.Game();
assert(game.needsTotem(), 'a game without a stored totem does not ask for one');
assert(game.startCurrentLevel() === null, 'a level was generated before any totem');
assert(game.puzzle === null, 'a puzzle exists before any totem');
var totemEvents = 0;
game.on('totem:chosen', function () { totemEvents++; });
assert(game.setTotem('dice') !== null, 'the game refused the dice totem');
assert(totemEvents === 1, 'totem:chosen fired ' + totemEvents + ' times');
assert(!game.needsTotem(), 'the game still asks for a totem after one was chosen');
var picked = game.startCurrentLevel();
assert(picked && /^shikaku::4[2-5]::\d+::\d+::a/.test(picked.seed),
  'the chosen totem seed never reached the generator: ' + (picked && picked.seed));
console.log('  ' + game.getTotem().emoji + ' seed=' + game.getTotem().seed + ' level key=' + picked.seed);
game.resetProgress();
assert(game.getTotem() === null, 'resetProgress kept the totem');
assert(game.needsTotem(), 'resetProgress left the game without needing a totem');
var afterReset = fakeStorage[STORE_KEY];
assert(afterReset === undefined || afterReset.indexOf('dice') === -1, 'resetProgress left the totem in storage');
if (!hadLocalStorage) delete globalThis.localStorage;

var dt = Date.now() - t0;
var histKeys = Object.keys(hist).map(Number).sort(function (a, b) { return a - b; });
var histLine = histKeys.map(function (k) { return k + ':' + hist[k]; }).join(' ');
console.log('\nvalue histogram: ' + histLine);
console.log('levels with a 2: ' + levelsWithTwo + '/' + total + ' (' +
  Math.round(levelsWithTwo / total * 100) + '%), max twos on one level: ' + maxTwos +
  ' (cap ' + SK.MAX_DOMINOES + ')');
console.log('regenerated levels: ' + regeneratedLevels + '/' + total +
  ', still dominant after regens: ' + stillDominantLevels + '/' + total +
  ' (cap ' + SK.MAX_REGENERATIONS + ')');
if (total >= 30) {
  assert(levelsWithTwo > 0, 'no level produced a 2, the rare pool is unreachable');
  assert(hist[10] || hist[11] || hist[12], 'no extended large value produced');
}
console.log('--- checked ' + total + ' levels, ' + fail + ' failures, ' + dt + 'ms ---');
process.exit(fail ? 1 : 0);
