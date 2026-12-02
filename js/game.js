(function (global) {
  'use strict';
  var SK = global.SK || (global.SK = {});

  var STORE_KEY = 'shikaku.v1';
  var SIZES = [5, 6, 7, 8, 9, 10, 11];

  function Store() {
    this.progress = {};
    this.settings = { allowRemove: true };
    this.load();
  }

  Store.prototype.load = function () {
    try {
      var raw = global.localStorage && global.localStorage.getItem(STORE_KEY);
      if (raw) {
        var data = JSON.parse(raw);
        if (data && data.progress) this.progress = data.progress;
        if (data && data.settings) this.settings = data.settings;
      }
    } catch (e) { /* ignore corrupt storage */ }
    if (typeof this.settings.allowRemove !== 'boolean') this.settings.allowRemove = true;
  };

  Store.prototype.save = function () {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(STORE_KEY, JSON.stringify({ progress: this.progress, settings: this.settings }));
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

  Store.prototype.resetProgress = function () {
    this.progress = {};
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

  Game.prototype.loadPuzzle = function (size, level) {
    this.puzzle = this.generator.generate(size, level);
    this.board = new SK.Board(size, this.puzzle.digits);
    this.size = size;
    this.won = false;
    return this.puzzle;
  };

  Game.prototype.startCurrentLevel = function () {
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

  Game.prototype.resetProgress = function () {
    this.store.resetProgress();
    this.startCurrentLevel();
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
})(typeof globalThis !== 'undefined' ? globalThis : this);
