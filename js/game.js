(function (global) {
  'use strict';
  var SK = global.SK || (global.SK = {});

  var STORE_KEY = 'shikaku.v1';
  var SIZES = [5, 6, 7, 8, 9, 10, 11];

  // The totem picked once at the very start fixes the seed of every level. Only
  // its id goes to localStorage, so the seeds themselves cannot be tampered with.
  var TOTEMS = [
    { id: 'angel', emoji: '😇', seed: 777 },
    { id: 'demon', emoji: '😈', seed: 666 },
    { id: 'dice', emoji: '🎲', seed: 42 },
    { id: 'cat', emoji: '🐈', seed: 13 },
    { id: 'moon', emoji: '🌙', seed: 5 }
  ];

  function totemById(id) {
    for (var i = 0; i < TOTEMS.length; i++) {
      if (TOTEMS[i].id === id) return TOTEMS[i];
    }
    return null;
  }

  function Store() {
    this.progress = {};
    this.settings = { allowRemove: true };
    this.totem = null;
    this.load();
  }

  Store.prototype.load = function () {
    try {
      var raw = global.localStorage && global.localStorage.getItem(STORE_KEY);
      if (raw) {
        var data = JSON.parse(raw);
        if (data && data.progress) this.progress = data.progress;
        if (data && data.settings) this.settings = data.settings;
        if (data && typeof data.totem === 'string' && totemById(data.totem)) this.totem = data.totem;
      }
    } catch (e) { /* ignore corrupt storage */ }
    if (typeof this.settings.allowRemove !== 'boolean') this.settings.allowRemove = true;
  };

  Store.prototype.save = function () {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(STORE_KEY, JSON.stringify({
          progress: this.progress,
          settings: this.settings,
          totem: this.totem
        }));
      }
    } catch (e) { /* ignore quota / privacy errors */ }
  };

  Store.prototype.completed = function (size) {
    return this.progress[size] || 0;
  };

  Store.prototype.currentLevel = function (size) {
    return this.completed(size) + 1;
  };

  Store.prototype.completeLevel = function (size) {
    this.progress[size] = this.completed(size) + 1;
    this.save();
  };

  Store.prototype.totemData = function () {
    return this.totem ? totemById(this.totem) : null;
  };

  Store.prototype.seedValue = function () {
    var totem = this.totemData();
    return totem ? totem.seed : null;
  };

  Store.prototype.setTotem = function (id) {
    var totem = totemById(id);
    if (!totem) return null;
    this.totem = totem.id;
    this.save();
    return totem;
  };

  // A reset clears progress and the totem alike, so the next boot asks for a new
  // totem and therefore a new seed.
  Store.prototype.resetProgress = function () {
    this.progress = {};
    this.totem = null;
    try {
      if (global.localStorage) global.localStorage.removeItem(STORE_KEY);
    } catch (e) { /* ignore privacy / quota errors */ }
    this.save();
  };

  function Game() {
    this.generator = new SK.Generator();
    this.store = new Store();
    this.sizes = SIZES;
    this.size = SIZES[0];
    this.puzzle = null;
    this.board = null;
    this.won = false;
    this.listeners = {};
  }

  Game.prototype.on = function (evt, fn) {
    (this.listeners[evt] || (this.listeners[evt] = [])).push(fn);
    return this;
  };

  Game.prototype.emit = function (evt, payload) {
    var list = this.listeners[evt];
    if (!list) return;
    for (var i = 0; i < list.length; i++) list[i](payload);
  };

  Game.prototype.currentLevel = function () {
    return this.store.currentLevel(this.size);
  };

  Game.prototype.completedFor = function (size) {
    return this.store.completed(size);
  };

  Game.prototype.needsTotem = function () {
    return this.store.totem === null;
  };

  Game.prototype.getTotem = function () {
    return this.store.totemData();
  };

  Game.prototype.totems = TOTEMS;

  Game.prototype.setTotem = function (id) {
    var totem = this.store.setTotem(id);
    if (!totem) return null;
    this.emit('totem:chosen', totem);
    return totem;
  };

  Game.prototype.loadPuzzle = function (size, level) {
    this.puzzle = this.generator.generate(size, level, this.store.seedValue());
    this.board = new SK.Board(size, this.puzzle.digits);
    this.size = size;
    this.won = false;
    return this.puzzle;
  };

  Game.prototype.startCurrentLevel = function () {
    if (this.needsTotem()) return null;
    this.loadPuzzle(this.size, this.currentLevel());
    this.emit('level:start', { puzzle: this.puzzle, size: this.size, level: this.currentLevel() });
    this.emit('board:changed', this.board);
    return this.puzzle;
  };

  Game.prototype.setSize = function (size) {
    if (this.sizes.indexOf(size) === -1) return;
    this.size = size;
    this.startCurrentLevel();
  };

  Game.prototype.restartLevel = function () {
    if (!this.board) return;
    this.board.clearPlacements();
    this.won = false;
    this.emit('board:changed', this.board);
  };

  Game.prototype.toggleAllowRemove = function () {
    this.store.settings.allowRemove = !this.store.settings.allowRemove;
    this.store.save();
    this.emit('settings:changed', this.store.settings);
    return this.store.settings.allowRemove;
  };

  Game.prototype.getSettings = function () {
    return this.store.settings;
  };

  // No level is generated here: the totem (and with it the seed) is gone, so the
  // UI asks for a new one and the first level starts after that choice.
  Game.prototype.resetProgress = function () {
    this.store.resetProgress();
    this.emit('progress:reset', { size: this.size });
  };

  Game.prototype.previewRect = function (a, b) {
    return this.board.rectFromCells(a, b);
  };

  Game.prototype.evaluateRect = function (a, b) {
    if (this.won) return { ok: false, reason: 'won' };
    var rect = this.board.rectFromCells(a, b);
    return this.board.validateRect(rect);
  };

  Game.prototype.placeFromCells = function (a, b) {
    if (this.won) return { ok: false, reason: 'won' };
    var rect = this.board.rectFromCells(a, b);
    var placement = this.board.place(rect);
    if (!placement) {
      this.emit('move:rejected', { rect: rect, reason: this.board.validateRect(rect).reason });
      return { ok: false, reason: 'invalid' };
    }
    this.emit('move:accepted', { placement: placement, board: this.board });
    this.emit('board:changed', this.board);

    if (this.board.isSolved()) {
      this.won = true;
      this.store.completeLevel(this.size);
      this.emit('level:won', { size: this.size });
    }
    return { ok: true, placement: placement };
  };

  Game.prototype.removeAtCell = function (x, y) {
    if (this.won) return false;
    if (!this.store.settings.allowRemove) return false;
    var removed = this.board.removeAt(x, y);
    if (removed) this.emit('board:changed', this.board);
    return removed;
  };

  Game.prototype.nextLevel = function () {
    this.startCurrentLevel();
  };

  SK.Game = Game;
  SK.GameStore = Store;
  SK.SIZES = SIZES;
  SK.TOTEMS = TOTEMS;
  SK.totemById = totemById;
})(typeof globalThis !== 'undefined' ? globalThis : this);
