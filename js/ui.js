(function (global) {
  'use strict';
  var SK = global.SK || (global.SK = {});

  var PALETTE = [
    { fill: 'rgba(255,213,79,0.55)', line: '#f2a900' },
    { fill: 'rgba(129,199,132,0.55)', line: '#2e7d32' },
    { fill: 'rgba(120,180,250,0.55)', line: '#1565c0' },
    { fill: 'rgba(255,150,130,0.55)', line: '#c62828' },
    { fill: 'rgba(206,147,216,0.55)', line: '#6a1b9a' },
    { fill: 'rgba(128,203,196,0.55)', line: '#00695c' },
    { fill: 'rgba(176,190,197,0.55)', line: '#37474f' },
    { fill: 'rgba(255,183,77,0.55)', line: '#e65100' }
  ];

  function UI(game) {
    this.game = game;
    this.dragging = false;
    this.start = null;
    this.flashTimer = null;
    this.el = {};
  }

  UI.prototype.build = function (root) {
    root.innerHTML =
      '<aside class="sidebar">' +
        '<h1 class="title">Шикату <span class="totem-badge" id="totemBadge"></span></h1>' +
        '<div class="levels" id="levels"></div>' +
        '<div class="side-actions">' +
          '<label class="switch"><input type="checkbox" id="allowRemove"><span>Разрешить снятие фигур</span></label>' +
          '<button id="resetProgressBtn" class="btn danger">Сбросить прохождение</button>' +
        '</div>' +
        '<p class="hint">Зажмите клетку и тяните к другой — получится прямоугольник. Тап по фигуре снимает её.</p>' +
      '</aside>' +
      '<main class="stage">' +
        '<div class="topbar">' +
          '<div class="lvl" id="lvlLabel"></div>' +
          '<div class="btns"><button id="restartBtn" class="btn">Заново</button></div>' +
        '</div>' +
        '<div class="board-area">' +
          '<div class="board" id="board">' +
            '<div class="grid" id="grid"></div>' +
            '<div class="figures" id="figures"></div>' +
            '<div class="preview" id="preview"></div>' +
          '</div>' +
        '</div>' +
      '</main>' +
      '<div class="win-overlay" id="winOverlay"><div class="win-card"><div class="win-title">Победа!</div>' +
        '<button class="btn primary" id="nextBtn">Следующий уровень</button></div></div>' +
      '<div class="totem-overlay" id="totemOverlay"><div class="totem-card">' +
        '<div class="totem-title">Выбери свой тотем:</div>' +
        '<div class="totem-row" id="totemRow"></div>' +
        '<p class="totem-hint">Тотем задаёт сид игры и закрепляется до сброса прохождения.</p>' +
      '</div></div>';

    this.el.board = document.getElementById('board');
    this.el.grid = document.getElementById('grid');
    this.el.figures = document.getElementById('figures');
    this.el.preview = document.getElementById('preview');
    this.el.levels = document.getElementById('levels');
    this.el.lvlLabel = document.getElementById('lvlLabel');
    this.el.winOverlay = document.getElementById('winOverlay');
    this.el.nextBtn = document.getElementById('nextBtn');
    this.el.restartBtn = document.getElementById('restartBtn');
    this.el.allowRemove = document.getElementById('allowRemove');
    this.el.resetProgressBtn = document.getElementById('resetProgressBtn');
    this.el.totemOverlay = document.getElementById('totemOverlay');
    this.el.totemRow = document.getElementById('totemRow');
    this.el.totemBadge = document.getElementById('totemBadge');

    this.el.nextBtn.addEventListener('click', this.onWinNext.bind(this));
    this.el.restartBtn.addEventListener('click', this.onRestart.bind(this));
    this.el.allowRemove.addEventListener('change', this.onToggleRemove.bind(this));
    this.el.resetProgressBtn.addEventListener('click', this.onResetProgress.bind(this));

    this.renderTotems();
    this.bindPointer();
    this.wireEvents();
  };

  UI.prototype.wireEvents = function () {
    var self = this;
    this.game.on('level:start', function () { self.flashTimer && clearTimeout(self.flashTimer); self.hideWin(); self.renderLevels(); self.renderDigits(); self.renderFigures(); self.updateLabel(); });
    this.game.on('board:changed', function () { self.renderFigures(); });
    this.game.on('level:won', function () { self.renderLevels(); self.showWin(); });
    this.game.on('move:rejected', function () { self.shake(); });
    this.game.on('settings:changed', function () { self.syncSettings(); });
    this.game.on('totem:chosen', function () { self.syncTotem(); self.hideTotemPicker(); });
    this.game.on('progress:reset', function () { self.syncTotem(); self.renderLevels(); self.showTotemPicker(); });
    global.addEventListener('resize', function () { self.renderFigures(); });
  };

  UI.prototype.updateLabel = function () {
    this.el.lvlLabel.textContent = 'Уровень ' + this.game.currentLevel() + ' · поле ' + this.game.size + '×' + this.game.size;
  };

  UI.prototype.syncSettings = function () {
    this.el.allowRemove.checked = this.game.getSettings().allowRemove;
  };

  UI.prototype.renderTotems = function () {
    var self = this;
    var list = this.game.totems || [];
    var html = '';
    for (var i = 0; i < list.length; i++) {
      html += '<button class="totem-btn" data-id="' + list[i].id + '">' + list[i].emoji + '</button>';
    }
    this.el.totemRow.innerHTML = html;
    var btns = this.el.totemRow.querySelectorAll('.totem-btn');
    for (var b = 0; b < btns.length; b++) {
      btns[b].addEventListener('click', function () {
        self.onTotemChosen(this.getAttribute('data-id'));
      });
    }
  };

  UI.prototype.syncTotem = function () {
    var totem = this.game.getTotem();
    this.el.totemBadge.textContent = totem ? totem.emoji : '';
  };

  UI.prototype.showTotemPicker = function () {
    this.el.totemOverlay.classList.add('show');
  };

  UI.prototype.hideTotemPicker = function () {
    this.el.totemOverlay.classList.remove('show');
  };

  UI.prototype.onTotemChosen = function (id) {
    if (!this.game.setTotem(id)) return;
    this.game.setSize(this.game.size);
  };

  UI.prototype.renderLevels = function () {
    var self = this;
    var html = '';
    for (var i = 0; i < this.game.sizes.length; i++) {
      var s = this.game.sizes[i];
      var active = (s === this.game.size) ? ' active' : '';
      html += '<button class="level-row' + active + '" data-size="' + s + '">' +
        '<span class="sz">' + s + '×' + s + '</span>' +
        '<span class="lc">ур. ' + (self.game.completedFor(s) + 1) + '</span>' +
        '</button>';
    }
    this.el.levels.innerHTML = html;
    var rows = this.el.levels.querySelectorAll('.level-row');
    for (var r = 0; r < rows.length; r++) {
      rows[r].addEventListener('click', function () {
        self.game.setSize(parseInt(this.getAttribute('data-size'), 10));
      });
    }
  };

  UI.prototype.renderDigits = function () {
    var n = this.game.size;
    var board = this.game.board;
    var html = '';
    for (var y = 0; y < n; y++) {
      for (var x = 0; x < n; x++) {
        var v = board.getDigit(x, y);
        html += '<div class="cell">' + (v !== null ? '<span class="d">' + v + '</span>' : '') + '</div>';
      }
    }
    this.el.grid.style.setProperty('--n', n);
    this.el.grid.innerHTML = html;
  };

  UI.prototype.figureStyle = function (el, rect, n) {
    el.style.left = (rect.x / n * 100) + '%';
    el.style.top = (rect.y / n * 100) + '%';
    el.style.width = (rect.w / n * 100) + '%';
    el.style.height = (rect.h / n * 100) + '%';
  };

  UI.prototype.renderFigures = function () {
    var n = this.game.size;
    var board = this.game.board;
    var html = '';
    for (var i = 0; i < board.placements.length; i++) {
      var p = board.placements[i];
      var col = PALETTE[p.id % PALETTE.length];
      html += '<div class="fig" data-id="' + p.id + '" style="left:' + (p.x / n * 100) + '%;top:' + (p.y / n * 100) +
        '%;width:' + (p.w / n * 100) + '%;height:' + (p.h / n * 100) + '%;background:' + col.fill + ';border-color:' + col.line + '"></div>';
    }
    this.el.figures.innerHTML = html;
    this.el.preview.className = 'preview';
  };

  UI.prototype.cellFromEvent = function (ev) {
    var rect = this.el.board.getBoundingClientRect();
    var n = this.game.size;
    var cell = rect.width / n;
    var x = Math.floor((ev.clientX - rect.left) / cell);
    var y = Math.floor((ev.clientY - rect.top) / cell);
    x = Math.max(0, Math.min(n - 1, x));
    y = Math.max(0, Math.min(n - 1, y));
    return { x: x, y: y };
  };

  UI.prototype.bindPointer = function () {
    var self = this;
    var board = this.el.board;

    board.addEventListener('pointerdown', function (ev) {
      ev.preventDefault();
      self.start = self.cellFromEvent(ev);
      self.dragging = true;
      self.showPreview(self.start, self.start);
      try { board.setPointerCapture(ev.pointerId); } catch (e) {}
    });

    board.addEventListener('pointermove', function (ev) {
      if (!self.dragging) return;
      var cur = self.cellFromEvent(ev);
      self.showPreview(self.start, cur);
    });

    board.addEventListener('pointerup', function (ev) {
      if (!self.dragging) return;
      self.dragging = false;
      var end = self.cellFromEvent(ev);
      var a = self.start, b = end;
      self.clearPreviewSoon();

      if (a.x === b.x && a.y === b.y) {
        self.game.removeAtCell(a.x, a.y);
      } else {
        var res = self.game.placeFromCells(a, b);
        if (!res.ok) self.flashInvalid(a, b);
      }
      self.start = null;
    });

    board.addEventListener('pointercancel', function () {
      self.dragging = false; self.start = null; self.el.preview.className = 'preview';
    });
  };

  UI.prototype.showPreview = function (a, b) {
    var n = this.game.size;
    var rect = this.game.previewRect(a, b);
    var valid = this.game.evaluateRect(a, b).ok;
    var el = this.el.preview;
    this.figureStyle(el, rect, n);
    el.className = 'preview ' + (valid ? 'ok' : 'bad');
  };

  UI.prototype.clearPreviewSoon = function () {
    var self = this;
    if (this.flashTimer) clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(function () { self.el.preview.className = 'preview'; }, 160);
  };

  UI.prototype.flashInvalid = function (a, b) {
    var self = this;
    var n = this.game.size;
    var rect = this.game.previewRect(a, b);
    var el = this.el.preview;
    this.figureStyle(el, rect, n);
    el.className = 'preview bad flash';
    if (this.flashTimer) clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(function () { el.className = 'preview'; }, 220);
  };

  UI.prototype.shake = function () {
    var b = this.el.board;
    b.classList.remove('shake');
    void b.offsetWidth;
    b.classList.add('shake');
  };

  UI.prototype.showWin = function () {
    this.el.winOverlay.classList.add('show');
  };

  UI.prototype.hideWin = function () {
    this.el.winOverlay.classList.remove('show');
  };

  UI.prototype.onWinNext = function () {
    this.hideWin();
    this.game.nextLevel();
  };

  UI.prototype.onRestart = function () {
    this.game.restartLevel();
  };

  UI.prototype.onToggleRemove = function () {
    this.game.toggleAllowRemove();
  };

  UI.prototype.onResetProgress = function () {
    var message = 'Сбросить весь прогресс для всех полей? Тотем тоже сбрасывается, и его придётся выбрать заново. Это действие необратимо.';
    if (global.confirm && !global.confirm(message)) return;
    this.game.resetProgress();
  };

  SK.UI = UI;
})(typeof globalThis !== 'undefined' ? globalThis : this);
